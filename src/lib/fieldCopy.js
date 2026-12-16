import {printableSnapshot} from './agreementCopy.js'

export function bookingRate(periods=[]){
  if(!periods?.length||periods.some(p=>p.daily_rate==null||!Number.isFinite(Number(p.daily_rate))))return ''
  const rates=periods.map(p=>'$'+Number(p.daily_rate).toFixed(2))
  const when=t=>new Date(t).toLocaleString('en-US',{timeZone:'America/New_York'})
  return new Set(rates).size===1?rates[0]:periods.map((p,i)=>rates[i]+' ('+when(p.starts_at)+' – '+when(p.ends_at)+' ET)').join(' · ')
}

const labels={
  name:'Full Legal Name',address:'Address',city:'City/State/Zip',phone:'Phone',email:'Email',
  license:'Driver’s License #',licenseState:'License state',expiry:'License expiration',insurance:'Insurance',policy:'Policy number',
  make:'Make',model:'Model',year:'Year',vin:'VIN',plate:'License Plate',odometer:'Odometer Out',
  pickup:'Rental Start Date',return:'Rental End Date',location:'Return Location',rate:'Daily Rate',young:'Young Driver Fee',
  unlimited:'Unlimited Mileage',unlimitedFee:'Unlimited Mileage Fee',delivery:'Pick-Up / Drop-Off Fee (if applicable)',
  deposit:'Security Deposit',travel:'Out-of-state travel',driver1:'Additional driver 1',license1:'Driver 1 license #',
  driver2:'Additional driver 2',license2:'Driver 2 license #'
}
export const choices={unlimited:['Yes','No'],travel:['Permitted','Prohibited']}
export const dollars=['rate','young','unlimitedFee','delivery','deposit']

// Only fill known empty addendum lines. Never use an answer as signature or authorization.
export function fieldCopy(source,{record,rate,odometer,signedAt,editable=false}={}){
  const original=printableSnapshot(source,signedAt)
  const start=original.lastIndexOf('\nRENTAL ADDENDUM')
  const slots=[]
  if(start<0)return {text:original,slots}
  const answers=record?.answers||{}
  const after=record?.signed
  let used=false
  function row(key,fallback='________'){
    const label=labels[key]
    let value=answers[key]
    if(editable){
      slots.push({key,label})
      return 'rmFieldSlot'+key
    }
    if(value){
      used=true
      if(dollars.includes(key))value='$'+Number(value).toFixed(2)
      if(after)value+=' [Admin supplement]'
    }
    return label+': '+(value||fallback)
  }
  let driver=0
  const prefix=original.slice(0,start)
  const body=original.slice(start).replace(/\[ \] Permitted\r?\n\[ \] Prohibited/g,'Out-of-state travel: ___')
  const lines=body.split('\n').map(line=>{
    if(/^Driver[’']s License #: _+ State: _+ Exp: _+/.test(line)&&(editable||answers.license||answers.licenseState||answers.expiry))return ['license','licenseState','expiry'].map(k=>row(k)).join('\n')
    if(/^Name: _+ License #: _+/.test(line)&&driver<2){
      driver++
      if(!editable&&!answers['driver'+driver]&&!answers['license'+driver])return line
      return row('driver'+driver)+'\n'+row('license'+driver)
    }
    if(/^Unlimited Mileage: \[ \] YES \[ \] NO/.test(line))return row('unlimited','[ ] YES [ ] NO')
    if(/^No travel decision recorded/.test(line))return editable||answers.travel?row('travel',line):line
    if(/^Driver’s License: See license record/.test(line)&&(editable||answers.license||answers.licenseState||answers.expiry))return ['license','licenseState','expiry'].map(k=>row(k)).join('\n')
    const key=Object.keys(labels).find(k=>line.startsWith(labels[k]+': '))
    if(!key)return line
    const value=line.slice(labels[key].length+2)
    if(!/^(?:\$?_+(?: Time: _+)?|Pending|Not recorded|See pickup condition report|See insurance record)$/.test(value))return line
    if(key==='rate'&&rate&&!answers.rate)return 'Daily Rate: '+rate+' [Booking record]'
    if(key==='odometer'&&odometer!=null&&!answers.odometer)return 'Odometer Out: '+odometer+' [Pickup record]'
    return row(key,value)
  })
  const stamp=used&&after?'\n\nADMIN SUPPLEMENT\nEntries marked Admin supplement were added after renter signing. They are not renter attestations.\nSigned by /s/ '+record.staff+' · '+record.saved+' · Revision '+record.revision:''
  return {text:prefix+lines.join('\n')+stamp,slots}
}

// Mirror rentmect_billable_days using scheduled clock values, independent of DST.
function scheduledMinutes(date,time){
  const match=/^(\d{1,2}):(\d{2})(?::00)?\s*(AM|PM)?$/i.exec(String(time||'').trim())
  if(!date||!match)return NaN
  const [,h,m,period]=match
  if(+m>59||+h>23||period&&(+h<1||+h>12))return NaN
  const hour=period?Number(h)%12+(/pm/i.test(period)?12:0):Number(h)
  return Date.parse(date+'T00:00:00Z')/60000+hour*60+Number(m)
}

export function rentalRate(rental,account,extensions=[]){
  if(!account)return ''
  if(account.pricing_periods?.length)return bookingRate(account.pricing_periods)
  if(account.swaps?.length||account.vehicle_assignments?.length>1||extensions.some(e=>e.rental_id===rental.id&&e.status==='activated'))return ''
  const base=rental.base_rental_total
  if(base==null||base===''||!Number.isFinite(Number(base))||Number(base)<0)return ''
  const duration=scheduledMinutes(rental.return_date,rental.return_time)-scheduledMinutes(rental.pickup_date,rental.pickup_time)
  return duration>0?'$'+(Number(base)/Math.ceil(duration/1440)).toFixed(2):''
}

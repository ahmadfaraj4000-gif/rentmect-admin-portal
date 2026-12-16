import {agreementLogo} from '../lib/agreementLogo.js'

const green='#185C40', ink='#142F25', muted='#4B665A'
const eastern=v=>new Date(v).toLocaleString('en-US',{timeZone:'America/New_York',dateStyle:'medium',timeStyle:'short'})+' ET'
export const ref=r=>String(r.reservation_number||r.booking_number||r.confirmation_code||r.id.slice(0,6)).toUpperCase()
export function affidavitFields(r){
 const header=r.agreement_snapshot?.match(/AUTO-FILLED RENTAL DETAILS([\s\S]*?)\n-{10,}/)?.[1]||''
 const recorded=Object.fromEntries(header.split(/\r?\n/).flatMap(line=>{
  const m=/^([^:]+): (.+)$/.exec(line)
  return m&&m[2].trim()!=='Pending'?[[m[1],m[2].trim()]]:[]
 }))
 const car=r.vehicles||{},profile=r.profiles||{}
 const body=r.agreement_snapshot?.split('RENTAL ADDENDUM').at(-1)||''
 const fromBody=key=>{
  const v=body.split(/\r?\n/).find(line=>line.startsWith(key+': '))?.slice(key.length+2).trim()
  return !v||/^(_|Pending|See |Not recorded)/.test(v)?'':v
 }
 const customer=r.fieldAnswers||{}
 const license=fromBody('Driver’s License')?.split(' · ')||[]
 const address=[profile.address,profile.city,profile.state,profile.zip_code].filter(Boolean).join(', ')
 const originalAddress=[recorded.Address||fromBody('Address')||customer.address,fromBody('City/State/Zip')||customer.city].filter(Boolean).join(', ')
 const term=(date,time)=>[date,time].filter(Boolean).join(' ')
 return {
  'Issuing authority':'','Notice or case number':'','Incident date and time':'',Location:'','Notice type':'','Amount or trips':'',Facts:'',
  Renter:recorded['Renter Name']||r.customer_name_snapshot||r.agreement_signature_name||customer.name||profile.full_name||'',
  Address:originalAddress||r.customer_address_snapshot||address||'',
  Phone:recorded.Phone||r.customer_phone_snapshot||customer.phone||profile.phone||'',
  Email:recorded.Email||r.customer_email_snapshot||customer.email||profile.email||'',
  'License number':recorded['Driver’s License #']||customer.license||license[0]||profile.drivers_license_number||'',
  'License state':customer.licenseState||license[1]||profile.drivers_license_state||'',
  'License expiration':customer.expiry||license[2]||profile.license_expiration||'',
  'Date of birth':recorded['Date of Birth']||profile.date_of_birth||'',
  Insurance:fromBody('Insurance')||customer.insurance||profile.insurance_provider||'',
  'Policy number':fromBody('Policy number')||customer.policy||profile.insurance_policy_number||'',
  Vehicle:recorded.Vehicle||r.vehicle_name_snapshot||car.name||'',
  Plate:recorded['License Plate']||r.plate_number_snapshot||car.plate_number||'',
  VIN:recorded.VIN||r.vin_snapshot||car.vin||'',
  Pickup:term(r.pickup_date,r.pickup_time)||recorded['Pickup Date/Time']||'',
  Return:term(r.return_date,r.return_time)||recorded['Return Date/Time']||'',
  'Date prepared':new Intl.DateTimeFormat('sv-SE',{timeZone:'America/New_York'}).format(new Date()),
  'Representative title':''
 }
}

export function affidavitDefinition(reference,f,name='',signedAt='',compact=false){
 const gap=compact?3:5
 const label=text=>({text:text.toUpperCase(),bold:true,fontSize:8,color:muted,characterSpacing:.6})
 const cell=(title,value,width='*')=>({width,stack:[label(title),{text:value||'__________________',margin:[0,2,0,0],bold:!!value,color:value?ink:'#97AAA1'}]})
 const row=(...columns)=>({columns,columnGap:14,margin:[0,gap,0,0],unbreakable:true})
 const section=(num,title)=>({table:{widths:['*'],body:[[{text:num+'    '+title,color:green,fillColor:'#E7F3EC',bold:true,fontSize:10,margin:[6,2,6,2]}]]},layout:'noBorders',margin:[0,gap+4,0,1]})
 const line={canvas:[{type:'line',x1:0,y1:0,x2:536,y2:0,lineWidth:1.5,lineColor:green}]}
 return {
  pageSize:'LETTER',pageMargins:[38,76,38,50],
  info:{title:'Affidavit of Liability · '+reference,author:'Rent Me CT'},
  defaultStyle:{fontSize:compact?9:10,color:ink,lineHeight:1.1},
  header:()=>({margin:[38,19,38,0],stack:[{columns:[
   {image:agreementLogo,fit:[106,37],width:125},
   {stack:[{text:'RENT ME CT',bold:true,fontSize:11,color:green},{text:'12 Holmes Circle, Farmington, CT',fontSize:9},{text:'860-558-6031   /   rentmect.com',fontSize:9}]},
   {width:170,alignment:'right',stack:[{text:signedAt?'ELECTRONICALLY SIGNED':'UNSIGNED DRAFT',color:green,bold:true,fontSize:9},{text:'Reservation #'+reference,fontSize:10,margin:[0,4,0,0]}]}
  ],margin:[0,0,0,9]},line]}),
  footer:(page,total)=>({margin:[38,10,38,0],stack:[line,{columns:[
   {text:'Rent Me CT   /   Rental records      •      '+reference+'   /   AL-01',color:muted},
   {text:'Page '+page+' of '+total,alignment:'right',color:green}
  ],fontSize:8,margin:[0,8,0,0]}]}),
  content:[
   {text:'Affidavit of Liability',fontSize:24,bold:true,color:green},
   {text:'Rental vehicle assignment and request for review',fontSize:12,color:muted},
   section('01','Notice or incident'),
   row(cell('Issuing authority',f['Issuing authority']),cell('Notice or case number',f['Notice or case number'])),
   row(cell('Incident date and time',f['Incident date and time']?f['Incident date and time'].replace('T',' ')+' ET':''),cell('Location',f.Location)),
   row(cell('Notice type',f['Notice type']),cell('Amount or trips',f['Amount or trips'])),
   section('02','Rental and vehicle records'),
   row(cell('Renter',f.Renter),cell('Phone',f.Phone)),
   row(cell('Renter address',f.Address),cell('Email',f.Email)),
   ...(f['License number']||f['License state']||f['License expiration']?[row(cell('License number',f['License number']),cell('State',f['License state'],65),cell('Expires',f['License expiration']),...(f['Date of birth']?[cell('Date of birth',f['Date of birth'])]:[]))]:f['Date of birth']?[row(cell('Date of birth',f['Date of birth']))]:[]),
   ...(f.Insurance||f['Policy number']?[row(cell('Insurance',f.Insurance),cell('Policy number',f['Policy number']))]:[]),
   row(cell('Vehicle',f.Vehicle),cell('Plate',f.Plate,105),cell('VIN',f.VIN,170)),
   row(cell('Scheduled pickup (Eastern)',f.Pickup),cell('Scheduled return (Eastern)',f.Return)),
   section('03','Statement of the rental company'),
   {text:'I am authorized to represent Rent Me CT. I have reviewed the rental records for the vehicle and reservation above. Those records identify the named renter for the stated rental period. I request review of the notice in light of these records. The rental agreement alone does not establish who was driving.',margin:[0,gap,0,gap]},
   label('Additional facts'),
   {text:f.Facts||'__________________________________________________________________________________',margin:[0,3,0,gap],color:f.Facts?ink:muted},
   {unbreakable:true,stack:[
    section('04','Certification and signature'),
    {text:'I certify that this statement is true and accurate to the best of my knowledge and belief based on the records I reviewed.',margin:[0,gap,0,0]},
    row(cell('Company representative',name),cell('Position',f['Representative title']),cell('Prepared',f['Date prepared'],106)),
    row(cell('Representative signature',signedAt?'/s/ '+name:''),cell('Signed on',signedAt?eastern(signedAt):'')),
    {text:'Notary use only, if required',fontSize:9,bold:true,color:green,margin:[0,gap+3,0,3]},
    {text:'State of ____________________    County of ____________________    Sworn or affirmed before me on ______________',fontSize:8.5},
    {text:'By __________________________    Notary signature _______________________    Commission expires ____________',fontSize:8.5,margin:[0,5,0,0]}
   ]}
  ]
 }
}

import {createPortal} from 'react-dom'
import {printableSnapshot} from '../lib/agreementCopy.js'
import React,{useEffect,useState} from 'react'
import DocumentPreview from './DocumentPreview.jsx'
import {result,upload} from './Services.jsx'
const eastern=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/New_York'}).format(new Date())
const when=v=>new Date(v).toLocaleString('en-US',{timeZone:'America/New_York'})
export default function Packet({editing,completedCopy,rental:r,client,tab,invoices,header,previewHost,onOpen,tools}){
 const rid=r.id,aff=tab==='affidavit',vehicle=r.vehicles||{},profile=r.profiles||{}
 const [fields,fill]=useState({'Date prepared':eastern(),Renter:r.customer_name_snapshot||profile.full_name||'',Address:profile.address||'',
  Phone:r.customer_phone_snapshot||profile.phone||'',Vehicle:vehicle.name||'',Plate:vehicle.plate_number||'',VIN:vehicle.vin||'',
  Pickup:[r.pickup_date,r.pickup_time].join(' '),Return:[r.return_date,r.return_time].join(' '),
  'Issuing authority':'','Notice or case number':'','Incident date and time':'',Location:'',Facts:''})
 const [list,set]=useState([]),[selected,choose]=useState([]),[open,show]=useState(false),[busy,lock]=useState(false)
 const [name,sign]=useState(''),[intent,accept]=useState(false),[error,warn]=useState(''),[file,view]=useState(null),[message,note]=useState('')
 useEffect(()=>{onOpen?.(open)},[open,onOpen])
 useEffect(()=>{show(false);view(null);warn('');accept(false);note('')},[tab])
 async function run(fn){
  if(busy)return
  lock(true);warn('');note('')
  try{await fn()}catch(e){warn(e.message||'Could not prepare the selected documents.')}finally{lock(false)}
 }
 async function load(){
  const [agreements,copies]=await Promise.all([
   result(client.from('rental_signatures').select('id,signed_at,agreement_version').eq('rental_id',rid).eq('user_id',r.user_id).order('signed_at',{ascending:false})),
   result(client.from('rental_services').select('*').eq('rental_id',rid).neq('kind','driver').order('created_at',{ascending:false}))])
  const entries=agreements.map((a,i)=>({id:a.id,kind:'agreement',label:'Agreement '+(agreements.length-i)+' · '+when(a.signed_at)}))
  if(!entries.length&&r.agreement_signed)entries.push({id:'current',kind:'agreement',label:'Signed agreement'})
  if(invoices)entries.push({id:'invoice',kind:'invoice',label:'Current invoice'})
  if(!copies.some(c=>c.kind==='affidavit')) entries.push({...affidavit,label:'Affidavit of Liability · Unsigned draft'})
  for(const c of copies)if(invoices||c.kind!=='invoice')entries.push({id:c.id,kind:c.kind,path:c.details.pdf,label:'Signed '+(c.kind==='affidavit'?'Affidavit of Liability':c.kind)+' · '+when(c.created_at)+' · '+c.details.representative})
  set(entries);choose(entries.filter(d=>d.id!==affidavit.id).map(d=>d.id));show(true)
 }
 async function source(doc,pdf){
  if(doc.path)return (await result(client.storage.from('rental-services').download(doc.path))).arrayBuffer()
  if(doc.kind==='invoice'){
   const data=await result(client.functions.invoke('send-emails/balance-preview',{body:{rentalId:rid,includeInvoice:true,documentOnly:true}}))
   if(!data.attachment?.content)throw Error('Invoice unavailable. Check the Invoices tab.')
   return Uint8Array.from(atob(data.attachment.content),c=>c.charCodeAt(0))
  }
  const row=doc.id==='current'?r:await result(client.from('rental_signatures').select('agreement_version,agreement_snapshot,signed_at').eq('id',doc.id).eq('rental_id',rid).single())
  if(row.agreement_version?.startsWith('paper:')){
   const paper=await result(client.from('rental_documents').select('file_path').eq('rental_id',rid).eq('document_type','agreement').eq('id',row.agreement_version.slice(6)).single())
   return pdf.scan(await result(client.storage.from('rental-documents').download(paper.file_path)))
  }
  if(!row.agreement_snapshot)throw Error('Signed snapshot unavailable.')
  const signature=/Drawn Signature Image:\s*(data:image\/png;base64,[A-Za-z0-9+/=]+)/.exec(row.agreement_snapshot)?.[1]
  return pdf.textDocument(doc.label,printableSnapshot(completedCopy&&row.agreement_snapshot===r.agreement_snapshot?completedCopy:row.agreement_snapshot,row.signed_at||row.agreement_signed_at).replace(/Drawn Signature Image:[^\n]*/g,''),signature)
 }
 async function prepare(items,save=false){
  const pdf=await import('./packetPdf.js')
  const parts=[]
  for(const doc of items){
   if(doc.kind==='affidavit'&&!doc.path){
    const body=Object.entries(fields).map(([key,value])=>key+': '+(value.trim()||'Not provided')).join('\n\n')
    parts.push(await pdf.textDocument(save?'Affidavit of Liability':'Affidavit of Liability — UNSIGNED DRAFT','Rental '+rid+'\n\n'+body+'\n\nI attest that the facts stated above are true to the best of my knowledge based on the rental records.'))
   }else parts.push(await source(doc,pdf))
  }
  if(save){
   const doc=items[0],timestamp=new Date().toISOString()
   parts.push(await pdf.textDocument('Company representative signature',[doc.label,'Rental '+rid,'I electronically sign this document on behalf of Rent Me CT.','/s/ '+name.trim(),timestamp].join('\n\n')))
   const blob=await pdf.combine(parts)
   const path=await upload(client,rid,doc.kind,blob)
   await result(client.rpc('save_rental_service',{rid,item:doc.kind,d:{representative:name.trim(),pdf:path,source:doc.id,signedAt:timestamp}}))
   accept(false);view(blob);note('Signed copy saved.');await load()
  }else view(await pdf.combine(parts))
 }
 const affidavit={kind:'affidavit',id:'statement',label:'Affidavit of Liability'}
 const ready=intent&&name.trim().length>=2&&!busy
 const valid=['Renter','Vehicle','Pickup','Return','Incident date and time','Facts'].every(k=>fields[k].trim())
 function select(ids){choose(ids);view(null);accept(false)}
 const single=list.find(d=>selected.length===1&&selected.includes(d.id)&&!d.path&&d.kind!=='affidavit')
 const trigger=<button type="button" className="packet-trigger" aria-expanded={open} disabled={busy||editing} onClick={()=>{accept(false);view(null);open?show(false):run(load)}}>{open?'Hide document list':'Print all documents / sign copies'}</button>
 return <>{header?createPortal(trigger,header):trigger}
 <section hidden={!aff&&!open&&!busy&&!file&&!error} className="rental-service rs-packet"  onKeyDown={e=>{if(e.key==='Enter'&&e.target.tagName==='INPUT')e.preventDefault()}}>
  {aff&&!open&&<div role="tabpanel" id="panel-affidavit" aria-labelledby="tab-affidavit">
   <strong>Affidavit of Liability</strong><p>Verify the renter, vehicle and possession dates against the signed records. Check any issuing authority or notarization requirements before filing.</p>
   <div className="rs-grid">{Object.entries(fields).map(([k,v])=><label key={k}>{k}
    {React.createElement(k==='Facts'?'textarea':'input',{value:v,disabled:busy,maxLength:k==='Facts'?4000:180,onChange:e=>{fill({...fields,[k]:e.target.value});view(null);accept(false)}})}
   </label>)}</div>
   <p>Preview an unsigned draft at any time. Sign and save to keep a permanent copy.</p>
   {!valid&&<p>Complete renter, vehicle, pickup, return, incident date and facts to sign.</p>}
   <button type="button" className="secondary" disabled={busy} onClick={()=>run(()=>prepare([affidavit]))}>Preview affidavit</button>
  </div>}

  {open&&<>{list.some(d=>d.id===affidavit.id)&&<p>No signed affidavit yet. Select the unsigned draft to print it with the current form details, or sign and save it in the Affidavit of Liability tab.</p>}<p>Select the copies to include. For a countersignature, select one original agreement or invoice.</p>
   <button className="secondary" type="button" disabled={busy} onClick={()=>select(list.map(d=>d.id))}>Select all</button>
   <button className="secondary" type="button" disabled={busy} onClick={()=>select([])}>Clear</button>
   {list.map(d=><label className="rs-choice" key={d.id}><input disabled={busy} type="checkbox" checked={selected.includes(d.id)} onChange={e=>select(e.target.checked?[...selected,d.id]:selected.filter(x=>x!==d.id))}/>{d.label}</label>)}
   <button type="button" disabled={busy||!selected.length} onClick={()=>run(()=>prepare(list.filter(d=>selected.includes(d.id))))}>Prepare selected PDF ({selected.length})</button>
  </>}
  {((aff&&!open)||open&&single)&&<><label>Company representative · full name<input value={name} maxLength={120} onChange={e=>{sign(e.target.value);accept(false)}}/></label>
   <label className="rs-consent"><input type="checkbox" checked={intent} onChange={e=>accept(e.target.checked)}/>I have reviewed the document and authorize my electronic signature.</label>
   <button type="button" disabled={!ready||(!open&&!valid)} onClick={()=>run(()=>prepare([open?single:affidavit],true))}>Sign and save {open?single.kind:'affidavit'}</button></>}
  {busy&&<p role="status">Preparing documents…</p>}{error&&<p role="alert">{error}</p>}{message&&<p role="status">{message}</p>}
  {file&&<DocumentPreview tools={tools} host={previewHost} file={file} rentalId={rid}/>}
 </section></>
}

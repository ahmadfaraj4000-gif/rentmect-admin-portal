import InspectionDocument from './InspectionDocument.jsx'
import {createPortal} from 'react-dom'
import {printableSnapshot} from '../lib/agreementCopy.js'
import React,{useEffect,useState} from 'react'
import DocumentPreview from './DocumentPreview.jsx'
import {result,upload} from './Services.jsx'
import {affidavitFields,ref} from './affidavit.js'
const when=v=>new Date(v).toLocaleString('en-US',{timeZone:'America/New_York'})
export default function Packet({answers,incidentTime,assignments,editing,completedCopy,rental:r,client,tab,invoices,header,previewHost,onOpen,tools}){
 const rid=r.id,aff=tab==='affidavit'
 const [profile,profileSet]=useState(null),[changes,fill]=useState({}),[privateInfo,include]=useState(false)
 const [proof,render]=useState(null),[attempt,retry]=useState(0)
 const record={...r,fieldAnswers:answers,profiles:{...r.profiles,...profile?.data}}
 const defaults=affidavitFields(record)
 const fields={...defaults,...changes}
 const output={...fields}
 if(!privateInfo)for(const k of ['Date of birth','Insurance','Policy number'])delete output[k]
 const baseline=affidavitFields({...record,profiles:{},vehicles:{}})
 const fallback=Object.keys(defaults).filter(k=>!baseline[k]&&defaults[k]&&!(k in changes))
 const [list,set]=useState([]),[selected,choose]=useState([]),[open,show]=useState(false),[busy,lock]=useState(false)
 const [name,sign]=useState(''),[intent,accept]=useState(false),[error,warn]=useState(''),[file,view]=useState(null),[message,note]=useState('')
 useEffect(()=>{onOpen?.(open)},[open,onOpen])
 useEffect(()=>{show(false);view(null);warn('');accept(false);note('')},[tab])
 const active=aff&&!open
 const reference=ref(r)
 const key=JSON.stringify([reference,output,name.trim(),attempt])
 const current=proof?.key===key?proof:null
 useEffect(()=>{
  if(!(active||open)||profile)return
  let live=true
  async function read(){
   const {data,error}=await client.from('profiles').select('full_name,phone,address,email,date_of_birth,drivers_license_number,drivers_license_state,insurance_provider,insurance_policy_number').eq('id',r.user_id).maybeSingle()
   if(live)profileSet({data,error})
  }
  read().catch(error=>{if(live)profileSet({error})})
  return ()=>{live=false}
 },[active,open,r.user_id,profile])
 useEffect(()=>{
  if(!active)return
  let live=true
  const timer=setTimeout(async()=>{
   try{
    const [id,data,signer]=JSON.parse(key)
    const pdf=await import('./packetPdf.js')
    const bytes=await pdf.affidavitPdf(id,data,signer,'')
    if(live)render({key,blob:new Blob([bytes],{type:'application/pdf'})})
   }catch(e){if(live)render({key,error:e.message})}
  },240)
  return ()=>{live=false;clearTimeout(timer)}
 },[active,key])
 useEffect(()=>{accept(false)},[key])
 const incident=incidentTime(fields['Incident date and time'])
 const outside=incident&&assignments?.length&&!assignments.some(a=>a.vehicle_id===r.vehicle_id&&Date.parse(incident)>=Date.parse(a.assigned_from)&&(!a.assigned_until||Date.parse(incident)<Date.parse(a.assigned_until)))
 const missing=['Renter','Vehicle','Pickup','Return','Date prepared','Issuing authority','Notice or case number','Incident date and time','Representative title'].filter(k=>!fields[k].trim())
 const valid=!!(current?.blob&&incident&&!outside&&!missing.length&&profile)
 function change(k,value){fill(old=>({...old,[k]:value}));accept(false);warn('')}
 function input(k){
  const type=k==='Incident date and time'?'datetime-local':['Date prepared','Date of birth'].includes(k)?'date':'text'
  return <label key={k} className={k==='Facts'||k==='Address'?'aff-wide':''}>{k}{k==='Incident date and time'?' (Eastern)':''}
   {React.createElement(k==='Facts'?'textarea':'input',{type,value:fields[k],disabled:busy,maxLength:k==='Facts'?4000:180,onChange:e=>change(k,e.target.value)})}
  </label>
 }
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
  if(invoices)entries.push({id:'vehicle-inspection',kind:'inspection',label:'Vehicle Inspection Report'})
  if(!copies.some(c=>c.kind==='affidavit')) entries.push({...affidavit,label:'Affidavit of Liability · Unsigned draft'})
  for(const c of copies)if(invoices||c.kind!=='invoice')entries.push({id:c.id,kind:c.kind,path:c.details.pdf,label:'Signed '+(c.kind==='affidavit'?'Affidavit of Liability':c.kind)+' · '+when(c.created_at)+' · '+c.details.representative})
  set(entries);choose(entries.filter(d=>d.id!==affidavit.id).map(d=>d.id));show(true)
 }
 async function source(doc,pdf){
  if(doc.kind==='inspection'){
   const {inspectionReport}=await import('./inspectionReport.jsx')
   return (await inspectionReport(client,r)).bytes
  }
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
  const parts=[],timestamp=new Date().toISOString()
  for(const doc of items){
   if(doc.kind==='affidavit'&&!doc.path){
    parts.push(await pdf.affidavitPdf(reference,output,name.trim(),save?timestamp:''))
   }else parts.push(await source(doc,pdf))
  }
  if(save){
   const doc=items[0]
   if(doc.kind!=='affidavit')parts.push(await pdf.textDocument('Company representative signature',[doc.label,'Rental '+rid,'I electronically sign this document on behalf of Rent Me CT.','/s/ '+name.trim(),timestamp].join('\n\n')))
   const blob=await pdf.combine(parts)
   const path=await upload(client,rid,doc.kind,blob)
   await result(client.rpc('save_rental_service',{rid,item:doc.kind,d:{representative:name.trim(),pdf:path,source:doc.id,signedAt:timestamp}}))
   accept(false);view(blob);note('Signed copy saved.');await load()
  }else view(await pdf.combine(parts))
 }
 const affidavit={kind:'affidavit',id:'statement',label:'Affidavit of Liability'}
 const ready=intent&&name.trim().length>=2&&!busy

 function select(ids){choose(ids);view(null);accept(false)}
 const single=list.find(d=>selected.length===1&&selected.includes(d.id)&&!d.path&&['agreement','invoice'].includes(d.kind))
 const trigger=<button type="button" className="packet-trigger" aria-expanded={open} disabled={busy||editing} onClick={()=>{accept(false);view(null);open?show(false):run(load)}}>{open?'Hide document list':'Print all documents / sign copies'}</button>
 return <>{header?createPortal(trigger,header):trigger}
 {tab==='inspection'&&invoices&&!open&&<InspectionDocument client={client} rental={r} tools={tools} previewHost={previewHost}/>}
 <section hidden={!aff&&!open&&!busy&&!file&&!error} className="rental-service rs-packet"  onKeyDown={e=>{if(e.key==='Enter'&&e.target.tagName==='INPUT')e.preventDefault()}}>
  {aff&&!open&&<div role="tabpanel" id="panel-affidavit" aria-labelledby="tab-affidavit">
   <strong>Notice details</strong>
   <p>Enter the notice information below. The affidavit updates automatically.</p>
   <div className="rs-grid">{Object.keys(fields).slice(0,7).map(input)}</div>
   <details className="aff-record"><summary>Renter and vehicle</summary>
    <div className="rs-grid">{Object.keys(fields).slice(7,-1).map(input)}</div>
    <label className="rs-consent"><input type="checkbox" disabled={busy} checked={privateInfo} onChange={e=>include(e.target.checked)}/>Include birth date and insurance details only if requested by the issuer.</label>
   </details>
   {profile?.error&&<p role="alert">Customer lookup failed. Verify the fields or <button type="button" onClick={()=>profileSet(null)}>Retry</button></p>}
   {fallback.length>0&&<p>Verify current record details against the rental agreement — {fallback.join(', ')}.</p>}
   <p>Check the issuer’s form, deadline, attachments and notarization rules. Signing does not transfer liability.</p>
   {input('Representative title')}
   {outside?<p role="alert">The incident falls outside the recorded vehicle assignment. Verify the rental before signing.</p>:missing.length>0&&<p>Required to sign — {missing.join(', ')}.</p>}
   {current?.error?<p role="alert">{current.error} <button type="button" onClick={()=>retry(n=>n+1)}>Retry</button></p>:!current&&<p role="status">Updating affidavit…</p>}
  </div>}

  {open&&<>{list.some(d=>d.id===affidavit.id)&&<p>No signed affidavit yet. Select the unsigned draft to print it with the current form details, or sign and save it in the Affidavit of Liability tab.</p>}<p>Select the copies to include. For a countersignature, select one original agreement or invoice.</p>
   <button className="secondary" type="button" disabled={busy} onClick={()=>select(list.map(d=>d.id))}>Select all</button>
   <button className="secondary" type="button" disabled={busy} onClick={()=>select([])}>Clear</button>
   {list.map(d=><label className="rs-choice" key={d.id}><input disabled={busy} type="checkbox" checked={selected.includes(d.id)} onChange={e=>select(e.target.checked?[...selected,d.id]:selected.filter(x=>x!==d.id))}/>{d.label}</label>)}
   <button type="button" disabled={busy||!selected.length} onClick={()=>run(()=>prepare(list.filter(d=>selected.includes(d.id))))}>Prepare selected PDF ({selected.length})</button>
  </>}
  {((aff&&!open)||open&&single)&&<><label>Company representative · full name<input disabled={busy} value={name} maxLength={120} onChange={e=>{sign(e.target.value);accept(false)}}/></label>
   <label className="rs-consent"><input type="checkbox" disabled={busy||active&&!valid} checked={intent} onChange={e=>accept(e.target.checked)}/>I have reviewed the document and authorize my electronic signature.</label>
   <button type="button" disabled={!ready||(!open&&!valid)} onClick={()=>run(()=>prepare([open?single:affidavit],true))}>Sign and save {open?single.kind:'affidavit'}</button></>}
  {busy&&<p role="status">Preparing documents…</p>}{error&&<p role="alert">{error}</p>}{message&&<p role="status">{message}</p>}
  {active&&current?.blob&&<DocumentPreview live tools={tools} host={previewHost} file={current.blob} rentalId={rid} filename={'Affidavit-'+reference+'-draft.pdf'}/>}
  {!active&&file&&<DocumentPreview tools={tools} host={previewHost} file={file} rentalId={rid}/>}
 </section></>
}

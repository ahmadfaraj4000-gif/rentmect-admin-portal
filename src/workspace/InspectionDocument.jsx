import React,{useEffect,useState} from 'react'
import DocumentPreview from './DocumentPreview.jsx'
import {ref} from './affidavit.js'

export default function InspectionDocument({rental,client,tools,previewHost}){
 const [result,set]=useState(null),[attempt,retry]=useState(0),[progress,note]=useState('')
 useEffect(()=>{
  const controller=new AbortController(),signal=controller.signal
  set(null);note('Checking inspection records…')
  async function load(){
   const {inspectionReport}=await import('./inspectionReport.jsx')
   if(signal.aborted)return
   const {bytes,summary}=await inspectionReport(client,rental,signal,value=>{if(!signal.aborted)note(value)})
   if(!signal.aborted)set({summary,file:new Blob([bytes],{type:'application/pdf'})})
  }
  load().catch(error=>{if(!signal.aborted)set({error:error.message||'Could not load the complete inspection.'})})
  return ()=>controller.abort()
 },[rental.id,rental.vehicle_id,client,attempt])
 return <section className="rental-service inspection-document" role="tabpanel" id="panel-inspection" aria-labelledby="tab-inspection">
  <strong>Vehicle Inspection Report</strong>
  {!result?<p role="status">{progress}</p>:result.error?<p role="alert">{result.error}</p>:<>
   {result.summary.map(({title,photos,videos,marks})=><article key={title}>
    <strong>{title}</strong><p>{photos} {photos===1?'photo':'photos'} · {videos} {videos===1?'video':'videos'} · {marks} damage {marks===1?'mark':'marks'}</p>
   </article>)}
   <DocumentPreview file={result.file} tools={tools} live host={previewHost} rentalId={rental.id} filename={'Vehicle Inspection Report - '+ref(rental)+'.pdf'}/>
  </>}
  {result&&<button type="button" className="secondary" onClick={()=>retry(n=>n+1)}>{result.error?'Retry':'Refresh report'}</button>}
 </section>
}

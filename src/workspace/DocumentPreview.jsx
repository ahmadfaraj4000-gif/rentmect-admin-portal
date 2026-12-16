import {createPortal} from 'react-dom'
import React,{useEffect,useRef,useState} from 'react'

export default function DocumentPreview({live=false,file,rentalId,host,primaryAction,filename,tools}){
 const [url,link]=useState(''),[doc,loaded]=useState(null),[page,go]=useState(1)
 const [error,warn]=useState(''),[printing,printBusy]=useState(false),[ready,painted]=useState(false)
 const [zoomed,zoom]=useState(false)
 const preview=useRef(null),canvas=useRef(null),printFrame=useRef(null)
 useEffect(()=>{
  const href=URL.createObjectURL(file)
  let task,active=true
  link(href);zoom(false);loaded(null);go(1);warn('');painted(false)
  if(!live)preview.current.scrollIntoView({block:'nearest'})
  async function open(){
   const [pdf,worker,data]=await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
    file.arrayBuffer()
   ])
   if(!active)return
   pdf.GlobalWorkerOptions.workerSrc=worker.default
   task=pdf.getDocument({data,isEvalSupported:false,useWasm:false})
   const document=await task.promise
   if(active)loaded(document)
  }
  open().catch(()=>{if(active)warn('Inline preview unavailable. Open or download the PDF below.')})
  return ()=>{active=false;task?.destroy();URL.revokeObjectURL(href);printFrame.current?.remove()}
 },[file])
 useEffect(()=>{
  if(!doc)return
  let active=true,render
  painted(false)
  async function draw(){
   const sheet=await doc.getPage(page)
   if(!active)return
   const target=canvas.current
   const viewport=sheet.getViewport({scale:1350/sheet.getViewport({scale:1}).width})
   target.width=viewport.width;target.height=viewport.height
   render=sheet.render({canvas:target,viewport})
   await render.promise
   if(active){
    painted(true)
    if(!live&&(!host||!primaryAction))preview.current.scrollIntoView({block:'start'})
   }
  }
  draw().catch(()=>{if(active)warn('This page could not be displayed. Open the PDF below.')})
  return ()=>{active=false;render?.cancel()}
 },[doc,page])
 async function print(){
  printBusy(true)
  printFrame.current?.remove()
  const frame=document.createElement('iframe')
  printFrame.current=frame
  frame.title='Print document'
  frame.style.cssText='position:fixed;left:-10000px;width:816px;height:1056px;border:0'
  document.body.appendChild(frame)
  try{
   const paper=frame.contentDocument
   const style=paper.createElement('style')
   style.textContent='@page{margin:0;size:letter}body{margin:0}img{display:block;object-fit:contain;width:100%;height:100vh;break-after:page}img:last-child{break-after:auto}'
   paper.head.append(style)
   for(let n=1;n<=doc.numPages;n++){
    const sheet=await doc.getPage(n)
    if(!frame.isConnected)return
    const viewport=sheet.getViewport({scale:2})
    const surface=document.createElement('canvas')
    surface.width=viewport.width;surface.height=viewport.height
    await sheet.render({canvas:surface,viewport}).promise
    const image=paper.createElement('img')
    image.src=surface.toDataURL('image/png')
    paper.body.append(image)
    await image.decode()
    surface.width=0
   }
   frame.contentWindow.onafterprint=()=>frame.remove()
   frame.contentWindow.print()
  }catch{frame.remove();warn('Print preview unavailable. Open the PDF and print from your browser.')}
  finally{printBusy(false)}
 }
 const sheet=<section className="document-proof" ref={preview} aria-label="Document preview">
  {error&&<p role="alert">{error}</p>}
  {doc?.numPages>1&&<div className="proof-actions">
   <button type="button" className="secondary" disabled={page<=1} onClick={()=>go(page-1)}>Previous</button>
   <span aria-live="polite">{page} of {doc.numPages}</span>
   <button type="button" className="secondary" disabled={page>=doc.numPages} onClick={()=>go(page+1)}>Next</button>
  </div>}
  {!ready&&!error&&<p role="status">Rendering PDF…</p>}
  <div className="proof-sheet" tabIndex={zoomed?0:undefined}>
   <canvas hidden={!ready} ref={canvas} style={zoomed?{width:'max(150%, 760px)'}:undefined} aria-label={'Document page '+page}/>
  </div>
 </section>
 const actions=<div className="proof-actions" role="group" aria-label={primaryAction?"Invoice actions":"PDF actions"}>
   {primaryAction}
   <button type="button" disabled={!doc||printing} onClick={print}>{printing?'Preparing print…':primaryAction?'Print':'Print PDF'}</button>
   <button type="button" className="secondary" disabled={!ready} aria-pressed={zoomed} onClick={()=>zoom(!zoomed)}>{zoomed?'Fit width':'Zoom in'}</button>
   <a href={url} target="_blank" rel="noreferrer">Open PDF</a>
   <a href={url} download={filename||'rental-'+rentalId+'.pdf'}>{primaryAction?'Download PDF':'Download'}</a>
  </div>
 return <>
  {tools?createPortal(actions,tools):actions}
  {host?createPortal(sheet,host):sheet}
 </>
}

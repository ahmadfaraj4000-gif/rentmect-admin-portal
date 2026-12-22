import {isVideo} from '../inspectionMedia.js'
import React from 'react'
import {createRoot} from 'react-dom/client'
import {flushSync} from 'react-dom'
import {Diagram} from '../VehicleDiagram.jsx'
import {agreementLogo} from '../lib/agreementLogo.js'
import {ref} from './affidavit.js'
import {makeDocument} from './packetPdf.js'

const green='#185C40',muted='#496459'
const date=value=>value?new Date(value).toLocaleString('en-US',{timeZone:'America/New_York',dateStyle:'medium',timeStyle:'short'})+' ET':''
async function read(request){
 const {data,error}=await request
 if(error)throw error
 return data
}

async function staffPhotos(client,id,stage,signal){
 const folder=id+'/'+stage,items=[]
 for(let offset=0;;offset+=100){
  signal.throwIfAborted()
  const rows=await read(client.storage.from('rental-inspections').list(folder,{offset,limit:100,sortBy:{column:'name',order:'asc'}},{signal}))
  for(const item of rows)items.push({
   bucket:'rental-inspections',path:folder+'/'+item.name,created:item.created_at,
   label:item.name.split('-')[0]+' · '+date(item.created_at)
  })
  if(rows.length<100)break
 }
 return items.sort((a,b)=>String(a.created).localeCompare(String(b.created)))
}

async function decodeHeif(file,signal){
 const buffer=await file.arrayBuffer()
 signal.throwIfAborted()
 const worker=new Worker(new URL('./heif.worker.js',import.meta.url),{type:'module'})
 let finish,timer
 try{
  return await new Promise(resolve=>{
   finish=()=>resolve(null)
   signal.addEventListener('abort',finish,{once:true})
   timer=setTimeout(finish,30000)
   worker.onerror=finish
   worker.onmessage=e=>resolve(e.data)
   worker.postMessage(buffer,[buffer])
  })
 }finally{
  clearTimeout(timer)
  signal.removeEventListener('abort',finish)
  worker.terminate()
 }
}

async function picture(client,item,signal){
 signal.throwIfAborted()
 const file=await read(client.storage.from(item.bucket).download(item.path))
 signal.throwIfAborted()
 let image
 try{
  image=await createImageBitmap(file,{imageOrientation:'from-image'})
 }catch{
  if(/\.hei[cf]$/i.test(item.path))image=await decodeHeif(file,signal)
  if(!image)throw Error('Could not read the photo from '+item.label+'. Verify the original in Vehicle inspection before printing.')

 }
 try{
  const scale=Math.min(1,1280/Math.max(image.width,image.height))
  const canvas=document.createElement('canvas')
  canvas.width=Math.max(1,Math.round(image.width*scale))
  canvas.height=Math.max(1,Math.round(image.height*scale))
  const context=canvas.getContext('2d')
  context.fillStyle='white'
  context.fillRect(0,0,canvas.width,canvas.height)
  context.drawImage(image,0,0,canvas.width,canvas.height)
  const data=canvas.toDataURL('image/jpeg',.86)
  canvas.width=canvas.height=0
  return data
 }finally{image.close()}
}

function drawing(side,marks){
 const node=document.createElement('div'),root=createRoot(node)
 try{
  flushSync(()=>root.render(<Diagram side={side} marks={marks.map((mark,i)=>({...mark,id:String(i+1)}))}/>))
  const svg=node.firstElementChild
  svg.setAttribute('width','640')
  svg.setAttribute('height','308')
  return new XMLSerializer().serializeToString(svg)
 }finally{root.unmount()}
}

const label=text=>({text,bold:true,color:green,fontSize:10})
const heading=text=>({table:{widths:['*'],body:[[{text,color:green,bold:true,fontSize:12,fillColor:'#E6F2EB',margin:[7,4,7,4]}]]},layout:'noBorders',margin:[0,6,0,8]})
const rule=()=>({canvas:[{type:'line',x1:0,x2:536,y1:0,y2:0,lineColor:green,lineWidth:1.4}]})

export async function inspectionReport(client,rental,signal=new AbortController().signal,progress=()=>{}){
 const rid=rental.id,vehicle=rental.vehicle_id||rental.vehicles?.id,car=rental.vehicles||{}
 if(!vehicle)throw Error('This rental has no assigned vehicle.')
 const [marks,record,before,after]=await Promise.all([
  read(client.rpc('staff_vehicle_inspection',{rid,vehicle})),
  read(client.rpc('read_pickup_report',{p_rental:rid})),
  staffPhotos(client,rid,'pickup',signal),staffPhotos(client,rid,'return',signal)
 ])
 signal.throwIfAborted()
 const customer=record?.report
 const customerPhotos=Object.entries(customer?.photos||{}).map(([label,path])=>{
  if(!path.startsWith(rid+'/'+record.assignment+'/'))throw Error('Customer photo assignment mismatch.')
  return {label,path,bucket:'customer-pickup'}
 })
 const staff=stage=>marks.filter(m=>m.stage===stage)
 const sections=[
  {title:'Before  /  Pickup inspection',marks:staff('pickup'),photos:before,mileage:rental.starting_mileage},
  ...(customer?[{title:'Before  /  Customer pickup report',marks:customer.marks,photos:customerPhotos,mileage:customer.mileage,customer}]:[]),
  {title:'After  /  Return inspection',marks:staff('return'),photos:after,mileage:rental.ending_mileage}
 ]
 for(const section of sections){
  section.videos=section.photos.filter(item=>isVideo(item.path))
  section.photos=section.photos.filter(item=>!isVideo(item.path))
 }
 const reference=ref(rental),count=sections.reduce((n,s)=>n+s.photos.length,0)
 const renter=rental.customer_name_snapshot||rental.agreement_signature_name||rental.profiles?.full_name||'Renter not recorded'
 const vehicleLabel=[car.name||rental.vehicle_name_snapshot,car.plate_number,car.vin].filter(Boolean).join('   /   ')
 const term=[rental.pickup_date,rental.pickup_time,'to',rental.return_date,rental.return_time,'ET'].filter(Boolean).join(' ')
 const summary=sections.map(s=>({title:s.title,photos:s.photos.length,videos:s.videos.length,marks:s.marks.length}))
 const content=[]
 const generated=date(Date.now())
 let loaded=0
 for(const section of sections){
  const {title,marks,photos,mileage,customer}=section
  signal.throwIfAborted()
  content.push({...heading(title),...(content.length?{pageBreak:'before'}:{})},
   {text:[marks.length+(marks.length===1?' mark':' marks'),photos.length+(photos.length===1?' photo':' photos'),mileage!=null&&mileage!==''?Number(mileage).toLocaleString('en-US')+' mi':'',customer?.fuel?'Fuel '+customer.fuel:''].filter(Boolean).join('   •   '),color:muted,margin:[0,0,0,6]})
  if(customer){
   content.push({text:customer.signature?'Signed by '+customer.signature.name+'   /   '+date(record.signedAt||customer.signature.at):'Unsigned customer draft',bold:true})
   if(customer.clear)content.push({text:'Customer reported no visible damage.'})
  }else if(!marks.length)content.push({text:'No staff damage marks recorded for this stage.'})
  if(!customer&&section===sections[0]&&!record?.report)content.push({text:'No customer pickup report on file.'})
  const diagramWidth=Math.max(300,Math.min(444,476-42*marks.length))
  for(const side of ['Exterior','Interior']){
   const drawingBlock=[label(side),{svg:drawing(side,marks),width:diagramWidth,alignment:'center'}]
   let firstNote=true
   content.push({unbreakable:true,stack:drawingBlock,margin:[0,8,0,0]})
   marks.forEach((mark,i)=>{
    if(mark.side!==side)return
    const author=customer?'Customer':[mark.staff,date(mark.created_at)].filter(Boolean).join(' · ')
    const note={unbreakable:mark.note.length<800&&!mark.note.includes('\n'),stack:[
     {text:(i+1)+'. '+mark.area+'   /   '+mark.severity,bold:true,color:green},
     {text:mark.note,margin:[0,3,0,3]},
     {text:author,fontSize:9,color:muted}
    ],margin:[0,5,0,5]}
    if(firstNote&&note.unbreakable&&mark.note.length<400)drawingBlock.push(note)
    else content.push({...note,stack:[{text:title+'  /  '+side,color:muted,fontSize:8},...note.stack]})
    firstNote=false
   })
  }
  if(section.videos.length){
   content.push({text:'Videos available in Vehicle inspection',bold:true,margin:[0,10,0,4]})
   for(const video of section.videos)content.push({text:video.label,color:muted})
  }
  for(let batch=0;batch<photos.length;batch+=4){
   const page=photos.slice(batch,batch+4)
   content.push({...heading(title+'  /  Photos '+(batch+1)+'–'+(batch+page.length)+' of '+photos.length),pageBreak:'before'})
   for(let j=0;j<page.length;j+=2){
    const columns=[]
    for(const item of page.slice(j,j+2)){
     progress('Loading photo '+(++loaded)+' of '+count)
     const image=await picture(client,item,signal)
     columns.push({width:260,stack:[
      {image,fit:[260,235],alignment:'center'},
      {text:(batch+columns.length+j+1)+'. '+item.label,margin:[0,6,0,0],fontSize:9,bold:true,color:green}
     ]})
    }
    content.push({columns,columnGap:16,margin:[0,8,0,14],unbreakable:true})
   }
  }
 }
 signal.throwIfAborted()
 progress('Preparing the report…')
 const bytes=await makeDocument({
  info:{title:'Vehicle Inspection Report',author:'Rent Me CT'},pageSize:'LETTER',pageMargins:[38,120,38,48],
  defaultStyle:{fontSize:10,color:'#18362a',lineHeight:1.12},
  header:()=>({margin:[38,22,38,0],stack:[
   {columns:[{image:agreementLogo,fit:[108,38],width:125},{stack:[
    {text:'Vehicle Inspection Report',fontSize:20,bold:true,color:green},
    {text:'Reservation #'+reference+'   /   '+term,color:muted,fontSize:9}
   ],alignment:'right'}],margin:[0,0,0,8]},rule(),
   {text:renter,bold:true,fontSize:11,margin:[0,6,0,2]},{text:vehicleLabel,color:muted,fontSize:9}
  ]}),
  footer:(page,total)=>({margin:[38,9,38,0],stack:[rule(),{columns:[{text:'Rent Me CT   /   Prepared '+generated},{text:'Page '+page+' of '+total,alignment:'right'}],margin:[0,7,0,0],fontSize:8,color:muted}]}),
  content
 })
 return {bytes,summary}
}

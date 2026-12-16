import {PDFDocument} from 'pdf-lib'
import pdfMake from 'pdfmake/build/pdfmake.js'
import fonts from 'pdfmake/build/vfs_fonts.js'
pdfMake.addVirtualFileSystem(fonts)

export async function textDocument(title,body,signature){
 const content=[{text:'RENT ME CT',color:'#13543a',bold:true},{text:title,bold:true,fontSize:18,margin:[0,8,0,16]},
  {text:body,lineHeight:1.25}]
 if(signature)content.push({text:'Renter signature',bold:true,margin:[0,15,0,6]},{image:signature,fit:[235,80]})
 return pdfMake.createPdf({pageSize:'LETTER',defaultStyle:{fontSize:10},content}).getBuffer()
}
export async function combine(parts){
 const out=await PDFDocument.create()
 for(const bytes of parts){
  const src=await PDFDocument.load(bytes)
  for(const page of await out.copyPages(src,src.getPageIndices()))out.addPage(page)
 }
 if(!out.getPageCount())throw Error('Select at least one document.')
 return new Blob([await out.save()],{type:'application/pdf'})
}
export async function scan(blob){
 if(blob.type==='application/pdf')return blob.arrayBuffer()
 const img=await createImageBitmap(blob)
 const canvas=document.createElement('canvas')
 canvas.width=img.width;canvas.height=img.height;canvas.getContext('2d').drawImage(img,0,0)
 return pdfMake.createPdf({pageSize:'LETTER',content:[{image:canvas.toDataURL(),fit:[530,710]}]}).getBuffer()
}

export async function affidavitPdf(reference,fields,name,signedAt){
 const {affidavitDefinition}=await import('./affidavit.js')
 for(const compact of [false,true]){
  const bytes=await pdfMake.createPdf(affidavitDefinition(reference,fields,name,signedAt,compact)).getBuffer()
  if((await PDFDocument.load(bytes)).getPageCount()<=2)return bytes
 }
 throw Error('This affidavit exceeds two pages. Shorten the facts or use a separate supporting document.')
}

export function makeDocument(definition){
 return pdfMake.createPdf(definition).getBuffer()
}

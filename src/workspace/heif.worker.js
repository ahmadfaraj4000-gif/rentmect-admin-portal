import lib from 'libheif-js'

// Decode one file in isolation. The caller terminates this worker after each image.
self.onmessage=async({data})=>{
 try{
  const image=new lib.HeifDecoder().decode(new Uint8Array(data))[0]
  const width=image.get_width(),height=image.get_height()
  if(!width||!height||width*height>50000000)throw Error('Image dimensions unsupported')
  const pixels=await new Promise(resolve=>image.display(new ImageData(width,height),resolve))
  if(!pixels)throw Error('HEIF image unavailable')
  const bitmap=await createImageBitmap(pixels)
  self.postMessage(bitmap,[bitmap])
 }catch{self.postMessage(null)}
}

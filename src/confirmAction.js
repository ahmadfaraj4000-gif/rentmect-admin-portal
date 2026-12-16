export function confirmAction(message, action='Discard', cancel='Keep editing') {
  return new Promise(resolve=>{
    const dialog=document.createElement('dialog')
    dialog.className='rm-decision'
    dialog.setAttribute('aria-label',message)
    const title=document.createElement('h3')
    title.textContent=message
    dialog.append(title)
    for(const [value,label] of [['cancel',cancel],['accept',action]]){
      const button=document.createElement('button')
      button.type='button'
      button.textContent=label
      button.onclick=()=>dialog.close(value)
      dialog.append(button)
    }
    dialog.onkeydown=e=>e.stopPropagation()
    dialog.onclose=()=>{dialog.remove();resolve(dialog.returnValue==='accept')}
    document.body.append(dialog)
    dialog.showModal()
  })
}

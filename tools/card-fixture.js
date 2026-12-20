window.Stripe=()=>({
  elements:()=>({create(type,options){
    if(type!=='card'||!options.disableLink)throw Error('Only cards allowed.');
    const handlers={},select=document.createElement('select');
    select.setAttribute('aria-label','Simulated card');
    select.style.width='100%';
    for(const [value,label] of [['success','Test Visa •••• 4242 · Approve'],['decline','Test Visa •••• 0002 · Decline'],['processing','Test Visa •••• 3220 · Processing']]){
      select.add(new Option(label,value));
    }
    return {
      on:(event,fn)=>handlers[event]=fn,
      mount(host){host.append(select);handlers.ready();handlers.change({complete:true});},
      destroy(){select.remove();},focus(){select.focus();},select
    };
  }}),
  async confirmCardPayment(secret,{payment_method:{card}}){
    window.outcome=card.select.value;
    return window.outcome==='decline'?{error:{message:'Test card declined.'}}:{};
  }
});

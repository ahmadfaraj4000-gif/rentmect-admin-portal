import React, {useEffect, useRef, useState} from 'react';
import {LockKeyhole} from 'lucide-react';
import './admin-card.css';

let sdk;
function loadStripe() {
  if (!sdk) sdk = new Promise((resolve,reject) => {
    const script = document.createElement('script');
    script.src = 'https://js.stripe.com/clover/stripe.js';
    const fail = () => { script.remove(); reject(Error('Card fields could not load. Go back and retry.')); };
    const timer = setTimeout(fail,20000);
    script.onload = () => { clearTimeout(timer); window.Stripe ? resolve(window.Stripe) : fail(); };
    script.onerror = () => { clearTimeout(timer); fail(); };
    document.head.append(script);
  }).catch(error => { sdk = null; throw error; });
  return sdk;
}

async function invoke(client,body) {
  const {data,error} = await client.functions.invoke('stripe-web-hook',{body});
  if (error || data?.error) {
    let message = data?.error || error?.message;
    try { message = (await error.context.clone().json()).error || message; } catch {}
    throw Error(message || 'Could not reach Stripe.');
  }
  return data;
}

export function AdminCardPayment({client,rental,request,onBack,onBusyChange,onSubmitted,onResolve,onFinish,recover}) {
  const host = useRef(null), fields = useRef(null), locked = useRef(false);
  const [ready,setReady] = useState(false), [complete,setComplete] = useState(false);
  const [error,setError] = useState(''), [busy,setBusy] = useState(false);
  const [pending,setPending] = useState(recover?.id);
  const total = (request.amountCents / 100).toLocaleString('en-US',{style:'currency',currency:'USD'});
  const submitted = useRef(null);
  useEffect(()=>{
    function abandon(){
      const id=submitted.current;
      if(id) void invoke(client,{action:'admin_card_resolve',rentalId:rental.id,idempotencyKey:id}).catch(()=>{});
    }
    window.addEventListener('pagehide',abandon);
    return ()=>{window.removeEventListener('pagehide',abandon);abandon();};
  },[client,rental.id]);
  const key = 'admin-card-attempt:' + rental.id;
  function lock(value) { locked.current=value; setBusy(value); onBusyChange(value); }

  useEffect(() => {
    if (pending) return;
    let active=true, card;
    const scroll=host.current.closest('.payment-dialog-scroll, .rp-body');
    if (scroll) scroll.scrollTop=0;
    Promise.all([loadStripe(),invoke(client,{action:'admin_card_config'})]).then(([Stripe,config]) => {
      if (!active) return;
      const stripe=Stripe(config.publishableKey);
      card=stripe.elements().create('card',{disableLink:true,style:{base:{fontSize:'16px',color:'#182a23',fontFamily:'system-ui, sans-serif'}}});
      fields.current={stripe,card};
      card.on('ready',()=>{setReady(true);card.focus();});
      card.on('escape',()=>{if(!locked.current)onBack();});
      card.on('change',e=>{setComplete(e.complete);setError(e.error?.message || '');});
      card.on('loaderror',()=>setError('Unable to load card details. Go back and retry.'));
      card.mount(host.current);
    }).catch(e=>{if(active)setError(e.message);});
    return ()=>{active=false;fields.current=null;card?.destroy();};
  },[client,pending]);

  async function resolve(id,message) {
    setPending(id);
    try {
      const result=await onResolve(id);
      if (!['posted','cancelled','refunded'].includes(result.status)) {
        setError('Stripe is still processing. Check this payment before collecting again.');
        return;
      }
      submitted.current=null;
      try { if(sessionStorage.getItem(key)===id)sessionStorage.removeItem(key); } catch {}
      await onFinish(result,message);
    } catch {
      setError('Payment status is unknown. Check this payment before collecting again.');
    } finally { lock(false); }
  }
  function check() {
    if (locked.current) return;
    lock(true);
    void resolve(pending);
  }
  useEffect(()=>{
    if (!recover) return;
    // A reload in this tab abandons this attempt. Do not interrupt another
    // device's active bank authentication when opening the rental.
    let own=false;
    try { own=sessionStorage.getItem(key)===recover.id; } catch {}
    if (own || Date.now()-Date.parse(recover.created_at)>300000) check();
  },[recover?.id]);

  async function pay() {
    if (locked.current || !complete || !fields.current) return;
    lock(true); setError('');
    const id=crypto.randomUUID();
    submitted.current=id;
    onSubmitted();
    try { sessionStorage.setItem(key,id); } catch {}
    let message;
    try {
      const result=await invoke(client,{action:'admin_card_start',rentalId:rental.id,idempotencyKey:id,externalPayment:request});
      if (result.status==='ready' && result.clientSecret && result.amountCents===request.amountCents && fields.current) {
        const {stripe,card}=fields.current;
        const confirmation=await stripe.confirmCardPayment(result.clientSecret,{payment_method:{card}});
        message=confirmation.error?.message;
      }
    } catch (e) { message=e.message; }
    await resolve(id,message);
  }
  return <section className="admin-card" aria-label="Card checkout">
    <div className="admin-card-heading"><LockKeyhole size={18}/>Secure card payment</div>
    <strong>{total}</strong>
    {request.creditAmountCents>0 && <p>Includes {(request.creditAmountCents/100).toLocaleString('en-US',{style:'currency',currency:'USD'})} in customer credit.</p>}
    {!pending && <>
      <div className="admin-card-fields" ref={host}/>
      {!ready && !error && <p role="status">Loading secure card fields…</p>}
      <small>By clicking Pay, you confirm the cardholder agreed to save this card with Stripe for authorized charges on this rental.</small>
    </>}
    {error && <p role="alert" className="form-error">{error}</p>}
    {pending && !busy && !error && <p>A payment was started. Checking will cancel it if still unpaid.</p>}
    <button type="button" className="admin-card-pay" disabled={busy || (!pending && !complete)} onClick={pending?check:pay}>
      {busy?'Checking payment…':pending?'Check payment status':'Pay '+total}
    </button>
    {!pending && <button type="button" disabled={busy} onClick={onBack}>Back to payment options</button>}
  </section>;
}

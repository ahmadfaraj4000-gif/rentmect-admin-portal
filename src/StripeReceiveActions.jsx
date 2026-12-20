import { AdminCardPayment } from './AdminCardPayment.jsx';
import { buildPaymentAllocation,depositFirstAllocation } from './lib/paymentAllocation.js';
import { isStripeCheckout } from './lib/stripeCheckout.js';
import { MoneyInput } from './MoneyInput.jsx';
import React, {useRef,useState} from 'react';
const amountText=n=>Number(n||0).toFixed(2);
const money=n=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n);
export function StripeReceiveActions({visible,onCardSubmitted,onClose,client,rental,canCollectRent,recover,onBusyChange,onResolve,onResolved,targets=[],onCreate,onEmail,onOpen,onSavedCard,protectedDeposit=0,disabled=false}) {
 const [card,setCard]=useState(null),[received,setReceived]=useState(null);
 React.useEffect(()=>{if(!visible)setCard(null);},[visible]);
 const [selected,setSelected]=useState(targets[0]?.id||'');
 const [amount,setAmount]=useState(amountText(targets[0]?.amount)),[paid,setPaid]=useState(false);
 const [url,setUrl]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[copied,setCopied]=useState(false);
 const lock=useRef(false);
 const target=targets.find(t=>t.id===selected);
 async function act(kind){
  if(disabled||lock.current||!target)return;
  const value=Number(amount);
  if(!Number.isFinite(value)||value<0.5||Math.round(value*100)>Math.round(target.amount*100)||!/^\d+(\.\d{1,2})?$/.test(amount)){setError('Enter an amount from $0.50 to the selected balance, with no more than two decimal places.');return;}
  if(kind!=='embedded'&&target.id==='rental'&&value<target.amount&&target.amount-value<protectedDeposit-0.005){setError(`Leave the ${money(protectedDeposit)} refundable deposit for the final Stripe payment, or collect the full balance.`);return;}
  lock.current=true;setBusy(true);setError('');setCopied(false);
  try{
   if(kind==='embedded'){
    const {data,error}=await client.rpc('admin_flexible_payment_state',{p_rental_id:rental.id});
    if(error || !data?.dueParts || data.receipts?.some(r=>r.status==='pending'))throw Error('Refresh this reservation and check unfinished payments.');
    const {rentalDueCents,depositDueCents}=data.dueParts;
    const rent=target.id==='rental';
    const split=rent?depositFirstAllocation({amount,rentalDueCents,depositDueCents}):{allocations:{[target.id]:amount}};
    const request=buildPaymentAllocation({charges:rent?[]:[target.charge],rentalDueCents,depositDueCents,
      form:{...split,amount,confirmed:true,funding:'stripe',paymentMethod:'card',receivedDate:new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York'}).format(new Date())}});
    if(request.creditAmountCents)throw Error('The balance changed. Refresh this reservation.');
    if(visible)setCard(request);
    return;
   }
   if(kind==='saved'){if(target.id!=='rental' && (Math.round(value*100)!==Math.round(target.amount*100)||!target.charge))throw Error('Select the full charge balance for the existing saved-card flow.');const success=await onSavedCard({...target,amount:value});if(success)setPaid(true);return;}
   if(kind==='open'){await onOpen({...target,amount:value});return;}
   const link=url||await onCreate({...target,amount:value});
   if(!isStripeCheckout(link))throw Error('Stripe did not return a payment link. Please try again.');
   setUrl(link);
   if(kind==='copy'){try{await navigator.clipboard.writeText(link);setCopied(true);}catch{setError('Copy was blocked. Select the Stripe link below and copy it.');}}
   if(kind==='email')onEmail?.({...target,amount:value},link,'email');
  }catch(e){setError(e.message||'The Stripe payment link could not be created.');}
  finally{lock.current=false;setBusy(false);}
 }
 if(received)return <><p role="status">{money(received.amountCents/100)} received through Stripe.</p><button type="button" onClick={onClose}>Done</button></>;
 if(recover || (visible && card))return <AdminCardPayment client={client} rental={rental} request={recover?.request||card}
   recover={recover} onBack={()=>setCard(null)} onBusyChange={onBusyChange} onSubmitted={()=>onCardSubmitted(true)} onResolve={onResolve}
   onFinish={(result,message)=>{
     onResolved(result.status==='posted');setCard(null);
     if(result.status==='posted')setReceived(result);
     else setError(message||'Card payment closed. No new payment was taken.');
   }}/>;
 return <section className="rp-stripe"  aria-label="Stripe payments">
  <h3>Stripe</h3><p>Enter a card here or create a checkout link for the customer. Payment is recorded after Stripe confirms it.</p>
  {targets.length>0?<label className="rp-field"><span>Stripe payment for</span><select aria-label="Stripe payment for" value={selected} disabled={disabled||busy} onChange={e=>{setSelected(e.target.value);setAmount(amountText(targets.find(t=>t.id===e.target.value)?.amount));setPaid(false);setUrl('');setError('');setCopied(false);}}>{targets.map(t=><option key={t.id} value={t.id}>{t.label} · {money(t.amount)}</option>)}</select></label>:<p>No unpaid rental balance or additional charges are available for Stripe checkout.</p>}
  {target&&<label className="rp-field"><span>Payment amount</span><MoneyInput aria-label="Stripe payment amount" type="text" inputMode="decimal" value={amount} disabled={disabled||busy||paid||target.id!=='rental'} onChange={e=>{setAmount(e.target.value);setUrl('');setError('');setCopied(false);}}/></label>}
  {paid&&<p role="status">Stripe confirmed the saved-card payment.</p>}
  <div className="stripe-action-row">
   {!url&&canCollectRent&&<button type="button" className="stripe-primary" disabled={disabled||busy||paid||!target} onClick={()=>act('embedded')}>Create Stripe Payment</button>}
   {!url&&<button  type="button" disabled={disabled||busy||paid||!target} onClick={()=>act('create')}>{busy?'Preparing Stripe…':'Create Stripe link'}</button>}
   {!url&&onSavedCard&&<button type="button" disabled={disabled||busy||paid||!target||(target.id!=='rental'&&(!target.charge||Math.round(Number(amount)*100)!==Math.round(target.amount*100)))} onClick={()=>act('saved')}>Charge saved card{target?` · ${money(Number(amount)||0)}`:''}</button>}
   {url&&<a className="stripe-primary" href={url} target="_blank" rel="noreferrer">Open Stripe link</a>}
   {url&&<button type="button" disabled={disabled||busy||paid||!target} onClick={()=>act('copy')}>{copied?'Copied':'Copy link'}</button>}
   {url&&<button type="button" disabled={disabled||busy||paid||!target||!onEmail} onClick={()=>act('email')}>Email link</button>}
  </div>
  {url&&<label className="rp-field"><span>Stripe checkout link</span><input aria-label="Stripe checkout link" readOnly value={url} onFocus={e=>e.target.select()}/></label>}
  {error&&<p role="alert">{error}</p>}
 </section>;
}

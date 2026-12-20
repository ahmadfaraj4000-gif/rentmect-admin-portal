import { AdminCardPayment } from './AdminCardPayment.jsx';
import { isStripeCheckout } from './lib/stripeCheckout.js';
import { MoneyInput } from './MoneyInput.jsx';
import React, { useEffect, useRef, useState } from 'react';
import { buildPaymentAllocation, chargeRemainingCents, depositFirstAllocation } from './lib/paymentAllocation.js';
const money = n => new Intl.NumberFormat('en-US', {style:'currency',currency:'USD'}).format(n / 100);
const today = () => new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export function StripeAllocatedPayment({visible=true,onCardSubmitted,onClose,client,rental,charges,due,depositDue,state,onEmail,onRefresh,onCollect,onBusyChange,canCollectRent=true}) {
 const [card,setCard]=useState(null);
 useEffect(()=>{if(!visible)setCard(null);},[visible]);
 const pending = state?.receipts?.find(r=>r.status==='pending');
 const stripePending = pending?.funding_kind==='stripe' ? pending : null;
 const [form,setForm]=useState(()=>({amount:((due+(depositDue||0)+charges.reduce((s,c)=>s+chargeRemainingCents(c),0))/100).toFixed(2),rentalAmount:(due/100).toFixed(2),depositAmount:((depositDue||0)/100).toFixed(2),allocations:Object.fromEntries(charges.map(c=>[c.id,(chargeRemainingCents(c)/100).toFixed(2)]))}));
 const [attempt,setAttempt]=useState(null),[review,setReview]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[done,setDone]=useState(null);
 useEffect(()=>{if(depositDue!==undefined&&!pending)setForm(f=>({...f,rentalAmount:(due/100).toFixed(2),depositAmount:(depositDue/100).toFixed(2),amount:((due+depositDue+charges.reduce((s,c)=>s+chargeRemainingCents(c),0))/100).toFixed(2)}));},[depositDue!==undefined]);
 const [cancelReview,setCancelReview]=useState(false);
 const lock=useRef(false);
 const active=attempt || (stripePending && {id:stripePending.id,request:stripePending.request,url:isStripeCheckout(stripePending.result?.url) ? stripePending.result.url : null});
 const request=active?.request;
 const amount=request?.amountCents ?? Math.round(Number(form.amount||0)*100);
 const rent=request?.rentalAmountCents ?? Math.round(Number(form.rentalAmount||0)*100);
 const allocations=request ? Object.fromEntries(request.charges.map(c=>[c.id,(c.amountCents/100).toFixed(2)])) : form.allocations;
 const deposit=request?.depositAmountCents ?? Math.round(Number(form.depositAmount||0)*100);
 const extras=Object.values(allocations).reduce((s,v)=>s+Math.round(Number(v||0)*100),0),credit=amount-rent-deposit-extras;
 const [missing,setMissing]=useState([]);
 const bookingPayment=rent>0 || deposit>0;
 useEffect(()=>{
  let active=true;
  if(!bookingPayment || !client?.rpc || !rental.id) return;
  Promise.resolve(client.rpc('booking_payment_checklist',{p_rental_id:rental.id}))
   .then(({data})=>{if(active && Array.isArray(data))setMissing(data);})
   .catch(()=>{ /* The collection endpoint independently checks eligibility. */ });
  return ()=>{active=false;};
 },[rental.id,bookingPayment,rental.agreement_signed,rental.payment_status,client]);
 const needsSteps=bookingPayment && missing.length>0;
 const blocked=pending && !stripePending;
 function change(key,value){setForm(f=>({...f,[key]:value,...(key==='amount'&&!active ? depositFirstAllocation({amount:value,depositDueCents:depositDue,rentalDueCents:due,charges}) : {})}));setReview(null);setError('');}
 function allocate(id,value){const next={...allocations};if(value===null)delete next[id];else next[id]=value;change('allocations',next);}
 function prepare(mode){
  setError('');setNotice('');
  try{
   const value=request || buildPaymentAllocation({charges,rentalDueCents:due,depositDueCents:depositDue,form:{...form,funding:'stripe',paymentMethod:'card',receivedDate:today(),confirmed:true}});
   if(value.amountCents<50)throw new Error('Enter at least $0.50 for Stripe.');
   if(value.creditAmountCents>0&&!canCollectRent)throw new Error('Payment collection permission is required to retain customer credit.');
   if(mode==='embedded'){setCard(value);return;}
   setReview({mode,request:value});
  }catch(e){setError(e.message);}
 }
 async function perform(mode,value=review?.request){
  if(lock.current)return;lock.current=true;setBusy(true);onBusyChange?.(true);setError('');setNotice('');
  const id=active?.id||crypto.randomUUID();
  const req=active?.request||value;
  const collectionMode=req?.collectionMode || (mode==='card'?'saved_card':'checkout');
  const saved={id,request:{...req,collectionMode,...(!active && collectionMode==='checkout' && bookingPayment ? {origin:'admin_checkout'} : {})},url:active?.url};setAttempt(saved);
  try{
   const action=mode==='cancel'?'admin_cancel_allocated_stripe':collectionMode==='saved_card'?'admin_charge_allocated_stripe':'admin_create_allocated_stripe';
   const {data,error}=onCollect ? {data:await onCollect(id,saved.request,action)} : await client.functions.invoke('stripe-web-hook',{body:{action,rentalId:rental.id,idempotencyKey:id,externalPayment:saved.request}});
   if(error||data?.error){let message=data?.error||error?.message;try{message=(await error?.context?.clone?.().json())?.error||message;}catch{}throw new Error(message||'Unable to confirm payment. Check this same attempt again.');}
   if(data.status==='requirements' || (data.url && !isStripeCheckout(data.url))){
    setReview(null);
    setError('Direct Stripe checkout is unavailable. Check payment status before trying again.');
    return;
   }
   if(data.status==='posted'){setDone(data);setReview(null);await onRefresh?.();return;}
   if(data.status==='cancelled'){setAttempt(null);setReview(null);setCancelReview(false);setNotice('The unpaid Stripe attempt was cancelled. You can change the amount and allocations.');await onRefresh?.();return;}
   setAttempt({...saved,url:data.url||active?.url});setReview(null);await onRefresh?.();
   if(data.url){
    setNotice('');
   }else setNotice(data.message||'Payment is awaiting Stripe confirmation. Check payment status before starting another attempt.');
  }catch(e){setError(e.message);}
  finally{setBusy(false);onBusyChange?.(false);lock.current=false;}
 }
 if(done)return <div className="stripe-allocated-payment"><p role="status">{money(done.amountCents)} received through Stripe. {money(done.creditAmountCents||0)} retained as customer credit.</p><button type="button" onClick={onClose}>Done</button></div>;
 const recover=stripePending?.request?.adminCard ? stripePending : null;
 if((card && visible) || recover) return <AdminCardPayment client={client} rental={rental} request={recover?.request || card}
   recover={recover} onBack={()=>setCard(null)} onBusyChange={onBusyChange} onSubmitted={()=>onCardSubmitted(true)}
   onResolve={async id=>{
     if(onCollect)return onCollect(id,null,'admin_card_resolve');
     const {data,error}=await client.functions.invoke('stripe-web-hook',{body:{action:'admin_card_resolve',rentalId:rental.id,idempotencyKey:id}});
     if(error)throw error;
     return data;
   }}
   onFinish={async(result,message)=>{
     await onRefresh?.();
     onCardSubmitted(result.status==='posted');
     if(result.status==='posted')setDone(result);
     else setError(message || 'Card payment closed. No new payment was taken.');
     setCard(null);
   }}/>;
 return <div className="stripe-allocated-payment">
  <p>Enter the amount to collect through Stripe. Money goes to the security deposit first, then rental, then additional charges. Changing the amount updates these selections. Any excess becomes customer credit for this rental.</p>
  {request?.origin==='customer_booking' && <p role="status">The client has an open checkout. Check its status before cancelling or starting another payment.</p>}
  {needsSteps && <p role="status"><strong>Booking requirements</strong> · Still needed — {missing.join(', ')}. Stripe Checkout collects payment only. The renter must still complete these steps.</p>}
  {blocked&&<p role="alert">An external payment is unfinished. Resume or cancel it in External payments first.</p>}
  <fieldset className="flexible-payment-fields" disabled={busy||!!active||!!blocked||!state}>
   <label>Stripe payment amount<MoneyInput type="number" step="0.01" min="0.50" inputMode="decimal" value={request?(amount/100).toFixed(2):form.amount} onChange={e=>change('amount',e.target.value)}/></label>
   <div className="allocation-table"><div className="allocation-table-heading"><span>Apply to</span><span>Outstanding</span><span>Amount to apply</span></div>
    {canCollectRent&&depositDue!==undefined&&<div className="allocation-row"><label><input type="checkbox" disabled={!depositDue} checked={deposit>0} onChange={e=>change('depositAmount',e.target.checked?(depositDue/100).toFixed(2):'0')}/>Security deposit</label><span>{money(depositDue)}</span><MoneyInput aria-label="Stripe amount toward security deposit" disabled={!depositDue} min="0" max={depositDue/100} value={request?(deposit/100).toFixed(2):form.depositAmount} onChange={e=>change('depositAmount',e.target.value)}/></div>}
    {canCollectRent&&<div className="allocation-row"><label><input type="checkbox" checked={rent>0} onChange={e=>change('rentalAmount',e.target.checked?(due/100).toFixed(2):'0')}/>Rental balance</label><span>{money(due)}</span><MoneyInput aria-label="Stripe amount toward rental" type="number" min="0" max={due/100} step="0.01" value={request?(rent/100).toFixed(2):form.rentalAmount} onChange={e=>change('rentalAmount',e.target.value)}/></div>}
    {charges.map(c=><div className="allocation-row" key={c.id}><label><input type="checkbox" checked={Object.hasOwn(allocations,c.id)} onChange={e=>allocate(c.id,e.target.checked?(chargeRemainingCents(c)/100).toFixed(2):null)}/>{c.name}</label><span>{money(chargeRemainingCents(c))}</span><MoneyInput aria-label={`Stripe amount toward ${c.name}`} type="number" min="0.01" max={chargeRemainingCents(c)/100} step="0.01" disabled={!Object.hasOwn(allocations,c.id)} value={allocations[c.id]??''} onChange={e=>allocate(c.id,e.target.value)}/></div>)}
   </div>
  </fieldset>
  <dl className="allocation-review"><dt>Stripe amount</dt><dd>{money(amount||0)}</dd><dt>Selected for security deposit</dt><dd>{money(deposit||0)}</dd><dt>Selected for rental</dt><dd>{money(rent||0)}</dd><dt>Additional charges / tolls</dt><dd>{money(extras||0)}</dd><dt>{credit<0?'Selected amount exceeds payment by':'Left as customer credit'}</dt><dd>{money(Math.abs(credit)||0)}</dd></dl>
  {review?<div className="receipt-confirmation"><strong>Confirm {review.mode==='card'?'saved-card charge':'Stripe payment link'}</strong><p>Collect {money(review.request.amountCents)}: {money(review.request.depositAmountCents||0)} to security deposit, {money(review.request.rentalAmountCents)} to rental, {money(review.request.charges.reduce((s,c)=>s+c.amountCents,0))} to selected charges, and {money(review.request.creditAmountCents)} as credit. {review.mode==='card'?'Confirming will charge the saved card now.':'Creating a link does not mark the payment as received.'}</p><div className="stripe-action-row">
    <button className="stripe-primary" type="button" disabled={busy} onClick={()=>perform(review.mode)}>{busy?'Checking Stripe…':review.mode==='card'?'Confirm and charge saved card':'Confirm and create Stripe link'}</button>
    <button type="button" disabled={busy} onClick={()=>setReview(null)}>Back to edit</button>
  </div></div>:!active ? <div className="stripe-action-row">
    {canCollectRent&&<button className="stripe-primary" type="button" disabled={busy||!!blocked||!state} onClick={()=>prepare('embedded')}>Create Stripe Payment</button>}
    <button type="button" disabled={busy||!!blocked||!state} onClick={()=>prepare('link')}>{'Create Stripe link'}</button>
    <button type="button" disabled={busy||!!blocked||!state||needsSteps} onClick={()=>prepare('card')}>Charge saved card</button>
  </div> : <>
    <div className="stripe-action-row">
      <strong role="status">{'Awaiting payment'} · {money(amount)}</strong>
      <button type="button" disabled={busy} onClick={()=>perform('status')}>{busy?'Checking Stripe…':'Check payment status'}</button>
    </div>
    {active.url && <div className="stripe-action-row">
      <a className="stripe-primary" href={active.url} target="_blank" rel="noopener noreferrer">{'Open Stripe link'}</a>
      <button type="button" disabled={busy} onClick={async()=>{
        try { await navigator.clipboard.writeText(active.url); setNotice('Stripe payment link copied.'); }
        catch { setError('Copy failed. Open the link and copy its address.'); }
      }}>Copy link</button>
      <button type="button" disabled={busy||!onEmail} onClick={()=>onEmail({id:rental.id,kind:'rental',rental,paymentReceiptId:active.id,amount:amount/100,label:'Allocated rental payment'},active.url,'email')}>Email link</button>
    </div>}
    <div className="stripe-cancel-area">
      {cancelReview ? <>
        <strong>{active.url?'Cancel this unpaid payment link?':'Cancel this unpaid payment attempt?'}</strong>
        <div className="stripe-action-row">
          <button type="button" disabled={busy} onClick={()=>setCancelReview(false)}>{active.url?'Keep link':'Keep payment attempt'}</button>
          <button className="stripe-danger-confirm" type="button" disabled={busy} onClick={()=>perform('cancel')}>Confirm cancellation</button>
        </div>
      </> : <div className="stripe-action-row"><button className="stripe-danger" type="button" disabled={busy} onClick={()=>setCancelReview(true)}>{active.url?'Cancel payment link':'Cancel unpaid payment attempt'}</button></div>}
    </div>
  </>}
  {notice&&<p role="status">{notice}</p>}{error&&<p role="alert" className="form-error">{error}</p>}
 </div>;
}

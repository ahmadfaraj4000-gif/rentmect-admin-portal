import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {FlexibleReceivePayment} from '../src/FlexibleReceivePayment.jsx';
import {ReceivePayment} from '../src/ReceivePayment.jsx';
import {DraftOwnerContext} from '../src/useTaskDraft.js';
import '../src/styles.css';
import '../src/final-overrides.css';
import '../src/payment-receipts.css';
const rental={id:'card-test',profiles:{full_name:'Alex Test · SIMULATION'},vehicles:{name:'Test rental'},agreement_signed:false};
const dueParts={rentalDueCents:12500,depositDueCents:5000};
const receipts=[];
const client={
  rpc:async name=>({data:name==='booking_payment_checklist'?['signed agreement']:{version:2,depositAllocationsEnabled:true,dueParts:{...dueParts},receipts:[...receipts],availableCreditCents:0}}),
  from(){return {select(){return this},eq(){return this},maybeSingle:async()=>({data:receipts.find(r=>r.status==='pending')})}},
  functions:{async invoke(name,{body}){
    if(body.action==='admin_card_config')return {data:{publishableKey:'local'}};
    if(body.action!=='admin_card_start'||receipts.some(r=>r.status==='pending'))throw Error('Attempt blocked');
    window.outcome='decline';
    receipts.push({id:body.idempotencyKey,request:{...body.externalPayment,adminCard:true},status:'pending',funding_kind:'stripe'});
    return {data:{status:'ready',clientSecret:'local',amountCents:body.externalPayment.amountCents}};
  }}
};
function Preview(){
  const [open,setOpen]=useState(false),[history,setHistory]=useState([]);
  const amount=(dueParts.rentalDueCents+dueParts.depositDueCents)/100;
  async function record(rentalId,id,request,action){
    const receipt=receipts.find(r=>r.id===id);
    if(action==='admin_card_resolve'){
      if(!receipt)return {status:'cancelled'};
      if(window.outcome==='processing'){window.outcome='success';return {status:'pending'};}
      if(window.outcome==='decline'){receipt.status='cancelled';return {status:'cancelled'};}
      request=receipt.request;
      receipt.status='posted';
    }else if(action)throw Error('This preview supports new cards and external payments only.');
    if(!request)throw Error('Missing payment.');
    const deposit=request.depositAmountCents??Math.min(request.amountCents,dueParts.depositDueCents);
    dueParts.depositDueCents-=deposit;
    dueParts.rentalDueCents-=request.depositAmountCents===undefined?request.amountCents-deposit:request.rentalAmountCents;
    const result={...request,balanceDue:(dueParts.rentalDueCents+dueParts.depositDueCents)/100,receiptId:id,status:'posted',availableCreditCents:request.creditAmountCents||0};
    if(receipt)receipt.result=result;
    setHistory(old=>[...old,result]);
    return result;
  }
  const Dialog=location.search.includes('legacy')?ReceivePayment:FlexibleReceivePayment;
  return <DraftOwnerContext.Provider value="local-staff"><main style={{margin:'8vh auto',maxWidth:580,padding:30,background:'white',borderRadius:16}}>
    <small>LOCAL TEST · SIMULATED PAYMENTS ONLY</small>
    <h1>Alex Test</h1><p>Unsigned reservation · ${amount.toFixed(2)} due</p>
    <p>Select a test card to approve, decline or simulate processing. Close the dialog after payment to see the remaining balance.</p>
    <button className="approve" disabled={!amount} onClick={()=>setOpen(true)}>Take Payment</button>
    <button onClick={()=>{sessionStorage.clear();localStorage.clear();location.reload();}}>Reset test</button>
    {history.map((r,i)=><p key={i}>{r.funding || 'external'} · ${(r.amountCents/100).toFixed(2)} received</p>)}
    {open&&<Dialog rental={rental} charges={[]} stripeTargets={[{id:'rental',amount,label:'Rental balance'}]} rentalDue={amount} client={client} onClose={()=>setOpen(false)} onRecord={record}/>}
  </main></DraftOwnerContext.Provider>;
}
createRoot(document.getElementById('root')).render(<Preview/>);

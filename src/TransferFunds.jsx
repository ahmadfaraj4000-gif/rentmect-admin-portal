import React,{useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {ChevronDown, Check, ArrowRightLeft, X, ShieldCheck, CreditCard, Banknote, CheckCircle2} from 'lucide-react';
import './transfer-funds.css';

export const money=n=>Number(n).toLocaleString('en-US',{style:'currency',currency:'USD'});
export function Funding({items,refund=false}){
  return items.map(a=><div className="tf-row tf-method" key={a.id}>
    {a.method==='stripe'?<CreditCard size={16}/>:<Banknote size={16}/>}
    <span>{a.method==='stripe'?(refund?'Stripe · Original card':'Stripe · Captured'):(refund?'Cash · Manual return':(a.label ? 'External · '+a.label : 'Cash · External receipt'))}</span>
    <strong>{money(a.amount)}</strong>
  </div>);
}
export function RentalPaymentToolbar({transfer,children}){
  return <div className="rental-card-payment-toolbar">
    {transfer?.client?<StaffTransfer {...transfer}/>:transfer&&<TransferFunds {...transfer}/>}
    {children}
  </div>
}
function StaffTransfer({client,rental,onRefresh,onView}){
  const [history,setHistory]=useState([]);
  const [loading,setLoading]=useState(false);
  const [targets,setTargets]=useState(null);
  const [problem,setProblem]=useState('');
  const saved=useRef(false);
  const read=async()=>{
    const {data,error}=await client.rpc('admin_rental_transfer_workspace',{rid:rental.id});
    if(error)throw Error(error.message);
    return data;
  };
  useEffect(()=>{
    let active=true;
    read().then(data=>{if(active)setHistory(data.history)}).catch(()=>{if(active)setProblem('Transfer history unavailable. Refresh rental details.')});
    return ()=>{active=false};
  },[client,rental.id,rental.updated_at]);
  async function open(){
    setProblem('');setLoading(true);
    try{const data=await read();setHistory(data.history);setTargets(data.targets)}
    catch(e){setProblem(e.message)}finally{setLoading(false)}
  }
  async function confirm(request){
    const {data,error}=await client.functions.invoke('transfer-rental-funds',{body:{...request,rentalId:rental.id}});
    if(error||data?.id!==request.key)throw Error(error?.message||'Refresh both rentals to verify the result.');
    saved.current=true;
  }
  function close(){
    setTargets(null);
    if(saved.current){saved.current=false;onRefresh();read().then(v=>setHistory(v.history)).catch(()=>setProblem('Refresh to view transfer history.'))}
  }
  return <>
    {rental.status==='completed'&&<button type="button" disabled={loading} className="tf-primary" onClick={open}><ArrowRightLeft size={16}/>{loading?'Checking…':'Transfer Funds'}</button>}
    {problem&&<span role="alert">{problem}</span>}
    {targets&&<TransferDialog sourceName={rental.vehicles?.name||'Returned rental'} targets={targets}
      onConfirm={confirm} onView={onView} close={close}/>}
    {history.map(h=><div className="tf-history" key={h.id}>
      <b>{h.incoming?'Transferred from':'Transferred to'} {h.vehicle}</b> · {money(h.deposit)} deposit · {money(h.rent)} rent · {h.reason} · {new Date(h.at).toLocaleDateString()}
      {h.incoming&&h.deposit>0&&rental.deposit_status==='held'&&Number(rental.deposit_held_amount)>=Number(rental.security_deposit)&&<strong> · Deposit complete</strong>}
      {!h.incoming&&h.unapplied>0&&<span> · {money(h.unapplied)} unused rent for review</span>}
      <button type="button" onClick={()=>onView(h.other,h.review?'deposit_review':['completed','cancelled'].includes(h.status)?'archive':'all')}>View rental</button>
    </div>)}
  </>;
}
export function TransferFunds({quote:q,sourceName,targets,onConfirm,onView,onRefresh}){
  const [open,setOpen]=useState(false);
  const saved=useRef(null);
  return <><button className="tf-primary" type="button" onClick={()=>setOpen(true)}><ArrowRightLeft size={16}/>Transfer Funds</button>
    {open&&<TransferDialog {...{q,sourceName,targets,onView}} onConfirm={async req=>{saved.current=await onConfirm(req)}} close={()=>{setOpen(false);if(saved.current)onRefresh?.(saved.current);saved.current=null}}/>}</>;
}
const reasons=['Mechanical issue','Accident','Vehicle unavailable','Customer request'].map(name=>({id:name,name}));

function TransferPicker({label,options,value,onChange,disabled}){
  const id=React.useId();
  const trigger=useRef(null), list=useRef(null);
  const [active,setActive]=useState(-1);
  const index=options.findIndex(item=>item.id===value);
  const selected=options[index];
  const open=active>=0;
  useEffect(()=>{
    if(open)list.current?.children[active]?.scrollIntoView({block:'nearest'});
  },[active,open]);
  function pick(option){
    setActive(-1);
    onChange(option.id);
    trigger.current.focus({preventScroll:true});
  }
  function keyDown(e){
    const key=e.key;
    if(key==='Tab'){setActive(-1);return}
    if(!open&&!['ArrowDown','ArrowUp'].includes(key))return;
    if(!['ArrowDown','ArrowUp','Escape','Home','End','Enter',' '].includes(key))return;
    e.preventDefault();e.stopPropagation();
    if(key==='Escape')return setActive(-1);
    if(key==='Enter'||key===' ')return pick(options[active]);
    if(key==='Home')return setActive(0);
    if(key==='End')return setActive(options.length-1);
    setActive(open?(active+(key==='ArrowDown'?1:-1)+options.length)%options.length:Math.max(0,index));
  }
  return <div className="tf-picker">
    <span id={id+'-label'}>{label}</span>
    <button type="button" ref={trigger} role="combobox" aria-labelledby={id+'-label'} aria-expanded={open}
      aria-controls={open?id:undefined} aria-activedescendant={open?id+active:undefined} disabled={disabled}
      onClick={()=>{trigger.current.focus({preventScroll:true});setActive(open?-1:Math.max(0,index))}}
      onBlur={()=>setActive(-1)} onKeyDown={keyDown}>
      <span>{selected?.name||'Select a reservation'}{selected?.dates&&<small>{selected.dates}</small>}</span><ChevronDown size={19}/>
    </button>
    {open&&<div ref={list} className="customer-search-results" role="listbox" id={id} aria-labelledby={id+'-label'}>
      {options.map((item,i)=><button key={item.id} type="button" role="option" tabIndex={-1} id={id+i}
        aria-selected={i===index} data-active={i===active} onMouseDown={e=>e.preventDefault()} onClick={()=>pick(item)}>
        <strong>{item.name}</strong>{item.dates&&<span>{item.dates}</span>}{i===index&&<Check size={17}/>}
      </button>)}
    </div>}
  </div>
}

function TransferDialog({q:fixture,sourceName,targets,onConfirm,onView,close}){
  const ref=useRef(null);
  const [target,setTarget]=useState(''), [reason,setReason]=useState('Mechanical issue');
  const selection=targets.find(t=>t.id===target);
  const q=fixture||selection?.quote||{depositAvailable:0,depositDue:0,unused:0,rentDue:0,funds:[]};
  function choose(id){
    const next=fixture||targets.find(t=>t.id===id)?.quote;
    setTarget(id);setError('');
    setDeposit(Boolean(next?.depositAvailable>0&&next.depositDue>0));
    setRent(Boolean(next?.unused>0&&next.rentDue>0));
  }
  const maxDep=Math.min(q.depositAvailable,q.depositDue), maxRent=Math.min(q.unused,q.rentDue);
  const [deposit,setDeposit]=useState(maxDep>0),[rent,setRent]=useState(maxRent>0);
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[done,setDone]=useState(null);
  const [key]=useState(()=>crypto.randomUUID());
  const dep=deposit?maxDep:0, credit=rent?maxRent:0;
  useEffect(()=>{const el=ref.current;el.showModal();el.querySelector('h2').focus({preventScroll:true});return ()=>el.close()},[]);
  async function submit(e){
    e.preventDefault();e.stopPropagation();
    if(busy||error||q.blocked||!target||dep+credit<=0)return;
    setBusy(true);
    try{await onConfirm({op:'confirm',source:q.source,target,reason,deposit,rent,key,quote:q});setDone(dep+credit)}
    catch(e){setError(e.message)}finally{setBusy(false)}
  }
  return createPortal(<dialog ref={ref} className="tf-dialog" aria-labelledby="tf-title" onCancel={e=>{e.preventDefault();if(!busy)close()}}>
    <form onSubmit={submit}>
      <div className="tf-head"><h2 id="tf-title" tabIndex={-1}>{done?'Transfer complete':'Transfer funds'}</h2><button type="button" aria-label="Close" disabled={busy} onClick={close}><X size={17}/></button></div>
      {done?<><div className="tf-summary"><CheckCircle2/><h2>{money(done)} transferred</h2>{sourceName} → {targets.find(t=>t.id===target)?.name}</div>
        <p>Both rental histories have been updated. No new payment was collected.</p>
        <button type="button" className="tf-primary" onClick={()=>{close();onView(target)}}>View new rental</button></>:<>
      <div className="tf-body">
      <div className="tf-context">
        <div>From vehicle<b>{sourceName}</b></div>
        {targets[0]?.customer&&<div>Customer<b>{targets[0].customer}</b></div>}
      </div>
      {!targets.length?<p className="tf-warning">No open reservation for this customer. Create a reservation under the same customer account first.</p>:<>
      <TransferPicker label="To reservation" disabled={busy||!!error} value={target} options={targets} onChange={choose}/>
      {target&&<div className="tf-method"><ShieldCheck size={17}/> Same customer verified</div>}
      {q.blocked?<p className="tf-warning" role="alert">{q.blocked}</p>:target&&<>
      {q.targetHeld>0&&q.depositDue===0&&<p className="tf-warning">This reservation already holds {money(q.targetHeld)}. Its deposit is complete. Only unused rent can be transferred.</p>}
      <fieldset disabled={busy||!!error}>
        <label className="tf-row"><input type="checkbox" checked={deposit} disabled={!maxDep} onChange={e=>setDeposit(e.target.checked)}/>Security deposit<strong>{money(maxDep)}</strong></label>
        <Funding items={q.funds}/>
        {dep>0&&q.held>dep&&<p>{money(q.held-dep)} stays on the original rental for refund review.</p>}
        <hr/>
        <label className="tf-row"><input type="checkbox" checked={rent} disabled={!maxRent} onChange={e=>setRent(e.target.checked)}/>Unused prepaid rent<strong>{money(maxRent)}</strong></label>
        {credit>0&&q.unused>credit&&<p>{money(q.unused-credit)} remains for credit review.</p>}
      </fieldset>
      <TransferPicker label="Reason" disabled={busy||!!error} value={reason} options={reasons} onChange={setReason}/>
      <div className="tf-summary" aria-live="polite">
        <div className="tf-row">Transfer total<strong>{money(dep+credit)}</strong></div>
        <div className="tf-row">Rent still due<strong>{money(q.rentDue-credit)}</strong></div>
        <div className="tf-row">Deposit still due<strong>{money(q.depositDue-dep)}</strong></div>
        {q.additional>0&&<div className="tf-row">Additional charges<strong>{money(q.additional)}</strong></div>}
        <hr/><div className="tf-row"><b>Remaining balance</b><strong>{money(q.rentDue+q.depositDue-credit-dep+(q.additional||0))}</strong></div>
      </div>
      <p>No charge or refund will be issued. Pickup requirements stay in place.</p></>}</>}
      {error&&<p className="tf-warning" role="alert">{error}</p>}
      </div>
      <div className="tf-actions"><button type="button" disabled={busy} onClick={close}>Cancel</button>
      {!q.blocked&&<button className="tf-primary" type="submit" disabled={!target||busy||!!error||dep+credit<=0}>{busy?'Saving…':'Confirm transfer'}</button>}</div>
      </>}
    </form></dialog>,document.body)
}

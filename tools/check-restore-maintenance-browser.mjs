import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {createServer} from 'vite';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root=process.cwd(), folder=await mkdtemp(root+'/.booking-actions-');
const source=await readFile('src/main.jsx','utf8');
const controls=source.slice(source.indexOf('<label className="full-field vehicle-availability-field"'),source.indexOf('<div className="booking-divider"><span>4. Next steps'));
const availability=source.slice(source.indexOf('function manualBookingVehicleAvailability'),source.indexOf('function getRentalBlockedUntil'));
await writeFile(folder+'/index.html','<meta name="viewport" content="width=device-width, initial-scale=1"><div id="root"></div><script type="module" src="./fixture.jsx"></script>');
await writeFile(folder+'/fixture.jsx',`
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import UndoReturn from '../src/UndoReturn';
import {MaintenanceConflict} from '../src/BookingActions';
import '../src/styles.css'; import '../src/final-overrides.css';
const BLOCKING_VEHICLE_STATUSES=['maintenance'], AVAILABILITY_RENTAL_STATUSES=['approved'];
const availabilityBlockOverlapsReservation=b=>b.start_date==='2030-02-01', calendarTimeOptions=t=>[t], money=v=>v;
${availability}
const vehicle={id:'a',name:'Fixture car',daily_rate:50};
const block={id:'b',vehicle_id:'a',block_type:'maintenance',active:true,start_date:'2030-02-01',end_date:'2030-02-02',start_time:'9:00 AM',end_time:'3:00 PM'};
window.requests=[];
const supabase={rpc:async(name,args)=>{
 window.requests.push({name,args});
 if(name==='undo_rental_return')return window.conflict?{error:{message:'This vehicle is reserved for someone else.'}}:{data:{status:'reversed'}};
 return {data:{...block,...args.p_schedule,active:!!args.p_schedule}};
}};
function App(){
 const [manualBookingForm,set]=useState({vehicleId:''}),[blocks,change]=useState([block]);
 const submitting=false,reservationWindowReady=true,canManageHolds=true,reservationWindow={},selectedVehicle=vehicle;
 const update=(k,v)=>set({[k]:v}),onHoldChange=b=>change([b]);
 const choice=manualBookingVehicleAvailability(vehicle,{},[],blocks,true);
 const vehicleChoices=[{vehicle,availability:choice}],hold=manualBookingForm.vehicleId&&choice.maintenance;
 const [restore,setRestore]=useState(false);
 return <>{restore?<UndoReturn onClose={()=>setRestore(false)} client={supabase} depositReview rental={{id:'r',vehicles:vehicle,customer_name_snapshot:'Alexandra Sample-Renter',return_date:'2030-01-24',return_time:'8:30 PM',inspection_completed_at:'stamp'}} onComplete={tab=>window.restored=tab}/>:<button onClick={()=>setRestore(true)}>Restore rental</button>}
 <form onSubmit={e=>{e.preventDefault();window.submitted=true}}><input aria-label="Customer"/>${controls}
 <button disabled={!choice.available}>Create booking</button></form></>;
}
createRoot(document.querySelector('#root')).render(<App/>);`);
let browser,server;
try {
 server=await createServer({root,configFile:false,server:{port:0}});await server.listen();
 browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'chrome'});
 for(const width of [320,390,1280]){
  const page=await browser.newPage({viewport:{width,height:760}});
  page.setDefaultTimeout(5000);
  await page.goto(server.resolvedUrls.local[0]+folder.slice(root.length+1)+'/index.html');
  const button=name=>page.getByRole('button',{name,exact:true});
  const dialog=page.getByRole('dialog');
  async function layout(step){
    assert.ok(await dialog.evaluate(node=>node.scrollWidth<=node.clientWidth && node.getBoundingClientRect().width<=innerWidth));
    if(process.env.DIALOG_SHOTS) await dialog.screenshot({path:process.env.DIALOG_SHOTS+'/'+step+width+'.png'});
  }
  await button('Restore rental').click();
  await dialog.getByText('Are you sure you want to restore?').waitFor();
  await layout('restore');
  assert.equal(await page.locator('input[type=password]').count(),0);
  await button('Cancel').click();
  assert.equal(await page.evaluate(()=>window.requests.length),0);
  await page.evaluate(()=>window.conflict=true);
  await button('Restore rental').click();
  const confirm=dialog.getByRole('button',{name:'Restore rental'});
  await confirm.click();
  assert.match(await dialog.getByRole('alert').textContent(),/reserved for someone else/);
  await layout('error');
  await page.evaluate(()=>window.conflict=false);
  await confirm.click();
  await page.waitForFunction(()=>window.restored==='all');
  assert.deepEqual(await page.evaluate(()=>window.requests.at(-1).args),{p_code:null,p_rental_id:'r',p_inspected_at:'stamp'});
  await page.keyboard.press('Escape');
  for(const move of [true,false]){
   await page.reload();
   await page.getByLabel('Customer').fill('Draft');
   await page.getByLabel('Vehicle availability').selectOption('a');
   await layout('hold');
   await button('Keep hold').click();
   assert.equal(await button('Create booking').isEnabled(),false);
   await button('Manage maintenance hold').click();
   if(move){
    await button('Reschedule maintenance').click();
    await layout('move');
    await button('Save new times').click();
    await dialog.getByRole('alert').waitFor();
    await page.getByLabel('Start date').fill('2030-02-03');
    await page.getByLabel('End date').fill('2030-02-04');
    await button('Save new times').click();
   }else{
    await button('Cancel maintenance hold').click();
    assert.equal(await page.evaluate(()=>window.requests.length),0);
    await layout('cancel');
    await button('Confirm cancellation').click();
   }
   await dialog.waitFor({state:'hidden'});
   assert.ok(await button('Create booking').isEnabled());
   assert.equal(await page.getByLabel('Customer').inputValue(),'Draft');
   assert.equal(await page.evaluate(()=>window.submitted),undefined);
   const calls=await page.evaluate(()=>window.requests);
   assert.equal(calls.length,1);
   assert.equal(calls[0].args.p_id,'b');
   assert.equal(calls[0].args.p_schedule?.start_date??null,move?'2030-02-03':null);
  }
  await page.close();
  console.log('PASS restore confirmation, conflict, reschedule, cancellation and draft retention',width);
 }
} finally { await browser?.close();await server?.close();await rm(folder,{recursive:true,force:true}); }

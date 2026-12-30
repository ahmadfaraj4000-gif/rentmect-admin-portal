import {PDFDocument} from 'pdf-lib'
const fixtureDoc=await PDFDocument.create()
fixtureDoc.addPage([612,792]).drawText('Invoice for test rental',{x:40,y:710})
const invoiceBytes=await fixtureDoc.saveAsBase64()
// Real Rentals + RentalRow, synthetic summaries and local RPCs. Never accesses production.
import {readFile,writeFile,mkdtemp,rm} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=resolve('.'),folder=await mkdtemp(root+'/.workflow-browser-'),module=root+'/src/.workflow-browser.jsx';
const source=await readFile(root+'/src/main.jsx','utf8');
await writeFile(module,source.replace("createRoot(document.getElementById('root')).render(<PortalErrorBoundary><App /></PortalErrorBoundary>);",'export { Rentals };'));
await writeFile(folder+'/index.html','<meta name="viewport" content="width=device-width, initial-scale=1"><div id="root"></div><script type="module" src="./test.jsx"></script>');
await writeFile(folder+'/test.jsx',`import React,{useState} from 'react';import{createRoot}from'react-dom/client';import{Rentals}from'../src/.workflow-browser.jsx';
import{DraftOwnerContext}from'../src/useTaskDraft.js';
const rows=Array.from({length:25},(_,i)=>({id:'rental-'+i,user_id:'customer-'+i,vehicle_id:'car-'+i,vehicle_name:'Audi Q5 #'+(225+i),customer_name:'Test Customer '+i,status:'documents_needed',payment_status:'pending',deposit_status:'pending',rental_total:173.8,base_rental_total:66,security_deposit:600,pickup_date:'2026-11-13',pickup_time:'8:00 PM',return_date:'2026-11-15',return_time:'8:00 PM',card:{additional_drivers:[{name:"Additional Example",status:"pending"}],rental:{agreement_signed:true,agreement_signed_at:'2026-11-13T12:00:00Z',agreement_snapshot:'AUTO-FILLED RENTAL DETAILS\\nTyped Signature: Fixture\\n---------------------\\nRENTAL ADDENDUM\\nDaily Rate: $______\\nUnlimited Mileage: [ ] YES [ ] NO\\nOdometer Out: __________',profiles:{phone_verified:true,identity_verification_status:'pending'}},documents:[{id:'license-'+i,user_id:'customer-'+i,rental_id:'rental-'+i,document_type:'license',status:'approved',created_at:'2026-11-13'}],completion_scopes:[]}}));
const filter=location.hash.slice(1)||'all';
if(filter==='needs_action'){
  for(const row of rows.slice(0,2)) Object.assign(row,{status:'active',return_date:'2099-11-15',payment_status:'paid',outstanding_charge:true});
  rows[1].card.balance_due=42.5;
} else if(filter!=='all')Object.assign(rows[0],{status:'completed',inspection_completed_at:'2026-11-15T23:00:00Z',ending_mileage:1200,deposit_status:filter==='deposit_review'?'held':'released',deposit_held_amount:filter==='deposit_review'?300:0});
window.detailReads=[];
function App(){const[id,setId]=useState('');const full=rows.filter(r=>r.id===id).map(r=>({...r,...r.card.rental,profiles:{...r.card.rental.profiles,full_name:r.customer_name},vehicles:{name:r.vehicle_name}}));
const manager={rows,selectedId:id,detailReady:!!id,counts:{},total:25,open:id=>{if(id)window.detailReads.push(id);setId(id)}};
return <DraftOwnerContext.Provider value="synthetic-staff"><main className="admin-main" style={{padding:8,width:'100%',boxSizing:'border-box'}}><Rentals addRentalCharge={async(id,charge)=>{window.added={id,charge};return true}} dismissDocumentsNotice={()=>{}} emailTemplates={[{id:"invoice",template_key:"manual_contact_invoice"}]} operationsStaff manager={manager} rentals={full} rentalFilter={filter} search="" setSearch={()=>{}} setRentalFilter={()=>{}} documentsByRentalId={Object.fromEntries(rows.map(r=>[r.id,r.card.documents]))} documents={rows.flatMap(r=>r.card.documents)} vehicles={[]} reports={[]} extensionRequests={[]} notify={()=>{}}/></main></DraftOwnerContext.Provider>};createRoot(document.getElementById('root')).render(<App/>);`);
const server=spawn(process.execPath,[root+'/node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','5204','--strictPort'],{env:{...process.env,VITE_SUPABASE_URL:'http://127.0.0.1:5204/fixture',VITE_SUPABASE_ANON_KEY:'synthetic-anon',VITE_FLEXIBLE_PAYMENTS:'true'},stdio:'ignore'});
let browser;
try{
 const deadline=Date.now()+30000;for(;;){try{const r=await fetch('http://127.0.0.1:5204');if(r.status<500)break;}catch{}if(Date.now()>deadline)throw Error('Vite startup timeout');await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({headless:true,channel:process.env.PLAYWRIGHT_CHANNEL==='chromium'?undefined:process.env.PLAYWRIGHT_CHANNEL||'chrome'});
 for(const width of [1440,390]){
 const page=await browser.newPage({viewport:{width,height:900}}),errors=[],reads=[];
 page.on('pageerror',e=>errors.push(e.message));
 let days=10, purchase=null
 let revision={signed:true,signedAt:'2026-11-13T12:00:00Z',key:'fixture',revision:0,actor:'Admin',answers:{}}
 await page.route('**/fixture/**',async route=>{const request=route.request();reads.push({url:request.url(),body:request.postData()});let data=[];
 if(request.url().endsWith('/rpc/rental_toll_plan')){
   const args=JSON.parse(request.postData())
   data={eligible:true,days,prices:{'Whole rental':99.99,Daily:days===7?69.93:99.90,Weekly:days===7?39.99:null}}
   if(args.choice){purchase=args;data.name=args.choice+' toll package'}
 }
 if(request.url().endsWith('/rpc/read_pickup_report'))data={assignment:'fixture',report:{photos:{Front:'rental-0/fixture/front.png'},marks:[],signature:{name:'Test Customer',at:'2026-11-14T12:00:00Z'},clear:true,mileage:1234,fuel:'Full'}}
 if(request.url().includes('/object/list/rental-inspections'))data=[{name:'Staff-sample.mov',created_at:'2026-11-14T12:00:00Z'},{name:'Staff-sample.png',created_at:'2026-11-14T12:00:00Z'}]
 if(request.url().includes('/object/')&&request.url().includes('.png'))return route.fulfill({status:200,contentType:'image/png',body:await readFile(root+'/src/assets/logo.png')})
 if(request.url().endsWith('/rpc/staff_vehicle_inspection'))data=[{id:'m1',stage:'pickup',x:68,y:30,side:'Interior',area:'Rear bench',staff:'Fixture',severity:'Minor',note:'Sample mark'}]
 if(request.url().endsWith('/rpc/agreement_fields')){
   const args=JSON.parse(request.postData())
   if(args.changes)revision={...revision,answers:args.changes,revision:1,saved:'2026-11-14T13:00:00Z',staff:'Admin'}
   data=revision
 }
 if(request.url().endsWith('/send-emails/balance-preview'))data={statement:{recipient:'example@example.invalid'},revision:'fixture',attachment:{content:invoiceBytes,filename:'Fixture invoice.pdf'}};if(request.url().endsWith('/rpc/delete_unused_rental'))data='delete';if(request.url().includes('get_rental_account'))data={invoice_total:784.84,net_paid:0,pricing_periods:[]};if(request.url().includes('admin_flexible_payment_state'))data={receipts:[],allocations:[]};await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});});
 await page.goto('http://127.0.0.1:5204/'+folder.split('/').at(-1)+'/index.html#needs_action');
 for(const [index,expected] of [/Outstanding charge.*balance due/,/owes \$42\.50/].entries()){
   const reason=page.locator('[data-rental-id="rental-'+index+'"] .rental-card-needs-action-reasons strong');
   await reason.waitFor({state:'visible',timeout:10000});
   assert.match(await reason.innerText(),expected);
 }
 assert.deepEqual(await page.evaluate(()=>window.detailReads),[]);
 await page.goto('about:blank');
 await page.goto('http://127.0.0.1:5204/'+folder.split('/').at(-1)+'/index.html');
 const cards=page.locator('article.rental-operations-card'),first=cards.first();await first.getByRole('button',{name:'Show rental details',exact:true}).waitFor();
 assert.equal(await cards.count(),25);assert.equal(await page.locator('.rental-card-expanded-content').count(),0);
 for(const label of ['Phone','Identity','Vehicle','License','Insurance','Agreement','Payment','Deposit','Ready']) assert.equal(await first.locator('.rental-card-workflow').getByText(label,{exact:true}).count(),1,label);
 for(const name of ['Edit','Documents','Contact','Manage Identity'])assert.equal(await first.locator('.rental-card-header').getByRole('button',{name,exact:true}).isVisible(),true,name);
 assert.equal(await first.getByText('Payment Due',{exact:true}).isVisible(),true);assert.equal(await first.getByText('Quick Actions',{exact:true}).isVisible(),true);
 assert.deepEqual(await first.locator('.progress-step').evaluateAll(nodes=>nodes.map(n=>n.className.split(' ').filter(c=>['complete','current','missing','bypassed'].includes(c))[0])),['complete','current','complete','complete','missing','complete','missing','missing','missing']);
 assert.deepEqual(reads,[],'collapsed cards must not issue detail/background requests');assert.deepEqual(await page.evaluate(()=>window.detailReads),[]);
 assert.match(await first.locator('.rental-card-customer').innerText(),/Test Customer 0.*Additional Example.*Pending review/s)
 await first.screenshot({path:'/tmp/restored-workflow-'+width+'.png'});
 await first.getByRole('button',{name:'Show rental details',exact:true}).click();await first.getByRole('button',{name:'Hide rental details',exact:true}).waitFor();
 assert.equal(await page.locator('.rental-card-expanded-content').count(),1);assert.deepEqual(await page.evaluate(()=>window.detailReads),['rental-0']);
 assert.ok(reads.every(r=>!r.body||!r.body.includes('rental-1')),'other cards remain unloaded');
 assert.ok(!reads.some(r=>/rental_audit_events|rental_operations_staff_name|rental_driving_incidents|balance-preview|object.list/.test(r.url)),'hidden sections issued reads');
 await Promise.all([page.waitForResponse(response=>response.url().includes('rental_audit_events')),first.getByRole('tab',{name:'Activity'}).click()]);
 assert.equal(reads.filter(r=>r.url.includes('rental_audit_events')).length,1);
 await first.getByRole('tab',{name:/Charges/i}).click()
 const addCharge=first.getByRole('button',{name:'Add manual charge'})
 await addCharge.click()
 const chargeDialog=page.getByRole('dialog',{name:'Add manual charge'})
 await chargeDialog.waitFor()
 assert.equal(await first.locator('.rental-charge-form').count(),0)
 assert.ok(await chargeDialog.evaluate(d=>d.scrollWidth<=d.clientWidth+1))
 await chargeDialog.screenshot({path:'/tmp/charge-dialog-'+width+'.png'})
 await chargeDialog.getByPlaceholder('Toll, cleaning, child seat…').fill('Fixture charge')
 await page.keyboard.press('Escape')
 await page.getByRole('button',{name:'Keep editing'}).click()
 assert.equal(await chargeDialog.getByPlaceholder('Toll, cleaning, child seat…').inputValue(),'Fixture charge')
 await chargeDialog.getByRole('button',{name:'Cancel',exact:true}).click()
 await page.getByRole('button',{name:'Discard charge'}).click()
 await chargeDialog.waitFor({state:'hidden'})
 await addCharge.click()
 await chargeDialog.getByPlaceholder('Toll, cleaning, child seat…').fill('Fixture charge')
 const chargeAmount=chargeDialog.locator('.charge-amount-field input')
 await chargeAmount.click()
 await chargeAmount.pressSequentially('1234')
 assert.equal(await chargeAmount.inputValue(),'12.34')
 await chargeDialog.getByRole('button',{name:'Apply charge to this rental'}).click()
 await chargeDialog.waitFor({state:'hidden'})
 assert.deepEqual(await page.evaluate(()=>window.added),{id:'rental-0',charge:{name:'Fixture charge',chargeType:'toll',amount:'12.34',description:'',taxable:true}})
 await addCharge.waitFor()
 await addCharge.click()
 const packages=chargeDialog.locator('.internal-fee-template-field select')
 const apply=chargeDialog.getByRole('button',{name:'Apply charge to this rental'})
 await packages.selectOption('package:Weekly')
 await chargeDialog.getByText(/Weekly requires exactly 7/).waitFor()
 assert.ok(await apply.isDisabled())
 await packages.selectOption('package:Whole rental')
 await chargeDialog.getByText('$99.99 total',{exact:true}).waitFor()
 days=7
 await packages.selectOption('package:Weekly')
 await chargeDialog.getByText('$39.99 total',{exact:true}).waitFor()
 days=10
 await packages.selectOption('package:Daily')
 await chargeDialog.getByText('$9.99 × 10 = $99.90 total',{exact:true}).waitFor()
 assert.ok(await chargeDialog.evaluate(d=>d.scrollWidth<=d.clientWidth+1))
 await chargeDialog.screenshot({path:'/tmp/toll-plan-'+width+'.png'})
 await apply.click()
 await chargeDialog.waitFor({state:'hidden'})
 assert.deepEqual(purchase,{rid:'rental-0',choice:'Daily',expected:99.9})
 await first.getByRole('button',{name:/Insurance and Driver License Uploads/}).click()
 const uploads=page.getByRole('dialog',{name:'Insurance and Driver License Uploads'})
 await uploads.waitFor()
 assert.equal(await uploads.getByText('Add a driver').count(),0)
 await uploads.getByRole('button',{name:'Close',exact:true}).click()
 await first.getByRole('button',{name:/Additional drivers/}).click()
 const drivers=page.getByRole('dialog',{name:'Additional drivers'})
 await drivers.getByText('Add a driver',{exact:true}).click()
 await drivers.getByLabel('Full legal name').waitFor()
 await drivers.getByRole('button',{name:'Add driver',exact:true}).waitFor()
 assert.equal(await drivers.getByText('Submit driver for review').count(),0)
 assert.ok(await drivers.evaluate(d=>d.scrollWidth<=d.clientWidth+1))
 await drivers.screenshot({path:'/tmp/driver-popup-'+width+'.png'})
 await page.keyboard.press('Escape')
 await drivers.waitFor({state:'hidden'})
 await first.getByRole('button',{name:'Hide rental details',exact:true}).click();await first.getByRole('button',{name:'Show rental details',exact:true}).waitFor();
 await first.getByRole('button',{name:'Documents',exact:true}).click();await page.getByRole('dialog').waitFor();
 assert.equal(await page.locator('.rental-card-expanded-content').count(),0,'header action does not expand details');assert.deepEqual(await page.evaluate(()=>window.detailReads),['rental-0','rental-0']);
 const tabs=page.getByRole('tablist',{name:'Document type'}), agreements=tabs.getByRole('tab',{name:'Agreements'}), invoices=tabs.getByRole('tab',{name:'Invoices'});
 const affidavit=tabs.getByRole('tab',{name:'Affidavit of Liability'});
 const [a,b,c,bar]=await Promise.all([agreements.boundingBox(),invoices.boundingBox(),affidavit.boundingBox(),tabs.boundingBox()]);
 const inspection=tabs.getByRole('tab',{name:'Vehicle Inspection Report'})
 const fourth=await inspection.boundingBox()
 assert.ok(Math.abs(a.width-b.width)<1 && Math.abs(c.width-fourth.width)<1 && fourth.x+fourth.width<=bar.x+bar.width+1)
 assert.ok(!reads.some(r=>r.url.includes('staff_vehicle_inspection')))
 assert.equal(reads.filter(r=>r.url.includes('balance-preview')).length,0);
 await page.locator('.document-stage .admin-agreement-scroll-box').waitFor()
 await page.locator('.packet-trigger').waitFor();await page.getByRole('dialog').screenshot({path:'/tmp/agree-layout-'+width+'.png'})
 const fillFields=page.getByRole('button',{name:'Fill missing fields'})
 await fillFields.click()
 await page.getByRole('group',{name:'Unlimited Mileage'}).getByRole('button',{name:'No',exact:true}).click()
 await page.getByRole('textbox',{name:'Odometer Out'}).fill('1234')
 await page.getByLabel('I sign these additions as Admin.').check()
 await page.getByRole('button',{name:'Sign and save supplement'}).click()
 await page.getByText('Unlimited Mileage: No [Admin supplement]',{exact:true}).waitFor()
 await page.getByText('Daily Rate: $33.00 [Booking record]',{exact:true}).waitFor()
 await fillFields.click()
 assert.equal(await page.getByRole('textbox',{name:'Odometer Out'}).inputValue(),'1234')
 await page.getByRole('button',{name:'Cancel edits'}).click()
 await agreements.focus();await page.keyboard.press('ArrowRight'); await page.getByRole('link',{name:'Download PDF'}).waitFor(); await page.getByRole('button',{name:'Print',exact:true}).waitFor();
 const toolbar=page.getByRole('group',{name:'Invoice actions'});
 await toolbar.getByRole('button',{name:'Email invoice'}).waitFor();
 await page.locator('.document-stage canvas').waitFor({state:'visible',timeout:15000})
 const bounds=await page.locator('.document-workspace').boundingBox()
 if(width>=900){
  assert.ok(bounds.width>=width*.9)
  assert.ok((await toolbar.boundingBox()).x<(await page.locator('.document-stage').boundingBox()).x)
 }
 assert.ok(await page.locator('.document-workspace').evaluate(d=>d.scrollWidth<=d.clientWidth+1))
 await page.getByRole('dialog').screenshot({path:'/tmp/rentme-documents-dialog-'+width+'.png'});
 await affidavit.click();
 assert.equal(await page.getByRole('button',{name:'Preview affidavit'}).count(),0)
 await page.locator('.admin-modal-header').getByRole('button',{name:'Print all documents / sign copies'}).waitFor();
 const consent=page.locator('.rs-consent').filter({hasText:'authorize my electronic signature'})
 assert.ok(await consent.evaluate(label=>parseFloat(getComputedStyle(label).gap)>=10))
 await page.locator('.document-proof canvas').waitFor({state:'visible'})
 const initialUrl=await page.getByRole('link',{name:'Download',exact:true}).getAttribute('href')
 await page.getByLabel('Notice or case number').fill('CT-1234')
 const proof=page.locator('.document-proof canvas')
 await proof.waitFor({state:'visible',timeout:15000})
 assert.notEqual(await page.getByRole('link',{name:'Download',exact:true}).getAttribute('href'),initialUrl)
 assert.ok(await proof.evaluate(c=>c.width>600&&c.getContext('2d').getImageData(0,0,c.width,c.height).data.some(v=>v<100)))
 await page.getByRole('dialog').screenshot({path:'/tmp/aff-layout-'+width+'.png'})
 await page.locator('.document-proof').screenshot({path:'/tmp/affidavit-'+width+'.png'})
 await inspection.click()
 await page.getByText('1 photo · 1 video · 1 damage mark',{exact:true}).waitFor({timeout:15000})
 await proof.waitFor({state:'visible'})
 await page.getByText('1 of 6',{exact:true}).waitFor()
 await page.getByRole('dialog').screenshot({path:'/tmp/report-layout-'+width+'.png'})
 await page.getByRole('button',{name:'Next',exact:true}).click()
 await page.getByLabel('Document page 2').waitFor({state:'visible'})
 await page.locator('.packet-trigger').click()
 await page.getByRole('checkbox',{name:'Vehicle Inspection Report'}).waitFor()
 const draft=page.getByLabel('Affidavit of Liability · Unsigned draft')
 await draft.waitFor()
 assert.equal(await draft.isChecked(),false)
 await page.getByRole('button',{name:'Clear',exact:true}).click()
 await draft.check()
 await page.getByRole('checkbox',{name:'Vehicle Inspection Report'}).check()
 await page.getByRole('button',{name:'Prepare selected PDF (2)'}).click()
 await proof.waitFor({state:'visible'})
 await page.getByText('1 of 7',{exact:true}).waitFor()
 await agreements.click();await invoices.click();
 assert.equal(reads.filter(r=>r.url.includes('balance-preview')).length,1);
 await page.reload();
 await first.getByText('Quick Actions',{exact:true}).click();
 await first.getByRole('button',{name:'Delete unused rental',exact:true}).click();
 const removal=page.getByRole('dialog',{name:'Delete unused rental'});
 const destroy=removal.getByRole('button',{name:'Delete rental permanently'});
 await destroy.waitFor();
 const cancel=removal.getByRole('button',{name:'Cancel',exact:true});
 const [back,primary]=await Promise.all([cancel.boundingBox(),destroy.boundingBox()]);
 assert.ok(primary.x-back.x-back.width>=15 || primary.y-back.y-back.height>=15,'separate the actions');
 assert.equal(await cancel.evaluate(el=>getComputedStyle(el).backgroundColor),'rgba(0, 0, 0, 0)');
 assert.equal(await destroy.evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(168, 43, 49)');
 await removal.getByRole('button',{name:'Cancel',exact:true}).click();
 assert.deepEqual(reads.filter(r=>r.url.endsWith('/rpc/delete_unused_rental')).map(r=>JSON.parse(r.body)),[{p_rental_id:'rental-0',p_confirm:null}]);
 for(const filter of ['deposit_review','archive']){
   await page.evaluate(value=>location.hash=value,filter);
   await page.reload();
   const quick=first.getByText('Quick Actions',{exact:true});
   const menu=first.locator('.rental-overflow-menu');
   const dialog=page.getByRole('dialog',{name:'Are you sure you want to restore?'});
   for(const expanded of [false,true]){
     if(expanded)await first.getByRole('button',{name:'Show rental details',exact:true}).click();
     await quick.click();
     assert.equal(await menu.getByText('No additional actions').count(),0);
     await menu.getByRole('button',{name:'Restore rental',exact:true}).click();
     await dialog.waitFor({timeout:5000});
     assert.equal(await dialog.getByLabel('Recovery code').count(),filter==='archive'?1:0);
     await dialog.getByRole('button',{name:'Cancel',exact:true}).click();
     assert.equal(await first.getByRole('button',{name:'Restore rental',exact:true}).count(),0);
   }
 }
 assert.equal(reads.some(r=>r.url.endsWith('/rpc/undo_rental_return')),false);
 assert.deepEqual(errors,[]);console.log('PASS '+width+': 25 original headers and nine-step rails, no collapsed requests, one selected detail, Agreement action');await page.close();
 }
}finally{await browser?.close();server.kill();await rm(folder,{recursive:true,force:true});await rm(module,{force:true});}

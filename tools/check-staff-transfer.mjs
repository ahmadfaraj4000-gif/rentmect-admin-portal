import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {createServer} from 'vite';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const dir=await mkdtemp(resolve('.transfer-'));
const server=await createServer({server:{host:'127.0.0.1',port:5196,strictPort:true},envDir:false});
let browser;
try{
 await writeFile(dir+'/index.html','<meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="./test.jsx"></script>');
 await writeFile(dir+'/test.jsx',`
 import React from 'react';
 import {createRoot} from 'react-dom/client';
 import '../src/styles.css'; import '../src/final-overrides.css';import '../src/rental-ledger.css';
 import {RentalPaymentToolbar} from '../src/TransferFunds.jsx';
 window.calls=[];
 const quote={source:'a',held:300,depositAvailable:300,rentDue:150,unused:100,additional:25,funds:[{id:'alloc',amount:300,method:'stripe'}]};
 const targets=['b','c'].map((id,i)=>({id,name:i?'Car B':'Car A',customer:'Test Renter',dates:'Dec 20–22',quote:{...quote,target:id,depositDue:i?0:300,targetHeld:i?300:0}}));
 const client={rpc:async()=>({data:{targets,history:[]}}),functions:{invoke:async(n,{body})=>{window.calls.push(body);return {data:{id:body.key}}}}};
 createRoot(document.getElementById('root')).render(<div className="rental-operations-card"><RentalPaymentToolbar transfer={{rental:{id:'a',status:'completed',vehicles:{name:'Test van'}},client,onView:id=>window.target=id,onRefresh:()=>{}}}><button>Return deposit</button></RentalPaymentToolbar></div>);`);
 await server.listen();
 browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL==='chromium'?undefined:'chrome'});
 for(const width of [390,1366]){
  const page=await browser.newPage({viewport:{width,height:820}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:5196/'+dir.split('/').pop()+'/index.html');
  const click=name=>page.getByRole('button',{name,exact:true}).click();
  await click('Transfer Funds');
  const dialog=page.getByRole('dialog'), picker=dialog.locator('select').first();
  await picker.selectOption('c');
  assert.match(await dialog.innerText(),/already holds \$300/);
  assert.equal(await dialog.getByRole('checkbox').first().isDisabled(),true);
  await picker.selectOption('b');
  await dialog.getByRole('checkbox').last().uncheck();
  assert.match(await dialog.innerText(),/\$175.00/);
  assert.ok(await dialog.evaluate(d=>d.scrollWidth<=d.clientWidth+1));
  assert.equal(await page.evaluate(()=>window.calls.length),0);
  await click('Confirm transfer');await click('View new rental');
  assert.deepEqual(await page.evaluate(()=>[window.calls.length,window.calls[0].deposit,window.calls[0].rent,window.target]),[1,true,false,'b']);
  assert.deepEqual(errors,[]);await page.close();console.log('PASS staff transfer',width);
 }
}finally{await browser?.close();await server.close();await rm(dir,{recursive:true,force:true})}

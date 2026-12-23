import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = readFileSync(new URL('../src/main.jsx', import.meta.url), 'utf8');
const fn = source.slice(source.indexOf('async function addRentalCharge('), source.indexOf('async function previewRentalAmendment('));
async function run({ allow=true, approve=true, failure, chargeType='late_fee' }={}) {
  const calls=[], notices=[], prompts=[], rows=[];
  const add = vm.runInNewContext('('+fn.trim()+')', {
    canUsePermission: key => allow && key==='charge.manage',
    confirmAction: message => { prompts.push(message); return approve; },
    money: n => '$'+n, notify: (...args) => notices.push(args),
    setRentalCharges: update => rows.push(...update([])),
    supabase: {rpc: async (name,args) => {
      calls.push([name,args]);
      if (failure) return {error:failure};
      if (calls.length===1 && chargeType==='late_fee') return {error:{code:'P6501',details:'Scheduled return: Dec 24, 9 AM Eastern.'}};
      return {data:{id:'synthetic'}};
    }}
  });
  await add('rental',{name:'Fee',amount:25,chargeType,taxable:true});
  return {calls,notices,prompts,rows};
}
test('explicit override retries only a rejected fee on the same rental', async()=>{
  const {calls,prompts,rows}=await run();
  assert.match(prompts[0],/Dec 24.*Override.*\$25 plus tax/);
  assert.deepEqual(calls.map(c=>c[0]),['admin_add_rental_charge','admin_override_return_grace']);
  assert.equal(calls[0][1],calls[1][1]);
  assert.equal(rows.length,1);
  assert.equal((await run({approve:false})).calls.length,1);
  assert.equal((await run({chargeType:'toll'})).prompts.length,0);
});
test('errors are red, explain the refusal and never trigger a blind retry',async()=>{
  const {notices,calls}=await run({failure:{code:'P0001',message:'Cancelled rentals cannot receive charges.'}});
  assert.deepEqual(notices,[['Cancelled rentals cannot receive charges.','error']]);
  assert.equal(calls.length,1);
  assert.equal((await run({allow:false})).calls.length,0);
  assert.equal((await run({failure:{code:'timeout'}})).calls.length,1);
});

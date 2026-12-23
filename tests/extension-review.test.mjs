import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { transformWithOxc } from 'vite';
import vm from 'node:vm';

const src = readFileSync('src/ExtensionReview.jsx','utf8').replace(/^import .*$/m,'').replace('export default ','');
const { code } = await transformWithOxc(src+'\nExtensionReview;', 'review.jsx', {jsx:{runtime:'classic'}});
const Review = vm.runInNewContext(code,{React,useState:React.useState});
function render(status,insurance,deadline) {
  const request = {status,request_kind:'same_vehicle_extension',requested_return_date:'2030-05-02',requested_return_time:'10:30 AM',agreed_daily_rate:49,extension_total_amount:52,payment_due_at:deadline};
  return renderToStaticMarkup(React.createElement(Review,{request,vehicles:[],rental:{return_date:'2030-05-01',return_time:'9:00 AM',agreement_signed:true},
    packet:insurance && {status:insurance,documents:[{id:'test'}]},useDialogFocus:()=>null,coverageLabel:()=> 'coverage',
    formatRentalDate:(d,t)=>d+' '+t,money:n=>'$'+n}));
}
test('review loads requested dates and rate and requires insurance before approval',()=>{
  for(const status of [null,'pending_review','approved']) {
    const html=render('pending',status);
    assert.match(html,/2030-05-02 10:30 AM/);
    if(status) assert.match(html,/Open coverage/);
    assert.match(html,/>Deny</);
    assert.equal(/disabled="">Approve extension</.test(html),status!=='approved');
    assert.doesNotMatch(html,/Send payment link/);
  }
});
test('approved request offers collection or a link without another approval',()=>{
  const html=render('approved_pending_payment','approved');
  for(const text of ['Send payment link','Take Payment','Cancel approved extension','$52 due']) assert.ok(html.includes(text));
  assert.doesNotMatch(html,/Approve extension|Record external payment|Take payment with Stripe|Replace insurance/);
  assert.match(render('approved_pending_payment','approved','2001-01-01'),/disabled="">Send payment link/);
});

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
function render(status,insurance,deadline,manualAttempt=false) {
  const request = {status,request_kind:'same_vehicle_extension',requested_return_date:'2030-05-02',requested_return_time:'10:30 AM',agreed_daily_rate:49,extension_total_amount:52,payment_due_at:deadline};
  return renderToStaticMarkup(React.createElement(Review,{request,manualAttempt,onCancelApproval:()=>{},vehicles:[],rental:{return_date:'2030-05-01',return_time:'9:00 AM',agreement_signed:true},
    packet:insurance && {status:insurance,documents:[{id:'test'}]},useDialogFocus:()=>null,coverageLabel:()=> 'coverage',
    formatRentalDate:(d,t)=>d+' '+t,money:n=>'$'+n}));
}
test('review loads requested dates and rate and requires insurance before approval',()=>{
  for(const status of [null,'pending_review','approved']) {
    const html=render('pending',status);
    assert.match(html,/2030-05-02 10:30 AM/);
    if(status) assert.match(html,/Open coverage/);
    assert.match(html,/>Decline</);
    assert.equal(/disabled="">Approve extension</.test(html),status!=='approved');
    assert.doesNotMatch(html,/Send payment link/);
  }
});
test('approval is part of the rental with no second checkout or deadline',()=>{
  const html=render('approved','approved','2001-01-01');
  assert.match(html,/\$52 added to the rental balance/);
  assert.match(html,/Cancel approved extension/);
  assert.doesNotMatch(html,/Take Payment|Send payment link|Pay by|expired|Record external payment/);
  for (const file of ['main','ReceivePayment','FlexibleReceivePayment']) {
    assert.doesNotMatch(readFileSync('src/'+file+'.jsx','utf8'),/ExtensionCollection|extensionOnly|Pay extension with Stripe|openExtensionStripe/);
  }
});

test('manual Extend explains the pending request and offers both decisions in place',()=>{
  const html=render('pending','approved',null,true);
  assert.match(html,/The customer already submitted an extension request\. Please approve or decline it before extending the rental manually\./);
  for (const text of ['Open coverage','Approve extension','Decline','2030-05-02 10:30 AM']) assert.ok(html.includes(text));
  assert.doesNotMatch(render('pending','approved'),/already submitted/);
  assert.doesNotMatch(render('approved','approved',null,true),/already submitted/);
});

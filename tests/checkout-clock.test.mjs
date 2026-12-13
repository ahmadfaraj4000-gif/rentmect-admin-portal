import {test} from 'node:test';
import assert from 'node:assert/strict';
import {checkoutClock,countdown} from '../src/checkoutClock.js';

const hold={start:'2026-12-13T20:00:00Z',unlock:'2026-12-13T20:30:00Z',expires:'2026-12-13T21:00:00Z',stage:'guest',can_release:true};
const time=Date.parse(hold.unlock);
test('release begins at 30 minutes and stops at expiry',()=>{
  const early=checkoutClock(hold,time-1);
  assert.equal(early.enabled,false);
  assert.equal(countdown(early.wait),'00:01');
  assert.deepEqual(checkoutClock(hold,time),{left:1800,wait:0,enabled:true,progress:50});
  assert.equal(checkoutClock({...hold,stage:'signed'},time).enabled,true);
  const expired=checkoutClock(hold,Date.parse(hold.expires));
  assert.equal(expired.enabled,false);
  assert.equal(countdown(expired.left),'00:00');
});
test('payment, unknown state or insufficient permission locks the button',()=>{
  for(const patch of [{stage:'processing'},{stage:'unknown'},{can_release:false}]){
    assert.equal(checkoutClock({...hold,...patch},time+1000).enabled,false);
  }
});

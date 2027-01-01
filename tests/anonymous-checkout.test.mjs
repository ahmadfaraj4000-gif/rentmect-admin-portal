import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('manual booking excludes anonymous selections and retains claimed and staff holds',()=>{
  const src=readFileSync(new URL('../src/main.jsx',import.meta.url),'utf8');
  const body=src.slice(src.indexOf('const activePendingHolds = pendingBookings'),src.indexOf('const vehicleChoices = vehicles.map',src.indexOf('const activePendingHolds = pendingBookings')));
  const holds=new Function('pendingBookings',body+';return activePendingHolds;');
  const draft={status:'pending',source:'website',user_id:null,expires_at:new Date(Date.now()+60000).toISOString()};
  assert.deepEqual(holds([draft,{...draft,user_id:'renter'},{...draft,source:'staff'},{...draft,user_id:'other',expires_at:'2020-01-01'}]).map(x=>x.user_id),['renter',null]);
  assert.match(src,/from\('pending_bookings'\).select\('id,vehicle_id,source,user_id,status/);
});

import test from 'node:test'
import assert from 'node:assert/strict'
import {pickupCorrection} from '../src/lib/pickupCorrection.js'
import {agreementMarkup} from '../src/lib/agreementCopy.js'

const original = {agreement_snapshot:'Vehicle #2\nDrawn Signature Image: data:image/png;base64,YQ==',
  agreement_hash:'original',signed_at:'2026-01-01T02:00:00Z'}
const rental = {...original,id:'booking',user_id:'renter',vehicle_id:'new'}
function client(previous = 'old') {
  const events = [
    {event_type:'vehicle_correction_note',event_payload:{original_signature_id:'sig'},created_at:'2026-01-03'},
    {event_type:'original_vehicle_correction',event_payload:{correction:true,vehicle_id:'new',previous_vehicle_id:previous},created_at:'2026-01-02'}
  ]
  const filters = {}
  return {from(){return this},eq(k,v){filters[k]=v;return this},select(){return this},in(){return this},
    order(){return {data:events}},single(){
      assert.deepEqual(filters,{rental_id:'booking',user_id:'renter',vehicle_id:'old',id:'sig'})
      return {data:original}
    }}
}
test('renders archived image and time on the original only',async()=>{
  const row=await pickupCorrection(client(),rental)
  const html=agreementMarkup(row.agreement_snapshot,row.signed_at)
  assert.ok(html.includes('Vehicle #2') && html.includes(row.signed_at) && html.includes('data:image/png;base64,YQ=='))
})
test('rejects a changed document, different vehicle or missing link',async()=>{
  for(const patch of [{agreement_hash:'changed'},{agreement_snapshot:'different'},{vehicle_id:'other'}])
    assert.equal(await pickupCorrection(client(),{...rental,...patch}),null)
  assert.equal(await pickupCorrection(client('new'),rental),null)
  assert.equal(await pickupCorrection({...client(),order:()=>({data:[]})},rental),null)
})

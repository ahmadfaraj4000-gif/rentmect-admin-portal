import test from 'node:test';
import assert from 'node:assert/strict';
import {agreementCopy} from '../src/lib/agreementCopy.js';
test('agreement download uses signer and dates, escapes content and preserves signature',()=>{
 const result=agreementCopy({agreement_signature_name:'Jane Smith',pickup_date:'2026-11-24',return_date:'2026-11-26',agreement_snapshot:'<script>test</script> Drawn Signature Image: data:image/png;base64,YQ=='});
 assert.equal(result.filename,'Jane Smith - Agreement - 2026-11-24 to 2026-11-26.html');
 assert.ok(result.html.includes('<title>Jane Smith - Agreement - 2026-11-24 to 2026-11-26</title>'));
 assert.ok(!result.html.includes('<script>'));assert.ok(result.html.includes('src="data:image/png;base64,YQ=="'));
 assert.throws(()=>agreementCopy({}));
});

import { AGREEMENT_TEXT } from '../src/rentalAgreement.js';
import { agreementMarkup, taxRateSuffix, unsignedPaperAgreement } from '../src/lib/agreementCopy.js';

test('saved details replace duplicate paper fields while preserving terms and signature evidence', () => {
  const snapshot = ['AUTO-FILLED RENTAL DETAILS', 'Renter Name: Taylor Example', 'Pickup Date/Time: Nov 24 at 10:30 AM',
    'Return Date/Time: Nov 26 at 10:30 AM', 'Tax Amount (9.35%): $18.70', 'Typed Signature: Taylor Example',
    '------------------------------------------------------------', AGREEMENT_TEXT].join('\n');
  const html = agreementMarkup(snapshot);
  assert.match(html, /Tax Amount \(9\.35%\)<\/dt><dd>\$18\.70/);
  assert.doesNotMatch(html, /Full Legal Name: ___|Rental Start Date: ___|Rental End Date: ___|Printed Name: ___/);
  assert.match(html, /<h3>Renter signature<\/h3><p>Taylor Example/);
  assert.match(html, /Company Representative: ___/);
  for (const line of AGREEMENT_TEXT.split('\n').filter(line => line.length > 100)) {
    assert.ok(html.includes(line.replaceAll('&', '&amp;').replaceAll("'", '&#39;')), line);
  }
  assert.match(agreementMarkup('LEGACY NOTE'), /<h3>LEGACY NOTE<\/h3>/);
  for (const [rate, label] of [[null,''],[0,' (0.00%)'],[0.0935,' (9.35%)'],['0.0635',' (6.35%)'],[0.0775,' (7.75%)']]) {
    assert.equal(taxRateSuffix(rate), label);
  }
});


test('unsigned print keeps the paper signature lines and omits electronic signing evidence', () => {
  const html = unsignedPaperAgreement(['AUTO-FILLED RENTAL DETAILS', 'Renter Name: Taylor Example',
    'Signed Snapshot Generated: today', 'Typed Signature: Pending', 'Signature Entry Method: pending',
    '------------------------------------------------------------', AGREEMENT_TEXT].join('\n'));
  assert.match(html, /Taylor Example/);
  assert.match(html, /Printed Name: ___/);
  assert.match(html, /Renter Signature: ___.*Date: ___/);
  assert.doesNotMatch(html, /Signed Snapshot Generated|Signature Entry Method|Electronic renter signature/);
});

import {fillAddendum} from '../src/workspace/addendum.js'
import {printableSnapshot} from '../src/lib/agreementCopy.js'
test('repeat signed values below the original header on paper, electronic and legacy copies',()=>{
 const details='AUTO-FILLED RENTAL DETAILS\nRenter Name: Sam Example\nTyped Signature: Sam Example\nVIN: TESTVIN\nSecurity Deposit: $321.00\nPickup Date/Time: Dec 15 at noon\nSigned Snapshot Generated: Dec 14\n----------------------\n'
 for(const paper of [true,false]){
  const filled=fillAddendum(AGREEMENT_TEXT,details,{starting_mileage:233},{},{paper,travel:'Prohibited',drivers:[{name:'Verified',status:'Approved',license:'AB1'},{name:'Unauthorised',status:'pending'}]})
  assert.match(filled,/Full Legal Name: Sam Example/)
  assert.match(filled,/OUT-OF-STATE TRAVEL\nProhibited/)
  assert.match(filled,/Verified · License AB1/)
  assert.doesNotMatch(filled,/Unauthorised/)
  assert.match(filled,paper?/Renter Signature: ___/:/Renter Signature: Sam Example · Dec 14/)
  assert.equal(agreementMarkup(details+filled,null,paper).split('TESTVIN').length,3)
 }
 const original=details+AGREEMENT_TEXT
 assert.match(printableSnapshot(original),/Full Legal Name: Sam Example/)
 assert.match(agreementMarkup(original),/Security Deposit: \$321.00/)
 assert.match(agreementMarkup(original),/Rental Start Date: Dec 15 at noon/)
 assert.ok(original.includes('Full Legal Name: ___'))
})

import {fieldCopy,bookingRate} from '../src/lib/fieldCopy.js'
test('draft fields go into the in-office addendum and cannot replace a known term or signature',()=>{
 const details='AUTO-FILLED RENTAL DETAILS\nRenter Name: Alex\nTyped Signature: Alex\nDaily Rate: $33.00\nSigned Snapshot Generated: today\n----------------------\n'
 const draft=details+fillAddendum(AGREEMENT_TEXT,details,{},{},{})
 const record={signed:false,answers:{odometer:'0',unlimited:'No',delivery:'0',rate:'888',name:'Other',travel:'Prohibited'}}
 const {text}=fieldCopy(draft,{record})
 assert.match(text,/Daily Rate: \$33.00/)
 assert.match(text,/Unlimited Mileage: No/)
 assert.match(text,/Odometer Out: 0/)
 assert.match(text,/Renter Signature: Alex/)
 assert.doesNotMatch(text,/Other|888|ADMIN SUPPLEMENT/)
 assert.match(text,/OUT-OF-STATE TRAVEL\nOut-of-state travel: Prohibited/)
})
test('legacy copies preserve the renter record and attribute signed additions',()=>{
 const source='AUTO-FILLED RENTAL DETAILS\nTyped Signature: Alex\n----------------------\n'+AGREEMENT_TEXT
 const record={signed:true,staff:'Staff',saved:'today',revision:1,answers:{unlimited:'Yes',unlimitedFee:'10',license:'XYZ',driver1:'Test'}}
 const {text}=fieldCopy(source,{record,rate:bookingRate([{daily_rate:0}])})
 assert.match(text,/Daily Rate: \$0.00 \[Booking record\]/)
 assert.match(text,/Unlimited Mileage Fee: \$10.00 \[Admin supplement\]/)
 assert.match(text,/Signed by \/s\/ Staff/)
 assert.match(text,/License #: XYZ/)
 assert.match(text,/Additional driver 1: Test/)
 assert.ok(source.includes('Unlimited Mileage: [ ] YES [ ] NO'))
 assert.ok(!fieldCopy(source,{record:{...record,answers:{}}}).text.includes('ADMIN SUPPLEMENT'))
})

import {rentalRate} from '../src/lib/fieldCopy.js'
test('single-rate base amount uses Eastern days and excludes fees, swaps and extensions',()=>{
 const r={id:'fixture',pickup_date:'2026-10-31',pickup_time:'9:00 PM',return_date:'2026-11-01',return_time:'9:00 PM',base_rental_total:33,rental_total:37.95}
 assert.equal(rentalRate(r,{}),'$33.00')
 assert.equal(rentalRate({...r,return_time:'9:01 PM'},{}),'$16.50')
 assert.equal(rentalRate(r,{swaps:[{}]}),'')
 assert.equal(rentalRate(r,{},[{rental_id:r.id,status:'activated'}]),'')
 assert.equal(rentalRate(r,{pricing_periods:[{daily_rate:40}]}),'$40.00')
})

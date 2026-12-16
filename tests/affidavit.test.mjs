import test from 'node:test'
import assert from 'node:assert/strict'
import {PDFDocument} from 'pdf-lib'
import {affidavitFields,affidavitDefinition} from '../src/workspace/affidavit.js'
import {affidavitPdf} from '../src/workspace/packetPdf.js'

const rental={agreement_snapshot:'AUTO-FILLED RENTAL DETAILS\nRenter Name: Signed Name\nAddress: Pending\nLicense Plate: ABC\n----------------------\nRENTAL ADDENDUM\nInsurance: See insurance record',
 profiles:{full_name:'Changed',address:'Sample address',email:'sample@example.invalid',drivers_license_number:'ABC123',insurance_provider:'Sample insurer'},vehicles:{plate_number:'XYZ'}}
test('affidavit uses the signed record first and fills absent fields from available data',()=>{
 const f=affidavitFields(rental)
 assert.equal(f.Renter,'Signed Name')
 assert.equal(f.Address,'Sample address')
 assert.equal(f.Plate,'ABC')
 assert.equal(f['License number'],'ABC123')
 assert.equal(f.Insurance,'Sample insurer')
 assert.equal(f['Incident date and time'],'')
})
test('branded affidavit includes signature in the document and caps output at two pages',async()=>{
 const f=affidavitFields(rental)
 const signed='2026-12-16T14:00:00Z'
 const definition=affidavitDefinition('TEST',f,'Representative',signed)
 assert.match(JSON.stringify(definition.content),/\/s\/ Representative/)
 assert.match(JSON.stringify(definition.header()),/data:image\/png/)
 for(const [facts,count] of [['One notice.',1],['Additional details. '.repeat(150),2]]){
  const bytes=await affidavitPdf('TEST',{...f,Facts:facts},'Representative',signed)
  assert.equal((await PDFDocument.load(bytes)).getPageCount(),count)
 }
 await assert.rejects(affidavitPdf('TEST',{...f,Facts:'line\n'.repeat(230)},'',''),/two pages/)
})

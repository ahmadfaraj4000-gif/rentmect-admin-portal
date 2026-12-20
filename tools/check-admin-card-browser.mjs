// Run node tools/card-preview.mjs first.
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:'chrome'});
try {
  for(const width of [390,1280])for(const legacy of [false,true]){
    const page=await browser.newPage({viewport:{width,height:840}});
    page.setDefaultTimeout(4000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    const click=name=>page.getByText(name,{exact:true}).first().click();
    const button=name=>page.getByRole('button',{name,exact:true});
    await page.goto('http://127.0.0.1:5187/tools/card-preview.html'+(legacy?'?legacy':''));
    await click('Take Payment');
    await click('Stripe payments');
    await click('Create Stripe Payment');
    await page.getByLabel('Simulated card').waitFor();
    await click('External payments');
    assert.equal(await page.locator('.admin-card').count(),0);
    await click('Stripe payments');
    await click('Create Stripe Payment');
    await page.keyboard.press('Escape');
    await click('Take Payment');
    await click('Stripe payments');
    await click('Create Stripe Payment');
    await page.getByLabel('Simulated card').selectOption('decline');
    await click('Pay $175.00');
    await page.getByText('Test card declined.').waitFor();
    await click('External payments');
    await page.locator('select:has(option[value="cash"])').selectOption('cash');
    if(legacy) await page.getByLabel('Amount received').fill('175.00');
    await page.getByText(/I confirm this/).click();
    await page.getByRole('button',{name:/^Record .*payment$/i}).click();
    await page.getByText(/external · \$175.00 received/).waitFor();
    await page.reload();
    await click('Take Payment');
    await click('Stripe payments');
    await click('Create Stripe Payment');
    await page.getByLabel('Simulated card').selectOption('processing');
    await click('Pay $175.00');
    await click('Check payment status');
    await page.getByText(/received through Stripe/).waitFor();
    assert.ok(await page.getByRole('tab',{name:'External payments'}).isDisabled());
    await button('Done').click();
    assert.ok(await button('Take Payment').isDisabled());
    if(!legacy){
      await page.reload();
      await click('Take Payment');
      await click('Stripe payments');
      await page.getByLabel('Stripe payment amount').fill('50.00');
      await click('Create Stripe Payment');
      await click('Pay $50.00');
      await button('Done').click();
      await click('Take Payment');
      await page.getByText(/Unsigned reservation · \$125.00 due/).waitFor();
      await page.locator('select:has(option[value="cash"])').selectOption('cash');
      await page.getByText(/I confirm this/).click();
      await click('Record payment');
      await page.getByText(/external · \$125.00 received/).waitFor();
      assert.ok(await button('Take Payment').isDisabled());
    }
    assert.deepEqual(errors,[]);
    await page.close();
    console.log('PASS',width,legacy?'legacy':'flexible');
  }
}finally{await browser.close();}

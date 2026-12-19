import test from 'node:test';
import assert from 'node:assert/strict';
import { isStripeCheckout } from '../src/lib/stripeCheckout.js';

test('only Stripe hosted checkout can be opened, copied or displayed as a payment link', () => {
  assert.ok(isStripeCheckout('https://checkout.stripe.com/c/pay/cs_test#token'));
  for (const url of [null, '', 'https://login.rentmect.com/?preview=1',
    'https://checkout.stripe.com.example.com/pay','https://checkout.stripe.com@example.com/pay',
    'http://checkout.stripe.com/pay']) assert.equal(isStripeCheckout(url), false);
});

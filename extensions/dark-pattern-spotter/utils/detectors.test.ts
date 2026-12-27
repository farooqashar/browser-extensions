import { describe, expect, it } from 'vitest';
import {
  countdownFinding, detectConfirmshaming, detectCountdown, detectPrechecked, detectScarcity,
  isCheckoutPath, observeTimer, pageKey,
} from './detectors';

describe('countdown detection', () => {
  it.each([
    ['00:14:59', '', 899],
    ['14m 59s', '', 899],
    ['1 hour 2 minutes and 3 seconds', '', 3723],
    ['Ends in 09:42', '', 582],
    ['14 : 59', 'Flash sale · limited time', 899],
    ['Cart reserved · 00:00', '', 0],
  ])('detects %s', (text, nearby, seconds) => {
    expect(detectCountdown(text, nearby)).toMatchObject({ category: 'countdown', severity: 'medium', seconds });
  });

  it.each(['', 'Call at 09:42 tomorrow', 'Offer ends 00:99:99', 'Flash sale: 14m 75s', 'Version 2.14.59'])('rejects %j', (text) => {
    expect(detectCountdown(text)).toBeUndefined();
  });

  it('keys pages by origin, path, and query but ignores the hash', () => {
    expect(pageKey('https://shop.example:8443/order?coupon=YES#checkout')).toBe('https://shop.example:8443/order?coupon=YES');
    expect(pageKey('https://shop.example:8443/order?coupon=OTHER')).not.toBe(pageKey('https://shop.example:8443/order?coupon=YES'));
  });

  it('upgrades a reset or a frozen countdown detected across reloads', () => {
    const previous = observeTimer(undefined, { documentId: 'first', seconds: 570, observedAt: 10_000 });
    const jumped = observeTimer(previous, { documentId: 'second', seconds: 600, observedAt: 11_000 });
    const restarted = observeTimer(previous, { documentId: 'second', seconds: 570, observedAt: 15_000 });
    expect(jumped.resetting).toBe(true);
    expect(restarted.resetting).toBe(true);
    expect(countdownFinding(detectCountdown('Ends in 10:00')!, jumped.resetting))
      .toMatchObject({ title: 'Resetting countdown timer', severity: 'high' });
    expect(observeTimer(jumped, { documentId: 'second', seconds: 599, observedAt: 12_000 }).resetting).toBe(true);
  });

  it('does not upgrade a real deadline, a same-document update, or a new offer much later', () => {
    const previous = observeTimer(undefined, { documentId: 'first', seconds: 570, observedAt: 10_000 });
    expect(observeTimer(previous, { documentId: 'second', seconds: 565, observedAt: 15_000 }).resetting).toBe(false);
    expect(observeTimer(previous, { documentId: 'first', seconds: 600, observedAt: 11_000 }).resetting).toBe(false);
    expect(observeTimer(previous, { documentId: 'second', seconds: 900, observedAt: 3_600_000 }).resetting).toBe(false);
  });
});

describe('pre-checked opt-ins', () => {
  const checked = { checked: true, userInteracted: false, inOptInContext: true };

  it.each(['Send newsletter updates', 'Add a protection plan', 'Enable auto-renewal', 'Receive third-party SMS offers', 'Include a tip'])('flags %s', (label) => {
    expect(detectPrechecked({ ...checked, label })).toMatchObject({ category: 'prechecked', severity: 'high' });
  });

  it.each(['Same as shipping address', 'Agree to the terms', 'Show password', ''])('does not flag %j', (label) => {
    expect(detectPrechecked({ ...checked, label })).toBeUndefined();
  });

  it.each([
    'Do not send marketing emails', 'Don’t send promotions', 'Opt out of SMS', 'Opt-out of offers',
    'Unsubscribe from newsletter', 'Decline insurance', 'No marketing emails', 'Stop sending updates',
  ])('does not flag an opt-out: %s', (label) => {
    expect(detectPrechecked({ ...checked, label })).toBeUndefined();
  });

  it('flags a scripted checkbox checked after the first scan, not a manual opt-in', () => {
    const input = { ...checked, label: 'Join our newsletter' };
    expect(detectPrechecked({ ...input, checked: false })).toBeUndefined();
    expect(detectPrechecked(input)).toBeDefined();
    expect(detectPrechecked({ ...input, userInteracted: true })).toBeUndefined();
    expect(detectPrechecked({ ...input, checked: false })).toBeUndefined();
    expect(detectPrechecked({ ...input, inOptInContext: false })).toBeUndefined();
  });

  it('identifies common checkout and signup paths', () => {
    expect(['/checkout', '/sign-up/', '/account/orders/5', '/shop/basket'].every(isCheckoutPath)).toBe(true);
    expect(isCheckoutPath('/articles/cartography')).toBe(false);
  });
});

describe('pressure and confirmshaming', () => {
  it.each(['Only 2 left in stock!', '17 people are viewing this right now', 'High demand'])('flags scarcity: %s', (text) => {
    expect(detectScarcity(text)).toMatchObject({ category: 'scarcity', severity: 'medium', snippet: text });
  });

  it.each(['No thanks, I hate saving money', 'No, I prefer paying full price', 'I don’t want to save'])('flags confirmshaming: %s', (text) => {
    expect(detectConfirmshaming(text)).toMatchObject({ category: 'confirmshaming', severity: 'high', snippet: text });
  });

  it('ignores neutral copy', () => {
    expect(detectScarcity('2 items are in your basket')).toBeUndefined();
    expect(detectConfirmshaming('No thanks, continue without saving')).toBeUndefined();
  });
});

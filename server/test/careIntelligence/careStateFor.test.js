import { careStateFor } from '../../lib/careIntelligence/careFamilyFacts.js';

const F = 'dental_care';
const row = (status, reason = null) => ({ care_family: F, status, care_closed_reason: reason });

describe('careStateFor (01B, R-036)', () => {
  test('no rows is none', () => {
    expect(careStateFor([], F)).toBe('none');
  });

  test('active wins over closed history regardless of order', () => {
    expect(careStateFor([row('closed', 'ended'), row('active')], F)).toBe('active');
    expect(careStateFor([row('active'), row('closed', 'stopped_by_user')], F)).toBe('active');
  });

  test('paused wins over closed history', () => {
    expect(careStateFor([row('closed', 'stopped_by_user'), row('paused')], F)).toBe('paused');
  });

  test('closed reports ended or stopped_by_user', () => {
    expect(careStateFor([row('closed', 'ended')], F)).toBe('closed_ended');
    expect(careStateFor([row('closed', 'ended'), row('closed', 'stopped_by_user')], F)).toBe('closed_stopped');
  });

  test('rows of other families are ignored', () => {
    expect(careStateFor([{ care_family: 'other', status: 'active' }], F)).toBe('none');
  });
});

describe('one-off items and unknown rules (review fixes)', () => {
  test('an active one-off row does not set active care', () => {
    expect(careStateFor([{ care_family: F, status: 'active', frequency: 'once' }], F)).toBe('none');
  });

  test('a recurring row still wins over a one-off row', () => {
    expect(careStateFor([
      { care_family: F, status: 'active', frequency: 'once' },
      { care_family: F, status: 'paused', frequency: 'monthly' },
    ], F)).toBe('paused');
  });
});

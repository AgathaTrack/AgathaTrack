import {
  authorizeIntelligence,
  INTELLIGENCE_ACTION as A,
  INTELLIGENCE_ROLE as R,
} from '../../lib/careIntelligence/intelligenceAuthority.js';

// Expected cells from the canonical role × action matrix (D-024, D-028).
const SHARED = [A.RECEIVES_INBOX, A.ACCEPT, A.NOT_RELEVANT_PET, A.DISMISS_SAFEGUARD, A.COMPLETE_WELFARE];

describe('authorizeIntelligence matrix (R-034)', () => {
  test('owner, co-parent and household full access may take every shared decision', () => {
    for (const role of [R.OWNER, R.CO_PARENT, R.HOUSEHOLD_FULL]) {
      for (const action of [A.SEES, A.PERSONAL_FEEDBACK, ...SHARED]) {
        expect(authorizeIntelligence(role, action)).toBe(true);
      }
    }
  });

  test('personal-feedback roles see and give personal feedback but take no shared decision', () => {
    for (const role of [R.FOSTER, R.HOUSEHOLD_LOG_CARE, R.CARER, R.ABSENCE_GUEST, R.ORG_VIEWER]) {
      expect(authorizeIntelligence(role, A.SEES)).toBe(true);
      expect(authorizeIntelligence(role, A.PERSONAL_FEEDBACK)).toBe(true);
      for (const action of SHARED) {
        expect(authorizeIntelligence(role, action)).toBe(false);
      }
    }
  });

  test('no access, unknown role or unknown action is denied', () => {
    expect(authorizeIntelligence(R.NONE, A.SEES)).toBe(false);
    expect(authorizeIntelligence('mystery', A.SEES)).toBe(false);
    expect(authorizeIntelligence(R.OWNER, 'delete_everything')).toBe(false);
  });

  test('prototype keys are denied, not thrown', () => {
    for (const key of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) {
      expect(authorizeIntelligence(R.OWNER, key)).toBe(false);
    }
  });
});

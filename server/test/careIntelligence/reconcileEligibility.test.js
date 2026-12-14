import { v4 as uuidv4 } from 'uuid';

import {
  WITHDRAWN_INELIGIBLE_OUTCOME,
  WITHDRAWN_INELIGIBLE_STATUS,
} from '../../lib/careIntelligence/eligibility.js';
import { reconcilePetIntelligenceEligibility } from '../../lib/careIntelligence/reconcileEligibility.js';

describe('reconcilePetIntelligenceEligibility', () => {
  it('withdraws pending rhythm, welfare, safeguards and archives inbox when memorialised', async () => {
    const petId = uuidv4();
    const updates = [];
    const pool = {
      query: async (sql, params) => {
        updates.push({ sql, params });
        if (sql.includes('DELETE FROM care_safeguards')) return { rows: [] };
        if (sql.includes('UPDATE notifications')) return { rows: [] };
        return { rows: [] };
      },
    };
    await reconcilePetIntelligenceEligibility(pool, {
      id: petId,
      species: 'dog',
      passed_away: true,
    });
    expect(updates.some((u) => u.sql.includes('care_recommendations') && u.params[0] === WITHDRAWN_INELIGIBLE_STATUS)).toBe(true);
    expect(updates.some((u) => u.sql.includes('welfare_suggestions') && u.params[0] === WITHDRAWN_INELIGIBLE_OUTCOME)).toBe(true);
    expect(updates.some((u) => u.sql.includes('DELETE FROM care_safeguards'))).toBe(true);
    expect(updates.some((u) => u.sql.includes('UPDATE notifications'))).toBe(true);
  });

  it('withdraws only cat/dog rules for rabbit species', async () => {
    const petId = uuidv4();
    const updates = [];
    const pool = {
      query: async (sql, params) => {
        updates.push({ sql });
        return { rows: [] };
      },
    };
    await reconcilePetIntelligenceEligibility(pool, {
      id: petId,
      species: 'rabbit',
      passed_away: false,
    });
    expect(updates.some((u) => u.sql.includes('care_recommendations'))).toBe(true);
    expect(updates.some((u) => u.sql.includes('DELETE FROM care_safeguards'))).toBe(true);
    expect(updates.some((u) => u.sql.includes('welfare_suggestions'))).toBe(true);
    const microchipWithdraw = updates.some(
      (u) => u.sql.includes('welfare_suggestions')
        && u.params?.[2]?.includes('microchip'),
    );
    expect(microchipWithdraw).toBe(false);
  });
});
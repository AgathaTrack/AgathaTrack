import { describe, expect, it } from '@jest/globals';

import { withPeopleAccess } from '../lib/pets/petPeopleAccess.js';

const noGrant = {
  id: 'pet-1',
  is_owner: false,
  household_access_tier: null,
  temporary_care_until: null,
  has_direct_grant: false,
  is_org_viewer: false,
};
const poolReturning = (row) => ({ query: async () => ({ rows: [row] }) });

describe('withPeopleAccess', () => {
  it('drops a pet whose access ended after it was selected', async () => {
    const pets = await withPeopleAccess(poolReturning(noGrant), [{ id: 'pet-1' }], 'user-1');
    expect(pets).toEqual([]);
  });

  it('keeps a pet that still has a direct grant', async () => {
    const pool = poolReturning({ ...noGrant, has_direct_grant: true });
    const pets = await withPeopleAccess(pool, [{ id: 'pet-1' }], 'user-1');
    expect(pets).toHaveLength(1);
  });
});

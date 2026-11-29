import { HOUSEHOLD_TIER_FULL, HOUSEHOLD_TIER_LOG } from '../../lib/households/constants.js';
import {
  detectGuestAccessWiden,
  userCanGrantAbsenceGuestForPet,
  userHasActiveAbsenceGuestAccess,
  usersCanGrantAbsenceGuestForPets,
} from '../../lib/people/absenceGuestGrants.js';

describe('detectGuestAccessWiden', () => {
  it('requires confirm when dates extend with active grants', () => {
    const result = detectGuestAccessWiden({
      existing: { ends_on: '2026-10-01' },
      newStartsOn: '2026-09-20',
      newEndsOn: '2026-10-05',
      oldPetIds: ['p1'],
      newPetIds: ['p1'],
      hasActiveGrants: true,
    });
    expect(result.needsConfirm).toBe(true);
    expect(result.extendsDates).toBe(true);
  });

  it('requires confirm when pets are added with active grants', () => {
    const result = detectGuestAccessWiden({
      existing: { ends_on: '2026-10-01' },
      newStartsOn: '2026-09-20',
      newEndsOn: '2026-10-01',
      oldPetIds: ['p1'],
      newPetIds: ['p1', 'p2'],
      hasActiveGrants: true,
    });
    expect(result.needsConfirm).toBe(true);
    expect(result.addedPetIds).toEqual(['p2']);
  });

  it('skips confirm when no active grants', () => {
    const result = detectGuestAccessWiden({
      existing: { ends_on: '2026-10-01' },
      newStartsOn: '2026-09-20',
      newEndsOn: '2026-10-05',
      oldPetIds: ['p1'],
      newPetIds: ['p1', 'p2'],
      hasActiveGrants: false,
    });
    expect(result.needsConfirm).toBe(false);
  });
});

describe('usersCanGrantAbsenceGuestForPets', () => {
  const USER = 'user-1';
  const PET_OWNER = 'pet-owned';
  const PET_CO = 'pet-coparent';
  const PET_FULL = 'pet-household-full';
  const PET_LOG = 'pet-household-log';
  const PET_NONE = 'pet-none';

  function makeGrantPool({ owned = [], coParent = [], householdTierByPet = {} }) {
    let queryCount = 0;
    const pool = {
      get queryCount() {
        return queryCount;
      },
      async query(sql, params = []) {
        queryCount += 1;
        if (sql.includes('FROM pets WHERE id = ANY')) {
          const [ids, uid] = params;
          if (uid !== USER) return { rows: [] };
          return { rows: ids.filter((id) => owned.includes(id)).map((id) => ({ id })) };
        }
        if (sql.includes('FROM pet_access') && sql.includes('ANY')) {
          const [ids, uid, role] = params;
          if (uid !== USER || role !== 'co_parent') return { rows: [] };
          return {
            rows: ids.filter((id) => coParent.includes(id)).map((pet_id) => ({ pet_id })),
          };
        }
        if (sql.includes('household_pets') && sql.includes('ANY')) {
          const [ids, uid, tier] = params;
          if (uid !== USER || tier !== HOUSEHOLD_TIER_FULL) return { rows: [] };
          return {
            rows: ids
              .filter((id) => householdTierByPet[id] === HOUSEHOLD_TIER_FULL)
              .map((pet_id) => ({ pet_id })),
          };
        }
        return { rows: [] };
      },
    };
    return pool;
  }

  it('marks owner, co-parent, and household full; not log-only or unrelated pets', async () => {
    const pool = makeGrantPool({
      owned: [PET_OWNER],
      coParent: [PET_CO],
      householdTierByPet: {
        [PET_FULL]: HOUSEHOLD_TIER_FULL,
        [PET_LOG]: HOUSEHOLD_TIER_LOG,
      },
    });
    const all = [PET_OWNER, PET_CO, PET_FULL, PET_LOG, PET_NONE, PET_OWNER];
    const map = await usersCanGrantAbsenceGuestForPets(pool, all, USER);
    expect(pool.queryCount).toBe(3);
    expect(map.get(PET_OWNER)).toBe(true);
    expect(map.get(PET_CO)).toBe(true);
    expect(map.get(PET_FULL)).toBe(true);
    expect(map.get(PET_LOG)).toBe(false);
    expect(map.get(PET_NONE)).toBe(false);
  });

  it('userCanGrantAbsenceGuestForPet matches the batch map for one id', async () => {
    const pool = makeGrantPool({ owned: [PET_OWNER] });
    expect(await userCanGrantAbsenceGuestForPet(pool, PET_OWNER, USER)).toBe(true);
    expect(await userCanGrantAbsenceGuestForPet(pool, PET_NONE, USER)).toBe(false);
    expect(await userCanGrantAbsenceGuestForPet(pool, PET_OWNER, '')).toBe(false);
  });
});

describe('userHasActiveAbsenceGuestAccess', () => {
  it('queries active in-window grants', async () => {
    let capturedSql = '';
    const pool = {
      query: async (sql) => {
        capturedSql = sql;
        return { rows: [{ id: 1 }] };
      },
    };
    const ok = await userHasActiveAbsenceGuestAccess(pool, 'pet-1', 'user-1');
    expect(ok).toBe(true);
    expect(capturedSql).toContain('planned_absence_guest_grants');
    expect(capturedSql).toContain('BETWEEN pa.starts_on AND pa.ends_on');
  });
});

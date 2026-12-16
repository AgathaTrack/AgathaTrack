import { resolveIntelligenceRole } from '../../lib/careIntelligence/intelligenceRole.js';
import { authorizeIntelligence, INTELLIGENCE_ACTION as A, INTELLIGENCE_ROLE as R } from '../../lib/careIntelligence/intelligenceAuthority.js';

// Fake db: answers the access queries petAccess.js and its grant helpers issue.
// Mock pool only: real-PostgreSQL authority tests (CIM-22) are still to come.
function fakeDb({
  owns = false,
  canAccess = false,
  grant = null,
  householdTier = null,
  guest = false,
  org = false,
} = {}) {
  return {
    query: async (sql) => {
      if (sql.includes('FROM pets WHERE id')) return { rows: owns ? [{}] : [] };
      if (sql.includes('SELECT role FROM pet_access')) return { rows: grant ? [{ role: grant }] : [] };
      if (sql.includes('hm.access_tier')) return { rows: householdTier ? [{ access_tier: householdTier }] : [] };
      if (sql.includes('planned_absence_guest_grants')) return { rows: guest ? [{}] : [] };
      if (sql.includes('organization_users')) return { rows: org ? [{}] : [] };
      if (sql.includes('FROM pet_access')) return { rows: canAccess ? [{}] : [] };
      return { rows: [] };
    },
  };
}

describe('resolveIntelligenceRole (01D P1, fail closed)', () => {
  test('no current access resolves to NONE, whatever the grant says', async () => {
    expect(await resolveIntelligenceRole(fakeDb({ canAccess: false, grant: 'co_parent' }), 'p', 'u')).toBe(R.NONE);
  });

  test('owner, co-parent, foster and carer map to their matrix roles', async () => {
    expect(await resolveIntelligenceRole(fakeDb({ owns: true, canAccess: true }), 'p', 'u')).toBe(R.OWNER);
    expect(await resolveIntelligenceRole(fakeDb({ canAccess: true, grant: 'co_parent' }), 'p', 'u')).toBe(R.CO_PARENT);
    expect(await resolveIntelligenceRole(fakeDb({ canAccess: true, grant: 'foster' }), 'p', 'u')).toBe(R.FOSTER);
    expect(await resolveIntelligenceRole(fakeDb({ canAccess: true, grant: 'carer' }), 'p', 'u')).toBe(R.CARER);
  });

  test('household full access maps to household_full and may take shared decisions', async () => {
    const role = await resolveIntelligenceRole(fakeDb({ householdTier: 'full_access' }), 'p', 'u');
    expect(role).toBe(R.HOUSEHOLD_FULL);
    expect(authorizeIntelligence(role, A.ACCEPT)).toBe(true);
    expect(authorizeIntelligence(role, A.NOT_RELEVANT_PET)).toBe(true);
  });

  test('household can-log-care maps to household_log_care: view and personal feedback only', async () => {
    const role = await resolveIntelligenceRole(fakeDb({ householdTier: 'can_log_care' }), 'p', 'u');
    expect(role).toBe(R.HOUSEHOLD_LOG_CARE);
    expect(authorizeIntelligence(role, A.SEES)).toBe(true);
    expect(authorizeIntelligence(role, A.PERSONAL_FEEDBACK)).toBe(true);
    expect(authorizeIntelligence(role, A.ACCEPT)).toBe(false);
  });

  test('active absence guest maps to absence_guest: view and personal feedback only', async () => {
    const role = await resolveIntelligenceRole(fakeDb({ guest: true }), 'p', 'u');
    expect(role).toBe(R.ABSENCE_GUEST);
    expect(authorizeIntelligence(role, A.PERSONAL_FEEDBACK)).toBe(true);
    expect(authorizeIntelligence(role, A.ACCEPT)).toBe(false);
  });

  test('expired or revoked absence guest grant resolves to NONE', async () => {
    expect(await resolveIntelligenceRole(fakeDb({ guest: false }), 'p', 'u')).toBe(R.NONE);
  });

  test('organisation pet viewer maps to org_viewer: view and personal feedback only', async () => {
    const role = await resolveIntelligenceRole(fakeDb({ org: true }), 'p', 'u');
    expect(role).toBe(R.ORG_VIEWER);
    expect(authorizeIntelligence(role, A.SEES)).toBe(true);
    expect(authorizeIntelligence(role, A.ACCEPT)).toBe(false);
  });

  test('stronger shared-decision role wins when several grants apply', async () => {
    expect(await resolveIntelligenceRole(fakeDb({ canAccess: true, grant: 'co_parent', householdTier: 'full_access' }), 'p', 'u')).toBe(R.CO_PARENT);
    expect(await resolveIntelligenceRole(fakeDb({ canAccess: true, grant: 'carer', householdTier: 'full_access' }), 'p', 'u')).toBe(R.HOUSEHOLD_FULL);
    expect(await resolveIntelligenceRole(fakeDb({ canAccess: true, grant: 'carer', householdTier: 'can_log_care' }), 'p', 'u')).toBe(R.CARER);
  });

  test('unmapped access stays denied for shared decisions', async () => {
    const role = await resolveIntelligenceRole(fakeDb({ canAccess: true, grant: 'something_new' }), 'p', 'u');
    expect(role).toBe(R.NONE);
    expect(authorizeIntelligence(role, A.ACCEPT)).toBe(false);
  });

  test('missing ids resolve to NONE', async () => {
    expect(await resolveIntelligenceRole(fakeDb({ owns: true, canAccess: true }), null, 'u')).toBe(R.NONE);
  });
});

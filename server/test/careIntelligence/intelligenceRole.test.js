import { resolveIntelligenceRole } from '../../lib/careIntelligence/intelligenceRole.js';
import { authorizeIntelligence, INTELLIGENCE_ACTION as A, INTELLIGENCE_ROLE as R } from '../../lib/careIntelligence/intelligenceAuthority.js';

// Fake db: answers the access queries petAccess.js issues.
function fakeDb({ owns = false, canAccess = false, grant = null } = {}) {
  return {
    query: async (sql) => {
      if (sql.includes('FROM pets WHERE id')) return { rows: owns ? [{}] : [] };
      if (sql.includes('SELECT role FROM pet_access')) return { rows: grant ? [{ role: grant }] : [] };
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

  test('unmapped access stays denied for shared decisions', async () => {
    const role = await resolveIntelligenceRole(fakeDb({ canAccess: true, grant: 'something_new' }), 'p', 'u');
    expect(role).toBe(R.NONE);
    expect(authorizeIntelligence(role, A.ACCEPT)).toBe(false);
  });

  test('missing ids resolve to NONE', async () => {
    expect(await resolveIntelligenceRole(fakeDb({ owns: true, canAccess: true }), null, 'u')).toBe(R.NONE);
  });
});

import { buildUserDataExport, exportAuditMetadata } from '../lib/gdprUserExport.js';

describe('gdprUserExport', () => {
  const userId = 'user-1';

  function poolReturning(rowsBySqlFragment) {
    return {
      query: jest.fn(async (sql) => {
        for (const [fragment, rows] of Object.entries(rowsBySqlFragment)) {
          if (sql.includes(fragment)) {
            return { rows };
          }
        }
        return { rows: [] };
      }),
    };
  }

  it('includes support tickets for the user and normalised email match', async () => {
    const signedOutTicket = { id: 't-2', user_id: null, reporter_email_normalised: 'user@example.com' };
    const pool = poolReturning({
      'SELECT email FROM users': [{ email: 'User+alias@Example.com' }],
      'FROM support_tickets': [signedOutTicket],
    });

    const data = await buildUserDataExport(pool, userId);
    expect(data.support_tickets).toEqual([signedOutTicket]);

    const ticketQuery = pool.query.mock.calls.find(([sql]) => sql.includes('FROM support_tickets'));
    expect(ticketQuery[1]).toEqual([userId, 'user@example.com']);
  });

  it('includes pet-scoped intelligence state for the user\'s pets', async () => {
    const recommendation = { id: 'cr-1', pet_id: 'pet-1' };
    const welfare = { id: 'ws-1', pet_id: 'pet-1' };
    const safeguard = { id: 'cs-1', pet_id: 'pet-1' };
    const pool = poolReturning({
      'SELECT email FROM users': [{ email: 'user@example.com' }],
      'FROM care_recommendations': [recommendation],
      'FROM welfare_suggestions': [welfare],
      'FROM care_safeguards': [safeguard],
    });

    const data = await buildUserDataExport(pool, userId);

    expect(data.care_recommendations).toEqual([recommendation]);
    expect(data.welfare_suggestions).toEqual([welfare]);
    expect(data.care_safeguards).toEqual([safeguard]);

    for (const table of ['care_recommendations', 'welfare_suggestions', 'care_safeguards']) {
      const call = pool.query.mock.calls.find(([sql]) => sql.includes(`FROM ${table}`));
      expect(call[0]).toContain('pet_id IN (SELECT id FROM pets WHERE user_id = $1)');
      expect(call[1]).toEqual([userId]);
    }
  });

  it('includes CARE ledger tables scoped via care_items.user_id', async () => {
    const occurrence = { id: 'occ-1', health_entry_id: 'he-1' };
    const scheduleEvent = { id: 'cse-1', health_entry_id: 'he-1', event_type: 'completed' };
    const absenceResolution = {
      id: 'har-1',
      health_entry_id: 'he-1',
      planned_absence_id: 'pa-1',
      decision: 'keep_date',
    };

    const pool = poolReturning({
      'SELECT email FROM users': [{ email: 'user@example.com' }],
      'FROM care_items WHERE user_id': [{ id: 'he-1' }],
      'FROM care_occurrences ho': [occurrence],
      'FROM care_schedule_events cse': [scheduleEvent],
      'FROM health_entry_absence_resolutions hear': [absenceResolution],
    });

    const data = await buildUserDataExport(pool, userId);

    expect(data.health_occurrences).toEqual([occurrence]);
    expect(data.care_schedule_events).toEqual([scheduleEvent]);
    expect(data.health_entry_absence_resolutions).toEqual([absenceResolution]);

    const occurrenceQuery = pool.query.mock.calls.find(([sql]) =>
      sql.includes('FROM care_occurrences ho'),
    );
    expect(occurrenceQuery[1]).toEqual([userId]);

    const audit = exportAuditMetadata({
      pets: [],
      vets: [],
      health_entries: [],
      health_occurrences: [occurrence],
      care_schedule_events: [scheduleEvent, scheduleEvent],
      health_entry_absence_resolutions: [],
      health_issues: [],
      weight_entries: [],
      notifications: [],
      organizations: [],
      pet_access: [],
      pet_share_links: [],
    });
    expect(audit.health_occurrence_count).toBe(1);
    expect(audit.care_schedule_event_count).toBe(2);
    expect(audit.health_entry_absence_resolution_count).toBe(0);
  });

  it('does not query retired health_history', async () => {
    const pool = poolReturning({
      'SELECT email FROM users': [{ email: 'user@example.com' }],
    });
    const data = await buildUserDataExport(pool, userId);
    expect(data).not.toHaveProperty('health_history');
    const historyQuery = pool.query.mock.calls.find(([sql]) =>
      sql.includes('health_history'),
    );
    expect(historyQuery).toBeUndefined();
  });
});

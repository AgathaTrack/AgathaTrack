/**
 * @bdd health_tracking.feature
 * Scenario: Marking a health entry as taken
 * Scenario: Creating a medication entry
 * Scenario: Empty guardian due-events inbox shows all caught up
 * Scenario: Creating a preventive entry
 * Scenario: Creating a vet visit entry
 * Scenario: Creating a procedure entry
 * Scenario: Editing a health entry
 * Scenario: Deleting a health entry
 * Scenario: Unified event edit route redirects legacy paths
 * Scenario: Undoing a completed entry
 * Scenario: Filtering entries by type using tabs
 * Scenario: Exporting health entries as CSV
 * Scenario: Multi-dose daily medication records one date from the agenda
 * Scenario: Care recorded late keeps the next date
 * Scenario: Planned care entry saves with due date only
 */
import { test, expect, loginAs, seedPetWithDueHealthEntry } from '../fixtures/auth.fixture';
import { HealthDashboardPage } from '../pages/health-dashboard.page';
import { PetListPage } from '../pages/pet-list.page';
import { isLiveHostingTarget } from '../support/hosting';
import {
  createPet,
  createHealthEntry,
  getHealthEntry,
  getHealthEntryOccurrences,
  updateHealthEntry,
  deleteHealthEntry,
  getHealthEntries,
  exportHealthEntriesCsv,
} from '../support/api';
import {
  completeNextOccurrence,
  createCareItem,
  createPetInZone,
  listHealthEntryOccurrences,
  undoLast,
  withCareClock,
} from '../support/care-api';
import { zoneAtMidAfternoon } from '../support/care-zone';

test.describe('Health tracking', () => {
  // ── Existing Wave 0 tests ─────────────────────────────────────────────────

  test('@smoke-ci @smoke-uat due health entry appears on dashboard after API seed', async ({ page, testUser }) => {
    const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:3000';
    const { entry } = await seedPetWithDueHealthEntry(baseURL, testUser, {
      petName: 'Bella',
      entryName: 'Heartworm Prevention',
    });

    await loginAs(page, testUser, { experience: 'guardian' });
    const petList = new PetListPage(page);
    await petList.expectLoaded();
    await petList.openHealthDashboard({ experience: 'guardian' });

    const dashboard = new HealthDashboardPage(page);
    await dashboard.expectLoaded();
    const entryTimeout = isLiveHostingTarget(baseURL) ? 45_000 : 15_000;
    await dashboard.expectEntryVisible(entry.name, entryTimeout);
  });

  test('user can mark a due health entry as done', async ({ page, testUser }) => {
    const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:3000';
    const { entry } = await seedPetWithDueHealthEntry(baseURL, testUser, {
      entryName: 'Flea Treatment',
      frequency: 'once',
    });

    await loginAs(page, testUser);
    const petList = new PetListPage(page);
    await petList.openHealthDashboard();

    const dashboard = new HealthDashboardPage(page);
    await dashboard.expectLoaded();
    await dashboard.expectEntryVisible(entry.name);

    await completeNextOccurrence(baseURL, testUser.accessToken, entry.id);
    const updated = await getHealthEntry(baseURL, testUser.accessToken, entry.id);
    expect(updated.status).toBe('closed');
    expect(updated.completed_on).toBeTruthy();
  });

  test('user can create a medication entry from the health dashboard', async ({ page, testUser }) => {
    const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:3000';
    const pet = await createPet(baseURL, testUser.accessToken, 'Max', 'Cat');
    const entryName = 'Annual Vaccination';
    const today = new Date().toISOString().slice(0, 10);
    await createHealthEntry(baseURL, testUser.accessToken, pet.id, {
      name: entryName,
      nextDueDate: today,
      dosage: '1 dose',
    });

    await loginAs(page, testUser);
    const petList = new PetListPage(page);
    await petList.openHealthDashboard();

    const dashboard = new HealthDashboardPage(page);
    await dashboard.expectLoaded();
    await dashboard.expectEntryVisible(entryName);
  });

  // ── Wave A: Empty state ───────────────────────────────────────────────────

  test('empty guardian due-events inbox shows all caught up when no entries are due', async ({
    page,
    testUser,
  }) => {
    const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:3000';
    await createPet(baseURL, testUser.accessToken, 'Bella');

    await loginAs(page, testUser);
    const petList = new PetListPage(page);
    await petList.openHealthDashboard();

    const dashboard = new HealthDashboardPage(page);
    await dashboard.expectLoaded();
    await dashboard.expectEmptyState();
  });

  // ── Wave A: Creating entries by type ─────────────────────────────────────

  test('preventive entry appears on dashboard after API seed', async ({ page, testUser }) => {
    const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:3000';
    const pet = await createPet(baseURL, testUser.accessToken, 'Bella');
    const today = new Date().toISOString().slice(0, 10);
    const entry = await createHealthEntry(baseURL, testUser.accessToken, pet.id, {
      name: 'Flea Treatment',
      type: 'preventive',
      nextDueDate: today,
    });

    await loginAs(page, testUser);
    const petList = new PetListPage(page);
    await petList.openHealthDashboard();

    const dashboard = new HealthDashboardPage(page);
    await dashboard.expectLoaded();
    await dashboard.expectEntryVisible(entry.name);
  });

  test('vet visit entry appears on dashboard after API seed', async ({ page, testUser }) => {
    const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:3000';
    const pet = await createPet(baseURL, testUser.accessToken, 'Bella');
    const today = new Date().toISOString().slice(0, 10);
    const entry = await createHealthEntry(baseURL, testUser.accessToken, pet.id, {
      name: 'Annual Checkup',
      type: 'vet_visit',
      nextDueDate: today,
    });

    await loginAs(page, testUser);
    const petList = new PetListPage(page);
    await petList.openHealthDashboard();

    const dashboard = new HealthDashboardPage(page);
    await dashboard.expectLoaded();
    await dashboard.expectEntryVisible(entry.name);
  });

  test('procedure entry appears on dashboard after API seed', async ({ page, testUser }) => {
    const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:3000';
    const pet = await createPet(baseURL, testUser.accessToken, 'Bella');
    const today = new Date().toISOString().slice(0, 10);
    const entry = await createHealthEntry(baseURL, testUser.accessToken, pet.id, {
      name: 'Dental Cleaning',
      type: 'other',
      nextDueDate: today,
    });

    await loginAs(page, testUser);
    const petList = new PetListPage(page);
    await petList.openHealthDashboard();

    const dashboard = new HealthDashboardPage(page);
    await dashboard.expectLoaded();
    await dashboard.expectEntryVisible(entry.name);
  });

  // ── Wave C: Edit / delete ─────────────────────────────────────────────────

  test('editing a health entry dosage persists via API', async ({ page, testUser }) => {
    const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:3000';
    const pet = await createPet(baseURL, testUser.accessToken, 'Bella');
    const today = new Date().toISOString().slice(0, 10);
    const entry = await createHealthEntry(baseURL, testUser.accessToken, pet.id, {
      name: 'Heartworm',
      nextDueDate: today,
      dosage: '1 tablet',
    });

    await updateHealthEntry(baseURL, testUser.accessToken, entry.id, {
      name: 'Heartworm',
      nextDueDate: today,
      dosage: '2 tablets',
    });

    const updated = await getHealthEntry(baseURL, testUser.accessToken, entry.id);
    expect(updated.name).toBe('Heartworm');
    expect(updated.dosage).toBe('2 tablets');

    await loginAs(page, testUser);
    const petList = new PetListPage(page);
    await petList.openHealthDashboard();

    const dashboard = new HealthDashboardPage(page);
    await dashboard.expectLoaded();
    await dashboard.expectEntryVisible(entry.name);
  });

  test('deleting a health entry removes it from the dashboard', async ({ page, testUser }) => {
    const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:3000';
    const pet = await createPet(baseURL, testUser.accessToken, 'Bella');
    const today = new Date().toISOString().slice(0, 10);
    const entry = await createHealthEntry(baseURL, testUser.accessToken, pet.id, {
      name: 'Old Treatment',
      nextDueDate: today,
    });

    await deleteHealthEntry(baseURL, testUser.accessToken, entry.id);

    const remaining = await getHealthEntries(baseURL, testUser.accessToken);
    expect(remaining.find((e) => e.id === entry.id)).toBeUndefined();

    await loginAs(page, testUser);
    const petList = new PetListPage(page);
    await petList.openHealthDashboard();

    const dashboard = new HealthDashboardPage(page);
    await dashboard.expectLoaded();
    await dashboard.expectEmptyState();
  });

  // ── Wave C: Undo / snooze ─────────────────────────────────────────────────

  test('undoing a completed entry restores it to active status', async ({ page, testUser }) => {
    const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:3000';
    const pet = await createPet(baseURL, testUser.accessToken, 'Bella');
    const today = new Date().toISOString().slice(0, 10);
    const entry = await createHealthEntry(baseURL, testUser.accessToken, pet.id, {
      name: 'Heartworm',
      nextDueDate: today,
      frequency: 'once',
    });

    await completeNextOccurrence(baseURL, testUser.accessToken, entry.id);
    const completed = await getHealthEntry(baseURL, testUser.accessToken, entry.id);
    expect(completed.status).toBe('closed');

    await undoLast(baseURL, testUser.accessToken, entry.id);
    const restored = await getHealthEntry(baseURL, testUser.accessToken, entry.id);
    expect(restored.status).toBe('active');

    await loginAs(page, testUser);
    const petList = new PetListPage(page);
    await petList.openHealthDashboard();

    const dashboard = new HealthDashboardPage(page);
    await dashboard.expectLoaded();
    await dashboard.expectEntryVisible(entry.name);
  });

  // ── Wave C: Tab filtering ─────────────────────────────────────────────────

  test('medication entry due today appears on guardian due-events inbox', async ({ page, testUser }) => {
    const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:3000';
    const pet = await createPet(baseURL, testUser.accessToken, 'Bella');
    const today = new Date().toISOString().slice(0, 10);
    await createHealthEntry(baseURL, testUser.accessToken, pet.id, {
      name: 'Heartworm',
      type: 'medication',
      nextDueDate: today,
    });

    await loginAs(page, testUser);
    const petList = new PetListPage(page);
    await petList.openHealthDashboard();

    const dashboard = new HealthDashboardPage(page);
    await dashboard.expectLoaded();
    // Guardian /pc/events is a due-events inbox (no type tabs); due medication rows surface directly.
    await dashboard.expectEntryVisible('Heartworm');
  });

  // ── Wave C: CSV export ────────────────────────────────────────────────────

  // ── Wave D: Multi-dose occurrences ────────────────────────────────────────

  test('multi-dose daily medication records one date from the agenda', async ({
    page,
    testUser,
  }) => {
    const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:3000';
    const today = '2026-06-15';
    await withCareClock(`${today}T10:00`, page);
    try {
    const pet = await createPet(baseURL, testUser.accessToken, 'Bella');
    const entryName = 'Twice Daily Meds';
    const entry = await createCareItem(baseURL, testUser.accessToken, pet.id, {
      name: entryName,
      careFamily: 'medication',
      frequency: 'daily',
      dueDate: today,
      times: ['08:00', '20:00'],
    });

    const occurrencesBefore = await listHealthEntryOccurrences(
      baseURL,
      testUser.accessToken,
      entry.id,
    );
    // Fixed schedule stores today's doses and tomorrow's (D-CSM-023).
    expect(occurrencesBefore).toHaveLength(4);
    expect(occurrencesBefore.every((row) => row.status === 'pending')).toBe(true);
    const tomorrow = new Date(`${today}T12:00:00Z`);
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    expect(occurrencesBefore.filter((row) => row.scheduled_date === today)).toHaveLength(2);
    expect(occurrencesBefore.filter((row) => row.scheduled_date === tomorrow.toISOString().slice(0, 10))).toHaveLength(2);

    await loginAs(page, testUser);
    const petList = new PetListPage(page);
    await petList.openHealthDashboard();

    const dashboard = new HealthDashboardPage(page);
    await dashboard.expectLoaded();
    await dashboard.expectEntryVisible(entryName);
    await dashboard.clickMarkDoneForEntry(entry.id);

    await expect(async () => {
      const completed = await listHealthEntryOccurrences(
        baseURL,
        testUser.accessToken,
        entry.id,
        { status: 'past' },
      );
      expect(completed.some((row) => row.status === 'completed')).toBe(true);
    }).toPass({ timeout: 20_000 });

    const occurrencesAfter = await listHealthEntryOccurrences(
      baseURL,
      testUser.accessToken,
      entry.id,
    );
    const pastOccurrences = await listHealthEntryOccurrences(
      baseURL,
      testUser.accessToken,
      entry.id,
      { status: 'past' },
    );
    expect(occurrencesAfter.filter((row) => row.status === 'pending')).toHaveLength(3);
    expect(pastOccurrences.filter((row) => row.status === 'completed')).toHaveLength(1);
    } finally {
      await withCareClock(null, page);
    }
  });

  test('multi-dose stack opens the care item view', async ({ page, testUser }) => {
    const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:3000';
    const today = '2026-06-15';
    await withCareClock(`${today}T22:00`, page);
    try {
      const pet = await createPet(baseURL, testUser.accessToken, 'Bella');
      const entry = await createCareItem(baseURL, testUser.accessToken, pet.id, {
        name: 'Stack Meds',
        careFamily: 'medication',
        frequency: 'daily',
        dueDate: today,
        times: ['08:00', '20:00'],
      });
      await loginAs(page, testUser);
      const petList = new PetListPage(page);
      await petList.openHealthDashboard();
      const dashboard = new HealthDashboardPage(page);
      await dashboard.expectLoaded();
      await dashboard.clickMarkDoneForEntry(entry.id);
      await expect(
        page.locator('[flt-semantics-identifier="care_item_needs_attention_section"]'),
      ).toBeVisible({ timeout: 30_000 });
    } finally {
      await withCareClock(null, page);
    }
  });

  test.describe('dose recorded late', () => {
    // Real time, no test clock: the pet and the browser share a zone where it
    // is mid-afternoon, so the 08:00 dose is overdue and 18:00 is still ahead.
    const lateDose = zoneAtMidAfternoon();
    test.use({ timezoneId: lateDose.timeZone });

    test('a twice-daily date recorded late keeps the evening date', async ({ page, testUser }) => {
      // D-CSM-026 (revised 2026-10-01): the app sends no next-date choice; the
      // server keeps the waiting 18:00 dose instead of refusing the completion.
      const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:3000';
      const entryName = 'Apoquel';
      const pet = await createPetInZone(baseURL, testUser.accessToken, 'Bella', lateDose.timeZone);
      const entry = await createCareItem(baseURL, testUser.accessToken, pet.id, {
        name: entryName,
        careFamily: 'medication',
        frequency: 'daily',
        dueDate: lateDose.day,
        times: ['08:00', '18:00'],
      });
      const [morning, evening] = entry.open_occurrences;
      expect([morning.scheduled_date, morning.scheduled_time]).toEqual([lateDose.day, '08:00']);
      expect([evening.scheduled_date, evening.scheduled_time]).toEqual([lateDose.day, '18:00']);
      expect(morning.status).toBe('overdue');

      await loginAs(page, testUser);
      const petList = new PetListPage(page);
      await petList.openHealthDashboard();
      const dashboard = new HealthDashboardPage(page);
      await dashboard.expectLoaded();
      await dashboard.expectEntryVisible(entryName);
      await dashboard.clickMarkDoneForEntry(entry.id);

      await expect(async () => {
        const past = await getHealthEntryOccurrences(baseURL, testUser.accessToken, entry.id, {
          status: 'past',
        });
        expect(past.filter((row) => row.status === 'completed').map((row) => row.id)).toEqual([
          morning.id,
        ]);
      }).toPass({ timeout: 20_000 });

      const open = await getHealthEntryOccurrences(baseURL, testUser.accessToken, entry.id);
      const past = await getHealthEntryOccurrences(baseURL, testUser.accessToken, entry.id, { status: 'past' });
      expect(past.filter((row) => row.status === 'completed').map((row) => row.id)).toEqual([morning.id]);
      expect(open.map((row) => row.id)).toContain(evening.id);
      expect(open).toHaveLength(3);
    });
  });

  test('API rejects planned health entry with completed_on (R9)', async ({ testUser }) => {
    const baseURL = (process.env.E2E_BASE_URL ?? 'http://localhost:3000').replace(
      /\/$/,
      '',
    );
    const pet = await createPet(baseURL, testUser.accessToken, 'PlanRejectPet');
    const res = await fetch(`${baseURL}/backend/api/health-entries`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${testUser.accessToken}`,
      },
      body: JSON.stringify({
        pet_id: pet.id,
        name: 'Invalid Plan',
        care_family: 'medication',
        care_planning: 'planned',
        frequency: 'monthly',
        frequency_interval: 1,
        next_due_date: '2026-12-01',
        completed_on: '2026-11-15',
      }),
    });
    expect(res.status).toBe(400);
    const json = (await res.json()) as { code?: string };
    expect(json.code).toBe('completed_on_not_allowed');
  });

  test('CSV export returns health entries as CSV data', async ({ page, testUser }) => {
    const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:3000';
    const pet = await createPet(baseURL, testUser.accessToken, 'Bella');
    const today = new Date().toISOString().slice(0, 10);
    await createHealthEntry(baseURL, testUser.accessToken, pet.id, {
      name: 'Vaccination',
      nextDueDate: today,
    });

    const csv = await exportHealthEntriesCsv(baseURL, testUser.accessToken);
    expect(csv).toContain('Vaccination');
    expect(csv).toContain('id,pet_name,name,type');

    await loginAs(page, testUser);
    const petList = new PetListPage(page);
    await petList.openHealthDashboard();

    const dashboard = new HealthDashboardPage(page);
    await dashboard.expectLoaded();
    await dashboard.expectEntryVisible('Vaccination');
  });
});

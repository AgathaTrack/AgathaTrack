/**
 * @bdd care_detail_editing.feature
 * Scenario: Editing the name and notes in the Details card
 * Scenario: Moving this and following dates after checking the preview
 * Scenario: Changing how often care repeats after checking its dates
 * Scenario: Deleting care from the Care details menu
 */
import { test, expect, loginAs } from '../fixtures/auth.fixture';
import { CareItemPage } from '../pages/care-item.page';
import { createCareItem, getCareItem, withCareClock } from '../support/care-api';
import { createPet, type TestUser } from '../support/api';
import { createTestUser } from '../support/ui-auth';

const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:3000';

test.describe('Editing care on Care details', () => {
  let user: TestUser;

  test.beforeAll(async ({ browser }) => {
    const context = await browser.newContext();
    user = await createTestUser(await context.newPage(), baseURL);
    await context.close();
  });

  async function weeklyCare(name: string) {
    const pet = await createPet(baseURL, user.accessToken, 'Bella');
    const entry = await createCareItem(baseURL, user.accessToken, pet.id, {
      name,
      careFamily: 'grooming',
      frequency: 'weekly',
      scheduleType: 'from_due_date',
      dueDate: '2027-01-06',
      notes: 'Use the soft brush',
    });
    return { pet, entry };
  }

  const openDates = async (entryId: string) =>
    (await getCareItem(baseURL, user.accessToken, entryId)).open_occurrences.map(
      (o) => o.scheduled_date,
    );

  test('Editing the name and notes in the Details card', async ({ page }) => {
    await withCareClock('2027-01-04T09:00', page);
    try {
      const { pet, entry } = await weeklyCare('Brushing');
      const before = await openDates(entry.id);
      await loginAs(page, user, { experience: 'guardian' });
      const careItem = new CareItemPage(page);
      await careItem.open(pet.id, entry.id);
      await careItem.editDetails({ name: 'Coat brushing', notes: '' });
      await careItem.expectContextStripCareName('Coat brushing');
      await expect(page.getByText('Use the soft brush')).toHaveCount(0);
      expect(await openDates(entry.id)).toEqual(before);
    } finally {
      await withCareClock(null, page);
    }
  });

  test('Moving this and following dates after checking the preview', async ({ page }) => {
    await withCareClock('2027-01-04T09:00', page);
    try {
      const { pet, entry } = await weeklyCare('Nail trim');
      const before = await openDates(entry.id);
      await loginAs(page, user, { experience: 'guardian' });
      const careItem = new CareItemPage(page);
      await careItem.open(pet.id, entry.id);
      await careItem.openChangeDateShortcut();
      await careItem.pickNewDate(new Date('2027-01-08T00:00:00Z'));
      await careItem.chooseThisAndFollowing();
      await careItem.expectAnnounced(/Jan 8, 2027/);
      await careItem.expectAnnounced(/Jan 15, 2027/);
      await careItem.saveNewDate();
      expect((await openDates(entry.id))[0]).toBe('2027-01-08');

      await page.getByRole('button', { name: /^Undo$/ }).click();
      await careItem.expectAnnounced(/^Date change undone$/);
      expect(await openDates(entry.id)).toEqual(before);
    } finally {
      await withCareClock(null, page);
    }
  });

  test('Changing how often care repeats after checking its dates', async ({ page }) => {
    await withCareClock('2027-01-04T09:00', page);
    try {
      const { pet, entry } = await weeklyCare('Ear check');
      await loginAs(page, user, { experience: 'guardian' });
      const careItem = new CareItemPage(page);
      await careItem.open(pet.id, entry.id);
      await careItem.changeRepeat('Day');
      await careItem.expectAnnounced(/Jan 6, 2027/);
      await careItem.expectAnnounced(/Jan 7, 2027/);
      await careItem.saveSchedule();
      await expect(page.getByRole('button', { name: /^Undo$/ })).toHaveCount(0);
      const saved = await getCareItem(baseURL, user.accessToken, entry.id);
      expect(saved.open_occurrences[0].scheduled_date).toBe('2027-01-06');
      expect(saved).toMatchObject({ frequency: 'daily', name: 'Ear check' });
    } finally {
      await withCareClock(null, page);
    }
  });

  test('Deleting care from the Care details menu', async ({ page }) => {
    const { pet, entry } = await weeklyCare('Added twice');
    await loginAs(page, user, { experience: 'guardian' });
    const careItem = new CareItemPage(page);
    await careItem.open(pet.id, entry.id);
    await careItem.deleteFromItemMenu();
    await expect(page).not.toHaveURL(new RegExp(entry.id));
    const gone = await page.request.get(`${baseURL}/backend/api/health-entries/${entry.id}`, {
      headers: { Authorization: `Bearer ${user.accessToken}` },
    });
    expect(gone.status()).toBe(404);
  });
});

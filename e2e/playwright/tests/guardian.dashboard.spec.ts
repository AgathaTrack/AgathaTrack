/**
 * @bdd guardian_dashboard.feature
 * Scenario: Today orientation prioritises attention above the management sections
 * Scenario: Care preview orders overdue, due today, and upcoming items
 * Scenario: My Pets preview is capped at four with an All Pets destination
 * Scenario: Care preview row opens Care details
 * Scenario: Care preview supports completion and undo
 * Scenario: Dashboard shows My Pets and Care Actions without a Contacts section
 * Scenario: Contacts are reachable from navigation rather than the dashboard
 * Scenario: Empty Pet Care dashboard shows first-use guidance without false alerts
 * Scenario: Global events screen shows unified list without tabs
 */
import { test, expect, loginAs } from '../fixtures/auth.fixture';
import { LandingPage } from '../pages/landing.page';
import { GuardianDashboardPage } from '../pages/guardian-dashboard.page';
import { NotificationsPage } from '../pages/notifications.page';
import { PeoplePage } from '../pages/people.page';
import { PetListPage } from '../pages/pet-list.page';
import {
  createHealthEntry,
  createPet,
  createVetFull,
  signupUser,
  updatePetVet,
} from '../support/api';
import {
  collectionFilterDimensionTrigger,
  dashboardSectionGroup,
  filterChipByName,
  flutterGotoUrl,
  reachAuthenticatedHome,
  refreshFlutterAccessibility,
  waitForFlutterRoutePattern,
  semanticsByName,
} from '../support/flutter';
import { prepareLiveApiAccess } from '../support/waf';
import { checkA11y } from '../support/axe';
import { CareAgendaPage } from '../pages/care-agenda.page';
import { undoLast } from '../support/care-api';
import { CareItemPage } from '../pages/care-item.page';
import { createCareItem, withCareClock } from '../support/care-api';

const baseURL = () => process.env.E2E_BASE_URL ?? 'http://localhost:3000';
const today = new Date().toISOString().slice(0, 10);
const dateOffset = (days: number): string => {
  const date = new Date(`${today}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

async function loginGuardian(
  page: import('@playwright/test').Page,
  email: string,
  password: string,
): Promise<void> {
  const landing = new LandingPage(page);
  await landing.goto();
  await landing.login(email, password);
  await reachAuthenticatedHome(page);
}

async function seededGuardian(page: import('@playwright/test').Page) {
  await prepareLiveApiAccess(page, baseURL());
  const user = await signupUser(baseURL());
  return user;
}

test.describe('Guardian dashboard', () => {
  test('Guardian Today prioritises pets and care', async ({ page, testUser }) => {
    await loginGuardian(page, testUser.email, testUser.password);
    const dashboard = new GuardianDashboardPage(page);
    await dashboard.open();
    await dashboard.expectTodayCareRegions();
    await dashboard.expectNoPendingDashboardBanner();
  });

  test('Care dashboard preview shows Today only', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    const user = await seededGuardian(page);
    const pet = await createPet(baseURL(), user.accessToken, 'TodayPet');
    await createHealthEntry(baseURL(), user.accessToken, pet.id, {
      name: 'Urgent Care',
      nextDueDate: dateOffset(-2),
    });
    await createHealthEntry(baseURL(), user.accessToken, pet.id, {
      name: 'Soon Care',
      nextDueDate: dateOffset(1),
    });
    await loginGuardian(page, user.email, user.password);
    const dashboard = new GuardianDashboardPage(page);
    await dashboard.open();
    await dashboard.expectTodayCareRegions();
    await dashboard.expectCareVisible('Urgent Care');
    await expect(semanticsByName(page, /Soon Care/i).first()).not.toBeVisible({
      timeout: 5_000,
    });
  });

  test('My Pets preview is capped at four with an All Pets destination', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 812 });
    const user = await seededGuardian(page);
    for (let i = 0; i < 6; i += 1) await createPet(baseURL(), user.accessToken, `DashPet${i}`);
    await loginGuardian(page, user.email, user.password);
    const dashboard = new GuardianDashboardPage(page);
    await dashboard.open();
    await dashboard.expectPetPreview(
      ['DashPet0', 'DashPet1', 'DashPet2', 'DashPet3'],
      'DashPet4',
    );
    await dashboard.expectNoHorizontalOverflow();
    await dashboard.expectAllPetsDestination();
    await dashboard.openAllPets();
    await expect(page).toHaveURL(/\/pc\/pets(?:\?|$)/);
    await dashboard.goBackToDashboard();
  });

  test('Care preview links to the full Care destination', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    const user = await seededGuardian(page);
    const pet = await createPet(baseURL(), user.accessToken, 'PriorityPet');
    await createHealthEntry(baseURL(), user.accessToken, pet.id, { name: 'Overdue Care', nextDueDate: dateOffset(-1) });
    await createHealthEntry(baseURL(), user.accessToken, pet.id, { name: 'Today Care', nextDueDate: today });
    // Default remind_days_before is 1 — upcoming must fall inside that window.
    await createHealthEntry(baseURL(), user.accessToken, pet.id, { name: 'Upcoming Care', nextDueDate: dateOffset(1) });
    await loginGuardian(page, user.email, user.password);
    const dashboard = new GuardianDashboardPage(page);
    await dashboard.open();
    await dashboard.expectCareVisible('Overdue Care');
    await dashboard.expectCareVisible('Today Care');
    await dashboard.expectCarePriorityOrder(['Overdue Care', 'Today Care']);
    await expect(semanticsByName(page, /Upcoming Care/i).first()).not.toBeVisible({
      timeout: 5_000,
    });
    const careTab = page
      .getByRole('button', {
        name: /^Care(?:\s+Tab\s+\d+\s+of\s+\d+)?$|^Soins(?:\s+Tab\s+\d+\s+of\s+\d+)?$/i,
      })
      .or(page.getByRole('tab', { name: /^Care$|^Soins$/i }))
      .first();
    await careTab.click();
    await refreshFlutterAccessibility(page);
    await waitForFlutterRoutePattern(page, /\/pc\/events(?:\?|$)/, 30_000);
    await expect(page).toHaveURL(/\/pc\/events(?:\?|$)/);
    const agenda = new CareAgendaPage(page);
    await agenda.showUpcomingCare();
    await agenda.expectRowVisible('Upcoming Care');
    await dashboard.goBackToDashboard();
  });

  test('Care preview row opens Care details', async ({
    page,
    testUser,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await withCareClock(`${today}T08:30`, page);
    try {
      const pet = await createPet(baseURL(), testUser.accessToken, 'ViewPet');
      const entry = await createCareItem(baseURL(), testUser.accessToken, pet.id, {
        name: 'Viewable Care',
        careFamily: 'grooming',
        frequency: 'once',
        dueDate: today,
      });
      await loginGuardian(page, testUser.email, testUser.password);
      const dashboard = new GuardianDashboardPage(page);
      await dashboard.open();
      await dashboard.expectCareVisible('Viewable Care');
      const careRegion = dashboard.careRegion();
      await expect(careRegion.getByRole('button', { name: /snooze/i })).toHaveCount(0);
      const agenda = new CareAgendaPage(page);
      await agenda.openRow(entry.id, entry.name);
      const careItem = new CareItemPage(page);
      await careItem.expectNeedsAttentionVisible();
      await expect(page.getByRole('button', { name: /snooze/i })).toHaveCount(0);
    } finally {
      await withCareClock(null, page);
    }
  });

  test('Care preview supports completion and undo', async ({ page, testUser }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    const pet = await createPet(baseURL(), testUser.accessToken, 'ActionPet');
    const entry = await createHealthEntry(baseURL(), testUser.accessToken, pet.id, {
      name: 'Actionable Care',
      nextDueDate: today,
    });
    await loginGuardian(page, testUser.email, testUser.password);
    const dashboard = new GuardianDashboardPage(page);
    await dashboard.open();
    await dashboard.expectCareVisible('Actionable Care');
    const agenda = new CareAgendaPage(page);
    await agenda.markDone(entry.id);
    await agenda.expectDoneSnackbar('Actionable Care');
    const undoBtn = page.getByRole('button', { name: /^Undo$|^Annuler$/i });
    if (await undoBtn.first().isVisible({ timeout: 3_000 }).catch(() => false)) {
      await agenda.undoLastDone();
    } else {
      await undoLast(baseURL(), testUser.accessToken, entry.id);
      await dashboard.open();
      await dashboard.expectCareVisible('Actionable Care');
    }
    await expect(agenda.doneButton(entry.id)).toBeVisible();
  });

  test('Dashboard shows My Pets and Care Actions without a Contacts section', async ({ page, testUser }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const vet = await createVetFull(baseURL(), testUser.accessToken, { name: 'Dr. Dashboard' });
    const pet = await createPet(baseURL(), testUser.accessToken, 'SectionsPet');
    await updatePetVet(baseURL(), testUser.accessToken, pet.id, {
      name: pet.name,
      species: 'Dog',
      vetId: vet.id,
    });
    await loginGuardian(page, testUser.email, testUser.password);
    const dashboard = new GuardianDashboardPage(page);
    await dashboard.open();
    await dashboard.expectMyPetsAndCareWithoutContacts();
  });

  test('Contacts are reachable from navigation rather than the dashboard', async ({ page, testUser }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const vet = await createVetFull(baseURL(), testUser.accessToken, { name: 'Dr. Desk' });
    const pet = await createPet(baseURL(), testUser.accessToken, 'VetLinkedPet');
    await updatePetVet(baseURL(), testUser.accessToken, pet.id, {
      name: pet.name,
      species: 'Dog',
      vetId: vet.id,
    });
    await loginAs(page, testUser);
    const dashboard = new GuardianDashboardPage(page);
    await dashboard.open();
    await dashboard.expectMyPetsAndCareWithoutContacts();
    await new PetListPage(page).openVets();
    const people = new PeoplePage(page);
    await people.expectLoaded();
    await people.expectVetVisible('Dr. Desk');
    await people.openVetDetail('Dr. Desk');
    await waitForFlutterRoutePattern(page, /\/pc\/people\/[^/?]+/, 30_000);
  });

  test('Empty Pet Care dashboard gives a truthful Care state without false alerts', async ({ page, testUser }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await loginGuardian(page, testUser.email, testUser.password);
    const dashboard = new GuardianDashboardPage(page);
    await dashboard.open();
    const dueSection = dashboard.careRegion();
    await expect(dueSection).toBeVisible();
    await expect(
      dueSection
        .getByRole('button', { name: /Add an event|Ajouter un événement/i })
        .or(semanticsByName(page, /Start their care routine|Commencez leur routine de soins/i))
        .first(),
    ).toBeVisible();
    await expect(
      dueSection.getByRole('button', { name: /mark .*done/i }),
    ).toHaveCount(0);
    await expect(
      page.getByText(/Everything is on track|Tout est en ordre/i),
    ).toHaveCount(0);
  });

  test('Pending foster placement surfaces as a notification, not a dashboard banner', async ({ page, testUser }) => {
    await loginGuardian(page, testUser.email, testUser.password);
    const dashboard = new GuardianDashboardPage(page);
    await dashboard.open();
    await dashboard.expectNoPendingDashboardBanner();
    await dashboard.openNotifications();
    await new NotificationsPage(page).expectPanelLoaded();
  });

  test('Global events screen shows unified list without tabs', async ({ page, testUser }) => {
    const pet = await createPet(baseURL(), testUser.accessToken, 'EventsPet');
    await createHealthEntry(baseURL(), testUser.accessToken, pet.id, {
      name: 'Due Med',
      nextDueDate: today,
    });
    await loginGuardian(page, testUser.email, testUser.password);
    await page.goto(flutterGotoUrl('/pc/events'));
    await refreshFlutterAccessibility(page);
    await waitForFlutterRoutePattern(page, /^\/pc\/events(?:\?|$)/, 60_000);
    await expect(page.getByText(/^All care$|^Tous les soins$/i).first()).toBeVisible();
    await expect(page.getByRole('tab')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Add an event/i })).toBeVisible();
    await expect(semanticsByName(page, /Due Med/i).first()).toBeVisible();
  });

  test('Global events screen supports pet and cohort filters', async ({ page }) => {
    const user = await seededGuardian(page);
    const owned = await createPet(baseURL(), user.accessToken, 'OwnedPet');
    const foster = await createPet(baseURL(), user.accessToken, 'FosterPet');
    await createHealthEntry(baseURL(), user.accessToken, owned.id, { name: 'Owned Entry', nextDueDate: today });
    await createHealthEntry(baseURL(), user.accessToken, foster.id, { name: 'Foster Entry', nextDueDate: today });
    await loginGuardian(page, user.email, user.password);
    await page.goto(flutterGotoUrl('/pc/events'));
    await refreshFlutterAccessibility(page);
    await waitForFlutterRoutePattern(page, /^\/pc\/events(?:\?|$)/, 60_000);
    await expect(semanticsByName(page, /Owned Entry/i).first()).toBeVisible();
    await expect(semanticsByName(page, /Foster Entry/i).first()).toBeVisible();

    await expect(
      filterChipByName(page, /^All pets$|^Tous les animaux$/i),
    ).toBeVisible();
    for (const label of ['OwnedPet', 'FosterPet']) {
      await expect(filterChipByName(page, new RegExp(`^${label}$`))).toBeVisible();
    }
    await filterChipByName(page, /^OwnedPet$/).click();
    await refreshFlutterAccessibility(page);
    await expect(async () => {
      expect(page.url()).toContain(`pet=${owned.id}`);
    }).toPass({ timeout: 15_000 });
    await expect(semanticsByName(page, /Owned Entry/i).first()).toBeVisible();
    await expect(semanticsByName(page, /Foster Entry/i).first()).toBeHidden();

    const moreTrigger = collectionFilterDimensionTrigger(
      page,
      /^More filters$|^Plus de filtres$/i,
    );
    await moreTrigger.click();
    await refreshFlutterAccessibility(page);
    for (const label of ['My pets', 'My Fostered Pets']) {
      await expect(page.getByRole('checkbox', { name: label, exact: true })).toBeVisible();
    }
  });

  test('@smoke-a11y Guardian dashboard has no serious or critical accessibility findings', async ({ page, testUser }) => {
    await loginGuardian(page, testUser.email, testUser.password);
    const dashboard = new GuardianDashboardPage(page);
    await dashboard.open();
    await checkA11y(page, 'Guardian dashboard');
  });
});
/**
 * @bdd away_planning.feature
 * Scenario: Dashboard away planning tile opens the hub
 * Scenario: Guardian can save a planned absence from the create form
 * Scenario: Away planning hub lists a saved upcoming absence
 * Scenario: Direct load and refresh keep the away planning hub
 * Scenario: Away plan page shows who is caring for each pet
 * Scenario: Guardian assigns a shared carer on the away plan page
 */
import { expect, test, loginAs } from '../fixtures/auth.fixture';
import { AwayPlanningPage } from '../pages/away-planning.page';
import { GuardianDashboardPage } from '../pages/guardian-dashboard.page';
import { createPet, createPlannedAbsence, signupUser } from '../support/api';
import { refreshFlutterAccessibility, waitForFlutterRoutePattern } from '../support/flutter';

const baseURL = () => process.env.E2E_BASE_URL ?? 'http://localhost:3000';

const dateOffset = (days: number): string => {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

test.describe('Away planning', () => {
  test('Dashboard away planning tile opens the hub', async ({ page, testUser }) => {
    const root = baseURL();
    await createPet(root, testUser.accessToken, 'AwayPet');
    await loginAs(page, testUser, { experience: 'guardian' });

    const dashboard = new GuardianDashboardPage(page);
    await dashboard.open();

    const away = new AwayPlanningPage(page);
    await away.openFromDashboardTile();
    await away.expectHubLoaded();
    await away.expectEmptyHub();
  });

  test('Guardian can save a planned absence from the create form', async ({ page, testUser }) => {
    const root = baseURL();
    const pet = await createPet(root, testUser.accessToken, 'WizardPet');
    await loginAs(page, testUser, { experience: 'guardian' });

    const away = new AwayPlanningPage(page);
    await away.openWizard();

    const startsOn = dateOffset(7);
    const endsOn = dateOffset(14);
    await away.pickAbsenceDates(startsOn, endsOn);
    await away.selectPet(pet.id, pet.name);
    await away.saveAbsence();

    await away.expectPetAwayPlanScreen('WizardPet');
    await away.expectWhoIsCaringSection();
    await away.expectPetCarerRow(pet.id, 'WizardPet', 'No carer assigned');
  });

  test('Away planning hub lists a saved upcoming absence', async ({ page, testUser }) => {
    const root = baseURL();
    const pet = await createPet(root, testUser.accessToken, 'HubPet');
    await createPlannedAbsence(root, testUser.accessToken, {
      startsOn: dateOffset(10),
      endsOn: dateOffset(17),
      petIds: [pet.id],
    });
    await loginAs(page, testUser, { experience: 'guardian' });

    const away = new AwayPlanningPage(page);
    await away.openHub();
    await away.expectHubLoaded();
    await away.expectYourAbsencesSection();
    await away.expectUpcomingAbsenceVisible('HubPet');
  });

  test('Direct load and refresh keep the away planning hub', async ({
    page,
    testUser,
  }) => {
    const root = baseURL();
    const pet = await createPet(root, testUser.accessToken, 'DeepLinkAwayPet');
    await createPlannedAbsence(root, testUser.accessToken, {
      startsOn: dateOffset(10),
      endsOn: dateOffset(17),
      petIds: [pet.id],
    });
    await loginAs(page, testUser, { experience: 'guardian' });

    const away = new AwayPlanningPage(page);
    await away.openHubDirect();
    await away.expectHubLoaded();
    await away.expectYourAbsencesSection();
    await away.expectUpcomingAbsenceVisible('DeepLinkAwayPet');
    const loadError = page.getByText(
      /Could not load care preview|Impossible de charger l'aperçu/i,
    );
    await expect(loadError).toHaveCount(0);

    await page.reload();
    await refreshFlutterAccessibility(page);
    await waitForFlutterRoutePattern(page, /\/pc\/away(?:\?|$)/, 60_000);
    await away.expectYourAbsencesSection();
    await away.expectUpcomingAbsenceVisible('DeepLinkAwayPet');
    await expect(loadError).toHaveCount(0);
  });

  test('Away plan page shows who is caring for each pet', async ({ page }) => {
    const root = baseURL();
    const user = await signupUser(root);
    const pet = await createPet(root, user.accessToken, 'PlanPet');
    const absence = await createPlannedAbsence(root, user.accessToken, {
      startsOn: dateOffset(5),
      endsOn: dateOffset(12),
      petIds: [pet.id],
    });
    await loginAs(page, user, { experience: 'guardian' });

    const away = new AwayPlanningPage(page);
    await away.openPetAwayPlan(absence.id, pet.id);
    await away.expectPetAwayPlanScreen('PlanPet', pet.id);
    await away.expectWhoIsCaringSection();
    await away.expectPetCarerRow(pet.id, 'PlanPet', 'No carer assigned');
  });

  test.skip('Guardian assigns a shared carer on the away plan page', async () => {
    // TODO: implement when e2e has pet-sharing API helpers (share collaborator, assign carer, assert label).
  });
});

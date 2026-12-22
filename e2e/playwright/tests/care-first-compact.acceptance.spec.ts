/**
 * @bdd care_first_compact_pilot.feature
 * Scenario: CFS-01 — all-clear state is distinct from overdue
 * Scenario: CFS-04 — filtered empty offers working reset
 * Scenario: CFR-01 — browser Back restores Poppy scope, filters and scroll
 * Scenario: CFI-01 — Account Manage pets, tags, bulk share and passed-away access
 * Completes outstanding #2982 DoD rows 2–4 (care states, return state, manage/interop).
 */
import { test, expect, loginAs } from '../fixtures/auth.fixture';
import { AwayPlanningPage } from '../pages/away-planning.page';
import { CareAgendaPage } from '../pages/care-agenda.page';
import { CareFirstCompactPage } from '../pages/care-first-compact.page';
import { NotificationPanelPage } from '../pages/notification-panel.page';
import { PetDetailPage } from '../pages/pet-detail.page';
import { PetListPage } from '../pages/pet-list.page';
import {
  createPlannedAbsence,
  updatePetProfile,
  waitForPendingCareRecommendation,
} from '../support/api';
import { installHealthEntriesListFault } from '../support/care-first-health-entries-fault';
import { seedCareFirstCompactPilotFixture } from '../support/care-first-compact-pilot.seed';
import { isCareFirstCompactBuild, requireCareFirstCompactBuild } from '../support/care-first-compact-env';
import { createCareItem, withCareClock } from '../support/care-api';
import {
  dismissConsentBannerIfPresent,
  enableFlutterAccessibility,
  flutterGotoUrl,
  waitForFlutterRoutePattern,
} from '../support/flutter';

const baseURL = () => process.env.E2E_BASE_URL ?? 'http://localhost:3000';

test.describe('Care-first compact acceptance @care-first-pilot', () => {
  test.describe.configure({ timeout: 120_000 });

  test.beforeEach(async ({ page }) => {
    test.skip(!isCareFirstCompactBuild(), 'E2E_CARE_FIRST_COMPACT=true build required');
    requireCareFirstCompactBuild('acceptance');
    await dismissConsentBannerIfPresent(page);
    await withCareClock('2026-06-10T10:00', page);
  });

  test.afterEach(async ({ page }) => {
    await withCareClock(null, page);
  });

  test.use({ viewport: { width: 375, height: 667 } });

  test.describe('DoD row 2 — care states and contextual content', () => {
    test('CFS-01 — all-clear state is distinct from overdue', async ({ page, testUser }) => {
      const root = baseURL();
      const today = '2026-06-10';
      await seedCareFirstCompactPilotFixture(root, testUser, {
        variant: 'all_clear',
        careToday: today,
      });
      await loginAs(page, testUser);
      await page.goto(flutterGotoUrl('/pc/events'));
      await enableFlutterAccessibility(page);
      const compact = new CareFirstCompactPage(page);
      await compact.expectStateTitle(/All clear for today/i);
      await compact.expectNavAttentionCount(0);
    });

    test('CFS-02 — no care planned state', async ({ page, testUser }) => {
      const root = baseURL();
      await seedCareFirstCompactPilotFixture(root, testUser, { variant: 'no_care_planned' });
      await loginAs(page, testUser);
      await page.goto(flutterGotoUrl('/pc/events'));
      await enableFlutterAccessibility(page);
      await new CareFirstCompactPage(page).expectStateTitle(/No care planned/i);
    });

    test('CFS-03 — paused-only state', async ({ page, testUser }) => {
      const root = baseURL();
      await seedCareFirstCompactPilotFixture(root, testUser, { variant: 'paused_only' });
      await loginAs(page, testUser);
      await page.goto(flutterGotoUrl('/pc/events'));
      await enableFlutterAccessibility(page);
      await new CareFirstCompactPage(page).expectStateTitle(/All care is paused/i);
    });

    test('CFS-04 — filtered empty offers working reset', async ({ page, testUser }) => {
      const root = baseURL();
      const today = '2026-06-10';
      await seedCareFirstCompactPilotFixture(root, testUser, { careToday: today });
      await loginAs(page, testUser);
      await page.goto(flutterGotoUrl('/pc/events'));
      await enableFlutterAccessibility(page);
      const compact = new CareFirstCompactPage(page);
      await compact.applyFamilyFilter('dental');
      await compact.expectStateTitle(/No care matches these filters/i);
      await compact.resetFiltersFromEmptyState();
      const agenda = new CareAgendaPage(page);
      await agenda.expectRowVisible('Antiparasitaire');
    });

    test('CFS-05 — load error shows retry then recovers', async ({ page, testUser }) => {
      const root = baseURL();
      const today = '2026-06-10';
      await seedCareFirstCompactPilotFixture(root, testUser, { careToday: today });
      await loginAs(page, testUser);
      const compact = new CareFirstCompactPage(page);
      const fault = await installHealthEntriesListFault(page, root);
      await page.goto(flutterGotoUrl('/pc/events'));
      await enableFlutterAccessibility(page);
      const retry = page
        .locator('[flt-semantics-identifier="global_events_retry"]')
        .or(page.locator('[key="global_events_retry"]'))
        .or(page.getByRole('button', { name: /^Retry$|^Réessayer$/i }));
      await expect(retry.first()).toBeVisible({ timeout: 30_000 });
      await fault.release();
      await retry.first().click();
      await compact.expectCompactSelectorVisible();
      await expect(
        page.getByRole('button', { name: /Mark .* as done/i }).first(),
      ).toBeVisible({ timeout: 30_000 });
    });

    test('CFS-06 — paused and closed lifecycle sections stay reachable', async ({
      page,
      testUser,
    }) => {
      const root = baseURL();
      const today = '2026-06-10';
      await withCareClock(`${today}T10:00`, page);
      try {
        const fx = await seedCareFirstCompactPilotFixture(root, testUser, {
          careToday: today,
          includePausedLifecycle: true,
          includeClosedLifecycle: true,
        });
        await loginAs(page, testUser);
        await page.goto(flutterGotoUrl('/pc/events'));
        await enableFlutterAccessibility(page);
        const compact = new CareFirstCompactPage(page);
        expect(fx.pausedCare?.id).toBeTruthy();
        expect(fx.closedCare?.id).toBeTruthy();
        await compact.expandPausedCare();
        await compact.expandClosedCare();
      } finally {
        await withCareClock(null, page);
      }
    });

    test('CFS-07 — suggestions and safeguards have distinct homes', async ({
      page,
      testUser,
    }) => {
      const root = baseURL();
      const today = '2026-06-10';
      await withCareClock(`${today}T10:00`, page);
      try {
        const fx = await seedCareFirstCompactPilotFixture(root, testUser, {
          careToday: today,
        });
        await updatePetProfile(root, testUser.accessToken, fx.dino.id, {
          name: 'Dino',
          species: 'Dog',
          dateOfBirth: '2024-06-10',
        });
        await waitForPendingCareRecommendation(root, testUser.accessToken, fx.dino.id, 60_000);
        await loginAs(page, testUser);
        await page.goto(flutterGotoUrl('/pc/events'));
        await enableFlutterAccessibility(page);
        const compact = new CareFirstCompactPage(page);
        await expect(
          page.getByRole('heading', { name: /Suggested by Agatha|Suggéré par Agatha/i }),
        ).toBeVisible({ timeout: 45_000 });
        expect(await compact.safeguardsSection().count()).toBe(0);
      } finally {
        await withCareClock(null, page);
      }
    });

    test('CFS-08 — notification inbox opens from the bell', async ({ page, testUser }) => {
      const root = baseURL();
      await seedCareFirstCompactPilotFixture(root, testUser);
      await loginAs(page, testUser);
      await page.goto(flutterGotoUrl('/pc/events'));
      await enableFlutterAccessibility(page);
      const panel = new NotificationPanelPage(page);
      await panel.openFromBell();
      await panel.openFullInboxFromPanel();
    });

    test('CFS-09 — profile timeline remains reachable from Care', async ({
      page,
      testUser,
    }) => {
      const root = baseURL();
      const fx = await seedCareFirstCompactPilotFixture(root, testUser);
      await loginAs(page, testUser);
      await page.goto(flutterGotoUrl('/pc/events'));
      await enableFlutterAccessibility(page);
      const compact = new CareFirstCompactPage(page);
      await compact.selectPetByName('Poppy');
      await compact.openViewProfileForScopedPet();
      const detail = new PetDetailPage(page);
      await detail.expectLoaded('Poppy');
      await page.goto(flutterGotoUrl(`/pet/${fx.poppy.id}/timeline`));
      await waitForFlutterRoutePattern(page, new RegExp(`/pet/${fx.poppy.id}/timeline`), 30_000);
    });
  });

  test.describe('DoD row 3 — scope, profile return and dock actions', () => {
    test('CFR-03 — pet rail multi-select filters the list and toggles membership', async ({
      page,
      testUser,
    }) => {
      const root = baseURL();
      await seedCareFirstCompactPilotFixture(root, testUser, {
        careToday: '2026-06-10',
      });
      await loginAs(page, testUser);
      await page.goto(flutterGotoUrl('/pc/events'));
      await enableFlutterAccessibility(page);
      const compact = new CareFirstCompactPage(page);
      await compact.selectPetByName('Poppy');
      await expect(page.getByText('Brossage')).toBeVisible();
      await expect(page.getByText('Antiparasitaire')).toHaveCount(0);
      await compact.selectPetByName('Dino');
      await expect(page.getByText('Brossage')).toBeVisible();
      await expect(page.getByText('Antiparasitaire')).toBeVisible();
      await compact.selectPetByName('Poppy');
      await expect(page.getByText('Antiparasitaire')).toBeVisible();
      await expect(page.getByText('Brossage')).toHaveCount(0);
      await compact.selectPetByName('Dino');
      await expect(page.getByText('Brossage')).toBeVisible();
      await expect(page.getByText('Antiparasitaire')).toBeVisible();
    });
    test.describe.configure({ timeout: 180_000 });
    async function assertPoppyReturnState(compact: CareFirstCompactPage): Promise<void> {
      await compact.expectActiveListFiltersVisible();
      await expect(
        compact.page
          .getByRole('button', { name: 'Scroll filler 5' })
          .or(compact.page.getByText('Scroll filler 5', { exact: true })),
      ).toBeVisible();
    }

    test('CFR-01 — browser Back restores Poppy scope, filters and scroll', async ({
      page,
      testUser,
    }) => {
      const root = baseURL();
      const today = '2026-06-10';
      await withCareClock(`${today}T10:00`, page);
      try {
        const fx = await seedCareFirstCompactPilotFixture(root, testUser, { careToday: today });
        for (let i = 0; i < 10; i++) {
          await createCareItem(root, testUser.accessToken, fx.poppy.id, {
            name: `Scroll filler ${i}`,
            careFamily: 'grooming',
            frequency: 'once',
            dueDate: today,
          });
        }
        await loginAs(page, testUser);
        await page.goto(flutterGotoUrl('/pc/events'));
        await enableFlutterAccessibility(page);
        const compact = new CareFirstCompactPage(page);
        await compact.selectPetByName('Poppy');
        await compact.applyFamilyFilter('grooming');
        await compact.expectActiveListFiltersVisible();
        await compact.scrollCareListToDeepFiller();
        await compact.openViewProfileForScopedPet();
        const petDetail = new PetDetailPage(page);
        await petDetail.expectLoaded('Poppy');
        await compact.expectNavTabSelected('care');
        await petDetail.openTimeline();
        await compact.expectNavTabSelected('care');
        await page.goBack();
        await waitForFlutterRoutePattern(page, /\/pet\/[^/?]+(?:\?|$)/, 30_000);
        await compact.expectNavTabSelected('care');
        await page.goBack();
        await waitForFlutterRoutePattern(page, /\/pc\/events(?:\?|$)/, 30_000);
        await expect(page.getByRole('button', { name: /Poppy/i }).first()).toBeVisible();
        await assertPoppyReturnState(compact);
      } finally {
        await withCareClock(null, page);
      }
    });

    test('CFR-01b — in-app Back restores Poppy scope, filters and scroll', async ({
      page,
      testUser,
    }) => {
      const root = baseURL();
      const today = '2026-06-10';
      await withCareClock(`${today}T10:00`, page);
      try {
        const fx = await seedCareFirstCompactPilotFixture(root, testUser, { careToday: today });
        for (let i = 0; i < 10; i++) {
          await createCareItem(root, testUser.accessToken, fx.poppy.id, {
            name: `Scroll filler ${i}`,
            careFamily: 'grooming',
            frequency: 'once',
            dueDate: today,
          });
        }
        await loginAs(page, testUser);
        await page.goto(flutterGotoUrl('/pc/events'));
        await enableFlutterAccessibility(page);
        const compact = new CareFirstCompactPage(page);
        await compact.selectPetByName('Poppy');
        await compact.applyFamilyFilter('grooming');
        await compact.scrollCareListToDeepFiller();
        await compact.openViewProfileForScopedPet();
        await new PetDetailPage(page).expectLoaded('Poppy');
        await compact.expectNavTabSelected('care');
        await new PetDetailPage(page).goBack();
        await waitForFlutterRoutePattern(page, /\/pc\/events(?:\?|$)/, 30_000);
        await expect(page.getByRole('button', { name: /Poppy/i }).first()).toBeVisible();
        await assertPoppyReturnState(compact);
      } finally {
        await withCareClock(null, page);
      }
    });

    test('CFR-02 — dock prefills Poppy for weight; All still uses report picker', async ({
      page,
      testUser,
    }) => {
      const root = baseURL();
      const today = '2026-06-10';
      await withCareClock(`${today}T10:00`, page);
      try {
        const fx = await seedCareFirstCompactPilotFixture(root, testUser, { careToday: today });
        await loginAs(page, testUser);
        await page.goto(flutterGotoUrl('/pc/events'));
        await enableFlutterAccessibility(page);
        const compact = new CareFirstCompactPage(page);
        await compact.selectPetByName('Poppy');
        await compact.openRecordWeightFromDock();
        await waitForFlutterRoutePattern(page, new RegExp(`/pet/${fx.poppy.id}`), 30_000);
        await page.goBack();
        await waitForFlutterRoutePattern(page, /\/pc\/events(?:\?|$)/, 30_000);
        await enableFlutterAccessibility(page);
        await compact.selectPetByName('Poppy');
        await compact.openShareReportFromDock();
        await expect(
          page.getByRole('button', { name: /Dino|Poppy/i }).first(),
        ).toBeVisible({ timeout: 15_000 });
      } finally {
        await withCareClock(null, page);
      }
    });
  });

  test.describe('DoD row 4 — management and interoperability', () => {
    test('CFI-01 — Account Manage pets, tags, bulk share and passed-away access', async ({
      page,
      testUser,
    }) => {
      const root = baseURL();
      const fx = await seedCareFirstCompactPilotFixture(root, testUser);
      await loginAs(page, testUser);
      await page.goto(flutterGotoUrl('/pc/events'));
      await enableFlutterAccessibility(page);
      const compact = new CareFirstCompactPage(page);
      await compact.openManagePetsFromAccount();
      const petList = new PetListPage(page);
      await petList.expectManagePetsLoaded();
      await petList.expectPetVisible('Cooper');
      await petList.expectRainbowBridgeSection();
      await petList.expandRainbowBridgeSection();
      await petList.openPet('Rainbow', fx.passedAway.id);
      await new PetDetailPage(page).expectLoaded('Rainbow');
      await page.goto(flutterGotoUrl('/account/pet-tags'));
      await waitForFlutterRoutePattern(page, /\/account\/pet-tags/, 30_000);
      await page.goto(flutterGotoUrl('/pc/pets/bulk-share'));
      await waitForFlutterRoutePattern(page, /\/pc\/pets\/bulk-share/, 30_000);
      await enableFlutterAccessibility(page);
      await expect(
        page
          .locator('[flt-semantics-identifier="bulk_share_confirm_button"]')
          .or(
            page.getByText(/Select pets to share|Sélectionnez les animaux à partager/i),
          ),
      ).toBeVisible({ timeout: 30_000 });
    });

    test('CFI-02 — direct links and away hub ignore Care scope changes', async ({
      page,
      testUser,
    }) => {
      const root = baseURL();
      const today = '2026-06-15';
      await withCareClock(`${today}T10:00`, page);
      try {
        const fx = await seedCareFirstCompactPilotFixture(root, testUser, { careToday: today });
        const absence = await createPlannedAbsence(root, testUser.accessToken, {
          startsOn: '2026-07-01',
          endsOn: '2026-07-10',
          petIds: [fx.dino.id, fx.poppy.id],
        });
        await loginAs(page, testUser);
        await page.goto(flutterGotoUrl('/pc/events'));
        await enableFlutterAccessibility(page);
        const compact = new CareFirstCompactPage(page);
        await compact.selectPetByName('Poppy');
        const away = new AwayPlanningPage(page);
        await away.openHubDirect();
        await away.expectYourAbsencesSection();
        await page.goto(flutterGotoUrl(`/pc/away/${absence.id}`));
        await waitForFlutterRoutePattern(page, new RegExp(`/pc/away/${absence.id}`), 30_000);
        await page.goto(flutterGotoUrl(`/pc/events?pet=${fx.dino.id}`));
        await waitForFlutterRoutePattern(page, /\/pc\/events/, 30_000);
        await enableFlutterAccessibility(page);
        const dinoTile = page
          .getByRole('button', { name: new RegExp(fx.dino.name, 'i') })
          .first();
        await expect(dinoTile).toBeVisible();
        await expect(dinoTile).toHaveAttribute('aria-current', 'true');
        await page.goto(flutterGotoUrl('/pc/pets'));
        await new PetListPage(page).expectManagePetsLoaded();
      } finally {
        await withCareClock(null, page);
      }
    });
  });
});
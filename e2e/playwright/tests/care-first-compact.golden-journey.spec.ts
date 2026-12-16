/**
 * @bdd care_first_compact_pilot.feature
 * Scenario: CFJ-01 — compact launch opens Care on All with filter and overdue row above dock
 * Scenario: CFJ-02 — record and undo update status, household summary and Care badge
 * Scenario: CFJ-03 — muted pet stays visible and recordable but excluded from badge count
 * Scenario: CFJ-04 — profile return restores scope after Poppy selection
 * Scenario: CFJ-05 — dock report picker and record weight flows open
 * Scenario: CFJ-06 — Manage pets, share pet, and passed-away section
 * Integrated golden journey for #2982 (Care-first compact pilot).
 * Requires web build with CARE_FIRST_COMPACT=true — see e2e/scripts/run-care-first-pilot-e2e.sh
 */
import { test, expect, loginAs } from '../fixtures/auth.fixture';
import { CareAgendaPage } from '../pages/care-agenda.page';
import { CareFirstCompactPage } from '../pages/care-first-compact.page';
import { HealthDashboardPage } from '../pages/health-dashboard.page';
import { PetDetailPage } from '../pages/pet-detail.page';
import { PetListPage } from '../pages/pet-list.page';
import { updateUserProfile } from '../support/api';
import { seedCareFirstCompactPilotFixture } from '../support/care-first-compact-pilot.seed';
import { isCareFirstCompactBuild, requireCareFirstCompactBuild } from '../support/care-first-compact-env';
import { undoLast, withCareClock } from '../support/care-api';
import {
  dismissConsentBannerIfPresent,
  enableFlutterAccessibility,
  flutterGotoUrl,
  refreshFlutterAccessibility,
  waitForFlutterRoutePattern,
} from '../support/flutter';

const baseURL = () => process.env.E2E_BASE_URL ?? 'http://localhost:3000';

test.describe('Care-first compact golden journey @care-first-pilot', () => {
  test.beforeEach(async ({ page }) => {
    test.skip(!isCareFirstCompactBuild(), 'E2E_CARE_FIRST_COMPACT=true build required');
    requireCareFirstCompactBuild('golden journey');
    await dismissConsentBannerIfPresent(page);
  });

  test.use({ locale: 'fr-FR', viewport: { width: 375, height: 667 } });

  test('CFJ-01 — compact launch opens Care on All with filter and overdue row above dock', async ({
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
      await updateUserProfile(root, testUser.accessToken, { locale: 'fr' });

      await loginAs(page, testUser);
      await enableFlutterAccessibility(page);
      await waitForFlutterRoutePattern(page, /\/pc\/events(?:\?|$)/, 60_000);

      const compact = new CareFirstCompactPage(page);
      await compact.expectFourTabShell();
      await compact.expectCompactSelectorVisible();
      await compact.applyMedicationFamilyFilter();
      await compact.expectActiveListFiltersVisible();
      const agenda = new CareAgendaPage(page);
      await agenda.expectRowVisible('Antiparasitaire');
      await compact.expectOverdueRecordAboveDock(fx.dinoOverdue.id);
    } finally {
      await withCareClock(null, page);
    }
  });

  test('CFJ-02 — record and undo update status, household summary and Care badge', async ({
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
      await updateUserProfile(root, testUser.accessToken, { locale: 'fr' });
      await loginAs(page, testUser);
      await page.goto(flutterGotoUrl('/pc/events'));
      await enableFlutterAccessibility(page);
      await dismissConsentBannerIfPresent(page);
      await dismissConsentBannerIfPresent(page);
      await new HealthDashboardPage(page).expectLoaded();

      const compact = new CareFirstCompactPage(page);
      await compact.expectNavAttentionCount(2);

      const agenda = new CareAgendaPage(page);
      await dismissConsentBannerIfPresent(page);
      let undoToken: string | undefined;
      const captureUndoToken = async (response: {
        url: () => string;
        request: () => { method: () => string };
        ok: () => boolean;
        json: () => Promise<{ undo_token?: string }>;
      }) => {
        if (response.request().method() !== 'POST' || !response.ok()) return;
        if (!response.url().includes(`/health-entries/${fx.poppyToday.id}`)) return;
        try {
          const body = await response.json();
          if (typeof body.undo_token === 'string') undoToken = body.undo_token;
        } catch {
          /* non-json */
        }
      };
      page.on('response', captureUndoToken);
      await agenda.markDone(fx.poppyToday.id, { postRefresh: false });
      await dismissConsentBannerIfPresent(page);
      expect(await compact.readNavAttentionCount()).toBe(1);
      await expect(
        page.locator('[flt-semantics-identifier="care_done_undo"]'),
      ).toBeVisible({ timeout: 8_000 });
      expect(undoToken).toBeTruthy();
      await undoLast(root, testUser.accessToken, fx.poppyToday.id, undoToken);
      await page.goto(flutterGotoUrl('/pc/events'));
      await enableFlutterAccessibility(page);
      await compact.expectNavAttentionCount(2);
    } finally {
      await withCareClock(null, page);
    }
  });

  test('CFJ-03 — muted pet stays visible and recordable but excluded from badge count', async ({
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
      await loginAs(page, testUser);
      await page.goto(flutterGotoUrl('/pc/events'));
      await enableFlutterAccessibility(page);

      const compact = new CareFirstCompactPage(page);
      await compact.expectNavAttentionCount(2);
      const agenda = new CareAgendaPage(page);
      await agenda.expectRowVisible('Muted overdue');
      await agenda.markDone(fx.mutedOverdue.id, { chooseTodayOnOverdueSheet: true });
      await compact.expectNavAttentionCount(2);
    } finally {
      await withCareClock(null, page);
    }
  });

  test('CFJ-04 — profile return restores scope after Poppy selection', async ({
    page,
    testUser,
  }) => {
    const root = baseURL();
    const today = '2026-06-10';
    await withCareClock(`${today}T10:00`, page);
    try {
      await seedCareFirstCompactPilotFixture(root, testUser, { careToday: today });
      await loginAs(page, testUser);
      await page.goto(flutterGotoUrl('/pc/events'));
      await enableFlutterAccessibility(page);

      const compact = new CareFirstCompactPage(page);
      await compact.selectPetByName('Poppy');
      await page
        .getByRole('button', { name: /View profile|Voir le profil/i })
        .click();
      await waitForFlutterRoutePattern(page, /\/pet\/[^/]+(?:\?|$)/, 30_000);
      await new PetDetailPage(page).expectLoaded('Poppy');

      await page.goBack();
      await waitForFlutterRoutePattern(page, /\/pc\/events(?:\?|$)/, 30_000);
      await expect(page.getByRole('button', { name: /Poppy/i }).first()).toBeVisible();
    } finally {
      await withCareClock(null, page);
    }
  });

  test('CFJ-05 — dock report picker and record weight flows open', async ({
    page,
    testUser,
  }) => {
    const root = baseURL();
    const today = '2026-06-10';
    await withCareClock(`${today}T10:00`, page);
    try {
      await seedCareFirstCompactPilotFixture(root, testUser, { careToday: today });
      await loginAs(page, testUser);
      await page.goto(flutterGotoUrl('/pc/events'));
      await enableFlutterAccessibility(page);
      await dismissConsentBannerIfPresent(page);

      const compact = new CareFirstCompactPage(page);
      await compact.tapScopeAll();
      await compact.openShareReportFromDock();
      await expect(
        page.getByRole('button', { name: /Dino|Poppy/i }).first(),
      ).toBeVisible({ timeout: 15_000 });

      await page.keyboard.press('Escape');
      await dismissConsentBannerIfPresent(page);
      await compact.tapScopeAll();
      await compact.openRecordWeightFromDock();
      await expect(
        page.getByRole('button', { name: /Dino|Poppy/i }).first(),
      ).toBeVisible({ timeout: 15_000 });
    } finally {
      await withCareClock(null, page);
    }
  });

  test('CFJ-06 — Manage pets, share pet, and passed-away section', async ({
    page,
    testUser,
  }) => {
    const root = baseURL();
    await seedCareFirstCompactPilotFixture(root, testUser);
    await loginAs(page, testUser);
    await page.goto(flutterGotoUrl('/pc/pets'));
    await waitForFlutterRoutePattern(page, /\/pc\/pets(?:\?|$)/, 30_000);

    const petList = new PetListPage(page);
    await petList.expectManagePetsLoaded();
    await petList.expectPetVisible('Dino');
    await petList.expectPetVisible('Cooper');
    await petList.expectRainbowBridgeSection();
    await petList.expandRainbowBridgeSection();
    await petList.expectPetVisible('Rainbow');
  });
});
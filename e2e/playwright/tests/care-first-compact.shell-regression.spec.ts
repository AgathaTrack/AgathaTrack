/**
 * @bdd care_first_compact_pilot.feature
 * Scenario: CSR-599 — compact width shell roots match build flag
 * Scenario: CSR-home — legacy /pc/home respects flag redirect
 * Responsive shell regression for flag on/off (#2982 DoD criterion 5).
 */
import { test, expect } from '../fixtures/auth.fixture';
import { CareFirstCompactPage } from '../pages/care-first-compact.page';
import { GuardianDashboardPage } from '../pages/guardian-dashboard.page';
import { HealthDashboardPage } from '../pages/health-dashboard.page';
import { PetListPage } from '../pages/pet-list.page';
import { LandingPage } from '../pages/landing.page';
import { createPet, signupUser } from '../support/api';
import { isCareFirstCompactBuild } from '../support/care-first-compact-env';
import {
  flutterGotoUrl,
  flutterRoutePath,
  reachAuthenticatedHome,
  waitForFlutterRoutePattern,
} from '../support/flutter';

const baseURL = () => process.env.E2E_BASE_URL ?? 'http://localhost:3000';

test.describe('Care-first shell regression @care-first-pilot', () => {
  test('CSR-599 — compact width shell roots match build flag', async ({ page }) => {
    await page.setViewportSize({ width: 599, height: 800 });
    const root = baseURL();
    const user = await signupUser(root);
    await createPet(root, user.accessToken, 'WidthPet');
    const landing = new LandingPage(page);
    await landing.goto();
    await landing.login(user.email, user.password);
    await reachAuthenticatedHome(page);

    const compact = new CareFirstCompactPage(page);
    if (isCareFirstCompactBuild()) {
      await compact.expectFourTabShell();
      await waitForFlutterRoutePattern(page, /\/pc\/events(?:\?|$)/, 30_000);
    } else {
      await compact.expectFiveTabShell();
    }
  });

  test('CSR-600 — rail shell at medium width keeps five destinations when flag off', async ({
    page,
  }) => {
    test.skip(isCareFirstCompactBuild(), 'rail table unchanged for pilot build at 600+');
    await page.setViewportSize({ width: 600, height: 900 });
    const root = baseURL();
    const user = await signupUser(root);
    await createPet(root, user.accessToken, 'RailPet');
    const landing = new LandingPage(page);
    await landing.goto();
    await landing.login(user.email, user.password);
    await reachAuthenticatedHome(page);

    const dashboard = new GuardianDashboardPage(page);
    await dashboard.expectLeadingNavRailVisible();
    await dashboard.openLeadingNavDestination('Pets');
    await new PetListPage(page).expectManagePetsLoaded();
  });

  test('CSR-840 — sidebar smoke with Dashboard and Pets', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 900 });
    const root = baseURL();
    const user = await signupUser(root);
    await createPet(root, user.accessToken, 'WidePet');
    const landing = new LandingPage(page);
    await landing.goto();
    await landing.login(user.email, user.password);
    await reachAuthenticatedHome(page);

    const dashboard = new GuardianDashboardPage(page);
    await dashboard.expectLeadingNavSidebarVisible();
    await dashboard.openLeadingNavDestination('Pets');
    await new PetListPage(page).expectPetVisible('WidePet');
    await dashboard.openLeadingNavDestination('Actions');
    await new HealthDashboardPage(page).expectLoaded();
  });

  test('CSR-home — legacy /pc/home behavior matches flag', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    const root = baseURL();
    const user = await signupUser(root);
    await createPet(root, user.accessToken, 'HomePet');
    const landing = new LandingPage(page);
    await landing.goto();
    await landing.login(user.email, user.password);
    await reachAuthenticatedHome(page);

    await page.goto(flutterGotoUrl('/pc/home'));
    await waitForFlutterRoutePattern(
      page,
      isCareFirstCompactBuild() ? /\/pc\/events(?:\?|$)/ : /\/pc\/home(?:\?|$)/,
      30_000,
    );
    expect(flutterRoutePath(page.url())).toMatch(
      isCareFirstCompactBuild() ? /\/pc\/events/ : /\/pc\/home/,
    );
  });

  test('CSR-resize — deep-linked pet detail keeps id across 599/600', async ({ page }) => {
    const root = baseURL();
    const user = await signupUser(root);
    const pet = await createPet(root, user.accessToken, 'ResizePet');
    const landing = new LandingPage(page);
    await landing.goto();
    await landing.login(user.email, user.password);
    await reachAuthenticatedHome(page);

    await page.setViewportSize({ width: 599, height: 800 });
    await page.goto(flutterGotoUrl(`/pet/${pet.id}?tab=overview`));
    await waitForFlutterRoutePattern(page, new RegExp(`/pet/${pet.id}`), 30_000);

    await page.setViewportSize({ width: 600, height: 900 });
    await waitForFlutterRoutePattern(page, new RegExp(`/pet/${pet.id}`), 30_000);
    expect(flutterRoutePath(page.url())).toContain(pet.id);
    expect(page.url()).toMatch(/tab=overview/);
  });
});
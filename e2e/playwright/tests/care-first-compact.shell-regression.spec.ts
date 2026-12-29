/**
 * @bdd care_first_compact_pilot.feature
 * Scenario: CSR-599 — compact width shell roots match build flag
 * Scenario: CSR-home — legacy /pc/home respects flag redirect
 * Scenario: CSR-600 — rail shell at medium width keeps five destinations in both flag modes
 * Responsive shell regression for flag on/off (#2982 DoD criterion 5).
 */
import { test, expect } from '../fixtures/auth.fixture';
import { CareFirstCompactPage } from '../pages/care-first-compact.page';
import { GuardianDashboardPage } from '../pages/guardian-dashboard.page';
import { HealthDashboardPage } from '../pages/health-dashboard.page';
import { PetListPage } from '../pages/pet-list.page';
import { LandingPage } from '../pages/landing.page';
import { createPet, signupUser, updateUserProfile } from '../support/api';
import { isCareFirstCompactBuild } from '../support/care-first-compact-env';
import {
  enableFlutterAccessibility,
  expectHomeShellVisible,
  flutterGotoUrl,
  flutterRoutePath,
  reachAuthenticatedHome,
  skipGuardianOnboardingIfPresent,
  waitForFlutterRoutePattern,
} from '../support/flutter';
import { gotoAndAwaitSessionRestore } from '../support/session-restore';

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

  test('CSR-375 — phone width shell matches flag mode', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    const root = baseURL();
    const user = await signupUser(root);
    await createPet(root, user.accessToken, 'PhonePet');
    const landing = new LandingPage(page);
    await landing.goto();
    await landing.login(user.email, user.password);
    await reachAuthenticatedHome(page);

    const compact = new CareFirstCompactPage(page);
    if (isCareFirstCompactBuild()) {
      await compact.expectFourTabShell();
    } else {
      await compact.expectFiveTabShell();
    }
  });

  test('CSR-600 — rail shell at medium width keeps five destinations in both flag modes', async ({
    page,
  }) => {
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
    await dashboard.openLeadingNavDestination('Actions');
    await new HealthDashboardPage(page).expectLoaded();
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

  test('CSR-locale-fr — compact pilot labels render in French', async ({ page }) => {
    test.skip(!isCareFirstCompactBuild(), 'French compact labels apply to pilot shell');
    await page.setViewportSize({ width: 375, height: 667 });
    const root = baseURL();
    const user = await signupUser(root);
    await createPet(root, user.accessToken, 'FrPet');
    await updateUserProfile(root, user.accessToken, { locale: 'fr' });
    const landing = new LandingPage(page);
    await landing.goto();
    await landing.login(user.email, user.password);
    await reachAuthenticatedHome(page);
    await expect(
      page.locator('[flt-semantics-identifier="pet_care_nav_care"]').or(
        page.getByRole('button', { name: /^Soins$/i }),
      ),
    ).toBeVisible();
    await expect(
      page.locator('[flt-semantics-identifier="pet_care_nav_account"]').or(
        page.getByRole('button', { name: /^Compte$/i }),
      ),
    ).toBeVisible();
  });

  test('CSR-people-account — compact roots open People and Account', async ({ page }) => {
    test.skip(!isCareFirstCompactBuild(), 'Care-first roots only apply with pilot build');
    await page.setViewportSize({ width: 599, height: 800 });
    const root = baseURL();
    const user = await signupUser(root);
    await createPet(root, user.accessToken, 'RootPet');
    const landing = new LandingPage(page);
    await landing.goto();
    await landing.login(user.email, user.password);
    await reachAuthenticatedHome(page);
    await enableFlutterAccessibility(page);
    const compact = new CareFirstCompactPage(page);
    await compact.openBottomTab('People');
    await waitForFlutterRoutePattern(page, /\/pc\/people(?:\?|$)/, 30_000);
    await compact.openBottomTab('Account');
    await waitForFlutterRoutePattern(page, /\/account(?:\?|$)/, 30_000);
  });

  test('CSR-signed-out — account deep link resumes after sign-in', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    const root = baseURL();
    const user = await signupUser(root);
    await createPet(root, user.accessToken, 'DeepPet');
    const landing = new LandingPage(page);
    await landing.goto();
    await page.goto(flutterGotoUrl('/account'));
    await waitForFlutterRoutePattern(page, /\/landing/, 30_000);
    await landing.login(user.email, user.password);
    await skipGuardianOnboardingIfPresent(page);
    await waitForFlutterRoutePattern(page, /\/account(?:\?|$)/, 60_000);
    expect(flutterRoutePath(page.url())).toMatch(/\/account/);
  });

  test('CSR-urls — representative routes stay stable at 599 and 600', async ({ page }) => {
    const root = baseURL();
    const user = await signupUser(root);
    const pet = await createPet(root, user.accessToken, 'UrlPet');
    const landing = new LandingPage(page);
    await landing.goto();
    await landing.login(user.email, user.password);
    await reachAuthenticatedHome(page);

    const cases: Array<{ width: number; path: string; pattern: RegExp }> = [
      { width: 599, path: '/pc/events', pattern: /\/pc\/events/ },
      { width: 599, path: `/pc/events?pet=${pet.id}`, pattern: /\/pc\/events/ },
      { width: 600, path: '/pc/home', pattern: /\/pc\/home/ },
      { width: 600, path: '/pc/pets', pattern: /\/pc\/pets/ },
    ];

    for (const c of cases) {
      await page.setViewportSize({ width: c.width, height: 900 });
      await gotoAndAwaitSessionRestore(page, c.path);
      // The URL matches before the app boots; the shell shows the route was accepted.
      await expectHomeShellVisible(page);
      expect(flutterRoutePath(page.url())).toMatch(c.pattern);
    }
  });
});
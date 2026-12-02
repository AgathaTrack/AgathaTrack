/**
 * @bdd experience_navigation.feature
 * Scenario: Guardian-only user lands on guardian home after login
 * Scenario: Dual-role user lands on guardian home when no last section saved
 * Scenario: Drawer hides Organisation for guardian-only users by default
 * Scenario: Bell shows a single combined unread badge across both notification kinds
 * Scenario: Hamburger is shown only on section root screens
 */
import { test, expect } from '../fixtures/auth.fixture';
import { LandingPage } from '../pages/landing.page';
import { ExperiencePage } from '../pages/experience.page';
import {
  seedDualRoleUser,
  seedRescueHearts,
  signupUser,
  createPet,
  createPlannedAbsence,
  seedOverdueNotification,
  getUnreadNotificationCount,
} from '../support/api';
import { AwayPlanningPage } from '../pages/away-planning.page';
import { NotificationsPage } from '../pages/notifications.page';
import {
  dismissConsentBannerIfPresent,
  logOutFromApp,
  reachAuthenticatedHome,
  refreshFlutterAccessibility,
  skipOrgOnboardingIfPresent,
  waitForFlutterRoutePattern,
  welcomeAgathaTrackText,
  flutterGotoUrl,
  workspaceToggleLocator,
} from '../support/flutter';
import { prepareLiveApiAccess } from '../support/waf';

const baseURL = () => process.env.E2E_BASE_URL ?? 'http://localhost:3000';

async function loginFromLanding(
  page: import('@playwright/test').Page,
  email: string,
  password: string,
): Promise<void> {
  const landing = new LandingPage(page);
  await landing.goto();
  await landing.login(email, password);
  await reachAuthenticatedHome(page);
  await skipOrgOnboardingIfPresent(page);
  await refreshFlutterAccessibility(page);
}

test.describe('Experience navigation', () => {
  test('guardian-only user lands on guardian home after login', async ({
    page,
    testUser,
  }) => {
    await loginFromLanding(page, testUser.email, testUser.password);
    await waitForFlutterRoutePattern(page, /\/pc\/home/, 60_000);
    const experience = new ExperiencePage(page);
    await experience.expectGuardianShell();
  });

  test.skip('organisation-only user reaches shelter hub from Pet Care home after login', async ({
    page,
  }) => {
    await prepareLiveApiAccess(page, baseURL());
    const { alice } = await seedRescueHearts(baseURL());
    await loginFromLanding(page, alice.email, alice.password);
    // D-v5-WORKSPACE-2: login always lands on Pet Care first.
    await waitForFlutterRoutePattern(page, /\/pc\/home/, 60_000);
    const experience = new ExperiencePage(page);
    await experience.openDrawerOrgView();
    await experience.expectOrgShell();
    await expect(page.getByText(welcomeAgathaTrackText)).not.toBeVisible();
  });

  test('dual-role user lands on guardian home when no last section saved', async ({
    page,
  }) => {
    await prepareLiveApiAccess(page, baseURL());
    const user = await signupUser(baseURL());
    await createPet(baseURL(), user.accessToken, 'Personal Pet');
    await loginFromLanding(page, user.email, user.password);
    await waitForFlutterRoutePattern(page, /\/pc\/home/, 60_000);
    const experience = new ExperiencePage(page);
    await experience.expectGuardianShell();
    await expect(page.getByText(welcomeAgathaTrackText)).not.toBeVisible();
  });

  test('drawer hides Organisation for all users in Pet Care MVP', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await prepareLiveApiAccess(page, baseURL());
    const user = await signupUser(baseURL());
    await createPet(baseURL(), user.accessToken, 'Drawer MVP Pet');
    await loginFromLanding(page, user.email, user.password);
    await waitForFlutterRoutePattern(page, /\/pc\/home/, 60_000);
    const experience = new ExperiencePage(page);
    await experience.expectDrawerWithoutOrganisation();
  });

  test('dual-role user drawer stays Pet Care MVP (no shelter entry)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await prepareLiveApiAccess(page, baseURL());
    const user = await signupUser(baseURL());
    await createPet(baseURL(), user.accessToken, 'Drawer Pet');
    await loginFromLanding(page, user.email, user.password);
    await waitForFlutterRoutePattern(page, /\/pc\/home/, 60_000);
    const experience = new ExperiencePage(page);
    await experience.expectUnifiedDrawerItems();
  });

  test('user without last section saved lands on guardian home', async ({
    page,
  }) => {
    await prepareLiveApiAccess(page, baseURL());
    const user = await signupUser(baseURL());
    await createPet(baseURL(), user.accessToken, 'Home Pet');
    await loginFromLanding(page, user.email, user.password);
    await waitForFlutterRoutePattern(page, /\/pc\/home/, 60_000);
    const experience = new ExperiencePage(page);
    await experience.expectGuardianShell();
    await expect(page.getByText(welcomeAgathaTrackText)).not.toBeVisible();
  });

  test.skip('user switches to organisation view from guardian drawer', async ({
    page,
  }) => {
    await prepareLiveApiAccess(page, baseURL());
    const { user } = await seedDualRoleUser(baseURL());
    await loginFromLanding(page, user.email, user.password);
    await waitForFlutterRoutePattern(page, /\/pc\/home/, 60_000);
    const experience = new ExperiencePage(page);
    await experience.openDrawerOrgView();
    await expect(
      page.getByRole('button', { name: /open notifications/i }),
    ).toBeVisible({ timeout: 15_000 });
  });

  test.skip('bell badge shows combined unread count across notification kinds', async ({ page }) => {
    // v2 bell uses needs-response + urgent, not legacy unread API count (notifications_v2).
    await prepareLiveApiAccess(page, baseURL());
    const user = await signupUser(baseURL(), {
      firstName: 'Badge',
      lastName: 'Bell',
      email: `bell-${Date.now()}@example.com`,
    });
    await seedOverdueNotification(baseURL(), user.accessToken, {
      petName: 'Milo',
      entryName: 'Vaccine',
    });
    await seedOverdueNotification(baseURL(), user.accessToken, {
      petName: 'Luna',
      entryName: 'Heartworm',
    });
    await seedOverdueNotification(baseURL(), user.accessToken, {
      petName: 'Buddy',
      entryName: 'Flea treatment',
    });

    const seededUnread = await getUnreadNotificationCount(baseURL(), user.accessToken);
    expect(seededUnread).toBeGreaterThanOrEqual(3);

    await loginFromLanding(page, user.email, user.password);
    await waitForFlutterRoutePattern(page, /\/pc\/home/, 60_000);
    const unreadAfterLogin = await getUnreadNotificationCount(baseURL(), user.accessToken);
    expect(unreadAfterLogin).toBeGreaterThanOrEqual(seededUnread);
    const notificationsPage = new NotificationsPage(page);
    await notificationsPage.expectBadgeVisible(unreadAfterLogin);
  });

  test('workspace toggle is hidden in Pet Care MVP', async ({
    page,
    testUser,
  }) => {
    await loginFromLanding(page, testUser.email, testUser.password);
    await waitForFlutterRoutePattern(page, /\/pc\/home/, 60_000);
    await expect(workspaceToggleLocator(page)).not.toBeVisible();

    await page.goto(flutterGotoUrl('/pc/pets'));
    await refreshFlutterAccessibility(page);
    await expect(workspaceToggleLocator(page)).not.toBeVisible();
    await waitForFlutterRoutePattern(page, /\/pc\/pets(?:\?|$)/, 30_000);
    await expect(
      page
        .locator('[flt-semantics-identifier="pet_care_nav_pets"]')
        .or(page.getByRole('button', { name: /^Pets$|^Animaux$/i }))
        .first(),
    ).toBeVisible({ timeout: 30_000 });
    // `/pc/pets` is a primary nav root (Phase 1 §10) — no Back on roots.
    await expect(page.getByRole('button', { name: /back/i })).not.toBeVisible();

    await page.goto(flutterGotoUrl('/add'));
    await refreshFlutterAccessibility(page);
    await expect(
      page
        .locator('[flt-semantics-identifier="experience_back_button"]')
        .or(page.getByRole('button', { name: /go back|back|retour/i })),
    ).toBeVisible({ timeout: 15_000 });
  });

  test.describe('Pet Care deep links and refresh', () => {
    test('browser refresh keeps pets, pet detail, and account routes', async ({
      page,
    }) => {
      await prepareLiveApiAccess(page, baseURL());
      const user = await signupUser(baseURL());
      const pet = await createPet(baseURL(), user.accessToken, 'Refresh Pet');
      await loginFromLanding(page, user.email, user.password);

      await page.goto(flutterGotoUrl('/pc/pets'));
      await refreshFlutterAccessibility(page);
      await waitForFlutterRoutePattern(page, /\/pc\/pets(?:\?|$)/, 30_000);
      await page.reload();
      await refreshFlutterAccessibility(page);
      await waitForFlutterRoutePattern(page, /\/pc\/pets(?:\?|$)/, 30_000);

      await page.goto(flutterGotoUrl(`/pet/${pet.id}`));
      await refreshFlutterAccessibility(page);
      await waitForFlutterRoutePattern(page, new RegExp(`/pet/${pet.id}(?:\\?|$)`), 30_000);
      await page.reload();
      await refreshFlutterAccessibility(page);
      await waitForFlutterRoutePattern(page, new RegExp(`/pet/${pet.id}(?:\\?|$)`), 30_000);

      await page.goto(flutterGotoUrl('/account'));
      await refreshFlutterAccessibility(page);
      await waitForFlutterRoutePattern(page, /\/account(?:\?|$)/, 30_000);
      await page.reload();
      await refreshFlutterAccessibility(page);
      await waitForFlutterRoutePattern(page, /\/account(?:\?|$)/, 30_000);
    });

    test('legacy hash links redirect to canonical paths', async ({ page, testUser }) => {
      await loginFromLanding(page, testUser.email, testUser.password);
      await page.goto(flutterGotoUrl('/#/pc/pets'));
      await refreshFlutterAccessibility(page);
      await waitForFlutterRoutePattern(page, /\/pc\/pets(?:\?|$)/, 30_000);
      expect(page.url()).not.toContain('#/pc/pets');
    });

    test('signed-out account deep link resumes after sign-in', async ({
      page,
      testUser,
    }) => {
      await prepareLiveApiAccess(page, baseURL());
      await loginFromLanding(page, testUser.email, testUser.password);
      await logOutFromApp(page);
      await page.goto(flutterGotoUrl('/account'));
      await waitForFlutterRoutePattern(page, /\/landing/, 30_000);
      expect(page.url()).toMatch(/returnTo=(%2F|\/)account/);
      const landing = new LandingPage(page);
      await landing.login(testUser.email, testUser.password);
      await refreshFlutterAccessibility(page);
      await waitForFlutterRoutePattern(page, /\/account(?:\?|$)/, 30_000);
    });

    test('server SPA fallback serves app routes', async ({ request }) => {
      const response = await request.get(`${baseURL()}/pc/pets`);
      expect(response.status()).toBe(200);
      expect(response.headers()['content-type'] ?? '').toContain('text/html');
    });

    test('direct load of Away planning hub lists seeded absence', async ({
      page,
    }) => {
      await prepareLiveApiAccess(page, baseURL());
      const root = baseURL();
      const user = await signupUser(root);
      const pet = await createPet(root, user.accessToken, 'DeepLinkAwayPet');
      const dateOffset = (days: number): string => {
        const date = new Date();
        date.setUTCDate(date.getUTCDate() + days);
        return date.toISOString().slice(0, 10);
      };
      await createPlannedAbsence(root, user.accessToken, {
        startsOn: dateOffset(10),
        endsOn: dateOffset(17),
        petIds: [pet.id],
      });
      await loginFromLanding(page, user.email, user.password);

      const away = new AwayPlanningPage(page);
      await away.openHub();
      await away.expectYourAbsencesSection();
      await away.expectUpcomingAbsenceVisible('DeepLinkAwayPet');

      await page.reload();
      await refreshFlutterAccessibility(page);
      await waitForFlutterRoutePattern(page, /\/pc\/away(?:\?|$)/, 60_000);
      await away.expectYourAbsencesSection();
      await away.expectUpcomingAbsenceVisible('DeepLinkAwayPet');
    });
  });

  test.skip('guardian chooser hides organisation option for guardian-only users', async ({
    page,
    testUser,
  }) => {
    // frozen-domains-removal-3f9c phase 6: Pet Care MVP no longer exposes /app/choose FTUE
    // for guardian-only sign-in (chooser screen removed from active router).
    await loginFromLanding(page, testUser.email, testUser.password);
    const experience = new ExperiencePage(page);
    await experience.gotoChooser();
    await experience.expectChooserVisible();
    await expect(
      page.getByRole('button', { name: /Track my pets|Suivre mes animaux/i }),
    ).toBeVisible();
  });
});

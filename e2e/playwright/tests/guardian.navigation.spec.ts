/**
 * @bdd guardian_dashboard.feature
 * Scenario: Pet Care compact bottom nav reaches Today, Pets, Care, and Account destinations
 * Scenario: Pet Care leading navigation rail reaches primary destinations at medium width
 * Scenario: Pet Care expanded sidebar reaches primary destinations at wide width
 * Scenario: Mobile Pet Care home uses light app bar without duplicate product brand
 * Scenario: Tablet Pet Care home carries brand in the navigation rail only
 * Scenario: Desktop Pet Care home carries brand in the sidebar only
 */
import { test, expect } from '../fixtures/auth.fixture';
import { LandingPage } from '../pages/landing.page';
import { GuardianDashboardPage } from '../pages/guardian-dashboard.page';
import { OrganizationListPage } from '../pages/organization-list.page';
import { HealthDashboardPage } from '../pages/health-dashboard.page';
import { PetListPage } from '../pages/pet-list.page';
import {
  createOrganization,
  createPet,
  signupUser,
} from '../support/api';
import {
  flutterGotoUrl,
  reachAuthenticatedHome,
  waitForFlutterRoutePattern,
} from '../support/flutter';
import { isCareFirstCompactBuild } from '../support/care-first-compact-env';
import { prepareLiveApiAccess } from '../support/waf';

const baseURL = () => process.env.E2E_BASE_URL ?? 'http://localhost:3000';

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

test.describe('Guardian navigation', () => {
  test('Pet Care compact bottom nav reaches Pets, Actions, and Account destinations', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await prepareLiveApiAccess(page, baseURL());
    const user = await signupUser(baseURL());
    await createPet(baseURL(), user.accessToken, 'NavPet');
    await loginGuardian(page, user.email, user.password);

    const dashboard = new GuardianDashboardPage(page);
    const petList = new PetListPage(page);

    if (isCareFirstCompactBuild()) {
      await waitForFlutterRoutePattern(page, /\/pc\/events(?:\?|$)/, 30_000);
      await page.goto(flutterGotoUrl('/pc/pets'));
      await petList.expectManagePetsLoaded();
      await petList.expectPetVisible('NavPet');

      await dashboard.openBottomNavTab('Care');
      await waitForFlutterRoutePattern(page, /\/pc\/events(?:\?|$)/, 30_000);

      await dashboard.openBottomNavTab('People');
      await waitForFlutterRoutePattern(page, /\/pc\/people(?:\?|$)/, 30_000);
    } else {
      await dashboard.open();

      await dashboard.openBottomNavTab('Pets');
      await petList.expectManagePetsLoaded();
      await petList.expectPetVisible('NavPet');

      await dashboard.openBottomNavTab('Actions');
      await waitForFlutterRoutePattern(page, /\/pc\/events(?:\?|$)/, 30_000);
      await new HealthDashboardPage(page).expectLoaded();
    }

    await dashboard.openBottomNavTab('Account');
    await waitForFlutterRoutePattern(page, /\/account(?:\?|$)/, 30_000);
  });

  test('Guardian leading navigation rail reaches primary destinations at medium width', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 720, height: 900 });
    await prepareLiveApiAccess(page, baseURL());
    const user = await signupUser(baseURL());
    await createPet(baseURL(), user.accessToken, 'RailPet');
    await loginGuardian(page, user.email, user.password);

    const dashboard = new GuardianDashboardPage(page);
    await dashboard.open();
    await dashboard.expectLeadingNavRailVisible();

    await dashboard.openLeadingNavDestination('Pets');
    const petList = new PetListPage(page);
    await petList.expectManagePetsLoaded();
    await petList.expectPetVisible('RailPet');

    await dashboard.openLeadingNavDestination('Actions');
    await waitForFlutterRoutePattern(page, /\/pc\/events(?:\?|$)/, 30_000);
    await new HealthDashboardPage(page).expectLoaded();

    await dashboard.openLeadingNavDestination('People');
    await waitForFlutterRoutePattern(page, /\/pc\/people(?:\?|$)/, 30_000);

    await dashboard.openLeadingNavDestination('Account');
    await waitForFlutterRoutePattern(page, /\/account(?:\?|$)/, 30_000);
  });

  test('Guardian expanded sidebar reaches primary destinations at wide width', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1024, height: 900 });
    await prepareLiveApiAccess(page, baseURL());
    const user = await signupUser(baseURL());
    await createPet(baseURL(), user.accessToken, 'SidebarPet');
    await loginGuardian(page, user.email, user.password);

    const dashboard = new GuardianDashboardPage(page);
    await dashboard.open();
    await dashboard.expectLeadingNavSidebarVisible();

    await dashboard.openLeadingNavDestination('Pets');
    const petList = new PetListPage(page);
    await petList.expectManagePetsLoaded();
    await petList.expectPetVisible('SidebarPet');

    await dashboard.openLeadingNavDestination('Actions');
    await waitForFlutterRoutePattern(page, /\/pc\/events(?:\?|$)/, 30_000);
    await new HealthDashboardPage(page).expectLoaded();

    await dashboard.openLeadingNavDestination('People');
    await waitForFlutterRoutePattern(page, /\/pc\/people(?:\?|$)/, 30_000);

    await dashboard.openLeadingNavDestination('Account');
    await waitForFlutterRoutePattern(page, /\/account(?:\?|$)/, 30_000);
  });

  test('Mobile Pet Care home uses light app bar without duplicate product brand', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await prepareLiveApiAccess(page, baseURL());
    const user = await signupUser(baseURL());
    await createPet(baseURL(), user.accessToken, 'BrandPet');
    await loginGuardian(page, user.email, user.password);

    const dashboard = new GuardianDashboardPage(page);
    await dashboard.open();
    await dashboard.expectMobileShellHierarchy();
  });

  test('Tablet Pet Care home carries brand in the navigation rail only', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 720, height: 900 });
    await prepareLiveApiAccess(page, baseURL());
    const user = await signupUser(baseURL());
    await createPet(baseURL(), user.accessToken, 'RailBrandPet');
    await loginGuardian(page, user.email, user.password);

    const dashboard = new GuardianDashboardPage(page);
    await dashboard.open();
    await dashboard.expectTabletShellHierarchy();
  });

  test('Desktop Pet Care home carries brand in the sidebar only', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1024, height: 900 });
    await prepareLiveApiAccess(page, baseURL());
    const user = await signupUser(baseURL());
    await createPet(baseURL(), user.accessToken, 'SidebarBrandPet');
    await loginGuardian(page, user.email, user.password);

    const dashboard = new GuardianDashboardPage(page);
    await dashboard.open();
    await dashboard.expectDesktopShellHierarchy();
  });

  test.skip('Workspace toggle switches between Pet Care and Shelter when available', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await prepareLiveApiAccess(page, baseURL());
    const user = await signupUser(baseURL());
    await createOrganization(baseURL(), user.accessToken, { name: 'Harbour Shelter' });
    await createPet(baseURL(), user.accessToken, 'TogglePet');
    await loginGuardian(page, user.email, user.password);

    const dashboard = new GuardianDashboardPage(page);
    await dashboard.open();
    await dashboard.expectWorkspaceToggleVisible();

    await dashboard.switchToShelterWorkspace();
    await new OrganizationListPage(page).expectLoaded();

    await dashboard.openWorkspaceMenu();
    await dashboard.selectWorkspaceMenuItem(/^Pet Care$|^Suivi$/i);
    await waitForFlutterRoutePattern(page, /\/pc\/home(?:\?|$)/, 30_000);
    await expect(dashboard.careRegion()).toBeVisible();
  });
});

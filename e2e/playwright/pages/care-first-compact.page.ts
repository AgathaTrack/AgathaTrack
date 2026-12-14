import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';

import { GuardianDashboardPage } from './guardian-dashboard.page';
import { HealthDashboardPage } from './health-dashboard.page';
import { refreshFlutterAccessibility } from '../support/flutter';
import { isCareFirstCompactBuild } from '../support/care-first-compact-env';

/**
 * Compact Care-first pilot surfaces (#2982) below 600px with CARE_FIRST_COMPACT build.
 */
export class CareFirstCompactPage {
  private readonly shell = new GuardianDashboardPage(this.page);
  private readonly health = new HealthDashboardPage(this.page);

  constructor(private readonly page: Page) {}

  async expectCareRootLoaded(): Promise<void> {
    await this.health.expectLoaded();
  }

  async expectFourTabShell(): Promise<void> {
    await refreshFlutterAccessibility(this.page);
    if (isCareFirstCompactBuild()) {
      await expect(
        this.page.locator('[flt-semantics-identifier="pet_care_nav_care"]'),
      ).toBeVisible();
      await expect(
        this.page.locator('[flt-semantics-identifier="pet_care_nav_away"]'),
      ).toBeVisible();
      await expect(
        this.page.locator('[flt-semantics-identifier="pet_care_nav_people"]'),
      ).toBeVisible();
      await expect(
        this.page.locator('[flt-semantics-identifier="pet_care_nav_account"]'),
      ).toBeVisible();
      await expect(
        this.page.locator('[flt-semantics-identifier="pet_care_nav_dashboard"]'),
      ).toHaveCount(0);
    }
  }

  async expectFiveTabShell(): Promise<void> {
    await refreshFlutterAccessibility(this.page);
    await expect(
      this.page.locator('[flt-semantics-identifier="pet_care_nav_dashboard"]'),
    ).toBeVisible();
    await expect(
      this.page.locator('[flt-semantics-identifier="pet_care_nav_away"]'),
    ).toHaveCount(0);
  }

  async selectPetByName(name: string): Promise<void> {
    await refreshFlutterAccessibility(this.page);
    await this.page
      .getByRole('button', { name: new RegExp(name, 'i') })
      .first()
      .click();
    await refreshFlutterAccessibility(this.page);
  }

  async tapScopeAll(): Promise<void> {
    await this.page
      .getByRole('checkbox', { name: /^All$|^Tous$/i })
      .or(this.page.getByRole('button', { name: /^All$|^Tous$/i }))
      .first()
      .click();
    await refreshFlutterAccessibility(this.page);
  }

  async openFilterSheet(): Promise<void> {
    await this.page
      .getByRole('button', { name: /^Filters$|^Filtres$/i })
      .first()
      .click();
    await refreshFlutterAccessibility(this.page);
  }

  async expectCompactSelectorVisible(): Promise<void> {
    await expect(
      this.page.getByRole('checkbox', { name: /^All$|^Tous$/i }).first(),
    ).toBeVisible({ timeout: 30_000 });
  }

  async applyMedicationFamilyFilter(): Promise<void> {
    await this.openFilterSheet();
    await this.page
      .locator('[key="filter_sheet_family_medication"]')
      .or(this.page.locator('[flt-semantics-identifier="filter_sheet_family_medication"]'))
      .click();
    await this.page
      .locator('[key="collection_filter_sheet_done"]')
      .or(this.page.locator('[flt-semantics-identifier="collection_filter_sheet_done"]'))
      .click();
    await refreshFlutterAccessibility(this.page);
  }

  async expectActiveListFiltersVisible(): Promise<void> {
    const activeFilters = this.page
      .locator('[key="care_compact_active_filters"]')
      .or(this.page.locator('[flt-semantics-identifier="care_compact_active_filters"]'));
    await expect(activeFilters).toBeVisible({ timeout: 15_000 });
    await expect(
      this.page
        .locator('[key="active_filter_family_medication"]')
        .or(this.page.locator('[flt-semantics-identifier="active_filter_family_medication"]')),
    ).toBeVisible();
  }

  careTabButton() {
    return this.page
      .locator('[flt-semantics-identifier="pet_care_nav_care"]')
      .or(this.page.getByRole('button', { name: /^Care$|^Soins$/i }));
  }

  async expectNavAttentionCount(count: number): Promise<void> {
    await refreshFlutterAccessibility(this.page);
    const careNav = this.page.locator('[flt-semantics-identifier="pet_care_nav_care"]');
    await expect(careNav).toBeVisible();
    const merged = `${await careNav.getAttribute('aria-label')} ${await careNav.innerText()}`;
    if (count === 0) {
      expect(merged).not.toMatch(/\b\d+\b/);
      return;
    }
    expect(merged).toMatch(new RegExp(`\\b${count}\\b`));
  }

  private dockExpandButton() {
    return this.page.getByRole('button', {
      name: /more actions|autres actions|Développer les actions|Réduire les actions|expand/i,
    });
  }

  async expandDock(): Promise<void> {
    await this.dockExpandButton().first().click();
    await refreshFlutterAccessibility(this.page);
  }

  async openRecordWeightFromDock(): Promise<void> {
    await this.expandDock();
    await this.page
      .getByRole('button', { name: /Record weight|Enregistrer le poids/i })
      .click();
    await refreshFlutterAccessibility(this.page);
  }

  async openShareReportFromDock(): Promise<void> {
    await this.expandDock();
    await this.page
      .getByRole('button', { name: /Share pet report|Partager le rapport/i })
      .click();
    await refreshFlutterAccessibility(this.page);
  }

  dockBounds() {
    return this.dockExpandButton().first().boundingBox();
  }

  async expectOverdueRecordAboveDock(entryId: string): Promise<void> {
    await refreshFlutterAccessibility(this.page);
    const markDone = this.page.locator(
      `[flt-semantics-identifier="pet_care_action_done_${entryId}"]`,
    );
    const dock = this.page
      .getByRole('button', { name: /New care|Nouveau soin/i })
      .first();
    await expect(markDone).toBeVisible();
    await expect(dock).toBeVisible();
    const [rowBox, dockBox] = await Promise.all([markDone.boundingBox(), dock.boundingBox()]);
    expect(rowBox).toBeTruthy();
    expect(dockBox).toBeTruthy();
    if (rowBox && dockBox) {
      expect(rowBox.y + rowBox.height).toBeLessThanOrEqual(dockBox.y + 2);
    }
  }

  async openBottomTab(label: 'Care' | 'Away' | 'Contacts' | 'Account' | 'Dashboard' | 'Pets' | 'Actions' | 'People'): Promise<void> {
    await this.shell.openBottomNavTab(label);
  }

  async openLeadingTab(label: string): Promise<void> {
    await this.shell.openLeadingNavDestination(label);
  }
}
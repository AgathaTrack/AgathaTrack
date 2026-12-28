import type { Locator, Page } from '@playwright/test';
import { expect } from '@playwright/test';

import { GuardianDashboardPage } from './guardian-dashboard.page';
import { HealthDashboardPage } from './health-dashboard.page';
import {
  dismissConsentBannerIfPresent,
  flutterGotoUrl,
  flutterRoutePath,
  refreshFlutterAccessibility,
} from '../support/flutter';
import { isCareFirstCompactBuild } from '../support/care-first-compact-env';

/**
 * Compact Care-first pilot surfaces (#2982) below 600px with CARE_FIRST_COMPACT build.
 */
export class CareFirstCompactPage {
  private readonly shell: GuardianDashboardPage;
  private readonly health: HealthDashboardPage;

  constructor(private readonly page: Page) {
    this.shell = new GuardianDashboardPage(page);
    this.health = new HealthDashboardPage(page);
  }

  private compactSelector(): Locator {
    return this.page
      .locator('[flt-semantics-identifier="care_compact_selector"]')
      .or(this.page.locator('[key="care_compact_selector"]'));
  }

  private railHost(): Locator {
    return this.page
      .locator('[key="care_compact_selector_slot"]')
      .or(this.compactSelector());
  }

  private railPetScopeTiles(): Locator {
    return this.railHost().getByRole('button', { name: /,.+/ });
  }

  private petRailNamePrefix(name: string): RegExp {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`^${escaped},`, 'i');
  }

  private async railPetTileSelected(tile: Locator): Promise<boolean> {
    return (await tile.getAttribute('aria-selected')) === 'true';
  }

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

  /** Leaves only the named pet in scope (D-CIE-072 all-selected default). */
  async selectPetByName(name: string): Promise<void> {
    await refreshFlutterAccessibility(this.page);
    const viewProfile = this.page.locator(
      '[flt-semantics-identifier="care_compact_view_profile"]',
    );
    await expect(this.page.getByRole('button', { name: this.petRailNamePrefix(name) }).first())
      .toBeVisible();
    if (await viewProfile.isVisible()) {
      return;
    }
    const tiles = this.railPetScopeTiles();
    const total = await tiles.count();
    expect(total).toBeGreaterThan(0);
    const targetLower = name.toLowerCase();
    const petNameOnTile = async (tile: Locator): Promise<string> =>
      tile.evaluate((el) => {
        const label = el.getAttribute('aria-label');
        if (label) return label.split(',')[0]?.trim() ?? '';
        const text = (el.textContent ?? '').trim();
        return text.split('\n')[0]?.split(',')[0]?.trim() ?? text.split(',')[0]?.trim() ?? '';
      });
    let deselectedSelectedOther = false;
    for (let i = 0; i < total; i += 1) {
      const tile = tiles.nth(i);
      const petName = await petNameOnTile(tile);
      if (petName.toLowerCase() === targetLower) continue;
      if (await this.railPetTileSelected(tile)) {
        await tile.click();
        await refreshFlutterAccessibility(this.page);
        deselectedSelectedOther = true;
      }
    }
    if (!deselectedSelectedOther && !(await viewProfile.isVisible())) {
      for (let i = 0; i < total; i += 1) {
        const tile = tiles.nth(i);
        const petName = await petNameOnTile(tile);
        if (petName.toLowerCase() === targetLower) continue;
        await tile.click();
        await refreshFlutterAccessibility(this.page);
        if (await viewProfile.isVisible()) break;
      }
    }
    await expect(viewProfile).toBeVisible({ timeout: 15_000 });
    await refreshFlutterAccessibility(this.page);
  }

  /** `?pet=` on `/pc/events` — sorted ID list; empty means implicit household. */
  async expectRoutePetQuery(petIds: string[]): Promise<void> {
    await expect(async () => {
      const href = this.page.url();
      if (petIds.length === 0) {
        expect(href).not.toMatch(/[?&]pet=/);
        return;
      }
      for (const id of petIds) {
        expect(href).toContain(id);
      }
      const match = href.match(/[?&]pet=([^&#]+)/);
      expect(match).not.toBeNull();
      const fromUrl = (match?.[1] ?? '').split(',').map((id) => id.trim()).filter(Boolean);
      expect(fromUrl.length).toBe(petIds.length);
    }).toPass({ timeout: 20_000 });
  }

  async expectRailSelectedPetCount(count: number): Promise<void> {
    await expect(async () => {
      await refreshFlutterAccessibility(this.page);
      const tiles = this.railPetScopeTiles();
      const total = await tiles.count();
      let selectedCount = 0;
      for (let i = 0; i < total; i += 1) {
        if (await this.railPetTileSelected(tiles.nth(i))) selectedCount += 1;
      }
      expect(selectedCount).toBe(count);
    }).toPass({ timeout: 15_000 });
  }

  /** Pet profile link when one pet is scoped (#3140); not per-tile eye pills. */
  async openViewProfileForScopedPet(): Promise<void> {
    await refreshFlutterAccessibility(this.page);
    const selector = this.page
      .locator('[flt-semantics-identifier="care_compact_selector"]')
      .or(this.page.locator('[key="care_compact_selector"]'));
    const scoped = this.page
      .locator('[flt-semantics-identifier="care_compact_view_profile"]')
      .or(selector.getByRole('button', { name: /View profile|Voir le profil/i }));
    await expect(scoped.first()).toBeVisible({ timeout: 15_000 });
    await scoped.first().click();
    await refreshFlutterAccessibility(this.page);
  }

  /** Returns to implicit household scope (every rail card selected, D-CIE-072). */
  async tapScopeAll(): Promise<void> {
    await refreshFlutterAccessibility(this.page);
    const legacyAll = this.page
      .getByRole('checkbox', { name: /^All$|^Tous$/i })
      .or(this.page.getByRole('button', { name: /^All$|^Tous$/i }));
    if ((await legacyAll.count()) > 0) {
      await legacyAll.first().click();
      await refreshFlutterAccessibility(this.page);
      return;
    }
    const viewProfile = this.page.locator(
      '[flt-semantics-identifier="care_compact_view_profile"]',
    );
    if (!(await viewProfile.isVisible())) {
      return;
    }
    const tiles = this.railPetScopeTiles();
    const total = await tiles.count();
    for (let i = 0; i < total; i += 1) {
      const tile = tiles.nth(i);
      if (!(await this.railPetTileSelected(tile))) {
        await tile.click();
        await refreshFlutterAccessibility(this.page);
      }
    }
    await expect(viewProfile).toBeHidden({ timeout: 15_000 });
  }

  async openFilterSheet(): Promise<void> {
    await this.page
      .getByRole('button', { name: /^Filters$|^Filtres$/i })
      .first()
      .click();
    await refreshFlutterAccessibility(this.page);
  }

  async expectCompactSelectorVisible(): Promise<void> {
    const selector = this.page
      .locator('[key="care_compact_selector"]')
      .or(this.page.locator('[flt-semantics-identifier="care_compact_selector"]'))
      .or(this.page.locator('[key="care_compact_add_pet"]'))
      .or(this.page.locator('[flt-semantics-identifier="care_compact_add_pet"]'));
    await expect(selector.first()).toBeVisible({ timeout: 30_000 });
  }

  async applyMedicationFamilyFilter(): Promise<void> {
    await this.applyFamilyFilter('medication');
  }

  private async closeFilterSheet(): Promise<void> {
    await this.page.getByRole('button', { name: /^Done$|^Terminé$|^Fait$/i }).click();
    await refreshFlutterAccessibility(this.page);
  }

  async expectActiveListFiltersVisible(): Promise<void> {
    const activeFilters = this.page
      .locator('[key="care_compact_active_filters"]')
      .or(this.page.locator('[flt-semantics-identifier="care_compact_active_filters"]'));
    const chipOrClear = this.page.getByRole('button', {
      name: /Clear all filters|Effacer tous les filtres/i,
    });
    const filtersButton = this.page.getByRole('button', {
      name: /Filters \d|Filtres \d/i,
    });
    const familyChip = this.page.getByRole('checkbox', {
      name: /Medication|Médicaments|Dental|Dentaire|Prevention|Prévention|Grooming|Toilettage/i,
    });
    await expect(
      activeFilters.or(chipOrClear).or(filtersButton).or(familyChip).first(),
    ).toBeVisible({ timeout: 15_000 });
  }

  careTabButton() {
    return this.page
      .locator('[flt-semantics-identifier="pet_care_nav_care"]')
      .or(this.page.getByRole('button', { name: /^Care$|^Soins$/i }));
  }

  private navTabSemantics(tab: 'care' | 'away' | 'people' | 'account') {
    const id = `pet_care_nav_${tab}`;
    return this.page.locator(`[flt-semantics-identifier="${id}"]`);
  }

  /** Bottom bar selected state (Flutter web maps Semantics.selected to aria-current). */
  async expectNavTabSelected(tab: 'care' | 'away' | 'people' | 'account'): Promise<void> {
    await refreshFlutterAccessibility(this.page);
    const locator = this.navTabSemantics(tab);
    await expect(locator).toBeVisible();
    await expect(locator).toHaveAttribute('aria-current', 'true');
  }

  /** Reads the plum Care tab badge ([careNavAttentionBadgeSemantics]). */
  async readNavAttentionCount(): Promise<number> {
    await refreshFlutterAccessibility(this.page);
    const careNav = this.page.locator('[flt-semantics-identifier="pet_care_nav_care"]');
    await expect(careNav).toBeVisible();

    const labels = await this.page.locator('[aria-label]').evaluateAll((nodes) =>
      nodes.map((n) => n.getAttribute('aria-label') ?? ''),
    );
    for (const label of labels) {
      const match =
        label.match(/Care:\s*(\d+)\s+items/i) ??
        label.match(/Actions\s*:\s*(\d+)\s+soins/i) ??
        label.match(/Care:\s*(\d+)\s+item due/i) ??
        label.match(/Actions\s*:\s*(\d+)\s+soin à faire/i);
      if (match) return Number.parseInt(match[1] ?? '0', 10);
    }

    const text = (await careNav.innerText()).replace(/\s+/g, ' ').trim();
    const tail = text.match(/\b(\d{1,2})\s*$/);
    return tail ? Number.parseInt(tail[1]!, 10) : 0;
  }

  async expectNavAttentionCount(count: number): Promise<void> {
    await expect(async () => {
      expect(await this.readNavAttentionCount()).toBe(count);
    }).toPass({ timeout: 20_000 });
  }

  /** Shell extended FAB (replaces the legacy in-column care dock, #3112). */
  private addCareFab() {
    return this.page
      .locator('[key="care_compact_add_care_fab"]')
      .or(this.page.getByRole('button', { name: /Add care|Ajouter un soin/i }));
  }

  /** App-bar overflow for weight, reports, and related care actions (#3112). */
  private moreActionsButton() {
    return this.page
      .locator('[key="care_dock_more_actions"]')
      .or(
        this.page.getByRole('button', {
          name: /Care actions|Actions de soins/i,
        }),
      );
  }

  async expandDock(): Promise<void> {
    await dismissConsentBannerIfPresent(this.page);
    await refreshFlutterAccessibility(this.page);
    const more = this.moreActionsButton().first();
    await expect(more).toBeVisible({ timeout: 30_000 });
    await more.click();
    await refreshFlutterAccessibility(this.page);
  }

  async openRecordWeightFromDock(): Promise<void> {
    await this.expandDock();
    await this.page
      .locator('[key="care_dock_record_weight"]')
      .or(this.page.getByRole('button', { name: /Record weight|Enregistrer le poids/i }))
      .first()
      .click();
    await refreshFlutterAccessibility(this.page);
  }

  async openShareReportFromDock(): Promise<void> {
    await this.expandDock();
    await this.page
      .locator('[key="care_dock_share_report"]')
      .or(this.page.getByRole('button', { name: /Share pet report|Partager le rapport/i }))
      .first()
      .click();
    await refreshFlutterAccessibility(this.page);
  }

  dockBounds() {
    return this.addCareFab().first().boundingBox();
  }

  async expectOverdueRecordAboveDock(entryId: string): Promise<void> {
    await refreshFlutterAccessibility(this.page);
    const markDone = this.page.locator(
      `[flt-semantics-identifier="pet_care_action_done_${entryId}"]`,
    );
    const fab = this.addCareFab().first();
    await expect(markDone).toBeVisible();
    await expect(fab).toBeVisible();
    const [rowBox, fabBox] = await Promise.all([markDone.boundingBox(), fab.boundingBox()]);
    expect(rowBox).toBeTruthy();
    expect(fabBox).toBeTruthy();
    if (rowBox && fabBox) {
      // List reserves bottom inset (96dp) for the FAB; allow a few px of overlap on the 48dp mark-done control.
      expect(rowBox.y + rowBox.height).toBeLessThanOrEqual(fabBox.y + 12);
    }
  }

  async openBottomTab(label: 'Care' | 'Away' | 'Contacts' | 'Account' | 'Dashboard' | 'Pets' | 'Actions' | 'People'): Promise<void> {
    await this.shell.openBottomNavTab(label);
  }

  async openLeadingTab(label: string): Promise<void> {
    await this.shell.openLeadingNavDestination(label);
  }

  stateMessage(title: RegExp) {
    return this.page.getByText(title);
  }

  async expectStateTitle(title: RegExp): Promise<void> {
    await refreshFlutterAccessibility(this.page);
    await expect(this.stateMessage(title).first()).toBeVisible({ timeout: 30_000 });
  }

  async applyFamilyFilter(
    family: 'medication' | 'dental' | 'grooming' | 'parasite_prevention',
  ): Promise<void> {
    const keyByFamily: Partial<Record<typeof family, string>> = {
      medication: 'filter_sheet_family_medication',
      dental: 'filter_sheet_family_dental',
    };
    const labels: Record<typeof family, RegExp> = {
      medication: /Medication|Médicaments?/i,
      dental: /Dental|Dentaire|Soins dentaires/i,
      grooming: /Grooming|Toilettage/i,
      parasite_prevention: /Prevention|Prévention|Parasite prevention|Prévention antiparasitaire/i,
    };
    await this.openFilterSheet();
    const filterKey = keyByFamily[family];
    if (filterKey) {
      const byKey = this.page
        .locator(`[key="${filterKey}"]`)
        .or(this.page.locator(`[flt-semantics-identifier="${filterKey}"]`));
      if (await byKey.first().isVisible({ timeout: 3_000 }).catch(() => false)) {
        await byKey.first().click();
      } else {
        await this.page.getByRole('checkbox', { name: labels[family] }).first().click();
      }
    } else {
      await this.page.getByRole('checkbox', { name: labels[family] }).first().click();
    }
    await this.closeFilterSheet();
  }

  async resetFiltersFromEmptyState(): Promise<void> {
    await this.page
      .locator('[key="care_compact_reset_filters"]')
      .or(this.page.locator('[flt-semantics-identifier="care_compact_reset_filters"]'))
      .or(this.page.getByRole('button', { name: /Reset filters|Réinitialiser les filtres/i }))
      .click();
    await refreshFlutterAccessibility(this.page);
  }

  pausedCareSection() {
    return this.page
      .locator('[key="global_events_paused_care_toggle"]')
      .or(this.page.locator('[flt-semantics-identifier="global_events_paused_care"]'))
      .or(this.page.getByRole('button', { name: /Show Paused care|Show Soins en pause|Paused care|Soins en pause/i }));
  }

  closedCareSection() {
    return this.page
      .locator('[key="global_events_closed_care_toggle"]')
      .or(this.page.locator('[flt-semantics-identifier="global_events_closed_care"]'))
      .or(this.page.getByRole('button', { name: /Show Closed care|Show Soins clôturés|Closed care|Soins clôturés/i }));
  }

  private lifecycleSectionHeader(kind: 'paused' | 'closed') {
    const paused = /Paused care \(\d+\)|Soins en pause \(\d+\)/i;
    const closed = /Closed care \(\d+\)|Soins clôturés \(\d+\)/i;
    const pattern = kind === 'paused' ? paused : closed;
    return this.page
      .getByRole('heading', { name: pattern })
      .or(this.page.getByRole('button', { name: pattern }))
      .or(
        this.page.getByRole('button', {
          name: kind === 'paused' ? /Show Paused care|Show Soins en pause/i : /Show Closed care|Show Soins clôturés/i,
        }),
      )
      .or(kind === 'paused' ? this.pausedCareSection() : this.closedCareSection());
  }

  private async ensureOnCareEventsList(): Promise<void> {
    if (!flutterRoutePath(this.page.url()).startsWith('/pc/events')) {
      await this.page.getByRole('button', { name: /Go back|Retour/i }).first().click();
      await refreshFlutterAccessibility(this.page);
    }
  }

  async scrollUntilLifecycleSection(kind: 'paused' | 'closed'): Promise<void> {
    const sectionToggle =
      kind === 'paused' ? this.pausedCareSection() : this.closedCareSection();
    await expect(async () => {
      if (await sectionToggle.first().isVisible().catch(() => false)) return;
      await this.scrollCareList(900);
      await expect(sectionToggle.first()).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 60_000 });
  }

  private async toggleLifecycleSection(
    kind: 'paused' | 'closed',
    rowName: RegExp,
  ): Promise<void> {
    await this.ensureOnCareEventsList();
    const sectionToggle =
      kind === 'paused' ? this.pausedCareSection() : this.closedCareSection();
    const row = this.page.getByRole('button', { name: rowName }).first();

    await expect(async () => {
      if (await row.isVisible().catch(() => false)) return;
      if (!(await sectionToggle.first().isVisible().catch(() => false))) {
        await this.scrollCareList(900);
        return;
      }
      const toggle = sectionToggle.first();
      // Activate by keyboard, not coordinates: after a DOM scroll, a pointer click can
      // reach Flutter before its layout catches up and open whichever row was there before.
      await toggle.focus();
      await this.page.keyboard.press('Enter');
      await refreshFlutterAccessibility(this.page);
      await expect(row).toBeVisible({ timeout: 3_000 });
      expect(flutterRoutePath(this.page.url())).toMatch(/^\/pc\/events/);
    }).toPass({ timeout: 60_000 });
  }

  async expandPausedCare(): Promise<void> {
    await this.toggleLifecycleSection('paused', /Paused nail trim/i);
  }

  async expandClosedCare(): Promise<void> {
    await this.toggleLifecycleSection('closed', /Closed flea program/i);
  }

  suggestionsSection() {
    return this.page.locator('[flt-semantics-identifier="care_compact_contextual_suggestions"]');
  }

  safeguardsSection() {
    return this.page.locator('[flt-semantics-identifier="care_compact_contextual_safeguards"]');
  }

  async expandSuggestions(): Promise<void> {
    const toggle = this.page
      .getByRole('button', {
        name: /Suggested by Agatha|Suggéré par Agatha/i,
      })
      .or(
        this.page.getByRole('heading', {
          name: /Suggested by Agatha|Suggéré par Agatha/i,
        }),
      )
      .or(this.page.locator('[key="care_compact_contextual_suggestions_toggle"]'))
      .or(
        this.page.locator('[flt-semantics-identifier="care_compact_contextual_suggestions_toggle"]'),
      );
    await toggle.first().click();
    await refreshFlutterAccessibility(this.page);
  }

  careScrollSurface() {
    return this.page
      .locator('[key="care_compact_scroll"]')
      .or(this.page.locator('[flt-semantics-identifier="care_compact_scroll"]'));
  }

  async scrollCareList(pixels: number): Promise<void> {
    await refreshFlutterAccessibility(this.page);
    const surface = this.careScrollSurface().or(this.page.locator('flt-glass-pane')).first();
    const box = await surface.boundingBox();
    const x = box ? box.x + box.width / 2 : 188;
    const yStart = box ? box.y + Math.min(box.height * 0.62, box.height - 24) : 420;
    const dragSteps = Math.min(24, Math.max(6, Math.ceil(pixels / 40)));
    const yEnd = yStart - pixels;
    await this.page.mouse.move(x, yStart);
    await this.page.mouse.down();
    await this.page.mouse.move(x, yEnd, { steps: dragSteps });
    await this.page.mouse.up();
    const step = 180;
    const wheelSteps = Math.max(2, Math.ceil(pixels / step));
    await this.page.mouse.move(x, yStart);
    for (let i = 0; i < wheelSteps; i++) {
      await this.page.mouse.wheel(0, step);
    }
    await refreshFlutterAccessibility(this.page);
  }

  async readCareScrollOffset(): Promise<number> {
    return this.page.evaluate(() => {
      let max = window.scrollY;
      const keyed =
        (document.querySelector('[key="care_compact_scroll"]') as HTMLElement | null) ??
        (document.querySelector('[flt-semantics-identifier="care_compact_scroll"]') as
          | HTMLElement
          | null);
      if (keyed && keyed.scrollTop > max) {
        max = keyed.scrollTop;
      }
      for (const el of document.querySelectorAll<HTMLElement>('*')) {
        if (el.scrollTop > max) {
          max = el.scrollTop;
        }
      }
      return max;
    });
  }

  /** Scroll until deep filler content is visible (profile-return CFR tests). */
  async scrollCareListToDeepFiller(label = 'Scroll filler 5'): Promise<void> {
    const distantRow = this.page
      .getByRole('button', { name: label })
      .or(this.page.getByText(label, { exact: true }));
    await expect(async () => {
      if (await distantRow.first().isVisible().catch(() => false)) {
        return;
      }
      await this.scrollCareList(900);
      await expect(distantRow.first()).toBeVisible({ timeout: 3_000 });
    }).toPass({ timeout: 90_000 });
    await refreshFlutterAccessibility(this.page);
  }

  async openAccountRoot(): Promise<void> {
    await this.page.goto(flutterGotoUrl('/account'));
    await refreshFlutterAccessibility(this.page);
    await expect(this.page).toHaveURL(/\/account(?:\?|$)/);
  }

  async openManagePetsFromAccount(): Promise<void> {
    await this.openAccountRoot();
    await this.page
      .locator('[key="account_manage_pets"]')
      .or(this.page.locator('[flt-semantics-identifier="account_manage_pets"]'))
      .or(this.page.getByRole('button', { name: /Manage pets|Gérer les animaux/i }))
      .click();
    await refreshFlutterAccessibility(this.page);
  }

  async openPetTagsFromAccount(): Promise<void> {
    await this.openAccountRoot();
    await this.page
      .locator('[key="account_pet_tags"]')
      .or(this.page.getByRole('button', { name: /Pet tags|Étiquettes/i }))
      .click();
    await refreshFlutterAccessibility(this.page);
  }

  async expectDockActionVisible(label: RegExp): Promise<void> {
    await this.expandDock();
    await expect(this.page.getByRole('button', { name: label })).toBeVisible();
  }
}
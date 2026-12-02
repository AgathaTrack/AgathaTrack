import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';
import {
  fillTextbox,
  flutterGotoUrl,
  flutterRoutePath,
  refreshFlutterAccessibility,
  semanticsByName,
  waitForFlutterRoutePattern,
} from '../support/flutter';
import { isLiveHostingTarget } from '../support/hosting';

/**
 * Weight tracking screen (`/pet/:petId/weight`).
 * Maps to: flutter_app/test/bdd/features/weight_tracking.feature
 */
export class WeightTrackingPage {
  constructor(private readonly page: Page) {}

  /** Flutter 3.44 web SegmentedButton exposes kg/lb as button, not radio. */
  private kgUnitLocator() {
    return this.page
      .getByRole('button', { name: /^kg$/i })
      .or(this.page.getByRole('radio', { name: 'kg' }));
  }

  private lbUnitLocator() {
    return this.page
      .getByRole('button', { name: /^lb$/i })
      .or(this.page.getByRole('radio', { name: 'lb' }));
  }

  /** Any stable affordance that the dedicated weight screen is open. */
  private weightScreenLocator() {
    return this.kgUnitLocator()
      .or(this.page.getByRole('banner', { name: /Weight tracking|Suivi du poids/i }))
      .or(
        this.page.getByRole('button', {
          name: /Record weight|Enregistrer le poids/i,
        }),
      );
  }

  private async waitForWeightEntriesListResponse(
    minCount = 0,
    timeoutMs = 30_000,
  ): Promise<void> {
    await this.page
      .waitForResponse(
        async (res) => {
          if (res.request().method() !== 'GET' || !res.ok()) {
            return false;
          }
          const url = res.url();
          if (!url.includes('weight-entries')) {
            return false;
          }
          if (url.includes('overview') || url.includes('latest')) {
            return false;
          }
          if (minCount > 0) {
            try {
              const data = (await res.json()) as unknown;
              return Array.isArray(data) && data.length >= minCount;
            } catch {
              return false;
            }
          }
          return true;
        },
        { timeout: timeoutMs },
      )
      .catch(() => undefined);
  }

  /** Navigate to the dedicated weight tracking screen from pet profile. */
  async openSection(): Promise<void> {
    const route = flutterRoutePath(this.page.url());
    const onWeightRoute = /\/weight(?:\?|$)/.test(route);
    if (
      onWeightRoute &&
      (await this.weightScreenLocator().first().isVisible().catch(() => false))
    ) {
      await refreshFlutterAccessibility(this.page);
      return;
    }

    await expect(async () => {
      await refreshFlutterAccessibility(this.page);

      const route = flutterRoutePath(this.page.url());
      const petMatch = route.match(/^\/pet\/([^/]+)(?:\/|$)/);
      if (petMatch && route.includes('/weight')) {
        // Already on the weight route — wait for shell; never click profile nav here.
        await waitForFlutterRoutePattern(
          this.page,
          new RegExp(`^/pet/${petMatch[1]}/weight(?:\\?|$)`),
          5_000,
        );
      } else if (petMatch) {
        const weightRoute = `/pet/${petMatch[1]}/weight`;
        const entriesLoaded = this.waitForWeightEntriesListResponse();
        await this.page.goto(flutterGotoUrl(weightRoute));
        await entriesLoaded;
        await refreshFlutterAccessibility(this.page);
        await waitForFlutterRoutePattern(
          this.page,
          new RegExp(`^/pet/${petMatch[1]}/weight(?:\\?|$)`),
          15_000,
        );
      } else {
        const navRow = semanticsByName(this.page, /Weight tracking|Suivi du poids/i);
        await navRow.scrollIntoViewIfNeeded();
        await navRow.click();
      }

      await this.weightScreenLocator().first().waitFor({ timeout: 5_000 });
    }).toPass({ timeout: 30_000 });

    await refreshFlutterAccessibility(this.page);
  }

  /** Wait until the weight tracking screen is visible. */
  async expectLoaded(): Promise<void> {
    await this.weightScreenLocator().first().waitFor({ timeout: 30_000 });
  }

  private async recoverWeightHubErrors(): Promise<void> {
    await refreshFlutterAccessibility(this.page);
    const retry = this.page.locator(
      '[flt-semantics-identifier="weight_hub_entries_load_retry"]',
    );
    if ((await retry.count()) === 0) {
      return;
    }
    const weightLoaded = this.page.waitForResponse(
      (res) => res.url().includes('/weight-entries'),
      { timeout: 15_000 },
    );
    await retry.first().click();
    await weightLoaded.catch(() => undefined);
    await refreshFlutterAccessibility(this.page);
  }

  /** Wait until the async weight list has finished loading (empty, entries, or error). */
  private async waitForWeightDataSettled(): Promise<void> {
    await this.page
      .getByRole('group', {
        name: /no weight data yet|aucune donnée de poids|\d+\.\d+ (kg|lb)/i,
      })
      .or(this.page.getByText(/no weight data yet|aucune donnée de poids|\d+\.\d+ (kg|lb)|error loading weight/i))
      .or(
        this.page.getByRole('button', {
          name: /More actions|Plus d'actions/i,
        }),
      )
      .first()
      .waitFor({ timeout: 15_000 });
  }

  /** Expect the empty-state prompt shown when there are no weight entries. */
  async expectEmptyState(): Promise<void> {
    const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:3000';
    const timeout = isLiveHostingTarget(baseURL) ? 45_000 : 20_000;
    await expect(async () => {
      await this.openSection();
      await this.recoverWeightHubErrors();
      await expect(
        this.page
          .getByText(/no weight data yet|aucune donnée de poids/i)
          .or(this.page.getByRole('group', { name: /No weight data yet|Aucune donnée de poids/i }))
          .first(),
      ).toBeVisible();
    }).toPass({ timeout });
  }

  /** Click an "Add weight entry" affordance to open the bottom sheet. */
  async openAddWeightSheet(): Promise<void> {
    await this.openSection();
    const addButton = this.page
      .getByRole('button', {
        name: /Record weight|Enregistrer le poids/i,
      })
      .first();
    await addButton.click();
    await this.page
      .locator('input[aria-label*="Weight"]')
      .or(this.page.getByRole('textbox', { name: /Weight/i }))
      .first()
      .waitFor({ timeout: 15_000 });
  }

  /**
   * Fill the Add Weight Entry bottom-sheet form.
   * The date picker is a button / InkWell; skipping date selection uses today by default.
   */
  async fillWeightForm(weight: string | number): Promise<void> {
    await fillTextbox(this.page, /Weight/i, String(weight));
  }

  /** Click the Save button in the Add Weight Entry bottom-sheet. */
  async saveWeightEntry(): Promise<void> {
    const save = this.page.getByRole('button', { name: /^Save$|^Enregistrer$/i });
    await expect(save).toBeEnabled({ timeout: 20_000 });
    await save.click();
    await this.page.waitForTimeout(800);
    await refreshFlutterAccessibility(this.page);
  }

  /**
   * Expect a weight entry showing the given weight value (with optional unit).
   * The entry is rendered as a ListTile with text "25.5 kg".
   */
  async expectWeightEntryVisible(
    weight: number,
    unit = 'kg',
    timeoutMs = 45_000,
  ): Promise<void> {
    const label = `${weight.toFixed(1)} ${unit}`;
    const pattern = new RegExp(label.replace('.', '\\.'), 'i');
    const loosePattern = new RegExp(
      `${weight.toFixed(1).replace('.', '\\.')}\\s*${unit}`,
      'i',
    );
    await expect(async () => {
      const onWeight = flutterRoutePath(this.page.url()).includes('/weight');
      if (!onWeight) {
        await this.openSection();
      } else {
        await refreshFlutterAccessibility(this.page);
        await this.recoverWeightHubErrors().catch(() => undefined);
        await this.waitForWeightDataSettled();
      }
      const row = this.page
        .getByRole('group', { name: pattern })
        .or(this.page.getByRole('group', { name: loosePattern }))
        .or(this.page.getByText(pattern))
        .or(this.page.getByText(loosePattern))
        .first();
      await row.scrollIntoViewIfNeeded();
      await expect(row).toBeVisible();
    }).toPass({ timeout: timeoutMs });
  }

  /** Count weight entry rows visible on the weight screen. */
  async expectWeightEntryCount(count: number): Promise<void> {
    await expect(async () => {
      await this.openSection();
      await this.recoverWeightHubErrors();
      await this.waitForWeightDataSettled();
      const empty = this.page.getByText(/no weight data yet|aucune donnée de poids/i);
      const historyMenus = this.page.getByRole('button', {
        name: /More actions|Plus d'actions/i,
      });
      if ((await historyMenus.count()) < count) {
        const entriesLoaded = this.waitForWeightEntriesListResponse(count, 45_000);
        await this.page.reload({ waitUntil: 'domcontentloaded' });
        await entriesLoaded;
        await refreshFlutterAccessibility(this.page);
        await this.weightScreenLocator().first().waitFor({ timeout: 30_000 });
        await this.recoverWeightHubErrors();
        await this.waitForWeightDataSettled();
      }
      await expect(empty).toHaveCount(0);
      await expect(historyMenus).toHaveCount(count, { timeout: 15_000 });
    }).toPass({ timeout: 90_000 });
  }

  /** Expect the kg / lb unit segmented control to be present. */
  async expectUnitSelectorVisible(): Promise<void> {
    await this.openSection();
    await this.kgUnitLocator().waitFor({ timeout: 10_000 });
    await this.lbUnitLocator().waitFor({ timeout: 10_000 });
  }
}

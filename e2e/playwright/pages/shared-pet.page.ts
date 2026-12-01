import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';
import { dismissConsentBannerIfPresent, enableFlutterAccessibility, refreshFlutterAccessibility } from '../support/flutter';
import { isLiveHostingTarget } from '../support/hosting';
import { passHostingWaf } from '../support/waf';

/**
 * Public shared-pet preview (`/shared/:code`).
 * Maps to: flutter_app/test/bdd/features/sharing.feature
 */
export class SharedPetPage {
  constructor(private readonly page: Page) {}

  async goto(shareCode: string): Promise<void> {
    const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:3000';
    if (isLiveHostingTarget(baseURL)) {
      await passHostingWaf(this.page, baseURL);
    }
    await this.page.goto(`/shared/${shareCode}`, {
      waitUntil: 'domcontentloaded',
      timeout: 60_000,
    });
    await this.page.waitForSelector('flutter-view, flt-glass-pane', {
      state: 'attached',
      timeout: isLiveHostingTarget(baseURL) ? 90_000 : 60_000,
    });
    await enableFlutterAccessibility(this.page);
    await dismissConsentBannerIfPresent(this.page);
    await this.page.waitForTimeout(750);
  }

  async expectLoaded(petName: string): Promise<void> {
    const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:3000';
    const timeout = isLiveHostingTarget(baseURL) ? 45_000 : 30_000;
    const pattern = new RegExp(petName, 'i');
    await expect(async () => {
      await enableFlutterAccessibility(this.page);
      await expect(this.page.getByRole('banner', { name: pattern })).toBeVisible();
    }).toPass({ timeout });
  }

  async expectViewOnlyBadge(): Promise<void> {
    const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:3000';
    const timeout = isLiveHostingTarget(baseURL) ? 45_000 : 30_000;
    await expect(async () => {
      await refreshFlutterAccessibility(this.page);
      const byId = this.page.locator('[flt-semantics-identifier="view_only_badge"]');
      if (await byId.isVisible().catch(() => false)) return;
      await expect(this.page.getByText(/^(View Only|Lecture seule)$/i)).toBeVisible();
    }).toPass({ timeout });
  }

  async expectSpecies(species: string): Promise<void> {
    const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:3000';
    const timeout = isLiveHostingTarget(baseURL) ? 45_000 : 30_000;
    const localized: Record<string, string> = { Dog: 'Chien', Cat: 'Chat' };
    const fr = localized[species];
    const pattern = fr
      ? new RegExp(`\\b(${species}|${fr})\\b`, 'i')
      : new RegExp(`\\b${species}\\b`, 'i');
    await expect(async () => {
      await expect(this.page.getByText(pattern).first()).toBeVisible();
    }).toPass({ timeout });
  }

  /** Scoped preview (F-03): owner first name only — not full name or email. */
  async expectOwnerFirstName(firstName: string): Promise<void> {
    await this.page.getByText('Shared by').waitFor();
    await this.page.getByText(firstName, { exact: true }).waitFor();
  }

  /** Scoped preview must not expose health records. */
  async expectNoHealthSection(): Promise<void> {
    await expect(this.page.getByText('Health')).toHaveCount(0);
  }

  /** Scoped preview must not expose veterinarian details. */
  async expectNoVetSection(): Promise<void> {
    await expect(this.page.getByText('Veterinarians')).toHaveCount(0);
  }

  async acceptShare(): Promise<void> {
    await this.page.getByRole('button', { name: 'Accept & Add to My Pets' }).click();
    await this.page.waitForTimeout(2000);
  }

  async expectInvalidLink(): Promise<void> {
    await this.page.getByText('Pet not found or share link expired').waitFor();
    await this.page
      .getByRole('button', { name: /Go to Pet Care|Accéder au Suivi/i })
      .waitFor();
  }
}

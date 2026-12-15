import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';
import {
  dismissConsentBannerIfPresent,
  enableFlutterAccessibility,
  escapeRegExp,
  expectAppBarTitle,
  refreshFlutterAccessibility,
  waitForFlutterRoutePattern,
} from '../support/flutter';

/**
 * Pet detail screen (`/pet/:petId`).
 * Maps to: flutter_app/test/bdd/features/pet_profiles.feature
 */
export class PetDetailPage {
  constructor(private readonly page: Page) {}

  async expectLoaded(petName: string): Promise<void> {
    await dismissConsentBannerIfPresent(this.page);
    await waitForFlutterRoutePattern(this.page, /\/pet\/[^/?]+/, 30_000);
    await refreshFlutterAccessibility(this.page);
    // Pet detail UX (pet-detail-ux-c2ce): name is in AppBar title or profile-card
    // heading — use shared banner → heading → text fallbacks.
    await expectAppBarTitle(this.page, petName);
  }

  async expectSpecies(species: string): Promise<void> {
    await refreshFlutterAccessibility(this.page);
    const pattern = new RegExp(escapeRegExp(species), 'i');
    const speciesChip = this.page.locator(
      '[flt-semantics-identifier="pet_detail_species_chip"]',
    );
    await speciesChip
      .or(this.page.getByRole('group', { name: pattern }))
      .or(this.page.getByRole('button', { name: pattern }))
      .or(this.page.getByText(pattern))
      .first()
      .waitFor({ timeout: 15_000 });
  }

  async expectBreed(breed: string): Promise<void> {
    const pattern = new RegExp(escapeRegExp(breed), 'i');
    await this.page
      .getByRole('group', { name: pattern })
      .or(this.page.getByRole('button', { name: pattern }))
      .or(this.page.getByText(pattern))
      .first()
      .waitFor({ timeout: 15_000 });
  }

  async openOverflowMenu(): Promise<void> {
    await enableFlutterAccessibility(this.page);
    const menu = this.page
      .locator('[flt-semantics-identifier="pet_detail_overflow_menu"]')
      .or(this.page.getByRole('button', { name: /More actions|Plus d'actions/i }));
    await menu.first().click();
  }

  async goBack(): Promise<void> {
    await enableFlutterAccessibility(this.page);
    await this.page
      .locator('[flt-semantics-identifier="experience_back_button"]')
      .or(this.page.getByRole('button', { name: /Back|Retour/i }))
      .first()
      .click();
  }

  async openEdit(): Promise<void> {
    await this.page.getByRole('button', { name: /edit pet/i }).first().click();
    await this.page
      .getByRole('button', {
        name: /Save changes|Save Pet|Enregistrer les modifications|Enregistrer l'animal/i,
      })
      .first()
      .waitFor({ timeout: 30_000 });
  }

  async openSharingSection(): Promise<void> {
    await this.openOverflowMenu();
    const sharingItem = this.page
      .locator('[flt-semantics-identifier="pet_detail_sharing_menu_item"]')
      .or(this.page.getByRole('menuitem', { name: /^(?:Sharing\b|Partage)/i }));
    await sharingItem.first().click();
    // Shell push may not sync the hash on Flutter web; assert sharing chrome instead.
    await expect(async () => {
      await refreshFlutterAccessibility(this.page);
      await expect(
        this.page.getByText(/^Share Pet$|^Partager l'animal$/i).first(),
      ).toBeVisible();
      await expect(
        this.page
          .getByRole('button', { name: /Share Link|Partager le lien|Lien de partage/i })
          .first(),
      ).toBeVisible();
    }).toPass({ timeout: 15_000 });
  }

  async createShareLink(): Promise<void> {
    await this.openSharingSection();
    const copyLinkPattern = /Copy link|Copier le lien/i;
    const shareButtonPattern = /Share Link|Partager le lien|Lien de partage/i;
    const copyLinkLocator = this.page
      .getByRole('button', { name: copyLinkPattern })
      .or(this.page.getByRole('checkbox', { name: copyLinkPattern }));
    const copyLinksBefore = await copyLinkLocator.count();

    const shareButton = this.page.getByRole('button', { name: shareButtonPattern }).first();
    await shareButton.scrollIntoViewIfNeeded();
    await shareButton.click();

    // Link creation is async. Wait for a new Copy link tile (count-based) so pre-existing
    // pending links cannot satisfy the assertion. Click once — retries only poll the UI.
    const newCopyLink = copyLinkLocator.nth(copyLinksBefore);
    await expect(async () => {
      await newCopyLink.waitFor({ timeout: 5_000 });

      // Dismiss optional share-link AlertDialog without closing the sharing sheet.
      const shareDialog = this.page.getByRole('dialog', { name: shareButtonPattern });
      if (await shareDialog.isVisible().catch(() => false)) {
        await this.page.keyboard.press('Escape');
        await shareDialog.waitFor({ state: 'hidden', timeout: 5_000 }).catch(() => {});
      }
    }).toPass({ timeout: 30_000 });
  }

  async expectShareLinkDialog(): Promise<void> {
    const copyLinkPattern = /Copy link|Copier le lien/i;
    await this.page
      .getByRole('button', { name: copyLinkPattern })
      .or(this.page.getByRole('checkbox', { name: copyLinkPattern }))
      .first()
      .waitFor();
  }

  async expectAgeDisplay(pattern: RegExp): Promise<void> {
    await refreshFlutterAccessibility(this.page);
    const ageChip = this.page.locator(
      '[flt-semantics-identifier="pet_detail_age_chip"]',
    );
    await ageChip
      .or(this.page.getByRole('group', { name: pattern }))
      .or(this.page.getByRole('button', { name: pattern }))
      .or(this.page.getByText(pattern))
      .first()
      .waitFor({ timeout: 15_000 });
  }

  async expectIdentificationReminder(_petName: string): Promise<void> {
    await enableFlutterAccessibility(this.page);
    const pattern = /Microchip details not added|Puce non renseignée/i;
    await this.page
      .getByRole('group', { name: pattern })
      .or(this.page.getByText(pattern))
      .first()
      .waitFor({ timeout: 15_000 });
  }

  async expectNoIdentificationReminder(_petName: string): Promise<void> {
    const pattern = /Microchip details not added|Puce non renseignée/i;
    await expect(
      this.page.getByText(pattern).or(this.page.getByRole('group', { name: pattern })),
    ).toHaveCount(0);
  }

  async expectCareSection(petName: string): Promise<void> {
    await enableFlutterAccessibility(this.page);
    const careTitle = new RegExp(`${escapeRegExp(petName)}'s care`, 'i');
    await this.page
      .getByRole('group', { name: careTitle })
      .or(this.page.getByText(careTitle))
      .first()
      .waitFor({ timeout: 15_000 });
  }

  async expectNoCareRhythmsNav(): Promise<void> {
    await enableFlutterAccessibility(this.page);
    const pattern = /Care Rhythms|Rythmes de soins/i;
    await expect(this.page.getByText(pattern)).toHaveCount(0);
  }

  async expectAllCareLoaded(petName: string): Promise<void> {
    await enableFlutterAccessibility(this.page);
    const titleEn = /All care/i;
    const titleFr = new RegExp(`Tous les soins de ${escapeRegExp(petName)}`, 'i');
    await this.page
      .getByText(titleEn)
      .or(this.page.getByText(titleFr))
      .or(this.page.getByRole('heading', { name: titleEn }))
      .or(this.page.getByRole('heading', { name: titleFr }))
      .first()
      .waitFor({ timeout: 15_000 });
    await this.page
      .getByRole('button', { name: /Add an event|Ajouter un événement/i })
      .first()
      .waitFor({ timeout: 15_000 });
  }

  async expectPetPhotoVisible(petName: string): Promise<void> {
    await this.page
      .getByRole('img', { name: new RegExp(`Photo of ${petName}`, 'i') })
      .or(this.page.getByLabel(new RegExp(`Photo of ${petName}`, 'i')))
      .first()
      .waitFor({ timeout: 15_000 });
  }

  /** Profile nav rows (care section) — off-screen until the scroll body is wheel-scrolled. */
  timelineNavButton() {
    return this.page
      .locator('[key="pet_profile_nav_timeline"]')
      .or(this.page.locator('[flt-semantics-identifier="pet_profile_nav_timeline"]'))
      .or(this.page.getByRole('button', { name: /Timeline|Historique|Chronologie/i }));
  }

  private async scrollProfileBodyBy(pixels: number): Promise<void> {
    await refreshFlutterAccessibility(this.page);
    const moved = await this.page.evaluate((px) => {
      const ranked = Array.from(document.querySelectorAll<HTMLElement>('*'))
        .map((el) => ({
          el,
          overflow: el.scrollHeight - el.clientHeight,
        }))
        .filter((row) => row.overflow > 80)
        .sort((a, b) => b.overflow - a.overflow);
      const target = ranked[0]?.el;
      if (!target) {
        window.scrollBy(0, px);
        return window.scrollY;
      }
      const before = target.scrollTop;
      target.scrollTop += px;
      return target.scrollTop - before;
    }, pixels);
    if (!moved) {
      const surface = this.page.locator('flt-glass-pane').first();
      const box = await surface.boundingBox();
      if (box) {
        await this.page.mouse.move(
          box.x + box.width / 2,
          box.y + Math.min(box.height * 0.45, 280),
        );
      }
      await this.page.mouse.wheel(0, pixels);
    }
    await refreshFlutterAccessibility(this.page);
  }

  async scrollUntilTimelineNavVisible(): Promise<void> {
    const timeline = this.timelineNavButton().first();
    await expect(async () => {
      if (await timeline.isVisible().catch(() => false)) return;
      await this.scrollProfileBodyBy(700);
      await expect(timeline).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 45_000 });
  }

  async expectTimelineLoaded(): Promise<void> {
    await waitForFlutterRoutePattern(this.page, /\/pet\/.*\/timeline/, 30_000);
    await refreshFlutterAccessibility(this.page);
    await expectAppBarTitle(this.page, /Timeline|Chronologie/i);
  }

  async openTimeline(): Promise<void> {
    await this.scrollUntilTimelineNavVisible();
    await this.timelineNavButton().first().click();
    await this.expectTimelineLoaded();
  }

  async expectLinkedVet(vetName: string): Promise<void> {
    await refreshFlutterAccessibility(this.page);
    const vetPattern = new RegExp(escapeRegExp(vetName), 'i');
    await this.page
      .getByRole('group', { name: new RegExp(`Primary vet.*${escapeRegExp(vetName)}`, 'i') })
      .or(this.page.getByRole('group', { name: vetPattern }))
      .or(this.page.getByText(vetPattern))
      .first()
      .waitFor({ timeout: 15_000 });
  }

  async downloadProfileReport(): Promise<void> {
    await enableFlutterAccessibility(this.page);
    await this.openOverflowMenu();
    const exportItem = this.page
      .locator('[flt-semantics-identifier="pet_detail_export_report_menu_item"]')
      .or(this.page.getByRole('menuitem', { name: /Download Pet Report|Télécharger le rapport/i }));
    await exportItem.first().click();
    await this.page.getByText(/^Download Pet Report$/i).first().waitFor({ timeout: 15_000 });
    await this.page.getByRole('button', { name: /Download Pet Report|Download Report/i }).last().click();
  }
}

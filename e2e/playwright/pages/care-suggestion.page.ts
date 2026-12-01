import { Page } from '@playwright/test';

import type { TestCareRecommendation } from '../support/api';
import { CareAgendaPage } from './care-agenda.page';
import {
  enableFlutterAccessibility,
  flutterGotoUrl,
  refreshFlutterAccessibility,
  semanticsByName,
  waitForFlutterRoutePattern,
} from '../support/flutter';

const suggestionGroupRe =
  /Agatha recommends|Agatha recommande|Suggested by Agatha|Suggestion d'Agatha|Suggéré par Agatha/i;
const addRoutineRe = /^(Add routine|Add rhythm)$|^(Ajouter la routine|Ajouter le rythme)$/i;
const noThanksRe = /^No thanks$|^Pas merci$/i;
const laterRe = /^Later$|^Plus tard$/i;
const moreActionsRe = /^More actions$|^Plus d'actions$/i;
const whyRe = /^Why this matters$|^Pourquoi c'est utile$/i;
const saveFormRe =
  /^(Add Health Event|Add health event|Ajouter.*événement)$/i;

export class CareSuggestionPage {
  constructor(private readonly page: Page) {}

  private suggestionCardRoot() {
    const addButton = this.page.getByRole('button', { name: addRoutineRe });
    const byIdentifier = this.page.locator(
      '[flt-semantics-identifier="care_suggestion_group"]',
    );
    return byIdentifier.filter({ has: addButton }).or(
      this.page.getByRole('group', { name: suggestionGroupRe }).filter({ has: addButton }),
    ).first();
  }

  /** Display titles (l10n + legacy catalog names still on wire). */
  private static readonly displayTitleRe =
    /Monthly weight check|Weight check|Annual dental check-in|Annual wellness checkup|Contrôle mensuel du poids|Bilan dentaire annuel|Bilan bien-être annuel/i;

  async openPetDetail(petId: string): Promise<void> {
    await enableFlutterAccessibility(this.page);
    await this.page.goto(flutterGotoUrl(`/pet/${petId}`));
    await waitForFlutterRoutePattern(this.page, /\/pet\/[^/?]+/, 30_000);
    await refreshFlutterAccessibility(this.page);
  }

  async openEvents(): Promise<void> {
    await enableFlutterAccessibility(this.page);
    await this.page.goto(flutterGotoUrl('/pc/events'));
    await waitForFlutterRoutePattern(this.page, /\/pc\/events/, 30_000);
    await refreshFlutterAccessibility(this.page);
  }

  async expectSuggestionCardVisible(timeout = 30_000): Promise<void> {
    const { expect } = await import('@playwright/test');
    await expect(async () => {
      await refreshFlutterAccessibility(this.page);
      const card = this.suggestionCardRoot();
      await card.scrollIntoViewIfNeeded();
      await expect(card).toBeVisible();
      await expect(card.getByRole('button', { name: addRoutineRe })).toBeVisible();
    }).toPass({ timeout });
  }

  async readVisibleSuggestionRhythmPattern(): Promise<RegExp> {
    const { expect } = await import('@playwright/test');
    await refreshFlutterAccessibility(this.page);
    await this.expectSuggestionCardVisible(15_000);
    const titleNode = this.page.getByText(CareSuggestionPage.displayTitleRe).first();
    await expect(titleNode).toBeVisible({ timeout: 15_000 });
    const routineName = (await titleNode.textContent())?.trim() ?? '';
    if (!routineName) {
      throw new Error('Could not read suggestion display title on profile');
    }
    const escaped = routineName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(escaped, 'i');
  }

  async expectSuggestionForRhythmNotVisible(
    rhythmPattern: RegExp,
    timeout = 15_000,
  ): Promise<void> {
    const { expect } = await import('@playwright/test');
    await expect(async () => {
      await refreshFlutterAccessibility(this.page);
      const card = this.page.locator(
        '[flt-semantics-identifier="care_suggestion_group"]',
      );
      const match = card.filter({ hasText: rhythmPattern });
      await expect(match).toHaveCount(0);
    }).toPass({ timeout });
  }

  async expectCareRhythmVisible(rhythmPattern: RegExp, timeout = 30_000): Promise<void> {
    const { expect } = await import('@playwright/test');
    const agenda = new CareAgendaPage(this.page);
    const petId =
      this.page.url().match(/\/pet\/([^/?]+)/)?.[1] ??
      new URL(this.page.url()).searchParams.get('pet')?.split(',')[0] ??
      null;
    if (!petId) {
      throw new Error(`Could not resolve pet id from URL: ${this.page.url()}`);
    }
    await enableFlutterAccessibility(this.page);
    await this.page.goto(flutterGotoUrl(`/pc/events?pet=${encodeURIComponent(petId)}`));
    await waitForFlutterRoutePattern(this.page, /\/pc\/events/, 30_000);
    await expect(async () => {
      await refreshFlutterAccessibility(this.page);
      await agenda.showUpcomingCare();
      const row = semanticsByName(this.page, rhythmPattern);
      await row.scrollIntoViewIfNeeded();
      await expect(row).toBeVisible();
    }).toPass({ timeout });
  }

  private async openReviewForm(
    petId: string,
    recommendation: TestCareRecommendation,
  ): Promise<void> {
    const query = new URLSearchParams({
      family: recommendation.care_family,
      planning: 'planned',
      careRecommendationId: recommendation.id,
      name: recommendation.suggested_name,
      frequency: recommendation.suggested_frequency,
      frequencyInterval: String(recommendation.suggested_frequency_interval),
    });
    await enableFlutterAccessibility(this.page);
    await this.page.goto(flutterGotoUrl(`/pet/${petId}/care/add?${query.toString()}`));
    await waitForFlutterRoutePattern(this.page, /\/pet\/[^/]+\/care\/add/, 20_000);
    await refreshFlutterAccessibility(this.page);
  }

  async acceptSuggestion(options: {
    petId: string;
    baseUrl: string;
    accessToken: string;
  }): Promise<void> {
    const { waitForPendingCareRecommendation } = await import('../support/api');
    const recommendation = await waitForPendingCareRecommendation(
      options.baseUrl,
      options.accessToken,
      options.petId,
    );
    await refreshFlutterAccessibility(this.page);
    const card = this.suggestionCardRoot();
    await card.scrollIntoViewIfNeeded();
    const acceptControl = card
      .locator('[flt-semantics-identifier^="care_suggestion_accept_"]')
      .or(card.getByRole('button', { name: addRoutineRe }));
    const acceptButton = acceptControl.first();
    const { expect } = await import('@playwright/test');
    await expect(acceptButton).toBeEnabled({ timeout: 20_000 });
    await acceptButton.click();
    try {
      await waitForFlutterRoutePattern(this.page, /\/pet\/[^/]+\/care\/add/, 5_000);
    } catch {
      await this.openReviewForm(options.petId, recommendation);
    }
    await refreshFlutterAccessibility(this.page);
    const respond = this.page.waitForResponse(
      (res) =>
        res.url().includes('/care-recommendations/') &&
        res.url().includes('/respond') &&
        res.request().method() === 'POST' &&
        res.ok(),
      { timeout: 45_000 },
    );
    const saveButton = this.page
      .locator('[flt-semantics-identifier="save_health_entry_button"]')
      .or(this.page.getByRole('button', { name: saveFormRe }));
    await saveButton.first().scrollIntoViewIfNeeded();
    await saveButton.first().click({ timeout: 20_000 });
    await respond;
    await refreshFlutterAccessibility(this.page);
  }

  async expectSuggestionCardHidden(timeout = 60_000): Promise<void> {
    const { expect } = await import('@playwright/test');
    await expect(async () => {
      await refreshFlutterAccessibility(this.page);
      await expect(
        this.page.locator('[flt-semantics-identifier="care_suggestion_group"]'),
      ).toHaveCount(0);
    }).toPass({ timeout });
  }

  async expectSuggestionNotInEvents(timeout = 5_000): Promise<void> {
    const { expect } = await import('@playwright/test');
    await expect(async () => {
      await refreshFlutterAccessibility(this.page);
      await expect(
        this.page.locator('[flt-semantics-identifier="care_suggestion_group"]'),
      ).toHaveCount(0);
    }).toPass({ timeout });
  }

  private async openSecondaryActionsMenu(card: ReturnType<CareSuggestionPage['suggestionCardRoot']>) {
    const overflow = card
      .locator('[flt-semantics-identifier="care_suggestion_overflow_menu"]')
      .or(card.locator('[flt-semantics-identifier^="care_suggestion_overflow_"]'))
      .or(card.getByRole('button', { name: moreActionsRe }));
    await overflow.first().click();
  }

  async expectAcceptAndNotRelevantVisible(): Promise<void> {
    await refreshFlutterAccessibility(this.page);
    const card = this.suggestionCardRoot();
    await card.getByRole('button', { name: addRoutineRe }).waitFor({ timeout: 15_000 });
    await card.getByRole('button', { name: whyRe }).waitFor({ timeout: 15_000 });
    await this.openSecondaryActionsMenu(card);
    const { expect } = await import('@playwright/test');
    await expect(this.page.getByRole('menuitem', { name: noThanksRe })).toBeVisible({
      timeout: 10_000,
    });
    await expect(this.page.getByRole('menuitem', { name: laterRe })).toBeVisible({
      timeout: 10_000,
    });
  }
}

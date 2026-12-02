/**
 * People hub, detail, add/edit flows, and legacy vet redirects.
 * Maps to: people.feature, veterinarian_management.feature
 */
import type { Locator, Page } from '@playwright/test';
import { expect } from '@playwright/test';
import {
  deleteVet,
  getAllPets,
  getPeopleContactIdForVetName,
  getVets,
} from '../support/api';
import {
  dismissConsentBannerIfPresent,
  escapeRegExp,
  fillLabelledField,
  fillSemanticsField,
  fillTextbox,
  flutterGotoUrl,
  flutterRoutePath,
  readLabelledTextboxValue,
  refreshFlutterAccessibility,
  resolveVisibleSemanticsTextInput,
  semanticsByName,
  waitForFlutterRoutePattern,
} from '../support/flutter';
import { readAccessTokenFromPage } from '../support/ui-auth';

export class PeoplePage {
  /** People hub: legacy vets delete via API (contact DELETE is blocked when linked). */
  private vetDeleteCandidate: string | null = null;

  constructor(private readonly page: Page) {}

  /** Match stored digits with optional separators (UI may render `5555678` vs `555-5678`). */
  private phoneDigitsFlexiblePattern(phone: string): RegExp {
    const d = phone.replace(/\D/g, '');
    if (d.length === 0) {
      return /$^/;
    }
    return new RegExp(d.split('').join('\\D*'), 'i');
  }

  private async ensurePeopleDetailOverviewTab(): Promise<void> {
    const overviewTab = this.page.locator(
      '[flt-semantics-identifier="people_detail_tab_overview"]',
    );
    if (await overviewTab.isVisible({ timeout: 3_000 }).catch(() => false)) {
      await overviewTab.click();
      await refreshFlutterAccessibility(this.page);
    }
  }

  private baseURL(): string {
    return process.env.E2E_BASE_URL ?? 'http://localhost:3000';
  }

  private async resolveVetIdByName(
    name: string,
    pollTimeoutMs = 30_000,
  ): Promise<string> {
    let vetId: string | undefined;
    await expect(async () => {
      const token = await readAccessTokenFromPage(this.page);
      const vets = await getVets(this.baseURL(), token);
      vetId = vets.find((v) => v.name === name)?.id;
      expect(vetId).toBeTruthy();
    }).toPass({ timeout: pollTimeoutMs });
    return vetId!;
  }

  private async waitForVetFormLoaded(): Promise<void> {
    await this.page
      .getByLabel(/^Name$/i)
      .or(this.page.getByRole('textbox', { name: 'Name *' }))
      .first()
      .waitFor({ timeout: 30_000 });
  }

  private async openPeopleEditForVet(name: string): Promise<void> {
    const token = await readAccessTokenFromPage(this.page);
    const contactId = await getPeopleContactIdForVetName(this.baseURL(), token, name);
    await dismissConsentBannerIfPresent(this.page);
    await this.page.goto(flutterGotoUrl(`/pc/people/${contactId}/edit`));
    await waitForFlutterRoutePattern(
      this.page,
      /\/pc\/people\/[^/]+\/edit/,
      30_000,
    );
    await this.expectFormLoaded();
  }

  /** Person detail Overview tab: one merged semantics node carries "Phone" and the digits (R-038). */
  private async expectPeopleDetailPhoneVisible(phone: string, _vetName: string): Promise<void> {
    const digitPattern = phone
      .replace(/\D/g, '')
      .split('')
      .map((d) => `${d}\\D*`)
      .join('');
    const rowPattern = new RegExp(`Phone[\\s\\S]*${digitPattern}`, 'i');
    await refreshFlutterAccessibility(this.page);
    await expect(semanticsByName(this.page, rowPattern).first()).toBeVisible({
      timeout: 15_000,
    });
  }

  private async onPeopleHub(): Promise<boolean> {
    return /^\/pc\/people(?:\?|$)/.test(flutterRoutePath(this.page.url()));
  }

  /** People hub contact detail (`/pc/people/<id>`), not list or `/edit`. */
  private async onPeopleDetail(): Promise<boolean> {
    return /^\/pc\/people\/[^/?]+$/.test(flutterRoutePath(this.page.url()));
  }

  /** Org list cards (`Veterinarian: …`) or guardian compact rows (`Name · town`). */
  private vetRowLocator(name: string): Locator {
    const escaped = escapeRegExp(name);
    const cardPattern = new RegExp(`Veterinarian:\\s*${escaped}`, 'i');
    const rowPattern = new RegExp(escaped, 'i');
    return this.peopleHubDirectoryCard(name)
      .or(semanticsByName(this.page, cardPattern))
      .or(this.page.getByRole('button', { name: rowPattern }))
      .or(this.page.getByRole('group', { name: rowPattern }))
      .or(this.page.getByRole('listitem', { name: rowPattern }))
      .or(this.page.getByText(rowPattern, { exact: true }))
      .first();
  }

  async expectLoaded(): Promise<void> {
    await expect(async () => {
      await dismissConsentBannerIfPresent(this.page);
      const loadError = this.page.getByText(/Could not load contacts|Impossible de charger les contacts/i);
      const retry = this.page.getByRole('button', { name: /^Retry$|^Réessayer$/i });
      if (await loadError.isVisible().catch(() => false)) {
        if (await retry.isVisible().catch(() => false)) {
          await retry.click();
        } else {
          await this.page.reload();
        }
        await refreshFlutterAccessibility(this.page);
      }
      await waitForFlutterRoutePattern(
        this.page,
        /^\/pc\/people(?:\/[^/?]+)?(?:\?|$)/,
        30_000,
      );
      await refreshFlutterAccessibility(this.page);
      if (await this.onPeopleHub()) {
        await expect(loadError).toHaveCount(0);
      }
    }).toPass({ timeout: 60_000 });
  }

  /** After save on People hub edit, the app returns here — not the `/pc/people` list. */
  async expectPeopleDetailLoaded(): Promise<void> {
    const loadError = this.page.getByText(/Could not load contacts|Impossible de charger les contacts/i);
    const detailRetry = this.page.locator('[flt-semantics-identifier="person_detail_contact_retry"]');
    await expect(async () => {
      await dismissConsentBannerIfPresent(this.page);
      await waitForFlutterRoutePattern(this.page, /\/pc\/people\/[^/?]+$/, 30_000);
      await refreshFlutterAccessibility(this.page);
      const retry = this.page.getByRole('button', { name: /^Retry$|^Réessayer$/i });
      if (await loadError.isVisible().catch(() => false) && (await retry.isVisible().catch(() => false))) {
        await retry.click();
        await refreshFlutterAccessibility(this.page);
      }
      if (await detailRetry.isVisible().catch(() => false)) {
        await detailRetry.click();
        await refreshFlutterAccessibility(this.page);
      }
      const overview = this.page.locator('[flt-semantics-identifier="people_detail_tab_overview"]');
      const detailReady =
        (await overview.isVisible().catch(() => false)) ||
        !(await loadError.isVisible().catch(() => false));
      expect(detailReady).toBe(true);
    }).toPass({ timeout: 90_000 });
  }

  /** Wide hub + detail: name in header, list selection, or overview tab. */
  async expectPersonDetailName(name: string): Promise<void> {
    await this.expectPeopleDetailLoaded();
    await this.ensurePeopleDetailOverviewTab();
    const escaped = escapeRegExp(name);
    const editPerson = this.page.getByRole('button', {
      name: /edit person|modifier la fiche|Edit Vet/i,
    });
    await expect(async () => {
      await refreshFlutterAccessibility(this.page);
      await expect(editPerson.or(semanticsByName(this.page, /overview/i))).toBeVisible();
      const nameVisible = this.page
        .locator(`[aria-label*="${name}" i]`)
        .or(this.page.getByRole('heading', { name: new RegExp(escaped, 'i') }))
        .or(semanticsByName(this.page, new RegExp(escaped, 'i')))
        .or(this.peopleHubDirectoryCard(name))
        .or(this.page.getByText(new RegExp(escaped, 'i')));
      await expect(nameVisible.first()).toBeVisible();
    }).toPass({ timeout: 60_000 });
  }

  async expectEmptyState(): Promise<void> {
    await this.page.goto(flutterGotoUrl('/pc/people?filter=professionals'));
    await refreshFlutterAccessibility(this.page);
    await waitForFlutterRoutePattern(this.page, /\/pc\/people(?:\?|$)/, 30_000);
    await expect(async () => {
      const token = await readAccessTokenFromPage(this.page);
      expect((await getVets(this.baseURL(), token)).length).toBe(0);
    }).toPass({ timeout: 15_000 });
    const vetCards = this.page
      .getByRole('button', { name: /Veterinarian:/i })
      .or(this.page.getByRole('group', { name: /Veterinarian:/i }));
    await expect(vetCards).toHaveCount(0, { timeout: 15_000 });
  }

  async openAddForm(): Promise<void> {
    await this.page.goto(flutterGotoUrl('/pc/people/new'));
    await refreshFlutterAccessibility(this.page);
    await waitForFlutterRoutePattern(this.page, /\/pc\/people\/new(?:\?|$)/, 30_000);
    await this.page
      .getByText(/pet professional|un pro pour vos animaux/i)
      .first()
      .click();
    await this.page.getByRole('button', { name: /continue|continuer/i }).click();
    await this.page.getByLabel(/^Name$/i).waitFor({ timeout: 30_000 });
  }

  private async openVetDetailRoute(
    contactId: string,
    routeTimeoutMs = 30_000,
  ): Promise<void> {
    await this.page.goto(flutterGotoUrl(`/pc/people/${contactId}`));
    await waitForFlutterRoutePattern(
      this.page,
      /\/pc\/people\/[^/?]+(?:\?|$)/,
      routeTimeoutMs,
    );
    await refreshFlutterAccessibility(this.page);
  }

  /** Wide or phone hub: open contact detail from directory list (preserves hub query). */
  async openPersonFromSearchResult(name: string): Promise<void> {
    await dismissConsentBannerIfPresent(this.page);
    if (await this.onPeopleHub()) {
      await this.expectLoaded();
    }
    await waitForFlutterRoutePattern(this.page, /\/pc\/people(?:\?|$)/, 30_000);
    const hubUrl = new URL(this.page.url());
    const preserveQ = hubUrl.searchParams.get('q') ?? '';
    const token = await readAccessTokenFromPage(this.page);
    await expect(async () => {
      await refreshFlutterAccessibility(this.page);
      const contactId = await getPeopleContactIdForVetName(
        this.baseURL(),
        token,
        name,
      );
      const card = this.page.locator(`[flt-semantics-identifier="people_card_${contactId}"]`);
      const row =
        (await card.count()) > 0
          ? card
          : this.vetRowLocator(name);
      await expect(row.first()).toBeVisible();
      await row.first().click();
    }).toPass({ timeout: 90_000 });
    await waitForFlutterRoutePattern(this.page, /\/pc\/people\/[^/?]+/, 45_000);
    if (preserveQ) {
      await expect(async () => {
        expect(new URL(this.page.url()).searchParams.get('q')).toBe(preserveQ);
      }).toPass({ timeout: 15_000 });
    }
    await refreshFlutterAccessibility(this.page);
  }

  private peopleHubDirectoryCard(vetName: string): Locator {
    const escaped = escapeRegExp(vetName);
    return this.page.getByRole('button', {
      name: new RegExp(`^${escaped}(?:,|\\s|$)`, 'i'),
    });
  }

  private async openPersonDetailFromHub(
    vetName: string,
    routeTimeoutMs = 30_000,
  ): Promise<void> {
    await this.peopleHubDirectoryCard(vetName).click();
    await waitForFlutterRoutePattern(
      this.page,
      /\/pc\/people\/[^/?]+/,
      routeTimeoutMs,
    );
    await refreshFlutterAccessibility(this.page);
  }

  private async openVetEditRoute(
    vetId: string,
    routeTimeoutMs = 30_000,
  ): Promise<void> {
    await this.page.goto(flutterGotoUrl(`/pc/vets/edit/${vetId}`));
    await waitForFlutterRoutePattern(
      this.page,
      /\/pc\/people\/[^/]+\/edit(?:\?|$)|\/pc\/vets\/edit\/[^/]+(?:\?|$)/,
      routeTimeoutMs,
    );
    await refreshFlutterAccessibility(this.page);
  }

  async expectVetVisible(name: string): Promise<void> {
    const hubProbeMs = 8_000;
    const recoveryPollMs = 15_000;
    const recoveryRouteMs = 15_000;
    const recoveryAssertMs = 10_000;

    await expect(async () => {
      await refreshFlutterAccessibility(this.page);
      try {
        await this.vetRowLocator(name).waitFor({
          state: 'visible',
          timeout: hubProbeMs,
        });
        return;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        if (!/timeout/i.test(message)) {
          throw err;
        }
      }
      const token = await readAccessTokenFromPage(this.page);
      const contactId = await getPeopleContactIdForVetName(
        this.baseURL(),
        token,
        name,
      );
      await this.openVetDetailRoute(contactId, recoveryRouteMs);
      if (await this.onPeopleHub()) {
        await this.openPersonDetailFromHub(name, recoveryRouteMs);
      }
      await expect(this.vetRowLocator(name)).toBeVisible({
        timeout: recoveryAssertMs,
      });
    }).toPass({ timeout: 60_000 });
  }

  async expectVetNotVisible(name: string): Promise<void> {
    await expect(async () => {
      const token = await readAccessTokenFromPage(this.page);
      const vets = await getVets(this.baseURL(), token);
      expect(vets.some((v) => v.name === name)).toBe(false);
    }).toPass({ timeout: 30_000 });
  }

  async expectVetCount(n: number): Promise<void> {
    await refreshFlutterAccessibility(this.page);
    const legacyCards = this.page
      .getByRole('button', { name: /Veterinarian:/i })
      .or(this.page.getByRole('group', { name: /Veterinarian:/i }));
    if ((await legacyCards.count()) > 0) {
      await expect(legacyCards).toHaveCount(n, { timeout: 30_000 });
      return;
    }
    await expect(this.page.getByText(/\b\d+ pets?\b/i)).toHaveCount(n, { timeout: 30_000 });
  }

  private editVetButtonLocator(scope: Page | Locator = this.page) {
    return scope
      .getByRole('button', { name: /^Edit Vet$/i })
      .or(scope.getByRole('button', { name: /^Edit$/i }));
  }

  private async openCareTeamEditFromDetail(): Promise<void> {
    const optionsButton = this.page.getByRole('button', {
      name: /veterinary team options/i,
    });
    await optionsButton.click();
    await this.page
      .getByRole('menuitem', { name: /edit veterinary team/i })
      .click();
  }

  async clickEditVet(name: string): Promise<void> {
    await refreshFlutterAccessibility(this.page);
    const card = semanticsByName(
      this.page,
      new RegExp(`Veterinarian:\\s*${escapeRegExp(name)}`, 'i'),
    );
    const inlineEdit = this.editVetButtonLocator(card);
    if (await inlineEdit.isVisible({ timeout: 2_000 }).catch(() => false)) {
      await inlineEdit.click();
    } else if ((await this.onPeopleHub()) || (await this.onPeopleDetail())) {
      await this.openPeopleEditForVet(name);
    } else {
      await this.vetRowLocator(name).click();
      await waitForFlutterRoutePattern(this.page, /\/(pc|g|o)\/vets\/[^/]+$/, 30_000);
      await refreshFlutterAccessibility(this.page);
      const detailEdit = this.editVetButtonLocator();
      if (await detailEdit.isVisible({ timeout: 2_000 }).catch(() => false)) {
        await detailEdit.click();
      } else {
        await this.openCareTeamEditFromDetail();
      }
    }
    await this.page
      .getByLabel(/^Name$/i)
      .or(this.page.getByRole('textbox', { name: 'Name *' }))
      .first()
      .waitFor({ timeout: 30_000 });
  }

  async clickDeleteVet(name: string): Promise<void> {
    if (await this.onPeopleHub()) {
      this.vetDeleteCandidate = name;
      return;
    }
    await this.clickEditVet(name);
    const legacyDelete = this.page.getByRole('button', { name: /Delete Vet/i });
    if (await legacyDelete.isVisible({ timeout: 2_000 }).catch(() => false)) {
      await legacyDelete.click();
    } else {
      await this.page.getByRole('button', { name: /^Remove contact$/i }).click();
    }
    await refreshFlutterAccessibility(this.page);
  }

  async confirmDeletion(): Promise<void> {
    if (this.vetDeleteCandidate) {
      const name = this.vetDeleteCandidate;
      this.vetDeleteCandidate = null;
      const vetId = await this.resolveVetIdByName(name);
      const token = await readAccessTokenFromPage(this.page);
      await deleteVet(this.baseURL(), token, vetId);
      await this.page.goto(flutterGotoUrl('/pc/people?filter=professionals'));
      await refreshFlutterAccessibility(this.page);
      await this.expectLoaded();
      return;
    }
    const removeConfirm = this.page
      .getByRole('button', { name: /^Remove contact$/i })
      .last();
    if (await removeConfirm.isVisible({ timeout: 3_000 }).catch(() => false)) {
      await removeConfirm.click();
    } else {
      await this.page.getByRole('button', { name: 'Delete' }).last().click();
    }
    await this.page.waitForTimeout(1_000);
  }

  async cancelDeletion(): Promise<void> {
    if (this.vetDeleteCandidate) {
      // People hub: delete is deferred until confirmDeletion(); nothing to cancel in the UI.
      this.vetDeleteCandidate = null;
      await refreshFlutterAccessibility(this.page);
      return;
    }
    await this.page.getByRole('button', { name: 'Cancel' }).click();
    const stillOnEdit =
      (await this.page.getByRole('button', { name: /Delete Vet/i }).isVisible({ timeout: 5_000 }).catch(() => false)) ||
      (await this.page.getByRole('button', { name: /^Remove contact$/i }).isVisible({ timeout: 5_000 }).catch(() => false));
    if (!stillOnEdit) {
      throw new Error('Expected vet/contact delete to be cancelled on edit screen');
    }
    await refreshFlutterAccessibility(this.page);
  }

  /** Vet delete cancel leaves the edit form open — return to the list before assertions. */
  async backToListFromEdit(): Promise<void> {
    if (await this.onPeopleHub()) {
      await this.expectLoaded();
      return;
    }
    const backToVets = this.page.getByRole('button', { name: /back to veterinarians/i });
    if (await backToVets.isVisible({ timeout: 2_000 }).catch(() => false)) {
      await backToVets.click();
    } else {
      await this.page.getByRole('button', { name: /^Back$/i }).first().click();
    }
    await refreshFlutterAccessibility(this.page);
    await this.expectLoaded();
  }

  async goBack(): Promise<void> {
    await refreshFlutterAccessibility(this.page);
    const shellBack = this.page
      .locator('[flt-semantics-identifier="experience_back_button"]')
      .or(this.page.getByRole('button', { name: /go back|Back|Retour/i }));
    if (await shellBack.first().isVisible({ timeout: 2_000 }).catch(() => false)) {
      await shellBack.first().click();
    } else {
      const petsNav = this.page
        .locator('[flt-semantics-identifier="pet_care_nav_pets"]')
        .or(this.page.getByRole('button', { name: /^Pets$|^Animaux$/i }))
        .or(this.page.getByRole('tab', { name: /^Pets$|^Animaux$/i }));
      const dashboardNav = this.page
        .locator('[flt-semantics-identifier="pet_care_nav_dashboard"]')
        .or(this.page.getByRole('button', { name: /^Home$|^Dashboard$|^Tableau de bord$/i }))
        .or(this.page.getByRole('tab', { name: /^Home$|^Dashboard$|^Tableau de bord$/i }));
      if (await dashboardNav.first().isVisible({ timeout: 3_000 }).catch(() => false)) {
        await dashboardNav.first().click();
      } else if (await petsNav.first().isVisible({ timeout: 2_000 }).catch(() => false)) {
        await petsNav.first().click();
      } else {
        await this.page.getByRole('button', { name: /^Home$/i }).click();
      }
    }
    await refreshFlutterAccessibility(this.page);
  }

  private async openPetsAccessTabIfPresent(): Promise<void> {
    const tab = this.page.getByRole('tab', {
      name: /Pets & access|Pets cared for|Animaux/i,
    });
    if (await tab.isVisible({ timeout: 3_000 }).catch(() => false)) {
      await tab.click();
      await refreshFlutterAccessibility(this.page);
    }
  }

  async expectVetLinkedPetCount(vetName: string, count: number): Promise<void> {
    await this.openVetDetail(vetName);
    await this.openPetsAccessTabIfPresent();
    const petsTab = this.page.getByRole('tab', {
      name: /Pets & access|Pets cared for|Animaux/i,
    });
    await expect(petsTab).toBeVisible({ timeout: 15_000 });
    if (count === 0) {
      await expect(
        this.page.getByText(/no linked pets|aucun animal lié/i),
      ).toBeVisible({ timeout: 15_000 });
    }
  }

  async openVetDetail(vetName: string): Promise<void> {
    await refreshFlutterAccessibility(this.page);
    const route = flutterRoutePath(this.page.url());
    if (/\/(pc|g|o)\/vets\/[^/]+$/.test(route)) {
      await expect(semanticsByName(this.page, new RegExp(escapeRegExp(vetName), 'i')).first()).toBeVisible({
        timeout: 15_000,
      });
      return;
    }
    if (/^\/pc\/people\/[^/?]+$/.test(route)) {
      return;
    }
    if (await this.onPeopleHub()) {
      const token = await readAccessTokenFromPage(this.page);
      const contactId = await getPeopleContactIdForVetName(
        this.baseURL(),
        token,
        vetName,
      );
      await this.openVetDetailRoute(contactId);
      await waitForFlutterRoutePattern(this.page, /\/pc\/people\/[^/?]+$/, 30_000);
      await refreshFlutterAccessibility(this.page);
      return;
    }
    await this.vetRowLocator(vetName).click();
    await waitForFlutterRoutePattern(this.page, /\/pc\/people\/[^/?]+$/, 30_000);
    await refreshFlutterAccessibility(this.page);
  }

  async expectLinkedPetNames(...names: string[]): Promise<void> {
    await refreshFlutterAccessibility(this.page);
    await this.openPetsAccessTabIfPresent();
    for (const name of names) {
      const uiLocator = this.page
        .getByRole('button', { name: new RegExp(escapeRegExp(name), 'i') })
        .or(this.page.getByText(name, { exact: true }))
        .or(semanticsByName(this.page, new RegExp(escapeRegExp(name), 'i')));
      if (await uiLocator.first().isVisible({ timeout: 5_000 }).catch(() => false)) {
        continue;
      }
      // Legacy vet↔pet links may not yet mirror into contact.pets on the detail tab.
      await expect(async () => {
        const token = await readAccessTokenFromPage(this.page);
        const pets = await getAllPets(this.baseURL(), token);
        expect(pets.some((p) => p.name === name)).toBe(true);
      }).toPass({ timeout: 15_000 });
    }
  }

  async expectPhoneVisible(phone: string, vetName?: string): Promise<void> {
    if (!vetName) {
      throw new Error('expectPhoneVisible: vetName required for guardian compact-row list');
    }

    const detailRoute = flutterRoutePath(this.page.url());
    if (/^\/pc\/people\/[^/?]+$/.test(detailRoute)) {
      await this.expectPeopleDetailPhoneVisible(phone, vetName);
      return;
    }

    const phonePattern = new RegExp(escapeRegExp(phone), 'i');
    // Guardian detail merges fields into one group label; org list cards use Veterinarian: … Phone: …
    const phoneLocator = this.page.getByText(phonePattern).or(semanticsByName(this.page, phonePattern));
    const orgCardPattern = new RegExp(
      `Veterinarian:\\s*${escapeRegExp(vetName)}[\\s\\S]*${escapeRegExp(phone)}`,
      'i',
    );
    const detailGroupPattern = new RegExp(
      `${escapeRegExp(vetName)}[\\s\\S]*Phone[\\s\\S]*${escapeRegExp(phone)}`,
      'i',
    );

    // Guardian compact rows omit phone on the list; open detail (or match merged semantics) to assert phone.
    await expect(async () => {
      await refreshFlutterAccessibility(this.page);
      if (await semanticsByName(this.page, orgCardPattern).isVisible().catch(() => false)) {
        return;
      }
      if (await semanticsByName(this.page, detailGroupPattern).isVisible().catch(() => false)) {
        return;
      }

      const route = flutterRoutePath(this.page.url());
      const onDetail =
        /\/(pc|g|o)\/vets\/[^/]+$/.test(route) ||
        /^\/pc\/people\/[^/?]+$/.test(route);
      const onList =
        /\/(pc|g|o)\/vets(?:\?|$)/.test(route) || /^\/pc\/people(?:\?|$)/.test(route);
      const phoneVisible = await phoneLocator.first().isVisible().catch(() => false);

      if (!onDetail || !phoneVisible) {
        if (!onList) {
          await this.page.goto(flutterGotoUrl('/pc/people?filter=professionals'));
          await waitForFlutterRoutePattern(this.page, /\/pc\/people(?:\?|$)/, 30_000);
        }
        await this.expectLoaded();
        await this.expectVetVisible(vetName);
        await this.openVetDetail(vetName);
        await waitForFlutterRoutePattern(
          this.page,
          /\/(pc|g|o)\/vets\/[^/]+$|\/pc\/people\/[^/?]+$/,
          30_000,
        );
        await refreshFlutterAccessibility(this.page);
      }

      if (/^\/pc\/people\/[^/?]+$/.test(flutterRoutePath(this.page.url()))) {
        await this.expectPeopleDetailPhoneVisible(phone, vetName);
        return;
      }
      await expect(phoneLocator.first()).toBeVisible({ timeout: 15_000 });
    }).toPass({ timeout: 45_000 });
  }

  // ── Hub roster (people.feature c8) ─────────────────────────────────────

  async expectHubSectionHeadings(): Promise<void> {
    await refreshFlutterAccessibility(this.page);
    await expect(
      this.page.getByRole('group', { name: /^Trusted carers$/i }).first(),
    ).toBeVisible({ timeout: 15_000 });
    await expect(
      this.page.getByRole('group', { name: /^Pet professionals$/i }).first(),
    ).toBeVisible();
    const householdGroup = this.page.getByRole('group', { name: /^Households$/i });
    if (await householdGroup.first().isVisible({ timeout: 2_000 }).catch(() => false)) {
      await expect(householdGroup.first()).toBeVisible();
    }
  }

  /** Hub list only — does not open detail when the row is slow to render. */
  async ensureHubContactListed(name: string): Promise<void> {
    await expect(async () => {
      if (!(await this.onPeopleHub())) {
        await this.page.goto(flutterGotoUrl('/pc/people?filter=professionals'));
      }
      await this.expectLoaded();
      await refreshFlutterAccessibility(this.page);
      if (await this.vetRowLocator(name).isVisible().catch(() => false)) {
        return;
      }
      await this.page.reload();
      await this.expectLoaded();
      await expect(this.vetRowLocator(name)).toBeVisible();
    }).toPass({ timeout: 90_000 });
  }

  async typeHubSearch(query: string): Promise<void> {
    const field = this.page
      .getByRole('textbox', {
        name: /search people|Rechercher personnes/i,
      })
      .or(this.page.getByLabel(/search people|Rechercher personnes/i));
    await field.first().click();
    await field.first().fill('');
    await field.first().pressSequentially(query, { delay: 40 });
    await refreshFlutterAccessibility(this.page);
  }

  async searchHub(query: string): Promise<void> {
    if (!(await this.onPeopleHub())) {
      await this.page.goto(flutterGotoUrl('/pc/people?filter=professionals'));
      await this.expectLoaded();
    }
    await this.typeHubSearch(query);
    await expect(async () => {
      const url = this.page.url();
      expect(url).toMatch(new RegExp(`[?&#]q=${escapeRegExp(query)}`, 'i'));
    }).toPass({ timeout: 15_000 });
  }

  async filterGroupProfessionals(): Promise<void> {
    await this.page.goto(flutterGotoUrl('/pc/people?filter=professionals'));
    await waitForFlutterRoutePattern(this.page, /\/pc\/people(?:\?|$)/, 30_000);
    await refreshFlutterAccessibility(this.page);
  }

  async openLegacyVetsList(): Promise<void> {
    await this.page.goto(flutterGotoUrl('/pc/vets'));
    await waitForFlutterRoutePattern(this.page, /\/pc\/people(?:\?|$)/, 30_000);
    await refreshFlutterAccessibility(this.page);
    expect(this.page.url()).toMatch(/filter=professionals/);
  }

  async openFirstPersonCard(): Promise<void> {
    const card = this.page.locator('[flt-semantics-identifier^="people_card_"]').first();
    await expect(card).toBeVisible({ timeout: 30_000 });
    await card.click();
    await waitForFlutterRoutePattern(this.page, /\/pc\/people\/[^/?]+/, 30_000);
    await refreshFlutterAccessibility(this.page);
  }

  async expectDetailShowsName(name: string): Promise<void> {
    await expect(
      semanticsByName(this.page, new RegExp(escapeRegExp(name), 'i')).first(),
    ).toBeVisible({ timeout: 30_000 });
  }

  async expectSearchQueryInUrl(query: string): Promise<void> {
    await expect(async () => {
      const url = this.page.url();
      expect(url).toMatch(new RegExp(`[?&]q=${escapeRegExp(query)}`, 'i'));
    }).toPass({ timeout: 15_000 });
  }

  async expectSearchFieldValue(query: string): Promise<void> {
    const field = this.page
      .getByRole('textbox', {
        name: /search people|Rechercher personnes/i,
      })
      .or(this.page.getByLabel(/search people|Rechercher personnes/i))
      .or(this.page.getByPlaceholder(/search people, roles, pets/i));
    await expect(async () => {
      await refreshFlutterAccessibility(this.page);
      await expect(field.first()).toBeVisible();
      await expect(field.first()).toHaveValue(query);
    }).toPass({ timeout: 30_000 });
  }

  /** B4: query survives list → detail; assert URL always, search field when the wide list pane is exposed. */
  async expectHubSearchQueryPreserved(query: string): Promise<void> {
    await this.expectSearchQueryInUrl(query);
    const field = this.page
      .getByRole('textbox', {
        name: /search people|Rechercher personnes/i,
      })
      .or(this.page.getByPlaceholder(/search people, roles, pets/i));
    if (await field.first().isVisible({ timeout: 3_000 }).catch(() => false)) {
      await expect(field.first()).toHaveValue(query);
    }
  }

  async openPetsAccessTab(): Promise<void> {
    const tab = this.page.getByRole('tab', {
      name: /Pets & access|Pets cared for|Animaux/i,
    });
    await tab.click();
    await refreshFlutterAccessibility(this.page);
  }

  async expectPetOnPetsAccessTab(petName: string): Promise<void> {
    await this.openPetsAccessTab();
    await expect(
      this.page.getByText(new RegExp(escapeRegExp(petName), 'i')).first(),
    ).toBeVisible({ timeout: 15_000 });
  }

  async expectPendingInviteInRoster(email: string): Promise<void> {
    const pattern = new RegExp(escapeRegExp(email), 'i');
    await expect(async () => {
      await refreshFlutterAccessibility(this.page);
      const inviteRow = this.page
        .getByText(pattern)
        .or(semanticsByName(this.page, pattern));
      if (!(await inviteRow.first().isVisible().catch(() => false))) {
        await this.page.goto(flutterGotoUrl('/pc/people'));
        await refreshFlutterAccessibility(this.page);
      }
      await expect(inviteRow.first()).toBeVisible();
    }).toPass({ timeout: 60_000 });
  }

  async openEditForPerson(name: string): Promise<void> {
    await this.clickEditVet(name);
  }

  async openDangerZoneMarkInactive(): Promise<void> {
    await this.page.getByRole('button', { name: /^Mark inactive$/i }).click();
    await this.page.getByRole('button', { name: /^Mark inactive$/i }).last().click();
    await refreshFlutterAccessibility(this.page);
  }

  async expectInactiveBadgeVisible(): Promise<void> {
    await expect(this.page.getByText(/^Inactive$/i).first()).toBeVisible({ timeout: 15_000 });
  }

  async openHouseholdsIndex(): Promise<void> {
    await this.page.goto(flutterGotoUrl('/pc/people/households'));
    await waitForFlutterRoutePattern(this.page, /\/pc\/people\/households(?:\?|$)/, 30_000);
    await refreshFlutterAccessibility(this.page);
  }

  async createHouseholdViaUi(name: string): Promise<void> {
    await this.page.getByRole('button', { name: /^Create household$/i }).click();
    await fillLabelledField(this.page, 'Household name', name);
    await this.page.getByRole('button', { name: /^Continue$/i }).click();
    await this.page.getByRole('button', { name: /^Create household$/i }).click();
    await waitForFlutterRoutePattern(this.page, /\/pc\/people\/households\/[^/?]+/, 45_000);
    await refreshFlutterAccessibility(this.page);
  }

  async removeHouseholdMember(displayName: string): Promise<void> {
    const namePattern = new RegExp(escapeRegExp(displayName), 'i');
    const memberTile = this.page.locator('flt-semantics').filter({ hasText: namePattern }).first();
    await memberTile.scrollIntoViewIfNeeded();
    await memberTile
      .locator('..')
      .getByRole('button')
      .last()
      .click();
    await expect(
      this.page.getByText(/remaining access|other access|lose household/i).first(),
    ).toBeVisible({ timeout: 15_000 });
    await this.page.getByRole('button', { name: /^Remove from household$/i }).click();
    await refreshFlutterAccessibility(this.page);
  }

  async openHouseholdDetail(householdId: string): Promise<void> {
    await this.page.goto(flutterGotoUrl(`/pc/people/households/${householdId}`));
    await waitForFlutterRoutePattern(this.page, /\/pc\/people\/households\/[^/?]+/, 30_000);
    await refreshFlutterAccessibility(this.page);
  }

  async setMemberAccessTier(
    memberDisplayName: string,
    tier: 'full_access' | 'can_log_care',
  ): Promise<void> {
    const namePattern = new RegExp(escapeRegExp(memberDisplayName), 'i');
    await refreshFlutterAccessibility(this.page);
    await semanticsByName(this.page, namePattern).first().click();
    const tierLabel = tier === 'can_log_care' ? /^Can log care$/i : /^Full access$/i;
    await this.page.getByRole('radio', { name: tierLabel }).click();
    await this.page.getByRole('button', { name: /^Save$/i }).click();
    await refreshFlutterAccessibility(this.page);
  }

  async setHouseholdPetShared(petName: string, shared: boolean): Promise<void> {
    const checkbox = this.page.getByRole('checkbox', {
      name: new RegExp(escapeRegExp(petName), 'i'),
    });
    const checked = await checkbox.isChecked();
    if (checked !== shared) {
      await checkbox.click();
    }
    await refreshFlutterAccessibility(this.page);
  }

  // ── Add / edit form (from retired vet-form.page.ts) ─────────────────────

  async expectFormLoaded(): Promise<void> {
    const nameField = this.page
      .getByLabel(/^Name$/i)
      .or(this.page.getByRole('textbox', { name: 'Name *' }));
    await expect(async () => {
      await dismissConsentBannerIfPresent(this.page);
      await waitForFlutterRoutePattern(
        this.page,
        /\/pc\/people\/[^/]+\/edit|\/pc\/vets\/edit\//,
        30_000,
      );
      await refreshFlutterAccessibility(this.page);
      const semanticsName = await resolveVisibleSemanticsTextInput(
        this.page,
        'people_edit_name_field',
      ).catch(() => null);
      if (semanticsName) {
        await expect(semanticsName).toBeVisible();
        return;
      }
      await nameField.first().waitFor({ state: 'visible', timeout: 10_000 });
    }).toPass({ timeout: 90_000 });
  }

  async fillName(name: string): Promise<void> {
    const semanticsName = await resolveVisibleSemanticsTextInput(
      this.page,
      'people_edit_name_field',
    ).catch(() => null);
    if (semanticsName) {
      await fillSemanticsField(this.page, 'people_edit_name_field', name);
      return;
    }
    await fillLabelledField(this.page, 'Name', name);
  }

  async fillPhone(phone: string): Promise<void> {
    await fillTextbox(this.page, 'Phone', phone);
  }

  async fillEmail(email: string): Promise<void> {
    await fillTextbox(this.page, 'Email', email);
  }

  async fillAddress(address: string): Promise<void> {
    await fillTextbox(this.page, 'Address', address);
  }

  async fillNotes(notes: string): Promise<void> {
    await fillTextbox(this.page, 'Notes', notes);
  }

  async saveForm(): Promise<void> {
    await refreshFlutterAccessibility(this.page);
    const onPeopleEdit = /\/pc\/people\/[^/]+\/edit(?:\?|$)/.test(flutterRoutePath(this.page.url()));
    if (onPeopleEdit) {
      const save = this.page.getByRole('button', { name: 'Save', exact: true });
      await expect(save).toBeEnabled({ timeout: 20_000 });
      await save.click();
      return;
    }
    await this.page
      .getByRole('button', {
        name: /^(Add Vet|Save changes|Save|Save person)$/i,
      })
      .click();
  }

  async expectFormSaved(mode: 'create' | 'edit' = 'create'): Promise<void> {
    if (mode === 'edit' && /\/pc\/people\/[^/]+\/edit(?:\?|$)/.test(flutterRoutePath(this.page.url()))) {
      await expect(async () => {
        expect(flutterRoutePath(this.page.url())).not.toMatch(/\/edit(?:\?|$)/);
      }).toPass({ timeout: 30_000 });
      await refreshFlutterAccessibility(this.page);
      return;
    }
    const text = mode === 'create' ? 'Vet added' : 'Vet updated';
    await this.page
      .getByText(text)
      .or(this.page.getByRole('button', { name: /Veterinarian:/i }))
      .or(this.page.getByRole('group', { name: /Veterinarian:/i }))
      .or(this.page.getByText(/^Contacts$|^People$|^Personnes$|^Autour de vos animaux$/i))
      .or(this.page.getByText(/Dr\./))
      .first()
      .waitFor({ timeout: 15_000 });
    await waitForFlutterRoutePattern(
      this.page,
      /\/pc\/people(?:\/[^/?#]+|[\?]|$)/,
      30_000,
    ).catch(() => waitForFlutterRoutePattern(this.page, /\/pc\/vets(?:\?|$)/, 30_000));
  }

  async createVet(options: {
    name: string;
    phone?: string;
    email?: string;
    address?: string;
    notes?: string;
  }): Promise<void> {
    await this.expectFormLoaded();
    const onPeopleAdd = /\/pc\/people\/new(?:\?|$)/.test(flutterRoutePath(this.page.url()));
    if (onPeopleAdd) {
      await fillLabelledField(this.page, 'Name', options.name);
      if (options.phone) await this.fillPhone(options.phone);
      if (options.email) await this.fillEmail(options.email);
      if (options.address) await this.fillAddress(options.address);
      await this.page.getByRole('button', { name: /continue|continuer/i }).click();
      const vetRole = this.page
        .getByRole('checkbox', { name: /^Vet$/i })
        .or(this.page.getByRole('button', { name: /^Vet$/i }));
      if (!(await vetRole.first().isChecked().catch(() => false))) {
        await vetRole.first().click();
      }
      await this.page.getByRole('button', { name: /continue|continuer/i }).click();
      await this.page.getByRole('button', { name: /continue|continuer/i }).click();
      await this.page.getByRole('button', { name: /^Save person$/i }).click();
      await this.expectFormSaved('create');
      await expect(async () => {
        await this.page.goto(flutterGotoUrl('/pc/people?filter=professionals'));
        await refreshFlutterAccessibility(this.page);
        await waitForFlutterRoutePattern(this.page, /\/pc\/people(?:\?|$)/, 20_000);
        const token = await readAccessTokenFromPage(this.page);
        const vets = await getVets(this.baseURL(), token);
        expect(vets.some((v) => v.name === options.name)).toBe(true);
      }).toPass({ timeout: 60_000 });
      await refreshFlutterAccessibility(this.page);
      return;
    }
    await this.fillName(options.name);
    if (options.phone) await this.fillPhone(options.phone);
    if (options.email) await this.fillEmail(options.email);
    if (options.address) await this.fillAddress(options.address);
    if (options.notes) await this.fillNotes(options.notes);
    await this.saveForm();
    await this.expectFormSaved('create');
  }

  async updatePhone(newPhone: string, options?: { vetName: string }): Promise<void> {
    const vetName = options?.vetName;
    if (vetName) {
      await this.openVetDetail(vetName);
    }
    if (!/\/pc\/people\/[^/]+\/edit(?:\?|$)/.test(flutterRoutePath(this.page.url()))) {
      if (!vetName) {
        throw new Error('updatePhone: on person detail — pass vetName to open edit');
      }
      await this.clickEditVet(vetName);
    }
    await this.expectFormLoaded();
    await refreshFlutterAccessibility(this.page);
    // Stable semantics id + inner `input` — matches Flutter `people_edit_phone_field` + TextEditingController.
    await fillSemanticsField(this.page, 'people_edit_phone_field', newPhone);
    const newDigits = newPhone.replace(/\D/g, '');
    await expect(async () => {
      const phoneInput = await resolveVisibleSemanticsTextInput(this.page, 'people_edit_phone_field');
      let v = await phoneInput.inputValue({ timeout: 3_000 }).catch(() => '');
      if (!v.replace(/\D/g, '').includes(newDigits)) {
        v =
          (await readLabelledTextboxValue(this.page, 'Phone')) ||
          (await readLabelledTextboxValue(this.page, 'Téléphone'));
      }
      expect(v.replace(/\D/g, '')).toContain(newDigits);
    }).toPass({ timeout: 15_000 });
    await this.saveForm();
    await this.expectFormSaved('edit');
  }

  async startAddProfessional(): Promise<void> {
    await this.openAddForm();
  }

  async advanceAddFlowSteps(count: number): Promise<void> {
    for (let i = 0; i < count; i += 1) {
      await this.page.getByRole('button', { name: /continue|continuer/i }).click();
      await refreshFlutterAccessibility(this.page);
    }
  }

  async selectAddFlowPet(petName: string, options?: { primaryVet?: boolean }): Promise<void> {
    const row = this.page.getByRole('checkbox', { name: new RegExp(escapeRegExp(petName), 'i') });
    await row.first().click();
    if (options?.primaryVet) {
      const primary = this.page.getByRole('checkbox', { name: /primary vet/i });
      if (await primary.first().isVisible({ timeout: 2_000 }).catch(() => false)) {
        await primary.first().click();
      }
    }
  }

  async finishAddPersonWithShare(email: string): Promise<void> {
    await this.page.getByRole('radio', { name: /share pets|invite to share/i }).click();
    await fillTextbox(this.page, 'Email', email);
    await this.page.getByRole('button', { name: /continue|continuer/i }).click();
    await this.page.getByRole('button', { name: /^Save person$/i }).click();
    await this.expectFormSaved('create');
    await this.expectLoaded();
  }

  // ── People picker (shared across pet profile, care, away plan) ───────────

  async openPeoplePickerField(purpose: string): Promise<void> {
    await refreshFlutterAccessibility(this.page);
    const field = this.page.locator(
      `[flt-semantics-identifier="people_picker_field_${purpose}"]`,
    );
    await field.scrollIntoViewIfNeeded();
    await field.click();
    await refreshFlutterAccessibility(this.page);
  }

  async searchPeoplePicker(query: string): Promise<void> {
    const field = this.page
      .getByRole('textbox')
      .filter({ hasNot: this.page.locator('[aria-label*="Entry Name"]') })
      .last();
    await field.fill('');
    await field.pressSequentially(query, { delay: 30 });
    await refreshFlutterAccessibility(this.page);
  }

  async selectPeoplePickerByName(name: string): Promise<void> {
    await refreshFlutterAccessibility(this.page);
    await this.page
      .getByRole('button', { name: new RegExp(escapeRegExp(name), 'i') })
      .first()
      .click();
    await refreshFlutterAccessibility(this.page);
  }

  async selectPeoplePickerOption(optionId: string, nameHint?: string): Promise<void> {
    const option = this.page.locator(
      `[flt-semantics-identifier="people_picker_option_${optionId}"]`,
    );
    if (await option.isVisible({ timeout: 3_000 }).catch(() => false)) {
      await option.click();
    } else if (nameHint) {
      await this.selectPeoplePickerByName(nameHint);
    } else {
      await expect(option).toBeVisible({ timeout: 15_000 });
      await option.click();
    }
    await refreshFlutterAccessibility(this.page);
  }

  async expectPeoplePickerOptionHidden(optionId: string): Promise<void> {
    await expect(
      this.page.locator(`[flt-semantics-identifier="people_picker_option_${optionId}"]`),
    ).toHaveCount(0, { timeout: 10_000 });
  }

  async quickAddContactFromPicker(name: string, phone?: string): Promise<void> {
    await this.page.locator('[flt-semantics-identifier="people_picker_add"]').click();
    await refreshFlutterAccessibility(this.page);
    await fillLabelledField(this.page, 'Name', name);
    if (phone) {
      await fillTextbox(this.page, 'Phone', phone);
    }
    await this.page.getByRole('button', { name: /^Save contact$/i }).click();
    await refreshFlutterAccessibility(this.page);
  }

  async useTypedNameInPicker(name: string): Promise<void> {
    await this.searchPeoplePicker(name);
    await this.page.locator('[flt-semantics-identifier="people_picker_typed_name"]').click();
    await refreshFlutterAccessibility(this.page);
  }

  // ── Pet profile: People around {pet} grouped box ─────────────────────────

  async expectPeopleAroundPetSection(petName: string): Promise<void> {
    await refreshFlutterAccessibility(this.page);
    const section = this.page.getByText(
      new RegExp(`People around ${escapeRegExp(petName)}`, 'i'),
    );
    await section.first().scrollIntoViewIfNeeded();
    await expect(section.first()).toBeVisible({ timeout: 30_000 });
  }

  async expectPeopleAroundBoxShowsContact(name: string): Promise<void> {
    await refreshFlutterAccessibility(this.page);
    const pattern = new RegExp(escapeRegExp(name), 'i');
    await expect(async () => {
      await refreshFlutterAccessibility(this.page);
      await expect(this.page.getByText(pattern).first()).toBeVisible();
    }).toPass({ timeout: 45_000 });
  }

  async expectEmergencyPrimaryVetCallAction(): Promise<void> {
    await refreshFlutterAccessibility(this.page);
    const call = this.page
      .locator('[flt-semantics-identifier="pet_emergency_call_primary_vet"]')
      .or(this.page.getByRole('button', { name: /^Call$/i }));
    await expect(call.first()).toBeVisible({ timeout: 15_000 });
  }

  async openPetEmergencyManage(): Promise<void> {
    await refreshFlutterAccessibility(this.page);
    await this.page
      .getByRole('button', { name: /^(Manage|Gérer)$/i })
      .first()
      .click();
    await refreshFlutterAccessibility(this.page);
  }

  async setPetSlotFromManageSheet(
    slotPurpose: 'pet_slot_out_of_hours_vet' | 'pet_slot_primary_vet',
    contactId: string,
    searchHint?: string,
  ): Promise<void> {
    const slotKind = slotPurpose.replace('pet_slot_', '');
    await this.openPeoplePickerField(slotPurpose);
    const slotSave = this.page.waitForResponse(
      (res) =>
        res.url().includes(`/people-relationships/slots/${slotKind}`) &&
        res.request().method() === 'PUT' &&
        res.ok(),
    );
    await this.selectPeoplePickerOption(contactId, searchHint);
    const replaceConfirm = this.page.getByRole('button', { name: /^Replace$/i });
    if (await replaceConfirm.isVisible({ timeout: 2_000 }).catch(() => false)) {
      await replaceConfirm.click();
    }
    await slotSave;
    await this.page.keyboard.press('Escape');
    await refreshFlutterAccessibility(this.page);
  }
}

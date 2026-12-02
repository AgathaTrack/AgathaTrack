import type { Locator, Page } from '@playwright/test';
import { expect } from '@playwright/test';
import {
  escapeRegExp,
  flutterGotoUrl,
  flutterRoutePath,
  refreshFlutterAccessibility,
  semanticsByName,
  waitForFlutterRoutePattern,
} from '../support/flutter';

function isoDateParts(isoDate: string): { year: string; month: string; day: string } {
  const [year, month, day] = isoDate.split('-');
  return { year, month, day };
}

function formatDdMmYyyy(isoDate: string): string {
  const { year, month, day } = isoDateParts(isoDate);
  return `${day}/${month}/${year}`;
}

function calendarDayPattern(isoDate: string): RegExp {
  const { day } = isoDateParts(isoDate);
  return new RegExp(`^${Number(day)},\\s`);
}

function semanticsKey(page: Page, key: string) {
  return page.locator(`[flt-semantics-identifier="${key}"]`);
}

async function fillDateField(field: Locator, isoDate: string): Promise<void> {
  await field.click();
  await field.press('Control+a');
  await field.fill('');
  await field.pressSequentially(formatDdMmYyyy(isoDate), { delay: 30 });
  await field.press('Tab');
}

/**
 * Away Planning hub, create form, and plan page vocabulary.
 */
export class AwayPlanningPage {
  constructor(private readonly page: Page) {}

  async openFromDashboardTile(): Promise<void> {
    const tile = semanticsKey(this.page, 'planned_absence_entry_tile');
    await expect(tile).toBeVisible({ timeout: 60_000 });
    await tile.click();
    await refreshFlutterAccessibility(this.page);
    await this.recoverHubLoadError();
    // Shell push may not sync the hash on Flutter web; assert hub chrome instead.
    await this.expectHubLoaded();
  }

  private async recoverHubLoadError(): Promise<void> {
    const loadError = this.page.getByText(
      /Could not load care preview|Impossible de charger l'aperçu/i,
    );
    const retry = semanticsKey(this.page, 'planned_absence_hub_retry').or(
      this.page.getByRole('button', { name: /^Retry$|^Réessayer$/i }),
    );
    if (!(await loadError.first().isVisible().catch(() => false))) {
      return;
    }
    await expect(async () => {
      await refreshFlutterAccessibility(this.page);
      if (!(await loadError.first().isVisible().catch(() => false))) {
        return;
      }
      await retry.first().click();
      await refreshFlutterAccessibility(this.page);
      if (await loadError.first().isVisible().catch(() => false)) {
        throw new Error('Away hub still in load error after retry');
      }
    }).toPass({ timeout: 60_000 });
  }

  async openHub(): Promise<void> {
    const absencesLoaded = this.page.waitForResponse(
      (res) =>
        res.url().includes('/planned-absences') && res.request().method() === 'GET',
      { timeout: 60_000 },
    );
    await this.page.goto(flutterGotoUrl('/pc/away'));
    await absencesLoaded;
    await refreshFlutterAccessibility(this.page);
    await waitForFlutterRoutePattern(this.page, /\/pc\/away(?:\?|$)/, 60_000);
    await this.recoverHubLoadError();
  }

  async expectHubLoaded(): Promise<void> {
    await expect(
      this.page.getByText(/Away planning|Planification d'absence/i).first(),
    ).toBeVisible({ timeout: 60_000 });
  }

  async expectEmptyHub(): Promise<void> {
    await expect(
      this.page.getByText(/Preview care scheduled while you're away|Aperçu des soins/i),
    ).toBeVisible({ timeout: 30_000 });
  }

  async expectYourAbsencesSection(): Promise<void> {
    await expect(async () => {
      await refreshFlutterAccessibility(this.page);
      const heading = semanticsKey(this.page, 'planned_absence_hub_your_absences_heading').or(
        this.page.getByText(/Your absences|Vos absences/i),
      );
      const hubList = this.page.locator('[flt-semantics-identifier="planned_absence_hub_list"]');
      if (await heading.first().isVisible().catch(() => false)) {
        await expect(heading.first()).toBeVisible();
        return;
      }
      await expect(hubList).toBeVisible();
      await expect(
        this.page.getByText(/Upcoming|À venir|Active now|En cours/i).first(),
      ).toBeVisible();
    }).toPass({ timeout: 60_000 });
  }

  async expectHubCardForAbsence(petName: string): Promise<void> {
    await expect(this.page.getByText(petName).first()).toBeVisible({ timeout: 30_000 });
  }

  async expectPetAwayPlanScreen(petName: string, petId?: string): Promise<void> {
    await refreshFlutterAccessibility(this.page);
    if (petId) {
      await expect(semanticsKey(this.page, `away_plan_pet_header_${petId}`).first()).toBeVisible({
        timeout: 60_000,
      });
      return;
    }
    await expect(
      this.page.getByText(new RegExp(`${petName}.*away plan|Plan d.absence de ${petName}`, 'i')).first(),
    ).toBeVisible({ timeout: 60_000 });
  }

  async expectAbsenceScreenLoaded(): Promise<void> {
    await expect(async () => {
      await refreshFlutterAccessibility(this.page);
      const pageMarker = semanticsKey(this.page, 'absence_screen_page');
      if (await pageMarker.first().isVisible().catch(() => false)) {
        await expect(pageMarker.first()).toBeVisible();
        const petPills = this.page.locator('[flt-semantics-identifier^="absence_pet_pill_"]');
        if ((await petPills.count()) > 0) {
          await expect(petPills.first()).toBeVisible();
        }
        return;
      }
      const petPills = this.page.locator('[flt-semantics-identifier^="absence_pet_pill_"]');
      const pillCount = await petPills.count();
      if (pillCount > 0) {
        await expect(petPills.first()).toBeVisible();
        return;
      }
      const petsSection = this.page
        .getByText(/Pets on this absence|Animaux de cette absence/i)
        .or(this.page.getByText(/Away plan|Plan d'absence/i));
      await expect(petsSection.first()).toBeVisible();
    }).toPass({ timeout: 90_000 });
  }

  async openCreateForm(): Promise<void> {
    await this.page.goto(flutterGotoUrl('/pc/away/new'));
    await refreshFlutterAccessibility(this.page);
    await waitForFlutterRoutePattern(this.page, /\/pc\/away\/new/, 60_000);
  }

  async pickAbsenceDates(startsOn: string, endsOn: string): Promise<void> {
    const dateButton = semanticsKey(this.page, 'planned_absence_date_range');
    if (await dateButton.isVisible().catch(() => false)) {
      await dateButton.click();
    } else {
      await this.page.getByRole('button', { name: /Absence dates|Dates d'absence/i }).first().click();
    }
    const dialog = this.page.getByRole('dialog');
    await expect(dialog).toBeVisible({ timeout: 15_000 });
    const switchToInput = dialog.getByRole('button', {
      name: /Switch to input|Passer en saisie/i,
    });
    const startField = dialog.getByRole('textbox', {
      name: /Start date|Date de début/i,
    });
    if (await switchToInput.isVisible().catch(() => false)) {
      // Calendar grid clicks are unreliable on Flutter web (semantics intercept pointers).
      await switchToInput.click();
      await refreshFlutterAccessibility(this.page);
    }
    if (await startField.isVisible().catch(() => false)) {
      const endField = dialog.getByRole('textbox', { name: /End date|Date de fin/i });
      await fillDateField(startField, startsOn);
      await fillDateField(endField, endsOn);
      await expect(dialog.getByText(/Invalid range|Plage invalide/i)).toHaveCount(0, {
        timeout: 5_000,
      });
    } else {
      const startDay = dialog.getByText(calendarDayPattern(startsOn)).first();
      await startDay.click({ force: true });
      await dialog.getByText(calendarDayPattern(endsOn)).first().click({ force: true });
    }
    await dialog.getByRole('button', { name: /^OK$|^Save$|Enregistrer/i }).first().click();
    await expect(dialog).not.toBeVisible({ timeout: 15_000 });
  }

  async openWizard(): Promise<void> {
    await this.openCreateForm();
  }

  async selectPet(petId: string, petName?: string): Promise<void> {
    await refreshFlutterAccessibility(this.page);
    const checkbox = petName
      ? this.page.getByRole('checkbox', {
          name: new RegExp(`^${petName}\\b`, 'i'),
        })
      : semanticsKey(this.page, `planned_absence_pet_${petId}`).or(
          this.page.getByRole('checkbox').first(),
        );
    await expect(checkbox).toBeVisible({ timeout: 30_000 });
    if (!(await checkbox.isChecked().catch(() => false))) {
      await checkbox.click();
    }
    await expect(checkbox).toBeChecked({ timeout: 10_000 });
  }

  async saveAbsence(): Promise<void> {
    const saveButton = semanticsKey(this.page, 'planned_absence_save');
    if (await saveButton.isVisible().catch(() => false)) {
      await saveButton.click();
    } else {
      await this.page
        .getByRole('button', { name: /Save absence|Enregistrer l'absence/i })
        .first()
        .click();
    }
    await waitForFlutterRoutePattern(this.page, /\/pc\/away\/[^/?#]+/, 60_000);
    await refreshFlutterAccessibility(this.page);
  }

  async expectPlanPageLoaded(): Promise<void> {
    await refreshFlutterAccessibility(this.page);
    await expect(
      this.page.getByText(/Away plan|Plan d'absence/i).first(),
    ).toBeVisible({ timeout: 60_000 });
  }

  async expectWhoIsCaringSection(): Promise<void> {
    await expect(async () => {
      await refreshFlutterAccessibility(this.page);
      const heading = this.page
        .getByText(/Who's caring|Who.s caring|Qui s'en occupe/i)
        .or(semanticsByName(this.page, /Who.s caring|Qui s.en occupe/i))
        .first();
      await expect(heading).toBeVisible();
    }).toPass({ timeout: 30_000 });
  }

  async openCarerEditDialog(petId: string, petName: string): Promise<void> {
    await refreshFlutterAccessibility(this.page);
    const edit = this.page.getByRole('button', {
      name: new RegExp(`Edit carer for ${petName}`, 'i'),
    });
    await expect(edit).toBeVisible({ timeout: 30_000 });
    await edit.click();
    await refreshFlutterAccessibility(this.page);
    await expect(
      this.page.locator('[flt-semantics-identifier="people_picker_field_away_plan_carer"]'),
    ).toBeVisible({ timeout: 15_000 });
  }

  async saveCarerEditDialog(): Promise<void> {
    await this.page
      .getByRole('button', { name: /^Save carer$|Enregistrer le soignant/i })
      .click();
    await refreshFlutterAccessibility(this.page);
  }

  async assignContactCarer(petId: string, petName: string, contactId: string): Promise<void> {
    await refreshFlutterAccessibility(this.page);
    const editCarer = this.page.getByRole('button', {
      name: new RegExp(`Edit carer for ${petName}`, 'i'),
    });
    if (!(await editCarer.isVisible().catch(() => false))) {
      const match = this.page.url().match(/\/pc\/away\/([^/?#]+)/);
      if (match) {
        await this.openPetAwayPlan(match[1], petId);
      }
    }
    await this.openCarerEditDialog(petId, petName);
    await this.page.locator('[flt-semantics-identifier="people_picker_field_away_plan_carer"]').click();
    await refreshFlutterAccessibility(this.page);
    await this.page
      .locator(`[flt-semantics-identifier="people_picker_option_${contactId}"]`)
      .click();
    await refreshFlutterAccessibility(this.page);
    await this.saveCarerEditDialog();
  }

  async downloadPetHandover(petName: string) {
    const downloadPromise = this.page.waitForEvent('download', { timeout: 60_000 });
    await this.page
      .getByRole('button', { name: new RegExp(`Download plan for ${petName}`, 'i') })
      .click();
    return downloadPromise;
  }

  async expectPetCarerRow(
    petId: string,
    petName: string,
    carerLabel: string,
  ): Promise<void> {
    const carerLabelLocator = semanticsKey(this.page, `away_plan_carer_label_${petId}`).or(
      semanticsKey(this.page, `away_plan_pet_carer_label_${petId}`),
    );
    const petHeader = semanticsKey(this.page, `away_plan_pet_header_${petId}`).or(
      semanticsKey(this.page, `away_plan_carer_pet_header_${petId}`),
    );
    await expect(async () => {
      await refreshFlutterAccessibility(this.page);
      await expect(petHeader.first()).toBeVisible();
      await expect(carerLabelLocator.first()).toBeVisible();
      await expect(carerLabelLocator.first()).toContainText(carerLabel);
    }).toPass({ timeout: 30_000 });
  }

  async expectUpcomingAbsenceVisible(petName: string): Promise<void> {
    await expect(this.page.getByText(petName)).toBeVisible({ timeout: 30_000 });
  }

  async openPetAwayPlan(absenceId: string, petId: string): Promise<void> {
    await this.page.goto(flutterGotoUrl(`/pc/away/${absenceId}/pets/${petId}`));
    await waitForFlutterRoutePattern(
      this.page,
      new RegExp(`/pc/away/${absenceId}/pets/${petId}`),
      60_000,
    );
    await expect(async () => {
      await refreshFlutterAccessibility(this.page);
      const loadError = this.page.getByText(
        /Could not load this away plan|Impossible de charger ce plan d'absence/i,
      );
      if (await loadError.isVisible().catch(() => false)) {
        await this.page.getByRole('button', { name: /^Retry$|^Réessayer$/i }).click();
        await refreshFlutterAccessibility(this.page);
      }
      await expect(semanticsKey(this.page, `away_plan_pet_header_${petId}`).first()).toBeVisible();
    }).toPass({ timeout: 60_000 });
  }

  /** Trip summary at `/pc/away/:id`; pass `petId` for per-pet care/carer UI. */
  async openPlan(absenceId: string, petId?: string): Promise<void> {
    if (petId) {
      await this.openPetAwayPlan(absenceId, petId);
      return;
    }
    await this.page.goto(flutterGotoUrl(`/pc/away/${absenceId}`));
    await refreshFlutterAccessibility(this.page);
    await this.expectPlanPageLoaded();
  }

  async expectCarerCoverageHeaderHidden(): Promise<void> {
    await refreshFlutterAccessibility(this.page);
    await expect(
      this.page.getByText(/Carer coverage|Couverture des soignants/i),
    ).toHaveCount(0, { timeout: 15_000 });
  }

  async expectCareCoverageHeaderHidden(): Promise<void> {
    await refreshFlutterAccessibility(this.page);
    await expect(
      this.page.getByText(/Care coverage|Couverture des soins/i),
    ).toHaveCount(0, { timeout: 15_000 });
  }

  async expectCoverageHeadersHidden(): Promise<void> {
    await this.expectCarerCoverageHeaderHidden();
    await this.expectCareCoverageHeaderHidden();
  }

  plannedCareRow(entryId: string, entryName?: string) {
    if (entryName && !entryId) {
      return this.page.getByRole('button', { name: new RegExp(entryName, 'i') }).first();
    }
    const bySemantics = semanticsKey(this.page, `away_plan_planned_care_${entryId}`);
    const reviewQueueRow = entryName
      ? this.page
          .getByRole('group', { name: new RegExp(entryName, 'i') })
          .getByRole('button', { name: /Review dates|Examiner les dates/i })
      : semanticsKey(this.page, `away_plan_review_dates_${entryId}`);
    if (entryName) {
      return reviewQueueRow
        .or(bySemantics)
        .or(this.page.getByRole('button', { name: new RegExp(entryName, 'i') }))
        .first();
    }
    return bySemantics.or(reviewQueueRow).first();
  }

  private async waitForPetCareCoverageReady(): Promise<void> {
    await expect(async () => {
      await refreshFlutterAccessibility(this.page);
      await expect(
        this.page.getByText(/Loading care preview|Chargement de l'aperçu/i),
      ).toHaveCount(0);
    }).toPass({ timeout: 60_000 });
  }

  /** When a care review queue is present, planned care lives under a collapsed tile (D-009). */
  private async expandAllPlannedCareIfCollapsed(): Promise<void> {
    await refreshFlutterAccessibility(this.page);
    const expandTile = semanticsKey(this.page, 'away_plan_planned_care_expand')
      .or(
        this.page
          .locator('[aria-expanded="false"]')
          .filter({ hasText: /All planned care|Tous les soins prévus/i }),
      )
      .or(this.page.getByRole('button', { name: /All planned care|Tous les soins prévus/i }));
    if ((await expandTile.count()) === 0) {
      return;
    }
    const titleButton = this.page
      .getByRole('button', { name: /All planned care|Tous les soins prévus/i })
      .first();
    const clickTarget = (await titleButton.isVisible().catch(() => false))
      ? titleButton
      : expandTile.first();
    await clickTarget.scrollIntoViewIfNeeded();
    if ((await clickTarget.getAttribute('aria-expanded')) === 'true') {
      return;
    }
    await clickTarget.click();
    await refreshFlutterAccessibility(this.page);
    if ((await clickTarget.getAttribute('aria-expanded')) !== 'true') {
      await this.page.evaluate(() => {
        const node = document.querySelector(
          '[flt-semantics-identifier="away_plan_planned_care_expand"]',
        ) as HTMLElement | null;
        node?.click();
      });
      await refreshFlutterAccessibility(this.page);
    }
    if ((await clickTarget.getAttribute('aria-expanded')) !== 'true') {
      const box = await clickTarget.boundingBox();
      if (box) {
        await this.page.mouse.click(box.x + box.width - 20, box.y + box.height / 2);
      }
      await refreshFlutterAccessibility(this.page);
    }
  }

  private async ensurePlannedCareRowAccessible(entryId: string, entryName?: string): Promise<void> {
    await this.waitForPetCareCoverageReady();
    await refreshFlutterAccessibility(this.page);
    const row = this.plannedCareRow(entryId, entryName).first();
    if (await row.isVisible().catch(() => false)) {
      return;
    }
    await this.expandAllPlannedCareIfCollapsed();
    await refreshFlutterAccessibility(this.page);
    if (await row.isVisible().catch(() => false)) {
      return;
    }
    // Review-queue cards expose the care name but not planned-care semantics until expanded.
    if (entryName) {
      const named = this.page.getByText(entryName, { exact: false }).first();
      if (await named.isVisible().catch(() => false)) {
        return;
      }
    }
  }

  async expectPlannedCareItemRow(entryId: string, entryName?: string): Promise<void> {
    await expect(async () => {
      await this.ensurePlannedCareRowAccessible(entryId, entryName);
      await expect(this.plannedCareRow(entryId, entryName)).toBeVisible();
    }).toPass({ timeout: 45_000 });
  }

  async expectPreAbsenceOverdueAction(petId: string): Promise<void> {
    await expect(async () => {
      await refreshFlutterAccessibility(this.page);
      const link = semanticsKey(this.page, `away_plan_pre_absence_overdue_${petId}`).or(
        this.page.getByRole('button', {
          name: /Review overdue care|Voir les soins en retard/i,
        }),
      );
      await expect(link.first()).toBeVisible();
    }).toPass({ timeout: 45_000 });
  }

  async expectPreAbsenceOverdueActionHidden(petId: string): Promise<void> {
    await expect(async () => {
      await refreshFlutterAccessibility(this.page);
      await expect(semanticsKey(this.page, `away_plan_pre_absence_overdue_${petId}`)).toHaveCount(0);
      await expect(
        this.page.getByRole('button', {
          name: /Review overdue care|Voir les soins en retard/i,
        }),
      ).toHaveCount(0);
    }).toPass({ timeout: 45_000 });
  }

  async expectPlannedCareItemRowHidden(entryId: string, entryName?: string): Promise<void> {
    await expect(async () => {
      await refreshFlutterAccessibility(this.page);
      await expect(this.plannedCareRow(entryId, entryName)).toHaveCount(0);
    }).toPass({ timeout: 45_000 });
  }

  async openPlannedCareItem(entryId: string, entryName?: string): Promise<void> {
    await this.waitForPetCareCoverageReady();
    await refreshFlutterAccessibility(this.page);
    const reviewDates = semanticsKey(this.page, `away_plan_review_dates_${entryId}`);
    if (await reviewDates.first().isVisible().catch(() => false)) {
      await reviewDates.first().click();
      await refreshFlutterAccessibility(this.page);
      return;
    }
    await this.ensurePlannedCareRowAccessible(entryId, entryName);
    const row = this.plannedCareRow(entryId, entryName).first();
    await expect(row).toBeVisible({ timeout: 30_000 });
    await row.click();
    await refreshFlutterAccessibility(this.page);
  }

  async expectPlannedCareItemDetail(entryName: string): Promise<void> {
    const back = this.page.getByRole('button', {
      name: /^Back$|^Go back$|^Retour$/i,
    });
    const occurrenceScreen = this.page.locator(
      '[flt-semantics-identifier="occurrence_screen"]',
    );
    const occurrenceIdentity = this.page.locator(
      '[flt-semantics-identifier="occurrence_care_context_card"], [flt-semantics-identifier="occurrence_care_name_link"]',
    );
    const careMenu = this.page.locator('[flt-semantics-identifier="care_item_menu"]');
    const careActions = this.page.getByRole('button', {
      name: /care item actions|actions sur le soin/i,
    });

    await expect(async () => {
      await refreshFlutterAccessibility(this.page);
      const hashPath = new URL(this.page.url()).hash.replace(/^#/, '');
      const onOccurrenceRoute = /\/occurrences\/[^/?#]+/.test(hashPath);
      const onOccurrenceUi =
        onOccurrenceRoute ||
        (await occurrenceScreen.isVisible().catch(() => false)) ||
        (await occurrenceIdentity.isVisible().catch(() => false));

      await expect(back.first()).toBeVisible();

      const entryVisible = this.page
        .getByText(entryName, { exact: false })
        .or(this.page.getByRole('button', { name: new RegExp(entryName, 'i') }))
        .or(occurrenceIdentity);

      if (onOccurrenceUi) {
        // Occurrence screen: care name may live in semantics label only (context tile).
        await expect(entryVisible.first()).toBeVisible();
        return;
      }

      await expect(entryVisible.first()).toBeVisible();
      // Care item detail (D-CIE-017): lifecycle actions live in overflow menu.
      await expect(careMenu.or(careActions).first()).toBeVisible();
    }).toPass({ timeout: 45_000 });
  }

  async openEditScreen(): Promise<void> {
    const absenceId = this.absenceIdFromUrl();
    if (absenceId) {
      await this.page.goto(flutterGotoUrl(`/pc/away/${absenceId}/edit`));
      await refreshFlutterAccessibility(this.page);
      await this.expectEditScreenLoaded();
      return;
    }
    await expect(async () => {
      await refreshFlutterAccessibility(this.page);
      const summaryEdit = semanticsKey(this.page, 'away_plan_summary_edit');
      await summaryEdit.scrollIntoViewIfNeeded();
      await expect(summaryEdit).toBeVisible({ timeout: 10_000 });
      await summaryEdit.click();
      await refreshFlutterAccessibility(this.page);
      await this.expectEditScreenLoaded();
    }).toPass({ timeout: 90_000 });
  }

  private absenceIdFromUrl(): string | null {
    const hash = new URL(this.page.url()).hash.replace(/^#/, '');
    const path = hash || this.page.url();
    const match = path.match(/\/pc\/away\/([^/?#]+)/);
    if (!match || match[1] === 'new') return null;
    return match[1];
  }

  async expectEditScreenLoaded(): Promise<void> {
    await expect(async () => {
      await refreshFlutterAccessibility(this.page);
      const loadError = this.page.getByText(
        /Could not load this away plan|Impossible de charger ce plan d'absence/i,
      );
      if (await loadError.isVisible().catch(() => false)) {
        await this.page.getByRole('button', { name: /^Retry$|^Réessayer$/i }).click();
        await refreshFlutterAccessibility(this.page);
      }
      const loading = this.page.getByText(/Loading|Chargement/i);
      await expect(loading).toHaveCount(0, { timeout: 5_000 });
      const editPage = semanticsKey(this.page, 'away_plan_edit_page');
      const titleField = semanticsKey(this.page, 'away_plan_trip_title').or(
        this.page.getByRole('textbox').first(),
      );
      const noteField = semanticsKey(this.page, 'away_plan_handover_note').or(
        this.page.getByRole('textbox', { name: /^Notes$/i }),
      );
      const deleteBtn = semanticsKey(this.page, 'away_plan_edit_delete').or(
        this.page.getByRole('button', { name: /Delete plan|Supprimer le plan/i }),
      );
      await expect(editPage.or(titleField).or(noteField).first()).toBeVisible();
      await noteField.first().scrollIntoViewIfNeeded();
      await expect(noteField.first()).toBeVisible();
      await deleteBtn.first().scrollIntoViewIfNeeded();
      await expect(deleteBtn.first()).toBeVisible();
    }).toPass({ timeout: 90_000 });
  }

  async fillHandoverNote(note: string): Promise<void> {
    const field = semanticsKey(this.page, 'away_plan_handover_note').or(
      this.page.getByRole('textbox', { name: /^Notes$/i }),
    );
    await expect(field).toBeVisible({ timeout: 30_000 });
    await field.click();
    await field.fill('');
    await field.pressSequentially(note, { delay: 20 });
    await refreshFlutterAccessibility(this.page);
    await this.page.waitForTimeout(300);
  }

  async saveEdit(): Promise<void> {
    const save = this.page
      .locator('[flt-semantics-identifier="away_plan_edit_save"]')
      .or(this.page.getByRole('button', { name: /Save absence|Enregistrer l'absence/i }))
      .last();
    await expect(save).toBeEnabled({ timeout: 60_000 });
    await save.click();
    await refreshFlutterAccessibility(this.page);
    await this.expectPlanPageLoaded();
  }

  async expectHandoverNoteOnPlan(note: string): Promise<void> {
    await expect(async () => {
      await refreshFlutterAccessibility(this.page);
      const summaryNote = semanticsKey(this.page, 'away_plan_summary_handover_note');
      await summaryNote.scrollIntoViewIfNeeded();
      await expect(summaryNote.or(this.page.getByText(note, { exact: false })).first()).toBeVisible();
      await expect(summaryNote.or(this.page.getByText(note, { exact: false })).first()).toContainText(
        note,
      );
    }).toPass({ timeout: 45_000 });
  }

  async deleteAwayPlan(): Promise<void> {
    await expect(async () => {
      await refreshFlutterAccessibility(this.page);
      await this.page
        .getByRole('button', { name: /Delete plan|Supprimer le plan/i })
        .first()
        .click();
      // AppFormDestructiveButton's confirm prompt renders as alertdialog, not
      // dialog (see organization-detail.page.ts for the same pattern).
      const dialog = this.page.getByRole('alertdialog');
      await expect(dialog).toBeVisible({ timeout: 15_000 });
      await expect(
        dialog.getByText(/Delete this away plan|Supprimer ce plan d'absence/i),
      ).toBeVisible();
      await dialog
        .getByRole('button', { name: /^Delete$|^Supprimer$/i })
        .first()
        .click();
      await refreshFlutterAccessibility(this.page);
      // Post-delete navigation may pop without updating hash; assert hub chrome.
      await this.expectHubLoaded();
    }).toPass({ timeout: 90_000 });
  }

  async expectAbsenceNotListed(petName: string): Promise<void> {
    await refreshFlutterAccessibility(this.page);
    await expect(this.page.getByText(petName)).toHaveCount(0, { timeout: 30_000 });
  }

  async openAbsencePlan(absenceId: string): Promise<void> {
    await this.page.goto(flutterGotoUrl(`/pc/away/${absenceId}`));
    await refreshFlutterAccessibility(this.page);
    await this.expectAbsenceScreenLoaded();
  }

  async expectAbsencePetPillCount(count: number): Promise<void> {
    await expect(async () => {
      await refreshFlutterAccessibility(this.page);
      const pills = this.page.locator('[flt-semantics-identifier^="absence_pet_pill_"]');
      await expect(pills).toHaveCount(count);
    }).toPass({ timeout: 30_000 });
  }

  async expectTripEditHidden(): Promise<void> {
    await expect(semanticsKey(this.page, 'away_plan_summary_edit')).toHaveCount(0, {
      timeout: 15_000,
    });
  }

  async expectAddPetHidden(): Promise<void> {
    await expect(
      semanticsKey(this.page, 'absence_add_pet'),
    ).toHaveCount(0, { timeout: 15_000 });
  }

  async expectOtherPeoplesAbsencesHeading(): Promise<void> {
    await expect(
      semanticsKey(this.page, 'planned_absence_hub_other_absences_heading').or(
        this.page.getByText(/Other people.s absences|Absences des autres/i),
      ),
    ).toBeVisible({ timeout: 30_000 });
  }

  async expectTravellerAwayLine(name: string): Promise<void> {
    await expect(
      this.page
        .getByText(new RegExp(`${name}.*(is away|est absent)|Absence de ${name}`, 'i'))
        .first(),
    ).toBeVisible({ timeout: 30_000 });
  }

  async savePetNote(petId: string, note: string): Promise<void> {
    await expect(async () => {
      await refreshFlutterAccessibility(this.page);
      const field = this.page
        .getByRole('textbox', {
          name: /Notes for|Notes about|note for|Notes pour/i,
        })
        .or(semanticsKey(this.page, `away_plan_pet_notes_${petId}`).getByRole('textbox'));
      await expect(field.first()).toBeVisible({ timeout: 10_000 });
      await field.first().scrollIntoViewIfNeeded();
      await field.first().click();
      await field.first().fill(note);
      await semanticsKey(this.page, `away_plan_pet_notes_save_${petId}`)
        .or(this.page.getByRole('button', { name: /^Save$|^Enregistrer$/i }))
        .first()
        .click();
      await refreshFlutterAccessibility(this.page);
    }).toPass({ timeout: 90_000 });
  }

  async clickSeeAbsence(): Promise<void> {
    const absenceId = this.absenceIdFromUrl();
    await refreshFlutterAccessibility(this.page);
    const seeAbsence = semanticsKey(this.page, 'away_plan_see_absence').or(
      this.page.getByRole('button', { name: /See absence|Voir l'absence/i }),
    );
    await expect(seeAbsence.first()).toBeVisible({ timeout: 30_000 });
    await seeAbsence.first().click();
    await refreshFlutterAccessibility(this.page);
    const tripRoute = absenceId
      ? new RegExp(`/pc/away/${escapeRegExp(absenceId)}(?:\\?|$)`)
      : /\/pc\/away\/[^/?#]+(?:\?|$)/;
    await waitForFlutterRoutePattern(this.page, tripRoute, 60_000);
    await expect(async () => {
      await refreshFlutterAccessibility(this.page);
      const path = flutterRoutePath(this.page.url());
      if (/\/pets\//.test(path)) {
        throw new Error(`still on pet away plan route: ${path}`);
      }
    }).toPass({ timeout: 30_000 });
    await this.expectAbsenceScreenLoaded();
  }

  async triggerFullTripHandoverDownload(): Promise<void> {
    await refreshFlutterAccessibility(this.page);
    const download = semanticsKey(this.page, 'away_plan_download_handover').or(
        this.page.getByRole('button', {
          name: /download report|télécharger le rapport|picture_as_pdf/i,
        }),
      );
    await expect(download.first()).toBeVisible({ timeout: 30_000 });
    await download.first().click();
    await expect(
      this.page
        .getByText(/report downloaded|rapport téléchargé|report generated|rapport généré/i)
        .first(),
    ).toBeVisible({ timeout: 90_000 });
    await this.expectNoPdfExportErrorSnackBar();
  }

  async clickAddPetOnAbsence(): Promise<void> {
    await expect(async () => {
      await refreshFlutterAccessibility(this.page);
      const btn = semanticsKey(this.page, 'absence_add_pet')
        .or(
          this.page.getByRole('button', {
            name: /Add a pet|Ajouter un animal/i,
          }),
        );
      await expect(btn.first()).toBeVisible({ timeout: 30_000 });
      await btn.first().scrollIntoViewIfNeeded();
      await btn.first().click({ force: true });
      await refreshFlutterAccessibility(this.page);
    }).toPass({ timeout: 60_000 });
  }

  async pickAddPetCandidate(petId: string): Promise<void> {
    await expect(async () => {
      await refreshFlutterAccessibility(this.page);
      const opt = semanticsKey(this.page, `add_pet_to_absence_${petId}`);
      await expect(opt.first()).toBeVisible({ timeout: 30_000 });
      await opt.first().click({ force: true });
      await refreshFlutterAccessibility(this.page);
    }).toPass({ timeout: 45_000 });
  }

  async removePetFromAbsence(petId: string): Promise<void> {
    await expect(async () => {
      await refreshFlutterAccessibility(this.page);
      const trigger = semanticsKey(this.page, `remove_pet_from_absence_${petId}`);
      await expect(trigger.first()).toBeVisible({ timeout: 30_000 });
      await trigger.first().click({ force: true });
      await refreshFlutterAccessibility(this.page);
      const confirm = semanticsKey(this.page, 'remove_pet_from_absence_confirm');
      await expect(confirm.first()).toBeVisible({ timeout: 15_000 });
      await confirm.first().click({ force: true });
      await refreshFlutterAccessibility(this.page);
    }).toPass({ timeout: 45_000 });
  }

  async expectPetPageAwayRow(absenceId: string): Promise<void> {
    await expect(semanticsKey(this.page, `pet_page_away_row_${absenceId}`)).toBeVisible({
      timeout: 45_000,
    });
  }

  async expectNoPdfExportErrorSnackBar(): Promise<void> {
    await expect(this.page.getByText(/PDF export failed|Échec.*PDF/i)).toHaveCount(0, {
      timeout: 5_000,
    });
  }
}

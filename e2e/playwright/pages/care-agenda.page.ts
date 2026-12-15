import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';

import {
  escapeRegExp,
  flutterRoutePath,
  refreshFlutterAccessibility,
  semanticsByName,
  waitForFlutterRoutePattern,
} from '../support/flutter';
import { CompletionDateSheetPage } from './completion-date.sheet';

/**
 * Shared care agenda rows (dashboard, pet profile, All Actions).
 */
export class CareAgendaPage {
  constructor(private readonly page: Page) {}

  doneButton(entryId: string) {
    return this.page.locator(`[flt-semantics-identifier="pet_care_action_done_${entryId}"]`);
  }

  async expectRowVisible(entryName: string): Promise<void> {
    await expect(
      semanticsByName(this.page, new RegExp(escapeRegExp(entryName), 'i')).first(),
    ).toBeVisible({ timeout: 30_000 });
  }

  /** Tap the row body (opens Care details). */
  async openRow(entryId: string, entryName?: string): Promise<void> {
    await refreshFlutterAccessibility(this.page);
    if (entryName) {
      await this.expectRowVisible(entryName);
    }
    const opensItem = /Opens the care item|Ouvre le soin/i;
    const byId = this.rowById(entryId);
    const byRole =
      entryName != null
        ? this.page
            .getByRole('button', { name: opensItem })
            .filter({ hasText: new RegExp(escapeRegExp(entryName), 'i') })
        : null;

    const tapRow = async (): Promise<void> => {
      const target =
        byRole != null && (await byRole.count()) > 0 ? byRole.first() : byId;
      await expect(target).toBeVisible({ timeout: 30_000 });
      const box = await target.boundingBox();
      if (box == null) {
        await target.click({ position: { x: 12, y: 16 } });
        return;
      }
      // Pointer hit on the leading icon column — avoids the trailing Mark done control.
      await this.page.mouse.click(box.x + 20, box.y + box.height / 2);
    };

    const careItemRoute = entryId
      ? new RegExp(`/pet/[^/]+/events/${entryId}(\\?|$)`)
      : /\/pet\/[^/]+\/events\/[^/]+(\\?|$)/;
    await expect(async () => {
      await tapRow();
      await refreshFlutterAccessibility(this.page);
      let path = flutterRoutePath(this.page.url());
      if (!careItemRoute.test(path) && entryName) {
        const byRowId = this.rowById(entryId);
        if (await byRowId.isVisible().catch(() => false)) {
          await byRowId.click({ position: { x: 12, y: 16 } });
          await refreshFlutterAccessibility(this.page);
          path = flutterRoutePath(this.page.url());
        }
      }
      if (!careItemRoute.test(path) || /\/occurrences\//.test(path)) {
        throw new Error(`Care details route not open (path=${path})`);
      }
    }).toPass({ timeout: 60_000 });
    await waitForFlutterRoutePattern(this.page, careItemRoute, 60_000);
    await refreshFlutterAccessibility(this.page);
  }

  /** Stack row opens the care item view (same as [openRow]). */
  async openStack(entryId: string): Promise<void> {
    await refreshFlutterAccessibility(this.page);
    await this.page
      .locator(`[flt-semantics-identifier="care_agenda_stack_${entryId}"]`)
      .click();
    await refreshFlutterAccessibility(this.page);
  }

  dateHeaderIdentifier(dateKey: string) {
    return this.page
      .locator(`[flt-semantics-identifier="care_agenda_date_${dateKey}"]`)
      .or(this.page.locator(`[flt-semantics-identifier="care_list_date_${dateKey}"]`));
  }

  coordinationBanner(dateKey: string) {
    return this.page.locator(
      `[flt-semantics-identifier="care_coordination_banner_${dateKey}"]`,
    );
  }

  coordinationPetLink(petId: string) {
    return this.page.locator(
      `[flt-semantics-identifier="care_coordination_pet_link_${petId}"]`,
    );
  }

  async expectCoordinationLinks(petIds: string[], dateKey: string): Promise<void> {
    await refreshFlutterAccessibility(this.page);
    await expect(this.coordinationBanner(dateKey)).toBeVisible({
      timeout: 30_000,
    });
    for (const petId of petIds) {
      await expect(this.coordinationPetLink(petId)).toBeVisible();
    }
  }

  async expectSameDayDateHeader(dateKey: string): Promise<void> {
    await refreshFlutterAccessibility(this.page);
    await expect(this.dateHeaderIdentifier(dateKey)).toBeVisible({
      timeout: 30_000,
    });
  }

  async showUpcomingCare(): Promise<void> {
    await refreshFlutterAccessibility(this.page);
    const hide = this.page.getByRole('button', {
      name: /Hide upcoming care|Masquer les soins à venir/i,
    });
    if (await hide.isVisible({ timeout: 2_000 }).catch(() => false)) {
      return;
    }
    const show = this.page.getByRole('button', {
      name: /Show upcoming care|Afficher les soins à venir|Upcoming \(\d+\)|À venir \(\d+\)/i,
    });
    if (await show.isVisible({ timeout: 5_000 }).catch(() => false)) {
      await show.click();
      await refreshFlutterAccessibility(this.page);
      return;
    }
    const toggle = this.upcomingToggle();
    if (await toggle.isVisible({ timeout: 5_000 }).catch(() => false)) {
      await toggle.click();
      await refreshFlutterAccessibility(this.page);
    }
  }

  private rowById(entryId: string) {
    return this.page
      .locator(`[flt-semantics-identifier="care_list_card_${entryId}"]`)
      .or(this.page.locator(`[flt-semantics-identifier="care_list_stack_${entryId}"]`))
      .or(this.page.locator(`[flt-semantics-identifier="care_agenda_row_${entryId}"]`))
      .or(this.page.locator(`[flt-semantics-identifier="care_agenda_stack_${entryId}"]`));
  }

  private upcomingToggle() {
    return this.page
      .locator('[flt-semantics-identifier="care_list_upcoming"]')
      .or(this.page.locator('[flt-semantics-identifier="care_agenda_upcoming"]'))
      .or(this.page.locator('[key="care_list_upcoming"]'))
      .or(this.page.locator('[key="care_agenda_upcoming"]'));
  }

  async markDone(
    entryId: string,
    options?: { postRefresh?: boolean; chooseTodayOnOverdueSheet?: boolean },
  ): Promise<void> {
    const postRefresh = options?.postRefresh ?? true;
    const chooseTodayOnOverdueSheet = options?.chooseTodayOnOverdueSheet ?? false;
    await refreshFlutterAccessibility(this.page);
    await this.doneButton(entryId).click();
    if (chooseTodayOnOverdueSheet) {
      await this.dismissCompletionDateSheetIfPresent();
    }
    if (postRefresh) {
      await refreshFlutterAccessibility(this.page);
    }
  }

  private async dismissCompletionDateSheetIfPresent(): Promise<void> {
    const sheetTitle = this.page.getByText(/When was this done\?|Quand cela a été fait/i);
    if (await sheetTitle.isVisible({ timeout: 2_000 }).catch(() => false)) {
      await new CompletionDateSheetPage(this.page).chooseToday();
    }
  }

  async expectDoneSnackbar(entryName: string): Promise<void> {
    const snackbar = this.page.locator('[flt-semantics-identifier="care_done_snackbar"]');
    const localizedDone = this.page.getByText(
      new RegExp(`${escapeRegExp(entryName)}.*(?:done|fait|effectué)`, 'i'),
    );
    const undo = this.page.getByRole('button', { name: /^Undo$|^Annuler$/i });
    await expect(async () => {
      await refreshFlutterAccessibility(this.page);
      if (await snackbar.isVisible().catch(() => false)) {
        await expect(snackbar.getByText(new RegExp(escapeRegExp(entryName), 'i'))).toBeVisible();
        return;
      }
      const doneLabels = localizedDone;
      const visibleDone = await doneLabels.evaluateAll((nodes) =>
        nodes.filter((node) => {
          const el = node as HTMLElement;
          return el.offsetParent !== null || el.getClientRects().length > 0;
        }).length,
      );
      if (visibleDone > 0 && (await undo.first().isVisible().catch(() => false))) {
        return;
      }
      const careRow = this.page.getByRole('group', {
        name: new RegExp(escapeRegExp(entryName), 'i'),
      });
      const rowText = (await careRow.first().innerText().catch(() => '')) ?? '';
      if (/Done\s*·/i.test(rowText)) {
        return;
      }
      await expect(localizedDone.last()).toBeVisible();
    }).toPass({ timeout: 30_000 });
  }

  async undoLastDone(): Promise<void> {
    await expect(async () => {
      await refreshFlutterAccessibility(this.page);
      const scopedUndo = this.page
        .locator('[flt-semantics-identifier="care_done_snackbar"]')
        .getByRole('button', { name: /^Undo$|^Annuler$/i });
      if (await scopedUndo.first().isVisible().catch(() => false)) {
        await scopedUndo.first().click({ force: true });
        return;
      }
      const keyedUndo = this.page
        .locator('[flt-semantics-identifier="care_done_undo"]')
        .or(this.page.locator('[key="care_done_undo"]'));
      if (await keyedUndo.first().isVisible().catch(() => false)) {
        await keyedUndo.first().click({ force: true });
        return;
      }
      const looseUndo = this.page.getByRole('button', { name: /^Undo$|^Annuler$/i });
      await expect(looseUndo.first()).toBeVisible();
      await looseUndo.first().click({ force: true });
    }).toPass({ timeout: 45_000 });
    await refreshFlutterAccessibility(this.page);
  }
}

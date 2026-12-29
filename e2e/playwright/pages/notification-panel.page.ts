import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';
import {
  enableFlutterAccessibility,
  expectAppBarTitle,
  reachAuthenticatedHome,
  refreshFlutterAccessibility,
} from '../support/flutter';
import { NotificationsPage } from './notifications.page';

/**
 * Bell slide-over panel header destinations (IN-01, IN-02).
 * Maps to: flutter_app/test/bdd/features/trust_surfaces.feature
 */
export class NotificationPanelPage {
  private readonly notifications: NotificationsPage;

  constructor(private readonly page: Page) {
    this.notifications = new NotificationsPage(page);
  }

  async openFromBell(): Promise<void> {
    await enableFlutterAccessibility(this.page);
    await this.notifications.openPanelViaBell();
    await expect(this.panelHeaderControls()).toBeVisible({ timeout: 20_000 });
  }

  /** Close control + overflow menu in the slide-over header (stable bundle). */
  private panelHeaderControls() {
    return this.page
      .locator('[flt-semantics-identifier="notification_panel_close"]')
      .or(this.page.locator('[flt-semantics-identifier="notification_inbox_overflow_menu"]'))
      .or(
        this.page.getByRole('button', {
          name: /Close notifications|Fermer les notifications/i,
        }),
      )
      .or(
        this.page.getByRole('button', {
          name: /Notification options|Options de notifications/i,
        }),
      )
      .first();
  }

  private overflowMenuButton() {
    return this.page
      .locator('[flt-semantics-identifier="notification_inbox_overflow_menu"]')
      .or(
        this.page.getByRole('button', {
          name: /Notification options|Options de notifications/i,
        }),
      )
      .first();
  }

  private async openOverflowMenu(): Promise<void> {
    const menu = this.overflowMenuButton();
    await expect(async () => {
      if (!(await menu.isVisible().catch(() => false))) {
        await this.notifications.openPanelViaBell();
      }
      await menu.scrollIntoViewIfNeeded();
      await menu.click({ timeout: 5_000 });
      await this.page.waitForTimeout(400);
      await refreshFlutterAccessibility(this.page);
    }).toPass({ timeout: 45_000 });
  }

  /** Wide shell: the drawer is the inbox (Activity + Suggestions). */
  async expectDrawerInboxLoaded(): Promise<void> {
    await expect(
      this.page.getByRole('button', { name: /Activity|Activité/i }).first(),
    ).toBeVisible({ timeout: 20_000 });
    await expect(
      this.page.getByRole('button', { name: /Suggestions/i }).first(),
    ).toBeVisible({ timeout: 20_000 });
  }

  async openSettingsFromPanel(): Promise<void> {
    await this.openOverflowMenu();
    const settings = this.page
      .getByRole('menuitem', {
        name: /Notification settings|Paramètres de notification/i,
      })
      .or(
        this.page.getByRole('button', {
          name: /Notification settings|Paramètres de notification/i,
        }),
      )
      .first();
    await settings.click({ timeout: 10_000 });
    await this.page.waitForTimeout(800);
    await refreshFlutterAccessibility(this.page);
    await expectAppBarTitle(
      this.page,
      /Notification Settings|Paramètres de notification/i,
    );
  }

  async expectFullInboxScreen(): Promise<void> {
    await expectAppBarTitle(this.page, /Notifications/i);
    await expect(
      this.page.getByRole('button', { name: /Activity|Activité/i }).first(),
    ).toBeVisible({ timeout: 20_000 });
    await expect(
      this.page.getByRole('button', { name: /Suggestions/i }).first(),
    ).toBeVisible({ timeout: 20_000 });
  }

  async expectNotificationSettingsScreen(): Promise<void> {
    await expectAppBarTitle(
      this.page,
      /Notification Settings|Paramètres de notification/i,
    );
  }

  async expectConsentBannerVisible(): Promise<void> {
    await expect(async () => {
      await refreshFlutterAccessibility(this.page);
      for (let i = 0; i < 4; i += 1) {
        await this.page.mouse.wheel(0, 500);
        await this.page.waitForTimeout(150);
      }
      const reject = this.page.getByRole('button', {
        name: /Reject Optional|Refuser l'optionnel/i,
      });
      await reject.first().scrollIntoViewIfNeeded();
      await expect(reject.first()).toBeVisible({ timeout: 5_000 });
    }).toPass({ timeout: 45_000 });
  }

  async tapRejectOptionalConsent(): Promise<void> {
    const reject = this.page
      .getByRole('button', { name: /Reject Optional|Refuser l'optionnel/i })
      .first();
    await reject.scrollIntoViewIfNeeded();
    await reject.click();
    await this.page.waitForTimeout(800);
    await refreshFlutterAccessibility(this.page);
  }

  async expectConsentBannerHidden(): Promise<void> {
    await expect(
      this.page.getByText(/Your Privacy Matters|Votre vie privée compte/i),
    ).toHaveCount(0, { timeout: 20_000 });
  }

  /** Login helper that does not auto-accept the consent banner (landing submit does). */
  async signInWithoutConsentDismiss(email: string, password: string): Promise<void> {
    await enableFlutterAccessibility(this.page);
    const emailField = this.page.getByRole('textbox', { name: 'Email' });
    await emailField.waitFor({ state: 'visible', timeout: 30_000 });
    await emailField.click();
    await emailField.fill('');
    await emailField.pressSequentially(email, { delay: 25 });

    const passwordField = this.page.getByRole('textbox', { name: 'Password' });
    await passwordField.click();
    await passwordField.fill('');
    await passwordField.pressSequentially(password, { delay: 25 });

    await this.page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await reachAuthenticatedHome(this.page);
  }
}
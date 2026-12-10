/**
 * @bdd authentication.feature
 * Scenario: Logging in with valid credentials
 * Scenario: Logging in with incorrect password
 * Scenario: Logging in with a non-existent email
 * Scenario: Logging in without an email
 * Scenario: Logging in without a password
 * Scenario: Toggling password visibility on the login screen
 * Scenario: Navigating from login to signup
 * Scenario: Navigating from signup to login
 */
import type { Page } from '@playwright/test';
import { test, expect, loginAs } from '../fixtures/auth.fixture';
import type { LandingPage } from '../pages/landing.page';
import { checkA11y } from '../support/axe';
import { expectHomeShellHidden } from '../support/flutter';

test.describe('Authentication', () => {
  test('@smoke-a11y @smoke-uat landing path cards pass axe accessibility scan', async ({
    page,
    landingPage,
  }) => {
    await landingPage.goto();
    await checkA11y(page, 'landing path cards');
  });

  test('@smoke-ci @smoke-uat user can log in with valid credentials and reach the pet list', async ({
    page,
    testUser,
  }) => {
    await loginAs(page, testUser);
  });

  test('@smoke-a11y @smoke-uat post-login pet list passes axe accessibility scan', async ({
    page,
    testUser,
  }) => {
    await loginAs(page, testUser);
    await checkA11y(page, 'post-login pet list');
  });

  test('login fails with incorrect password', async ({ page, testUser, landingPage }) => {
    await landingPage.goto();
    await landingPage.login(testUser.email, 'WrongPassword99');
    await page.waitForTimeout(1500);
    await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
    await expectHomeShellHidden(page);
  });

  test('login fails with a non-existent email', async ({ page, landingPage }) => {
    await landingPage.goto();
    await landingPage.login('nobody@example.com', 'secret123');
    await landingPage.expectLoginValidation(/Invalid email or password/i);
    await expectHomeShellHidden(page);
  });

  test('login requires an email address', async ({ page, landingPage }) => {
    await landingPage.goto();
    await landingPage.submitLoginForm();
    await landingPage.expectLoginValidation('Email is required');
    await expectHomeShellHidden(page);
  });

  test('login requires a password', async ({ page, landingPage }) => {
    await landingPage.goto();
    await landingPage.fillLoginEmail('alice@example.com');
    await landingPage.submitLoginForm();
    await landingPage.expectLoginValidation('Password is required');
    await expectHomeShellHidden(page);
  });

  test('login password visibility toggle reveals and obscures text', async ({
    page,
    landingPage,
  }) => {
    await landingPage.goto();
    await landingPage.fillLoginPassword('secret123');
    await landingPage.expectLoginPasswordFieldType('password');
    await landingPage.toggleLoginPasswordVisibility();
    await landingPage.expectLoginPasswordFieldType('text');
    await landingPage.toggleLoginPasswordVisibility();
    await landingPage.expectLoginPasswordFieldType('password');
  });

  test('user can navigate from login to signup tab', async ({ page, landingPage }) => {
    await landingPage.goto();
    await landingPage.openCreateAccountTab();
    await landingPage.expectCreateAccountHeading();
  });

  test('user can navigate from signup to login tab', async ({ page, landingPage }) => {
    await landingPage.goto();
    await landingPage.openCreateAccountTab();
    await landingPage.openSignInTab();
    await landingPage.expectSignInHeading();
  });

  async function expectNativeLoginTextScaling(
    page: Page,
    landingPage: LandingPage,
    submit: string,
    required: string,
  ): Promise<void> {
    await landingPage.goto();
    const form = page.locator('#anl-form');
    const submitBtn = page.locator('#anl-submit');
    await expect(submitBtn).toHaveText(submit);

    const metrics = () =>
      page.evaluate(() => {
        const px = (sel: string) =>
          parseFloat(getComputedStyle(document.querySelector(sel)!).fontSize);
        const form = document.querySelector('#anl-form')!.getBoundingClientRect();
        const slot = document.querySelector('#agatha-native-login')!.closest('flt-platform-view, [id^="flt-pv"]') ??
          document.querySelector('#agatha-native-login')!.parentElement!;
        const slotRect = slot.getBoundingClientRect();
        const toggle = document.querySelector('#anl-password-toggle')!.getBoundingClientRect();
        const input = document.querySelector('#anl-password')!.getBoundingClientRect();
        return {
          label: px('#anl-email-label'),
          input: px('#anl-email'),
          link: px('#anl-forgot'),
          submit: px('#anl-submit'),
          error: document.querySelector('#anl-error')
            ? px('#anl-error')
            : 0,
          formTop: form.top,
          formBottom: form.bottom,
          slotTop: slotRect.top,
          slotBottom: slotRect.bottom,
          toggleMid: toggle.top + toggle.height / 2,
          inputMid: input.top + input.height / 2,
          scrollW: document.documentElement.scrollWidth,
          clientW: document.documentElement.clientWidth,
        };
      });
    const expectContained = async (label: string) => {
      // Allow the ResizeObserver -> Flutter relayout round trip to settle.
      await expect
        .poll(async () => {
          const m = await metrics();
          return m.formBottom <= m.slotBottom + 1 && m.formTop >= m.slotTop - 1;
        }, { message: `${label}: slot contains form`, timeout: 10_000 })
        .toBe(true);
      const m = await metrics();
      expect(Math.abs(m.toggleMid - m.inputMid), `${label}: toggle aligned`).toBeLessThan(2);
      expect(m.scrollW, `${label}: no horizontal scroll`).toBeLessThanOrEqual(m.clientW);
    };

    const base = await metrics();
    await expectContained('100%');

    await page.evaluate(() => {
      document.documentElement.style.fontSize = '32px'; // 200% of 16px
    });
    const scaled = await metrics();
    for (const key of ['label', 'input', 'link', 'submit'] as const) {
      expect(scaled[key], `${key} grows`).toBeGreaterThanOrEqual(base[key] * 1.9);
    }
    await expectContained('200%');

    // Empty submission shows the localized validation error; slot still contains the form.
    await landingPage.submitLoginForm();
    await landingPage.expectLoginValidation(required);
    const withError = await metrics();
    expect(withError.error).toBeGreaterThanOrEqual(base.error * 1.9);
    await expectContained('200% with validation error');
    // Clearing the error (no auth request) shrinks the form; the slot must follow.
    await page.evaluate(() => {
      (window as unknown as { agathaNativeLogin: { setError(m: string): void } }).agathaNativeLogin.setError('');
    });
    await expect(page.locator('#anl-error')).toBeHidden();
    await expectContained('200% after validation error cleared');
    await submitBtn.scrollIntoViewIfNeeded();
    await expect(submitBtn).toBeVisible();
    const box = await submitBtn.boundingBox();
    expect(box && box.width).toBeGreaterThan(0);
    await expect(form).toBeVisible();
  }

  test.describe('web sign-in text scaling in English', () => {
    test.use({ locale: 'en-US', viewport: { width: 390, height: 844 } });

    test('native form grows with root font size and stays inside the Flutter slot in English', async ({
      page,
      landingPage,
    }) => {
      await expectNativeLoginTextScaling(page, landingPage, 'Sign in', 'Email is required');
    });
  });

  test.describe('web sign-in text scaling in French', () => {
    test.use({ locale: 'fr-FR', viewport: { width: 390, height: 844 } });

    test('native form grows with root font size and stays inside the Flutter slot in French', async ({
      page,
      landingPage,
    }) => {
      await expectNativeLoginTextScaling(page, landingPage, 'Se connecter', "L'e-mail est requis");
    });
  });
});

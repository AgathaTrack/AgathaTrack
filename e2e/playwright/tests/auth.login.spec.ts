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
import { test, expect, loginAs } from '../fixtures/auth.fixture';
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

  test('web sign-in form grows with 200% text size in English and French', async ({
    page,
    landingPage,
  }) => {
    // Text scaling is applied to the root font size (rem-based form typography); no account or auth request is made.
    const measureForm = () =>
      page.evaluate(() => {
        const root = document.getElementById('agatha-native-login');
        const slot = root?.parentElement;
        const submit = document.getElementById('anl-submit');
        const label = document.querySelector('label[for="anl-email"]');
        if (!root || !slot || !submit || !label) return null;
        const slotBox = slot.getBoundingClientRect();
        const submitBox = submit.getBoundingClientRect();
        return {
          formHeight: root.getBoundingClientRect().height,
          slotHeight: slotBox.height,
          slotContainsForm: slot.contains(document.getElementById('anl-form')),
          submitInsideSlot:
            submitBox.top >= slotBox.top - 0.5 && submitBox.bottom <= slotBox.bottom + 0.5,
          horizontalOverflow: root.scrollWidth > root.clientWidth,
          labelFontSize: getComputedStyle(label).fontSize,
        };
      });

    const expectSlotFollowsForm = async () => {
      await expect
        .poll(async () => {
          const m = await measureForm();
          return m ? Math.abs(m.slotHeight - m.formHeight) < 1 : false;
        })
        .toBe(true);
    };

    const runAt = async (
      locale: 'en' | 'fr',
      requiredMessage: string,
    ) => {
      await expect(page.locator('#anl-form')).toBeVisible();
      await expectSlotFollowsForm();
      const base = await measureForm();
      expect(base?.slotContainsForm).toBe(true);

      await page.evaluate(() => {
        document.documentElement.style.fontSize = '32px'; // 200% of the 16px default
      });
      await expect
        .poll(async () => (await measureForm())?.labelFontSize)
        .toBe('24px');
      await expectSlotFollowsForm();
      const scaled = await measureForm();
      expect(scaled?.formHeight ?? 0).toBeGreaterThan(base?.formHeight ?? 0);
      expect(scaled?.slotContainsForm).toBe(true);
      expect(scaled?.horizontalOverflow).toBe(false);

      await landingPage.submitLoginForm();
      await landingPage.expectLoginValidation(requiredMessage);
      await expectSlotFollowsForm();
      const withError = await measureForm();
      expect(withError?.slotContainsForm).toBe(true);
      expect(withError?.submitInsideSlot).toBe(true);

      const submit = page.locator('#anl-submit');
      await submit.scrollIntoViewIfNeeded();
      await expect(submit).toBeVisible();
      await expect(submit).toBeEnabled();
      expect(locale).toBeTruthy();

      await page.evaluate(() => {
        document.documentElement.style.fontSize = '';
      });
    };

    await landingPage.goto();
    await runAt('en', 'Email is required');

    // Stored locale is read at app start, so switch to French and reload.
    await page.evaluate(() => localStorage.setItem('flutter.app_locale', 'fr'));
    await page.reload();
    await landingPage.goto();
    await runAt('fr', "L'e-mail est requis");
  });
});

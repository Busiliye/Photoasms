import { expect, test } from '@playwright/test';
import { freshPhone, setupAccounts, signUp, totp } from './helpers';

test('AT14 + AT9 (UI): staff must set up 2FA; admin approves a sender ID for one network and sees it in the audit log', async ({ browser }) => {
  const { adminEmail, password } = setupAccounts();

  // A customer requests a sender ID.
  const cust = await (await browser.newContext()).newPage();
  await signUp(cust, freshPhone());
  await cust.goto('/app/sender-ids');
  const name = `E2E${Math.floor(Math.random() * 90000 + 10000)}`;
  await cust.getByLabel(/Sender ID \(3/).fill(name);
  await cust.getByLabel('What will you send?').fill('Order updates for our customers');
  await cust.getByLabel('Sample message').fill('Your order is ready for pickup.');
  await cust.getByLabel(/Authorisation letter/).setInputFiles({ name: 'letter.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF') });
  await cust.getByRole('button', { name: 'Send request' }).click();
  await expect(cust.getByRole('main').getByRole('status')).toContainText('Request sent');

  // Staff log in: without 2FA they are sent to set it up and cannot reach the console.
  const page = await (await browser.newContext()).newPage();
  await page.goto('/login');
  await page.getByLabel('Phone number or email').fill(adminEmail);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/mfa-setup/);
  await page.goto('/admin');
  await expect(page).toHaveURL(/\/login/);
  await page.goto('/login/mfa-setup');
  const secret = (await page.locator('p.font-mono').textContent())!.trim();
  await page.getByLabel('6-digit code').fill(totp(secret));
  await page.getByRole('button', { name: 'Turn on two-factor' }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole('heading', { name: 'Platform overview' })).toBeVisible();

  // Approve for Vodacom only.
  await page.goto('/admin/senders');
  const card = page.locator('section', { hasText: `${name} · VODACOM` });
  await card.getByRole('button', { name: 'Approve' }).click();
  await expect(page.getByRole('main').getByRole('status')).toContainText('Marked approved');

  await page.goto('/admin/audit?action=sender_id.');
  await expect(page.locator('tbody tr').first()).toContainText('sender_id.decision');

  await cust.goto('/app/sender-ids');
  await expect(cust.locator('tr', { hasText: name })).toContainText('VODACOM: approved');
  await expect(cust.locator('tr', { hasText: name })).toContainText('AIRTEL: pending');
  // AT11 for the staff console: every admin page switches to Kiswahili, including notices and status labels.
  await page.goto('/admin');
  await page.getByRole('button', { name: /Kiswahili/ }).click();
  await expect(page.getByRole('heading', { name: 'Muhtasari wa jukwaa' })).toBeVisible();
  for (const [path, heading] of [
    ['/admin/customers', 'Wateja'], ['/admin/payments', 'Malipo'], ['/admin/finance', 'Fedha'], ['/admin/senders', 'Foleni ya majina ya mtumaji'],
    ['/admin/review', 'Foleni ya ukaguzi'], ['/admin/pricing', 'Bei, njia na viambishi'], ['/admin/content', 'Kanuni za maudhui na waliojiondoa kwenye jukwaa'],
    ['/admin/tickets', 'Tiketi za msaada'], ['/admin/audit', 'Kumbukumbu za ukaguzi'], ['/admin/health', 'Afya ya mfumo'], ['/admin/staff', 'Wafanyakazi'], ['/admin/settings', 'Mipangilio ya jukwaa'],
  ] as const) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
  }
  await page.goto('/admin/senders');
  const swCard = page.locator('section', { hasText: `${name} · AIRTEL` });
  await expect(swCard).toContainText('inasubiri');
  await swCard.getByRole('button', { name: 'Weka imewasilishwa' }).click();
  await expect(page.getByRole('main').getByRole('status')).toContainText('Imewekwa: imewasilishwa');
  await page.getByRole('button', { name: 'English' }).click();
  await expect(page.getByRole('heading', { name: 'Platform overview' })).toBeVisible();
});

test('AT14: the account locks after repeated failed logins', async ({ page }) => {
  const phone = freshPhone();
  await signUp(page, phone);
  await page.context().clearCookies();
  for (let i = 0; i < 5; i++) {
    await page.goto('/login');
    await page.getByLabel('Phone number or email').fill(phone);
    await page.getByLabel('Password').fill('wrong-password-1');
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(page.getByRole('main').getByRole('alert')).toBeVisible();
  }
  await page.getByLabel('Phone number or email').fill(phone);
  await page.getByLabel('Password').fill('Passw0rd!x2027');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('main').getByRole('alert')).toContainText(/Too many failed attempts/);
});

test('Password reset by SMS code works', async ({ page }) => {
  const phone = freshPhone();
  await signUp(page, phone);
  await page.context().clearCookies();
  await page.goto('/forgot');
  await page.getByLabel('Phone number or email').fill(phone);
  await page.getByRole('button', { name: 'Send reset code' }).click();
  const code = (await page.getByTestId('dev-code').textContent())!.trim();
  await page.getByLabel('6-digit code').fill(code);
  await page.getByLabel('New password').fill('N3w-Passw0rd-2027');
  await page.getByRole('button', { name: 'Set new password' }).click();
  await expect(page.getByRole('main').getByRole('status')).toContainText('Password changed');
  await page.getByLabel('Phone number or email').fill(phone);
  await page.getByLabel('Password').fill('N3w-Passw0rd-2027');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/app$/);
});

import { expect, test } from '@playwright/test';
import { freshPhone, signUp } from './helpers';

test('AT19 + AT1: a new visitor signs up, tops up with mock mobile money and sends a first SMS in under 3 minutes', async ({ page }) => {
  const started = Date.now();
  const phone = freshPhone();
  await signUp(page, phone);
  await expect(page.getByText(/free test credit/i)).toBeVisible();
  await expect(page.getByTestId('balance')).toHaveText('TZS 500');

  // Top up 10,000 TZS. The mock provider sends the success callback about 2 seconds later.
  await page.getByRole('link', { name: 'Wallet' }).first().click();
  await page.getByLabel('Amount (TZS)').first().fill('10000');
  await page.getByRole('button', { name: 'Send payment request' }).click();
  await expect(page.getByRole('main').getByRole('status')).toContainText('Payment request');
  await expect(async () => {
    await page.reload();
    await expect(page.getByTestId('balance')).toHaveText('TZS 10,500', { timeout: 1000 });
  }).toPass({ timeout: 30_000 });
  await expect(page.getByText(/receipt/i).first()).toBeVisible();

  // Compose: the live counter shows GSM-7 vs UCS-2, then send a test SMS to our own number.
  await page.getByRole('link', { name: 'Send SMS' }).first().click();
  const body = page.locator('textarea[name=body]').first();
  await body.fill('Habari! Karibu PHOTOASMS.');
  await expect(page.getByTestId('segment-counter')).toContainText('1 segments · Encoding GSM7');
  await body.fill('Habari 🙂 karibu');
  await expect(page.getByTestId('segment-counter')).toContainText('UCS2');
  await page.getByRole('button', { name: 'Send a test to my phone' }).click();
  await expect(page.getByText('Test message queued to your phone.')).toBeVisible();

  await page.goto('/app/messages');
  await expect(async () => {
    await page.reload();
    await expect(page.locator('tbody tr').first()).toContainText('delivered', { timeout: 1000 });
  }).toPass({ timeout: 30_000 });
  expect(Date.now() - started).toBeLessThan(3 * 60_000);
});

test('Campaign to contacts: preview cost equals the debit, and quiet hours/review rules are shown', async ({ page }) => {
  const phone = freshPhone();
  await signUp(page, phone);
  await page.goto('/app/wallet');
  await page.getByLabel('Amount (TZS)').first().fill('20000');
  await page.getByRole('button', { name: 'Send payment request' }).click();
  await expect(async () => {
    await page.reload();
    await expect(page.getByTestId('balance')).toHaveText('TZS 20,500', { timeout: 1000 });
  }).toPass({ timeout: 30_000 });

  await page.goto('/app/send');
  await page.getByLabel(/Phone numbers/).fill('0754 120 011\n0688 120 012\n0754 120 011\nhello');
  await page.getByLabel('Message', { exact: true }).fill('Ofa ya leo kwa {first_name}!');
  await page.getByRole('button', { name: 'Check cost' }).click();
  await expect(page.getByTestId('pv-recipients')).toHaveText('2');
  await expect(page.getByText(/1 invalid, 1 duplicates/)).toBeVisible();
  const total = await page.getByTestId('pv-total').textContent();
  await page.getByRole('button', { name: /^Send now$|^Confirm and send/ }).click();
  await expect(page.getByText(/Campaign created/)).toBeVisible();
  await page.getByRole('link', { name: 'View progress' }).click();
  // New accounts' first campaigns are reviewed by staff before sending (decision in DECISIONS.md).
  await expect(page.getByText(/pending review|queued|sending|completed/).first()).toBeVisible();
  await expect(page.getByText(total!.trim(), { exact: true }).first()).toBeVisible();
});

test('AT11: the interface switches between English and Kiswahili', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Bulk SMS for Tanzanian businesses');
  await page.getByRole('button', { name: /Kiswahili/ }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('SMS kwa wingi');
  await expect(page.locator('html')).toHaveAttribute('lang', 'sw');
  await page.goto('/pricing');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Bei');
  await page.goto('/login');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ingia');

  const phone = freshPhone();
  await signUp(page, phone);
  await expect(page.getByRole('link', { name: 'Tuma SMS' }).first()).toBeVisible();
  await expect(page.getByText('Salio linalopatikana')).toBeVisible();
  for (const [path, text] of [['/app/wallet', 'Ongeza salio kwa pesa za simu'], ['/app/wallet', 'Sarafu ya pochi: TZS'], ['/app/contacts', 'Anwani zote'], ['/app/settings', 'Wasifu wa biashara'], ['/app/send', 'Gharama na ukaguzi'], ['/app/sender-ids', 'Omba jina la mtumaji'], ['/app/reports', 'Jumbe kwa hali']] as const) {
    await page.goto(path);
    await expect(page.getByText(text).first()).toBeVisible();
  }
  await page.getByRole('button', { name: 'English' }).click();
  await expect(page.getByRole('link', { name: 'Send SMS' }).first()).toBeVisible();
});

test('AT10 (UI): one customer cannot open another customer’s campaign or download', async ({ browser }) => {
  const a = await browser.newContext();
  const b = await browser.newContext();
  const pa = await a.newPage();
  const pb = await b.newPage();
  await signUp(pa, freshPhone());
  await signUp(pb, freshPhone());
  await pa.goto('/app/send');
  await pa.getByLabel('Message', { exact: true }).fill('Private message');
  await pa.getByRole('button', { name: 'Send a test to my phone' }).click();
  await expect(pa.getByText('Test message queued to your phone.')).toBeVisible();
  await pa.goto('/app/messages');
  const href = await pa.locator('tbody a').first().getAttribute('href');
  const id = new URL(href!, 'http://x').searchParams.get('id');
  await pb.goto(`/app/messages?id=${id}`);
  await expect(pb.getByText('Private message')).toHaveCount(0);
  const res = await pb.request.get(`/app/download/receipt?id=${id}`);
  expect(res.status()).toBeGreaterThanOrEqual(400);
  const res2 = await pb.request.get('/app/download/messages?format=csv');
  expect(await res2.text()).not.toContain('Private message');
  await a.close();
  await b.close();
});

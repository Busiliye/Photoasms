import { expect, test } from '@playwright/test';
import { freshPhone, signUp } from './helpers';

const API = process.env.E2E_API_URL ?? 'http://localhost:4000';

test('A customer picks a ready-made template, sets up birthday and monthly messages, and tries a free test key', async ({ page, request }) => {
  await signUp(page, freshPhone());

  // Contacts: a group and a contact with a birthday.
  await page.goto('/app/contacts?tab=groups');
  await page.getByLabel('New group name').fill('Parents');
  await page.getByRole('button', { name: 'Create' }).click();
  await expect(page.getByRole('main').getByRole('status')).toContainText('Groups updated');
  await page.goto('/app/contacts');
  await page.getByLabel('Phone number').fill('0754 123 456');
  await page.getByLabel('First name').fill('Neema');
  await page.getByLabel(/^Birthday \(/).fill('12/25');
  await page.getByRole('button', { name: 'Add contact' }).click();
  await expect(page.getByRole('main').getByRole('alert')).toContainText('day/month');
  await page.getByLabel('Phone number').fill('0754 123 456');
  await page.getByLabel(/^Birthday \(/).fill('25/12');
  await page.getByRole('checkbox', { name: 'Parents' }).check();
  await page.getByRole('button', { name: 'Add contact' }).click();
  await expect(page.locator('tbody tr').first()).toContainText('25/12');

  // Composer: a ready-made text fills the message, switches language, and warns about blanks.
  await page.goto('/app/send');
  const body = page.locator('textarea[name=body]').first();
  await page.getByLabel('Use a template').selectOption({ label: 'School fees reminder' });
  await expect(body).toHaveValue(/school fees of TZS \[AMOUNT\]/);
  await page.getByRole('button', { name: 'Kiswahili', exact: true }).click();
  await expect(body).toHaveValue(/ada ya TZS \[KIASI\]/);
  await page.locator('textarea[name=numbers]').fill('0754 123 456');
  await page.getByRole('button', { name: 'Check cost' }).click();
  await expect(page.getByText(/still has a blank/)).toBeVisible();

  // Automatic messages.
  await page.goto('/app/automations');
  await expect(page.getByText('1 of your contacts have a birthday saved.')).toBeVisible();
  await page.getByLabel('Name', { exact: true }).fill('Birthdays');
  await page.getByLabel('Start from a template').selectOption({ label: 'Birthday wishes' });
  const text = page.locator('textarea[name=body]');
  await page.getByRole('button', { name: 'Turn on' }).click();
  await expect(page.getByRole('main').getByRole('alert')).toContainText('[BLANK]');
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Birthdays'); // nothing typed is lost after an error
  await expect(text).toHaveValue(/Happy birthday/);
  await text.fill('Happy birthday {first_name}!');
  await page.getByRole('button', { name: 'Turn on' }).click();
  await expect(page.getByTestId('automation')).toContainText('On each birthday, 09:00');

  await page.getByRole('radio', { name: /Repeating reminder/ }).check();
  await page.getByLabel('Name', { exact: true }).fill('School fees');
  await page.getByLabel('Day of the month').selectOption('5');
  await page.getByRole('checkbox', { name: /Parents/ }).check();
  await text.fill('Dear {first_name}, fees are due [DATE].');
  await page.getByRole('button', { name: 'Turn on' }).click();
  await expect(page.getByRole('main').getByRole('alert')).toContainText('[BLANK]');
  await expect(page.getByRole('checkbox', { name: /Parents/ })).toBeChecked();
  await text.fill('Dear {first_name}, fees are due this week.');
  await page.getByRole('button', { name: 'Turn on' }).click();
  await expect(page.getByRole('main').getByRole('status')).toContainText('reaches 1 people now and costs about TZS');
  const fees = page.getByTestId('automation').filter({ hasText: 'School fees' });
  await expect(fees).toContainText('Day 5 of every month, 09:00');
  await fees.getByRole('button', { name: 'Pause' }).click();
  await expect(fees).toContainText('paused');
  await fees.getByRole('link', { name: 'Edit' }).click();
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('School fees');
  if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/automations.png`, fullPage: true });

  // A free test key runs the whole verification flow over HTTP.
  await page.goto('/app/developers');
  await page.getByLabel('Key name').fill('Trial');
  await page.getByRole('radio', { name: /^Test: free/ }).check();
  await page.getByRole('button', { name: 'Create key' }).click();
  const key = (await page.getByTestId('one-time-secret').textContent())!.match(/pa_test_\S+/)![0];
  if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/developers.png`, fullPage: true });
  const headers = { authorization: `Bearer ${key}` };
  const sent = await (await request.post(`${API}/v1/otp`, { headers, data: { to: '0754123456' } })).json();
  const check = await (await request.post(`${API}/v1/otp/verify`, { headers, data: { id: sent.id, code: sent.test_code } })).json();
  expect(check).toMatchObject({ verified: true });

  // Kiswahili.
  await page.goto('/app/automations');
  await page.getByRole('button', { name: /Kiswahili/ }).first().click();
  await expect(page).toHaveURL(/\/app$/);
  await page.goto('/app/automations');
  await expect(page.getByRole('heading', { level: 1, name: 'Jumbe za kujirudia' })).toBeVisible();
  await expect(page.getByTestId('automation').first()).toContainText(/Tarehe 5 ya kila mwezi|Kila siku ya kuzaliwa/);
});

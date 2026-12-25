import { execFileSync } from 'node:child_process';
import { expect, type Page } from '@playwright/test';
import { generateSync } from 'otplib';

/** A fresh Vodacom-range test number that avoids the mock provider's fault tails (0000, 0001, 999x) and payment tails (1111–4444). */
export function freshPhone() {
  const n = 100000 + Math.floor(Math.random() * 800000);
  const s = String(n);
  return /(0000|0001|999\d|1111|2222|3333|4444)$/.test(s) ? freshPhone() : `0754${s}`;
}

export function setupAccounts(): { adminEmail: string; password: string } {
  const out = execFileSync('npx', ['tsx', 'scripts/e2e-setup.ts'], { encoding: 'utf8' });
  return JSON.parse(out.trim().split('\n').pop()!);
}

export function totp(secret: string) {
  return generateSync({ secret });
}

export async function signUp(page: Page, phone: string, password = 'Passw0rd!x2027', currency: 'TZS' | 'USD' = 'TZS') {
  await page.goto('/signup');
  await page.getByLabel(/Your name|Jina lako/).fill('Asha Test');
  await page.getByLabel(/Phone number or email|Namba ya simu/).fill(phone);
  await page.getByLabel(/^Password|^Nenosiri/).fill(password);
  await page.getByRole('button', { name: /Send verification code|Tuma namba/ }).click();
  const code = (await page.getByTestId('dev-code').textContent())!.trim();
  await page.getByLabel(/6-digit code|tarakimu 6/).fill(code);
  await page.getByRole('button', { name: /^Verify$|^Thibitisha$/ }).click();
  await expect(page).toHaveURL(/\/onboarding/);
  await page.getByLabel(/Business or organisation name|Jina la biashara/).fill(`E2E Shop ${phone.slice(-4)}`);
  await page.getByLabel(/^TIN|^TIN \(/).fill('123456789');
  await page.getByLabel(/Wallet currency|Sarafu ya pochi/).selectOption(currency);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: /^Create account$|^Fungua akaunti$/ }).click();
  await expect(page).toHaveURL(/\/app$/);
}

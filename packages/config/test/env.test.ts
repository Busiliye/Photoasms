import { describe, expect, it } from 'vitest';
import { loadEnv, requestIdFrom } from '../src';

const secure = { SESSION_SECRET: 'x'.repeat(48), ENCRYPTION_KEY: 'ab'.repeat(32), APP_URL: 'https://photoasms.co.tz', SMS_PROVIDER: 'africastalking', PAYMENT_PROVIDER: 'azampay', CALLBACK_TOKEN: 'c'.repeat(32) };

describe('environment guard', () => {
  it('development accepts the safe placeholders', () => {
    expect(loadEnv({ NODE_ENV: 'development' }).SMS_PROVIDER).toBe('mock');
  });
  it('production refuses default secrets, mock providers and plain http', () => {
    expect(() => loadEnv({ NODE_ENV: 'production' })).toThrow(/SESSION_SECRET.*ENCRYPTION_KEY.*SMS_PROVIDER.*PAYMENT_PROVIDER/);
    expect(() => loadEnv({ NODE_ENV: 'production', ...secure, APP_URL: 'http://photoasms.co.tz' })).toThrow(/APP_URL/);
    expect(() => loadEnv({ NODE_ENV: 'production', ...secure, CALLBACK_TOKEN: '' })).toThrow(/CALLBACK_TOKEN/);
    expect(loadEnv({ NODE_ENV: 'production', ...secure }).NODE_ENV).toBe('production');
  });
  it('a demo server can keep the mocks only by saying so', () => {
    expect(loadEnv({ NODE_ENV: 'production', ...secure, SMS_PROVIDER: 'mock', PAYMENT_PROVIDER: 'mock', ALLOW_MOCK_PROVIDERS: 'true' }).SMS_PROVIDER).toBe('mock');
  });
  it('APP_ENV overrides NODE_ENV (next start always sets production)', () => {
    expect(loadEnv({ NODE_ENV: 'production', APP_ENV: 'staging' }).NODE_ENV).toBe('staging');
  });
});

describe('request IDs', () => {
  it('keeps a safe caller ID and replaces anything else', () => {
    expect(requestIdFrom('abc-123_XYZ.789')).toBe('abc-123_XYZ.789');
    expect(requestIdFrom('bad id with spaces')).toMatch(/^[0-9a-f-]{36}$/);
    expect(requestIdFrom(undefined)).toMatch(/^[0-9a-f-]{36}$/);
  });
});

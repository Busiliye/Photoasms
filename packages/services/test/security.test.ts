import { describe, expect, it } from 'vitest';
import { isPrivateIp } from '../src/webhooks';
import { toCsv } from '../src/sheets';

describe('security helpers', () => {
  it('treats internal addresses as private, including IPv4 written as IPv6', () => {
    for (const ip of ['127.0.0.1', '10.1.2.3', '172.20.0.5', '192.168.1.1', '169.254.169.254', '0.0.0.0', '100.64.0.1', '224.0.0.1', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '::ffff:a9fe:a9fe'])
      expect(isPrivateIp(ip), ip).toBe(true);
    for (const ip of ['8.8.8.8', '41.59.1.10', '2001:4860:4860::8888', '::ffff:8.8.8.8']) expect(isPrivateIp(ip), ip).toBe(false);
  });

  it('stops spreadsheet formulas in exported cells', () => {
    expect(toCsv([['=HYPERLINK("x")', '@SUM(1)', '\t=1', 'Amina']])).toBe(`"'=HYPERLINK(""x"")",'@SUM(1),'\t=1,Amina`);
  });
});

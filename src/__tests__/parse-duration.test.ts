import { parseDurationSeconds } from '../lib/parse-duration';

describe('parseDurationSeconds', () => {
  it('parses plain seconds', () => {
    expect(parseDurationSeconds('604800', 0)).toBe(604800);
  });

  it('parses days suffix', () => {
    expect(parseDurationSeconds('7d', 0)).toBe(604800);
  });

  it('parses hours suffix', () => {
    expect(parseDurationSeconds('24h', 0)).toBe(86400);
  });

  it('falls back when invalid', () => {
    expect(parseDurationSeconds('bad', 3600)).toBe(3600);
  });
});

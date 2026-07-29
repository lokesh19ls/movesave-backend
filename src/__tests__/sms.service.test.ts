import { parseMsg91Response } from '../services/sms.service';

describe('parseMsg91Response', () => {
  it('accepts JSON success', () => {
    const result = parseMsg91Response(
      200,
      JSON.stringify({ type: 'success', message: 'Message sent successfully' })
    );
    expect(result.ok).toBe(true);
  });

  it('rejects JSON error', () => {
    const result = parseMsg91Response(
      200,
      JSON.stringify({ type: 'error', message: 'Template not approved' })
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toContain('Template');
    }
  });

  it('rejects HTTP errors', () => {
    const result = parseMsg91Response(401, 'Invalid authkey');
    expect(result.ok).toBe(false);
  });
});

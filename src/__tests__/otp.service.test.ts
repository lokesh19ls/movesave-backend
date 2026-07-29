import { toMsg91Identifier } from '../lib/phone';
import { verifyOtpAccessToken, sendPhoneOtp } from '../services/otp.service';

describe('MSG91 OTP service (client-side flow)', () => {
  const originalFetch = global.fetch;
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = {
      ...originalEnv,
      MSG91_AUTH_KEY: 'test-authkey',
    };
  });

  afterEach(() => {
    global.fetch = originalFetch;
    process.env = originalEnv;
  });

  it('toMsg91Identifier prepends default country code for 10-digit Indian numbers', () => {
    expect(toMsg91Identifier('+919876543210')).toBe('919876543210');
    expect(toMsg91Identifier('9876543210')).toBe('919876543210');
  });

  it('verifyOtpAccessToken validates token with MSG91', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        type: 'success',
        message: 'Token verified success',
        identifier: '919876543210',
      }),
    }) as unknown as typeof fetch;

    const result = await verifyOtpAccessToken('jwt-token-from-flutter');

    expect(result.valid).toBe(true);
    expect(result.identifier).toBe('919876543210');
    expect(global.fetch).toHaveBeenCalledWith(
      'https://control.msg91.com/api/v5/widget/verifyAccessToken',
      expect.objectContaining({
        method: 'POST',
        body: expect.stringContaining('"access-token":"jwt-token-from-flutter"'),
      })
    );
  });

  it('verifyOtpAccessToken extracts phone from message field (MSG91 verifyAccessToken)', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        type: 'success',
        message: '919025441353',
      }),
    }) as unknown as typeof fetch;

    const result = await verifyOtpAccessToken('jwt-token-from-flutter');

    expect(result.valid).toBe(true);
    expect(result.identifier).toBe('919025441353');
  });

  it('verifyOtpAccessToken rejects invalid token', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ type: 'error', message: 'Invalid token' }),
    }) as unknown as typeof fetch;

    const result = await verifyOtpAccessToken('bad-token');
    expect(result.valid).toBe(false);
  });

  it('sendPhoneOtp throws OTP_CLIENT_SIDE', async () => {
    await expect(sendPhoneOtp('9876543210')).rejects.toThrow('OTP_CLIENT_SIDE');
  });

  it('throws when MSG91 auth key is missing', async () => {
    delete process.env.MSG91_AUTH_KEY;
    await expect(verifyOtpAccessToken('token')).rejects.toThrow('MSG91 auth key not configured');
  });
});

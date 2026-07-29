import { identifierToPhoneVariants, toMsg91Identifier } from '../lib/phone';

const MSG91_WIDGET_BASE = 'https://control.msg91.com/api/v5/widget';

type Msg91Response = {
  type?: string;
  message?: string;
  reqId?: string;
  success?: boolean;
  identifier?: string;
  mobile?: string;
  data?: { identifier?: string; mobile?: string };
};

export { toMsg91Identifier };

function getMsg91AuthKey() {
  const authkey = process.env.MSG91_AUTH_KEY;
  if (!authkey) {
    throw new Error(
      'MSG91 auth key not configured. Set MSG91_AUTH_KEY (from MSG91 dashboard → Authkey).'
    );
  }
  return authkey;
}

function isMsg91Success(data: Msg91Response): boolean {
  if (data.success === true) return true;
  if (data.type?.toLowerCase() === 'success') return true;
  const message = data.message?.toLowerCase() ?? '';
  return message.includes('verified success') || message === 'token verified';
}

function extractIdentifier(data: Msg91Response): string | null {
  const direct =
    data.identifier ??
    data.mobile ??
    data.data?.identifier ??
    data.data?.mobile;
  if (direct) {
    const digits = String(direct).replace(/\D/g, '');
    return digits.length >= 10 ? digits : String(direct);
  }

  const msg = data.message?.trim();
  if (!msg || msg.startsWith('eyJ')) {
    // JWT access token in message (Flutter verifyOTP) — not the verified identifier
    return null;
  }

  if (msg.includes('@')) return msg;

  const digits = msg.replace(/\D/g, '');
  if (digits.length >= 10 && digits.length <= 15) return digits;

  return null;
}

/**
 * Verify JWT access token from MSG91 Flutter SDK after client-side verifyOTP.
 * @see https://docs.msg91.com/otp-widget/verify-access-token
 */
export async function verifyOtpAccessToken(accessToken: string) {
  const authkey = getMsg91AuthKey();

  const res = await fetch(`${MSG91_WIDGET_BASE}/verifyAccessToken`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      authkey,
      'access-token': accessToken,
    }),
  });

  let data: Msg91Response = {};
  try {
    data = (await res.json()) as Msg91Response;
  } catch {
    data = {};
  }

  const message = data.message ?? 'OTP verification failed';

  if (message === 'IPBlocked') {
    throw new Error('MSG91_IP_BLOCKED');
  }

  if (!res.ok || !isMsg91Success(data)) {
    return {
      valid: false,
      identifier: extractIdentifier(data),
      message,
    };
  }

  const identifier = extractIdentifier(data);
  return {
    valid: true,
    identifier,
    message,
  };
}

/** Resolve verified phone variants from access token for DB lookup. */
export async function resolveVerifiedPhone(accessToken: string): Promise<string | null> {
  const result = await verifyOtpAccessToken(accessToken);
  if (!result.valid || !result.identifier) return null;
  const variants = identifierToPhoneVariants(result.identifier);
  return variants[0] ?? toMsg91Identifier(result.identifier);
}

/**
 * @deprecated OTP must be sent from the Flutter app via sendotp_flutter_sdk (MSG91 blocks server IP).
 */
export async function sendPhoneOtp(_phone: string): Promise<never> {
  throw new Error('OTP_CLIENT_SIDE');
}

/**
 * @deprecated Use verifyOtpAccessToken with token from Flutter SDK verifyOTP.
 */
export async function verifyPhoneOtp(_phone: string, _code: string) {
  return {
    sid: '',
    status: 'deprecated',
    valid: false,
  };
}

/** @internal test helper */
export function clearOtpSessionsForTests() {
  // no-op; server no longer stores reqId sessions
}

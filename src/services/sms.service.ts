import { toMsg91Identifier } from '../lib/phone';

const MSG91_AUTH_KEY = process.env.MSG91_AUTH_KEY;
const MSG91_SMS_SENDER = process.env.MSG91_SMS_SENDER ?? 'MOVESV';
const MSG91_SAFETY_FLOW_ID =
  process.env.MSG91_SAFETY_SMS_FLOW_ID ?? process.env.MSG91_SAFETY_SMS_TEMPLATE_ID;
const SMS_STUB = process.env.SAFETY_SMS_STUB === 'true' || process.env.NODE_ENV === 'test';

export type SmsResult =
  | { ok: true; providerResponse?: string }
  | { ok: false; reason: string; providerResponse?: string };

export type SafetySmsVariables = {
  locationUrl?: string;
  userName?: string;
};

/** Parse MSG91 JSON or plain-text responses. */
export function parseMsg91Response(status: number, body: string): SmsResult {
  const trimmed = body.trim();
  if (status < 200 || status >= 300) {
    return { ok: false, reason: `HTTP ${status}`, providerResponse: trimmed };
  }

  try {
    const json = JSON.parse(trimmed) as {
      type?: string;
      message?: string;
      request_id?: string;
    };
    const type = json.type?.toLowerCase();
    const message = json.message ?? trimmed;
    if (type === 'success' || message.toLowerCase().includes('successfully')) {
      return { ok: true, providerResponse: trimmed };
    }
    return { ok: false, reason: message, providerResponse: trimmed };
  } catch {
    const lower = trimmed.toLowerCase();
    if (lower.includes('success') || lower.includes('request_id')) {
      return { ok: true, providerResponse: trimmed };
    }
    return { ok: false, reason: trimmed || 'Unknown SMS response', providerResponse: trimmed };
  }
}

async function sendViaFlow(
  mobile: string,
  variables: Record<string, string>
): Promise<SmsResult> {
  if (!MSG91_SAFETY_FLOW_ID) {
    return { ok: false, reason: 'MSG91_SAFETY_SMS_FLOW_ID not configured' };
  }

  const res = await fetch('https://control.msg91.com/api/v5/flow/', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      authkey: MSG91_AUTH_KEY!,
    },
    body: JSON.stringify({
      flow_id: MSG91_SAFETY_FLOW_ID,
      sender: MSG91_SMS_SENDER,
      recipients: [{ mobiles: mobile, ...variables }],
    }),
  });

  const text = await res.text();
  return parseMsg91Response(res.status, text);
}

async function sendViaV2(mobile: string, message: string): Promise<SmsResult> {
  const res = await fetch('https://api.msg91.com/api/v2/sendsms', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      authkey: MSG91_AUTH_KEY!,
    },
    body: JSON.stringify({
      sender: MSG91_SMS_SENDER,
      route: '4',
      country: '91',
      sms: [{ message, to: [mobile] }],
    }),
  });

  const text = await res.text();
  return parseMsg91Response(res.status, text);
}

/** Send transactional SMS via MSG91 (India route 4 / DLT flow). */
export async function sendTransactionalSms(
  phoneNumber: string,
  message: string,
  variables?: SafetySmsVariables
): Promise<SmsResult> {
  if (SMS_STUB) {
    console.log('[SafetySMS] stub send to', phoneNumber.replace(/\d(?=\d{4})/g, '*'));
    return { ok: true, providerResponse: 'stub' };
  }
  if (!MSG91_AUTH_KEY) {
    return { ok: false, reason: 'MSG91_AUTH_KEY not configured' };
  }

  const mobile = toMsg91Identifier(phoneNumber);
  if (!mobile || mobile.length < 10) {
    return { ok: false, reason: 'Invalid phone number' };
  }

  try {
    if (MSG91_SAFETY_FLOW_ID) {
      const flowVars: Record<string, string> = {};
      if (variables?.locationUrl) flowVars.VAR1 = variables.locationUrl;
      if (variables?.userName) flowVars.VAR2 = variables.userName;
      if (!Object.keys(flowVars).length) {
        flowVars.VAR1 = message.slice(0, 500);
      }
      const flowResult = await sendViaFlow(mobile, flowVars);
      if (flowResult.ok) {
        console.log('[SafetySMS] flow sent to', mobile.slice(0, 4) + '****');
        return flowResult;
      }
      console.error('[SafetySMS] flow failed:', flowResult.reason, flowResult.providerResponse);
    }

    const v2Result = await sendViaV2(mobile, message);
    if (v2Result.ok) {
      console.log('[SafetySMS] v2 sent to', mobile.slice(0, 4) + '****');
    } else {
      console.error('[SafetySMS] v2 failed:', v2Result.reason, v2Result.providerResponse);
    }
    return v2Result;
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'SMS send failed';
    console.error('[SafetySMS] error:', reason);
    return { ok: false, reason };
  }
}

export async function sendSmsToMany(
  phoneNumbers: string[],
  message: string,
  variables?: SafetySmsVariables
): Promise<{ allOk: boolean; failures: string[]; results: SmsResult[] }> {
  const unique = [...new Set(phoneNumbers.map((p) => p.trim()).filter(Boolean))];
  if (!unique.length) {
    return { allOk: false, failures: ['No phone numbers'], results: [] };
  }

  const failures: string[] = [];
  const results: SmsResult[] = [];
  for (const phone of unique) {
    const result = await sendTransactionalSms(phone, message, variables);
    results.push(result);
    if (!result.ok) {
      failures.push(`${phone}: ${result.reason}`);
    }
  }
  return { allOk: failures.length === 0, failures, results };
}

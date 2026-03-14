import twilio from 'twilio';

const TWILIO_ACCOUNT_SID = process.env.TWILIO_ACCOUNT_SID;
const TWILIO_AUTH_TOKEN = process.env.TWILIO_AUTH_TOKEN;
const TWILIO_VERIFY_SERVICE_SID = process.env.TWILIO_VERIFY_SERVICE_SID;

function getTwilioClient() {
  if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN || !TWILIO_VERIFY_SERVICE_SID) {
    throw new Error(
      'Twilio Verify not configured. Set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_VERIFY_SERVICE_SID.'
    );
  }
  return {
    client: twilio(TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN),
    serviceSid: TWILIO_VERIFY_SERVICE_SID,
  };
}

export async function sendPhoneOtp(phone: string) {
  const { client, serviceSid } = getTwilioClient();
  const result = await client.verify.v2.services(serviceSid).verifications.create({
    to: phone,
    channel: 'sms',
  });
  return {
    sid: result.sid,
    status: result.status,
    to: result.to,
    channel: result.channel,
  };
}

export async function verifyPhoneOtp(phone: string, code: string) {
  const { client, serviceSid } = getTwilioClient();
  const result = await client.verify.v2.services(serviceSid).verificationChecks.create({
    to: phone,
    code,
  });
  return {
    sid: result.sid,
    status: result.status,
    valid: result.status === 'approved',
  };
}

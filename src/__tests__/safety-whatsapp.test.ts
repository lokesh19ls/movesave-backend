import {
  buildWhatsAppEmergencyMessage,
  buildWhatsAppUrl,
  phoneToWhatsAppId,
} from '../constants/safety';

describe('WhatsApp safety messages', () => {
  it('builds emergency message with location', () => {
    const msg = buildWhatsAppEmergencyMessage(11.0168, 76.9558);
    expect(msg).toContain('🚨 EMERGENCY ALERT 🚨');
    expect(msg).toContain('https://maps.google.com/?q=11.0168,76.9558');
    expect(msg).toContain('Sent from MoveSave');
  });

  it('builds wa.me link with encoded message', () => {
    const url = buildWhatsAppUrl('+919876543210', 'Hello test');
    expect(url).toMatch(/^https:\/\/wa\.me\/919876543210\?text=/);
    expect(phoneToWhatsAppId('+91 98765 43210')).toBe('919876543210');
  });
});

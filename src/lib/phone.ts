const DEFAULT_COUNTRY = process.env.MSG91_DEFAULT_COUNTRY_CODE ?? '91';

/** MSG91 / Flutter SDK: country code without + (e.g. 919876543210). */
export function toMsg91Identifier(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 10 && /^[6-9]/.test(digits)) {
    return `${DEFAULT_COUNTRY}${digits}`;
  }
  return digits;
}

/** DB may store +91… while the client sends 91… — match all common variants. */
export function phoneLookupVariants(phone: string): string[] {
  const trimmed = phone.trim();
  const digits = trimmed.replace(/\D/g, '');
  const variants = new Set<string>();
  if (trimmed) variants.add(trimmed);
  if (digits) {
    variants.add(digits);
    variants.add(`+${digits}`);
    if (digits.length === 10) {
      variants.add(`91${digits}`);
      variants.add(`+91${digits}`);
    }
    if (digits.length === 12 && digits.startsWith('91')) {
      variants.add(`+${digits}`);
    }
  }
  return [...variants];
}

export function identifierToPhoneVariants(identifier: string): string[] {
  return phoneLookupVariants(identifier);
}

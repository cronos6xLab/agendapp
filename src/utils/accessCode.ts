/**
 * Pure utilities for Client Access Code generation, normalization,
 * validation, contact masking, and WhatsApp template interpolation.
 */

// Explicitly excludes ambiguous characters: 0, O, 1, I, L
export const SAFE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

const AMBIGUOUS_CHAR_RE = /[0O1IL]/;

/**
 * Normalizes a business prefix into uppercase letters + trailing hyphen (e.g. "vb" -> "VB-").
 */
export function normalizePrefix(prefix: string): string {
  const cleaned = (prefix || '')
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .slice(0, 4);
  const finalPrefix = cleaned.length >= 2 ? cleaned : 'VB';
  return `${finalPrefix}-`;
}

/**
 * Strips spaces, hyphens, and uppercases a code for canonical comparison.
 */
export function stripCodeToRaw(input: string): string {
  return (input || '').toUpperCase().replace(/[\s-]+/g, '').trim();
}

/**
 * Formats a prefix (with or without hyphen) and a 6 or 8 char body with visual hyphenation.
 * - 6 chars: PREFIX-XXXX-XX (e.g. VB-K7M9-P2)
 * - 8 chars: PREFIX-XXXX-XXXX (e.g. VB-K7M9-P2W4)
 */
export function formatAccessCode(prefix: string, body: string): string {
  const cleanPrefix = normalizePrefix(prefix);
  const cleanBody = body.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (cleanBody.length === 8) {
    return `${cleanPrefix}${cleanBody.slice(0, 4)}-${cleanBody.slice(4, 8)}`;
  }
  if (cleanBody.length === 6) {
    return `${cleanPrefix}${cleanBody.slice(0, 4)}-${cleanBody.slice(4, 6)}`;
  }
  return `${cleanPrefix}${cleanBody}`;
}

/**
 * Normalizes user input (uppercase/lowercase, with or without spaces/hyphens)
 * into canonical visual form if it matches `[PREFIX][6 or 8 chars]`.
 * Example: "vb 7k9m2p" -> "VB-7K9M-2P", "vb k7m9p2" -> "VB-K7M9-P2".
 */
export function normalizeAccessCode(input: string, defaultPrefix = 'VB-'): string {
  const raw = stripCodeToRaw(input);
  if (!raw) return '';

  const prefLetters = normalizePrefix(defaultPrefix).replace(/-$/, '');

  // Check if starts with configured prefix followed by 6 or 8 chars
  if (raw.startsWith(prefLetters)) {
    const rest = raw.slice(prefLetters.length);
    if (rest.length === 6 || rest.length === 8) {
      return formatAccessCode(prefLetters, rest);
    }
  }

  // Fallback: match generic 2-4 letter prefix + 6 or 8 alphanumeric body
  // Try splitting by explicit hyphen/space first if present
  const trimmed = (input || '').trim().toUpperCase();
  const hyphenParts = trimmed.split(/[\s-]+/).filter(Boolean);
  if (hyphenParts.length >= 2 && /^[A-Z]{2,4}$/.test(hyphenParts[0])) {
    const prefixPart = hyphenParts[0];
    const bodyPart = hyphenParts.slice(1).join('');
    if (bodyPart.length === 6 || bodyPart.length === 8) {
      return formatAccessCode(prefixPart, bodyPart);
    }
  }

  // Try matching 2-letter prefix + 6 or 8 chars (standard default like VB + 6 chars)
  if (/^[A-Z]{2}[A-Z0-9]{6}$/.test(raw)) {
    return formatAccessCode(raw.slice(0, 2), raw.slice(2));
  }
  if (/^[A-Z]{2}[A-Z0-9]{8}$/.test(raw)) {
    return formatAccessCode(raw.slice(0, 2), raw.slice(2));
  }
  if (/^[A-Z]{3}[A-Z0-9]{6}$/.test(raw)) {
    return formatAccessCode(raw.slice(0, 3), raw.slice(3));
  }
  if (/^[A-Z]{3}[A-Z0-9]{8}$/.test(raw)) {
    return formatAccessCode(raw.slice(0, 3), raw.slice(3));
  }

  return raw;
}

/**
 * Case-insensitive, whitespace- and hyphen-agnostic equality check for access codes.
 */
export function codesMatch(a: string, b: string): boolean {
  const rawA = stripCodeToRaw(a);
  const rawB = stripCodeToRaw(b);
  return rawA.length > 0 && rawA === rawB;
}

/**
 * Validates that an access code has a valid prefix + 6 or 8 non-ambiguous characters.
 */
export function isValidAccessCodeFormat(input: string, expectedPrefix?: string): boolean {
  const normalized = normalizeAccessCode(input, expectedPrefix);
  const match = /^([A-Z]{2,4})-([A-Z0-9]{4})-([A-Z0-9]{2}|[A-Z0-9]{4})$/.exec(normalized);
  if (!match) return false;
  const body = `${match[2]}${match[3]}`;
  if (AMBIGUOUS_CHAR_RE.test(body)) return false;
  for (const ch of body) {
    if (!SAFE_ALPHABET.includes(ch)) return false;
  }
  return true;
}

function defaultRandomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return bytes;
}

/**
 * Generates a unique, non-sequential, non-ambiguous Client Access Code.
 */
export function generateAccessCode(
  prefix: string,
  length: 6 | 8 = 6,
  existingCodes: Iterable<string> = [],
  randomBytesFn: (n: number) => Uint8Array = defaultRandomBytes
): string {
  const existingRaw = new Set<string>();
  for (const code of existingCodes) {
    existingRaw.add(stripCodeToRaw(code));
  }

  const cleanPrefix = normalizePrefix(prefix);
  const alphabetLen = SAFE_ALPHABET.length;

  for (let attempt = 0; attempt < 200; attempt++) {
    const bytes = randomBytesFn(length);
    let body = '';
    for (let i = 0; i < length; i++) {
      body += SAFE_ALPHABET[bytes[i] % alphabetLen];
    }

    // Avoid accidental all-digit sequential-looking codes
    if (/^\d+$/.test(body)) continue;

    const candidate = formatAccessCode(cleanPrefix, body);
    if (!existingRaw.has(stripCodeToRaw(candidate))) {
      return candidate;
    }
  }

  throw new Error('No se pudo generar un código de acceso único tras múltiples intentos.');
}

/**
 * Generates a unique reservation folio like C-4829.
 */
export function generateBookingFolio(
  existingFolios: Iterable<string> = [],
  randomBytesFn: (n: number) => Uint8Array = defaultRandomBytes
): string {
  const existing = new Set<string>();
  for (const f of existingFolios) {
    existing.add(f.toUpperCase());
  }

  for (let attempt = 0; attempt < 200; attempt++) {
    const bytes = randomBytesFn(2);
    const num = 1000 + (((bytes[0] << 8) | bytes[1]) % 9000);
    const folio = `C-${num}`;
    if (!existing.has(folio)) {
      return folio;
    }
  }
  return `C-${Date.now().toString().slice(-4)}`;
}

/**
 * Masks a phone number showing only the last 4 digits (e.g. "••• ••• 5678").
 */
export function maskPhone(phone: string): string {
  const trimmed = (phone || '').trim();
  if (!trimmed) return '';
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 4) return '••••';
  return `••• ••• ${digits.slice(-4)}`;
}

/**
 * Masks an email address preserving first character and domain (e.g. "m••••@correo.com").
 */
export function maskEmail(email: string): string {
  const trimmed = (email || '').trim();
  if (!trimmed || !trimmed.includes('@')) return '';
  const [local, domain] = trimmed.split('@');
  if (!local || !domain) return '';
  return `${local[0]}••••@${domain}`;
}

/**
 * Builds the direct Magic Link URL (?acceso=CODIGO) for a client.
 */
export function buildMagicLink(
  codigoAcceso: string,
  baseUrl?: string,
  tenantSlug?: string
): string {
  const origin =
    baseUrl ??
    (typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}`
      : 'https://studio.velvetbeauty.mx/');
  const cleanOrigin = origin.split('?')[0].split('#')[0];

  let activeSlug = tenantSlug;
  if (!activeSlug && typeof window !== 'undefined') {
    const currentParams = new URLSearchParams(window.location.search);
    const urlSlug = currentParams.get('negocio');
    if (urlSlug) activeSlug = urlSlug;
  }

  if (activeSlug) {
    return `${cleanOrigin}?negocio=${encodeURIComponent(activeSlug)}&acceso=${encodeURIComponent(codigoAcceso)}`;
  }
  return `${cleanOrigin}?acceso=${encodeURIComponent(codigoAcceso)}`;
}

/**
 * Replaces template variables like {codigo_acceso}, {enlace_mis_reservas}, {nombre}, etc.
 */
export function renderWhatsAppTemplate(
  template: string,
  variables: Record<string, string | undefined>
): string {
  return (template || '').replace(/\{([a-z0-9_]+)\}/gi, (match, key: string) => {
    const val = variables[key.toLowerCase()];
    return val !== undefined ? val : match;
  });
}

/**
 * Builds a wa.me URL with prefilled UTF-8 encoded message.
 * If phone is omitted, opens WhatsApp share picker so clients can save to their own chat.
 */
export function buildWhatsAppUrl(phone: string | undefined, message: string): string {
  const cleanDigits = (phone || '').replace(/\D/g, '');
  const encoded = encodeURIComponent(message);
  if (cleanDigits.length >= 8) {
    return `https://wa.me/${cleanDigits}?text=${encoded}`;
  }
  return `https://wa.me/?text=${encoded}`;
}

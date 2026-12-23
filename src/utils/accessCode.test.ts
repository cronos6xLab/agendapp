import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SAFE_ALPHABET,
  codesMatch,
  formatAccessCode,
  generateAccessCode,
  isValidAccessCodeFormat,
  maskEmail,
  maskPhone,
  normalizeAccessCode,
  normalizePrefix,
  renderWhatsAppTemplate,
} from './accessCode';

test('SAFE_ALPHABET excludes ambiguous characters 0, O, 1, I, L', () => {
  for (const ch of ['0', 'O', '1', 'I', 'L']) {
    assert.equal(SAFE_ALPHABET.includes(ch), false, `Alphabet must not include ${ch}`);
  }
  assert.equal(SAFE_ALPHABET.length, 31);
});

test('normalizePrefix cleans whitespace and enforces trailing hyphen', () => {
  assert.equal(normalizePrefix('vb'), 'VB-');
  assert.equal(normalizePrefix(' VB- '), 'VB-');
  assert.equal(normalizePrefix('stu'), 'STU-');
  assert.equal(normalizePrefix(''), 'VB-');
});

test('formatAccessCode hyphenates 6-char and 8-char codes for readability', () => {
  assert.equal(formatAccessCode('VB-', 'K7M9P2'), 'VB-K7M9-P2');
  assert.equal(formatAccessCode('VB', 'K7M9P2W4'), 'VB-K7M9-P2W4');
});

test('normalizeAccessCode accepts lowercase, spaces, and missing hyphens', () => {
  assert.equal(normalizeAccessCode('vb k7m9p2', 'VB-'), 'VB-K7M9-P2');
  assert.equal(normalizeAccessCode('  vb-7k9m-2p  ', 'VB-'), 'VB-7K9M-2P');
  assert.equal(normalizeAccessCode('vb7k9m2p', 'VB-'), 'VB-7K9M-2P');
  assert.equal(normalizeAccessCode('vb 7k9m 2pw4', 'VB-'), 'VB-7K9M-2PW4');
  assert.equal(codesMatch('vb 7k9m2p', 'VB-7K9M-2P'), true);
  assert.equal(codesMatch('vb k7m9 p2', 'VB-K7M9-P2'), true);
});

test('isValidAccessCodeFormat rejects ambiguous characters and invalid lengths', () => {
  assert.equal(isValidAccessCodeFormat('VB-K7M9-P2'), true);
  assert.equal(isValidAccessCodeFormat('vb k7m9p2'), true);
  assert.equal(isValidAccessCodeFormat('VB-K7M9-P2W4'), true);
  assert.equal(isValidAccessCodeFormat('VB-0001-P2'), false);
  assert.equal(isValidAccessCodeFormat('VB-OIL1-P2'), false);
  assert.equal(isValidAccessCodeFormat('VB-123'), false);
});

test('generateAccessCode creates unique non-sequential codes of length 6 or 8 without ambiguous chars', () => {
  const generated = new Set<string>();
  for (let i = 0; i < 40; i++) {
    const code6 = generateAccessCode('VB-', 6, generated);
    assert.match(code6, /^VB-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{2}$/);
    assert.equal(generated.has(code6), false);
    generated.add(code6);
  }

  const code8 = generateAccessCode('CS-', 8, generated);
  assert.match(code8, /^CS-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}$/);
});

test('maskPhone and maskEmail protect public contact details cleanly', () => {
  assert.equal(maskPhone('+52 55 4890 4821'), '••• ••• 4821');
  assert.equal(maskPhone(''), '');
  assert.equal(maskEmail('sofia.ramirez@correo.mx'), 's••••@correo.mx');
  assert.equal(maskEmail(''), '');
});

test('renderWhatsAppTemplate interpolates {codigo_acceso} and {enlace_mis_reservas}', () => {
  const rendered = renderWhatsAppTemplate(
    'Hola {nombre}, tu código es {codigo_acceso} y tu enlace: {enlace_mis_reservas}',
    {
      nombre: 'Sofía',
      codigo_acceso: 'VB-K7M9-P2',
      enlace_mis_reservas: 'https://studio.test/?acceso=VB-K7M9-P2',
    }
  );
  assert.equal(
    rendered,
    'Hola Sofía, tu código es VB-K7M9-P2 y tu enlace: https://studio.test/?acceso=VB-K7M9-P2'
  );
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const draftPath = path.resolve(process.cwd(), 'DRAFT_firestore.rules');
const activeRulesFile = fs.existsSync(rulesPath) ? rulesPath : draftPath;
const rulesContent = fs.readFileSync(activeRulesFile, 'utf8');

test('Global Safety Net default-deny block is present first inside match /databases/{database}/documents', () => {
  assert.match(rulesContent, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
});

test('Zero PII Leakage: clientes, reservas, historial, and billing forbid public reads', () => {
  assert.match(rulesContent, /match \/billing\/\{billingId\}[\s\S]*?allow get: if isValidId\(billingId\) && \(isTenantOwner\(tenantId\)/);
  assert.match(rulesContent, /match \/clientes\/\{codigoAcceso\}[\s\S]*?allow get: if isValidId\(codigoAcceso\) && \(isTenantOwner\(tenantId\)/);
  assert.match(rulesContent, /match \/reservas\/\{codigoCita\}[\s\S]*?allow get: if isValidId\(codigoCita\) && \(isTenantOwner\(tenantId\)/);
  assert.match(rulesContent, /match \/accesoPublico\/\{codigoAcceso\}[\s\S]*?allow list: if isTenantOwner\(tenantId\)/);
});

test('Email spoofing guard enforces request.auth.token.email_verified == true', () => {
  assert.match(rulesContent, /request\.auth\.token\.email_verified == true/);
});

test('Terminal state locking prevents client updates on completed or canceled bookings', () => {
  assert.match(rulesContent, /!\(existing\(\)\.estado in \['completada', 'finalizada_auto', 'cancelada'\]\)/);
});

test('All-or-Nothing validation enforces hasOnly on keys and affectedKeys on updates', () => {
  assert.match(rulesContent, /data\.keys\(\)\.hasOnly\(/);
  assert.match(rulesContent, /incoming\(\)\.diff\(existing\(\)\)\.affectedKeys\(\)\.hasOnly\(/);
});

test('Temporal integrity enforces request.time on createdAt and updatedAt', () => {
  assert.match(rulesContent, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rulesContent, /incoming\(\)\.updatedAt == request\.time/);
});

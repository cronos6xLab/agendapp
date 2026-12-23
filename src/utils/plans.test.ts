import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SAAS_PLANS,
  computeTrialEndsAt,
  evaluateTenantQuotas,
  getTrialDaysRemaining,
  isValidTenantSlug,
  normalizeTenantSlug,
} from './plans';

test('SAAS_PLANS defines exact pricing: Trial $0 (7d), Monthly $99 MXN, Annual $999 MXN (2 months free)', () => {
  assert.equal(SAAS_PLANS.trial.priceMxn, 0);
  assert.equal(SAAS_PLANS.pro_monthly.priceMxn, 99);
  assert.equal(SAAS_PLANS.pro_monthly.stripeAmountCents, 9900);
  assert.equal(SAAS_PLANS.pro_annual.priceMxn, 999);
  assert.equal(SAAS_PLANS.pro_annual.stripeAmountCents, 99900);
  assert.match(SAAS_PLANS.pro_annual.promoLabel || '', /2 meses gratis/i);
});

test('Trial plan enforces numeric limits on reservas, servicios, especialistas, and clientes', () => {
  const now = new Date('2026-12-23T12:00:00.000Z');
  const trialEndsAt = computeTrialEndsAt(now);
  assert.equal(getTrialDaysRemaining(trialEndsAt, now), 7);

  const within = evaluateTenantQuotas({
    plan: 'trial',
    subscriptionStatus: 'trialing',
    trialEndsAt,
    reservasEsteMes: 5,
    serviciosCount: 2,
    especialistasCount: 1,
    clientesCount: 10,
    now,
  });
  assert.equal(within.reservas.allowed, true);
  assert.equal(within.servicios.allowed, true);
  assert.equal(within.especialistas.allowed, true);
  assert.equal(within.allowCustomWhatsAppTemplates, false);
  assert.equal(within.allowCodeLength8, false);

  const maxed = evaluateTenantQuotas({
    plan: 'trial',
    subscriptionStatus: 'trialing',
    trialEndsAt,
    reservasEsteMes: 15,
    serviciosCount: 3,
    especialistasCount: 2,
    clientesCount: 25,
    now,
  });
  assert.equal(maxed.reservas.allowed, false);
  assert.equal(maxed.servicios.allowed, false);
  assert.equal(maxed.especialistas.allowed, false);
  assert.equal(maxed.clientes.allowed, false);
});

test('Expired 7-day trial blocks new writes until upgraded to Monthly or Annual', () => {
  const now = new Date('2026-12-23T12:00:00.000Z');
  const expiredDate = new Date('2026-12-20T12:00:00.000Z').toISOString();

  const evalExpired = evaluateTenantQuotas({
    plan: 'trial',
    subscriptionStatus: 'trialing',
    trialEndsAt: expiredDate,
    reservasEsteMes: 0,
    serviciosCount: 0,
    especialistasCount: 0,
    clientesCount: 0,
    now,
  });
  assert.equal(evalExpired.trialExpired, true);
  assert.equal(evalExpired.reservas.allowed, false);
  assert.equal(evalExpired.servicios.allowed, false);
});

test('Pro Monthly and Pro Annual plans unlock unlimited quotas and all features', () => {
  const now = new Date('2026-12-23T12:00:00.000Z');
  const evalAnnual = evaluateTenantQuotas({
    plan: 'pro_annual',
    subscriptionStatus: 'active',
    trialEndsAt: now.toISOString(),
    reservasEsteMes: 500,
    serviciosCount: 40,
    especialistasCount: 15,
    clientesCount: 1200,
    now,
  });
  assert.equal(evalAnnual.isPaid, true);
  assert.equal(evalAnnual.reservas.allowed, true);
  assert.equal(evalAnnual.servicios.allowed, true);
  assert.equal(evalAnnual.especialistas.allowed, true);
  assert.equal(evalAnnual.allowCustomWhatsAppTemplates, true);
  assert.equal(evalAnnual.allowCodeLength8, true);
});

test('normalizeTenantSlug produces clean URL-safe studio slugs', () => {
  assert.equal(normalizeTenantSlug('Velvet Beauty Studio!'), 'velvet-beauty-studio');
  assert.equal(normalizeTenantSlug('Estética Sofía & Spa'), 'estetica-sofia-spa');
  assert.equal(isValidTenantSlug('velvet-beauty'), true);
  assert.equal(isValidTenantSlug('a'), false);
  assert.equal(isValidTenantSlug('../evil'), false);
});

export type PlanId = 'trial' | 'pro_monthly' | 'pro_annual';
export type SubscriptionStatus = 'trialing' | 'active' | 'past_due' | 'canceled';

export interface PlanLimits {
  maxReservasMes: number | null; // null = ilimitado
  maxServicios: number | null;
  maxEspecialistas: number | null;
  maxClientes: number | null;
  allowCustomWhatsAppTemplates: boolean;
  allowCodeLength8: boolean;
}

export interface SaasPlanDefinition {
  id: PlanId;
  name: string;
  tagline: string;
  priceMxn: number;
  stripeAmountCents: number;
  interval: 'trial' | 'month' | 'year';
  intervalLabel: string;
  promoLabel?: string;
  monthlyEquivalentMxn?: number;
  limits: PlanLimits;
  highlights: string[];
}

export const TRIAL_DURATION_DAYS = 7;

export const SAAS_PLANS: Record<PlanId, SaasPlanDefinition> = {
  trial: {
    id: 'trial',
    name: 'Prueba Gratis',
    tagline: 'Para conocer el sistema durante 7 días',
    priceMxn: 0,
    stripeAmountCents: 0,
    interval: 'trial',
    intervalLabel: '7 días gratis',
    limits: {
      maxReservasMes: 15,
      maxServicios: 3,
      maxEspecialistas: 2,
      maxClientes: 25,
      allowCustomWhatsAppTemplates: false,
      allowCodeLength8: false,
    },
    highlights: [
      'Hasta 15 reservas durante el periodo de prueba',
      'Hasta 3 servicios en tu catálogo público',
      'Hasta 2 especialistas en agenda',
      'Hasta 25 perfiles de cliente con código de 6 caracteres',
      'Plantillas base de WhatsApp (no editables)',
    ],
  },
  pro_monthly: {
    id: 'pro_monthly',
    name: 'Plan Mensual',
    tagline: 'Flexibilidad mes a mes sin plazos forzosos',
    priceMxn: 99,
    stripeAmountCents: 9900,
    interval: 'month',
    intervalLabel: 'MXN / mes',
    limits: {
      maxReservasMes: null,
      maxServicios: null,
      maxEspecialistas: null,
      maxClientes: null,
      allowCustomWhatsAppTemplates: true,
      allowCodeLength8: true,
    },
    highlights: [
      'Reservas ilimitadas cada mes',
      'Servicios y especialistas ilimitados',
      'Clientes y códigos de acceso ilimitados (6 u 8 caracteres)',
      '4 plantillas de WhatsApp 100% editables con variables',
      'Enmascarado configurable y enlace mágico directo',
    ],
  },
  pro_annual: {
    id: 'pro_annual',
    name: 'Plan Anual',
    tagline: 'Todo incluido con 2 meses gratis incluidos',
    priceMxn: 999,
    stripeAmountCents: 99900,
    interval: 'year',
    intervalLabel: 'MXN / año',
    promoLabel: '2 meses gratis · Ahorra $189 MXN al año',
    monthlyEquivalentMxn: 83.25,
    limits: {
      maxReservasMes: null,
      maxServicios: null,
      maxEspecialistas: null,
      maxClientes: null,
      allowCustomWhatsAppTemplates: true,
      allowCodeLength8: true,
    },
    highlights: [
      '2 meses gratis frente al plan mensual ($83.25 MXN/mes)',
      'Reservas, servicios, especialistas y clientes ilimitados',
      'Códigos de cliente de 6 u 8 caracteres con prefijo propio',
      '4 plantillas editables de WhatsApp y notas internas',
      'Facturación anual segura gestionada por Stripe',
    ],
  },
};

export function computeTrialEndsAt(fromDate = new Date()): string {
  const dt = new Date(fromDate.getTime() + TRIAL_DURATION_DAYS * 24 * 60 * 60 * 1000);
  return dt.toISOString();
}

export function getTrialDaysRemaining(trialEndsAt: string, now = new Date()): number {
  const end = Date.parse(trialEndsAt);
  if (Number.isNaN(end)) return 0;
  const diffMs = end - now.getTime();
  if (diffMs <= 0) return 0;
  return Math.ceil(diffMs / (24 * 60 * 60 * 1000));
}

export function isTrialExpired(
  plan: PlanId,
  subscriptionStatus: SubscriptionStatus,
  trialEndsAt: string,
  now = new Date()
): boolean {
  if (plan !== 'trial') return false;
  if (subscriptionStatus === 'active') return false;
  return getTrialDaysRemaining(trialEndsAt, now) <= 0;
}

export function isPlanPaidActive(plan: PlanId, subscriptionStatus: SubscriptionStatus): boolean {
  return (plan === 'pro_monthly' || plan === 'pro_annual') && subscriptionStatus === 'active';
}

export interface QuotaCheckResult {
  allowed: boolean;
  current: number;
  limit: number | null;
  reason?: string;
}

export interface TenantQuotaEvaluation {
  plan: PlanId;
  planName: string;
  isPaid: boolean;
  trialExpired: boolean;
  trialDaysRemaining: number;
  reservas: QuotaCheckResult;
  servicios: QuotaCheckResult;
  especialistas: QuotaCheckResult;
  clientes: QuotaCheckResult;
  allowCustomWhatsAppTemplates: boolean;
  allowCodeLength8: boolean;
}

export function evaluateTenantQuotas(params: {
  plan: PlanId;
  subscriptionStatus: SubscriptionStatus;
  trialEndsAt: string;
  reservasEsteMes: number;
  serviciosCount: number;
  especialistasCount: number;
  clientesCount: number;
  now?: Date;
}): TenantQuotaEvaluation {
  const now = params.now ?? new Date();
  const def = SAAS_PLANS[params.plan] || SAAS_PLANS.trial;
  const isPaid = isPlanPaidActive(params.plan, params.subscriptionStatus);
  const expired = isTrialExpired(params.plan, params.subscriptionStatus, params.trialEndsAt, now);
  const daysLeft = params.plan === 'trial' ? getTrialDaysRemaining(params.trialEndsAt, now) : 0;

  const effectiveLimits = isPaid ? SAAS_PLANS.pro_monthly.limits : SAAS_PLANS.trial.limits;

  const checkLimit = (
    current: number,
    limit: number | null,
    label: string
  ): QuotaCheckResult => {
    if (expired) {
      return {
        allowed: false,
        current,
        limit,
        reason: `Tu prueba de 7 días finalizó. Activa el Plan Mensual ($99 MXN) o Anual ($999 MXN) para seguir agregando ${label}.`,
      };
    }
    if (limit !== null && current >= limit) {
      return {
        allowed: false,
        current,
        limit,
        reason: `Alcanzaste el límite de ${limit} ${label} del Plan Prueba Gratis. Actualiza a Pro para tener ${label} ilimitados.`,
      };
    }
    return { allowed: true, current, limit };
  };

  return {
    plan: params.plan,
    planName: def.name,
    isPaid,
    trialExpired: expired,
    trialDaysRemaining: daysLeft,
    reservas: checkLimit(params.reservasEsteMes, effectiveLimits.maxReservasMes, 'reservas'),
    servicios: checkLimit(params.serviciosCount, effectiveLimits.maxServicios, 'servicios'),
    especialistas: checkLimit(
      params.especialistasCount,
      effectiveLimits.maxEspecialistas,
      'especialistas'
    ),
    clientes: checkLimit(params.clientesCount, effectiveLimits.maxClientes, 'clientes'),
    allowCustomWhatsAppTemplates: effectiveLimits.allowCustomWhatsAppTemplates && !expired,
    allowCodeLength8: effectiveLimits.allowCodeLength8 && !expired,
  };
}

/**
 * Normalizes a business name or custom slug into a URL-safe tenant ID (3..50 chars, [a-z0-9-]).
 */
export function normalizeTenantSlug(raw: string): string {
  const base = (raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50);
  return base;
}

export function isValidTenantSlug(slug: string): boolean {
  return /^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$/.test(slug);
}

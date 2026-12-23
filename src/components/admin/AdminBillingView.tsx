import { useState } from 'react';
import { AlertCircle, CheckCircle2, ExternalLink, Link2 } from 'lucide-react';
import { StripeStatusResponse, TenantWorkspaceData } from '../../types';
import { evaluateTenantQuotas, PlanId } from '../../utils/plans';
import { CopyButton } from '../CopyButton';
import { SaasPlansSection } from '../saas/SaasPlansSection';

interface AdminBillingViewProps {
  saasTenant: TenantWorkspaceData | null;
  reservasCount: number;
  serviciosCount: number;
  especialistasCount: number;
  clientesCount: number;
  stripeStatus: StripeStatusResponse;
  billingNotice: { type: 'success' | 'info' | 'error'; message: string } | null;
  onStartStripeCheckout: (planId: 'pro_monthly' | 'pro_annual') => Promise<void>;
  onOpenStripePortal: () => Promise<void>;
  onOpenSaasSignUp: () => void;
}

export function AdminBillingView({
  saasTenant,
  reservasCount,
  serviciosCount,
  especialistasCount,
  clientesCount,
  stripeStatus,
  billingNotice,
  onStartStripeCheckout,
  onOpenStripePortal,
  onOpenSaasSignUp,
}: AdminBillingViewProps) {
  const [busyPlan, setBusyPlan] = useState<PlanId | null>(null);
  const [openingPortal, setOpeningPortal] = useState(false);

  const effectivePlan: PlanId = saasTenant ? saasTenant.plan : 'trial';
  const effectiveStatus = saasTenant ? saasTenant.subscriptionStatus : 'trialing';
  const effectiveTrialEnds =
    saasTenant?.trialEndsAt || new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

  const quotas = evaluateTenantQuotas({
    plan: effectivePlan,
    subscriptionStatus: effectiveStatus,
    trialEndsAt: effectiveTrialEnds,
    reservasEsteMes: reservasCount,
    serviciosCount,
    especialistasCount,
    clientesCount,
  });

  const publicPortalUrl =
    typeof window !== 'undefined' && saasTenant
      ? `${window.location.origin}${window.location.pathname}?negocio=${encodeURIComponent(saasTenant.slug)}`
      : null;

  const usageMeters = [
    { label: 'Reservas registradas', data: quotas.reservas },
    { label: 'Servicios en catálogo', data: quotas.servicios },
    { label: 'Especialistas activos', data: quotas.especialistas },
    { label: 'Perfiles de cliente', data: quotas.clientes },
  ];

  const handleCheckout = async (planId: 'pro_monthly' | 'pro_annual') => {
    if (!saasTenant) {
      onOpenSaasSignUp();
      return;
    }
    setBusyPlan(planId);
    try {
      await onStartStripeCheckout(planId);
    } finally {
      setBusyPlan(null);
    }
  };

  const handlePortal = async () => {
    setOpeningPortal(true);
    try {
      await onOpenStripePortal();
    } finally {
      setOpeningPortal(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-zinc-950">
            Plan y Facturación
          </h1>
          <p className="text-sm text-zinc-500 mt-0.5">
            Control de límites de tu prueba de 7 días, suscripción en Stripe y enlace público de tu negocio.
          </p>
        </div>

        {saasTenant?.billing?.stripeCustomerId && (
          <button
            type="button"
            disabled={openingPortal}
            onClick={handlePortal}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg border border-zinc-300 text-zinc-800 hover:bg-zinc-50 disabled:opacity-50 self-start sm:self-auto cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{openingPortal ? 'Abriendo portal…' : 'Gestionar suscripción en Stripe'}</span>
          </button>
        )}
      </div>

      {/* Feedback Banner */}
      {billingNotice && (
        <div
          role={billingNotice.type === 'error' ? 'alert' : 'status'}
          className={`p-4 rounded-xl border text-sm flex items-start gap-2.5 ${
            billingNotice.type === 'success'
              ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
              : billingNotice.type === 'error'
                ? 'bg-rose-50/70 border-rose-200 text-rose-900'
                : 'bg-zinc-50 border-zinc-200 text-zinc-800'
          }`}
        >
          {billingNotice.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" aria-hidden="true" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          )}
          <p>{billingNotice.message}</p>
        </div>
      )}

      {/* Demo mode notice */}
      {!saasTenant && (
        <div className="bg-white border border-zinc-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-zinc-950">
              Estás viendo el estudio en Modo Demo Local
            </p>
            <p className="text-xs text-zinc-600 mt-0.5">
              Crea tu cuenta SaaS con Google para guardar tu negocio en Firebase, obtener tu URL propia y activar un plan con Stripe.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenSaasSignUp}
            className="px-4 py-2 text-xs font-medium rounded-lg bg-[#7C2D4F] text-white hover:bg-[#64223F] whitespace-nowrap shrink-0 self-start sm:self-auto cursor-pointer"
          >
            Crear mi cuenta SaaS
          </button>
        </div>
      )}

      {/* Tenant Public Booking Link Card */}
      {publicPortalUrl && saasTenant && (
        <section className="bg-white border border-zinc-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-medium text-zinc-500">
              <Link2 className="w-3.5 h-3.5 text-[#7C2D4F]" aria-hidden="true" />
              <span>Enlace público exclusivo de {saasTenant.config.nombre_negocio}</span>
            </div>
            <p className="font-mono text-sm text-zinc-950 truncate mt-1">{publicPortalUrl}</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <CopyButton text={publicPortalUrl} label="Copiar enlace" variant="default" />
            <a
              href={publicPortalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-zinc-300 text-zinc-800 hover:bg-zinc-50 whitespace-nowrap"
            >
              <span>Abrir portal</span>
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            </a>
          </div>
        </section>
      )}

      {/* Current Plan & Live Quota Usage */}
      <section className="bg-white border border-zinc-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 pb-4 border-b border-zinc-100">
          <div>
            <p className="text-xs font-medium text-zinc-500">Suscripción actual</p>
            <h2 className="font-display text-xl font-semibold text-zinc-950 mt-0.5">
              {quotas.planName}
            </h2>
          </div>
          <div className="text-xs text-zinc-600">
            {quotas.isPaid ? (
              <span className="font-semibold text-emerald-700">
                Suscripción Pro activa · Todos los límites desbloqueados
              </span>
            ) : quotas.trialExpired ? (
              <span className="font-semibold text-rose-700">
                Prueba de 7 días vencida · Activa un plan para reanudar reservas
              </span>
            ) : (
              <span>
                Quedan{' '}
                <strong className="font-semibold text-zinc-950 tabular-nums">
                  {quotas.trialDaysRemaining} {quotas.trialDaysRemaining === 1 ? 'día' : 'días'}
                </strong>{' '}
                de prueba gratuita
              </span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {usageMeters.map((m) => {
            const limit = m.data.limit;
            const pct = limit ? Math.min(100, Math.round((m.data.current / limit) * 100)) : 100;
            const atLimit = limit !== null && m.data.current >= limit;
            const widthClass =
              limit === null || pct >= 95
                ? 'w-full'
                : pct >= 80
                  ? 'w-5/6'
                  : pct >= 65
                    ? 'w-2/3'
                    : pct >= 50
                      ? 'w-1/2'
                      : pct >= 33
                        ? 'w-1/3'
                        : pct >= 20
                          ? 'w-1/4'
                          : pct >= 8
                            ? 'w-1/6'
                            : pct > 0
                              ? 'w-1/12'
                              : 'w-0';

            return (
              <div key={m.label} className="p-4 rounded-lg bg-zinc-50 border border-zinc-200/80">
                <p className="text-xs text-zinc-500">{m.label}</p>
                <p className="mt-1.5 font-mono text-lg font-semibold text-zinc-950 tabular-nums">
                  {m.data.current}{' '}
                  <span className="text-xs font-sans font-normal text-zinc-500">
                    / {limit === null ? 'Ilimitado' : limit}
                  </span>
                </p>
                <div className="mt-2.5 h-1.5 w-full bg-zinc-200 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${widthClass} ${
                      limit === null
                        ? 'bg-emerald-600/70'
                        : atLimit
                          ? 'bg-rose-600'
                          : 'bg-[#7C2D4F]'
                    }`}
                  />
                </div>
              </div>
            );
          })}
        </div>

        {!quotas.isPaid && (
          <p className="text-xs text-zinc-500">
            En la Prueba Gratis de 7 días los códigos son de 6 caracteres y las plantillas de WhatsApp usan el formato base. Al activar Plan Mensual ($99 MXN) o Plan Anual ($999 MXN) se desbloquean inmediatamente los límites y la edición completa.
          </p>
        )}
      </section>

      {/* Stripe Configuration Guidance (only if Stripe secret key is not yet configured) */}
      {!stripeStatus.configured && (
        <div className="bg-zinc-50 border border-zinc-200 rounded-xl p-4 text-xs text-zinc-700 leading-relaxed">
          <p className="font-semibold text-zinc-900">Activación de cobros con Stripe</p>
          <p className="mt-1">
            La integración de suscripciones recurrentes en pesos mexicanos ya está conectada en el servidor. Para habilitar cobros reales con tarjeta, configura tu clave secreta de Stripe en los ajustes de entorno del proyecto.
          </p>
        </div>
      )}

      {/* Plans Upgrade Grid */}
      <SaasPlansSection
        compactHeader
        currentPlan={effectivePlan}
        isPaidActive={quotas.isPaid}
        busyPlan={busyPlan}
        stripeConfigured={stripeStatus.configured}
        onSelectPaidPlan={handleCheckout}
      />
    </div>
  );
}

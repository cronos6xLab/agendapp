import { Check, CreditCard, Lock } from 'lucide-react';
import { PlanId, SAAS_PLANS } from '../../utils/plans';

interface SaasPlansSectionProps {
  currentPlan?: PlanId;
  isPaidActive?: boolean;
  busyPlan?: PlanId | null;
  stripeConfigured?: boolean;
  onStartTrial?: () => void;
  onSelectPaidPlan: (planId: 'pro_monthly' | 'pro_annual') => void;
  compactHeader?: boolean;
}

const COMPARISON_ROWS: Array<{
  feature: string;
  trial: string;
  monthly: string;
  annual: string;
}> = [
  {
    feature: 'Reservas por mes',
    trial: 'Hasta 15 reservas',
    monthly: 'Ilimitadas',
    annual: 'Ilimitadas',
  },
  {
    feature: 'Servicios en catálogo',
    trial: 'Hasta 3 servicios',
    monthly: 'Ilimitados',
    annual: 'Ilimitados',
  },
  {
    feature: 'Especialistas en agenda',
    trial: 'Hasta 2 especialistas',
    monthly: 'Ilimitados',
    annual: 'Ilimitados',
  },
  {
    feature: 'Perfiles de clientes y códigos',
    trial: 'Hasta 25 clientes (6 car.)',
    monthly: 'Ilimitados (6 u 8 car.)',
    annual: 'Ilimitados (6 u 8 car.)',
  },
  {
    feature: 'Plantillas de WhatsApp',
    trial: 'Base (solo lectura)',
    monthly: '4 plantillas editables',
    annual: '4 plantillas editables',
  },
  {
    feature: 'Enlace público propio (?negocio=)',
    trial: 'Incluido por 7 días',
    monthly: 'Incluido',
    annual: 'Incluido',
  },
];

export function SaasPlansSection({
  currentPlan,
  isPaidActive = false,
  busyPlan = null,
  stripeConfigured = true,
  onStartTrial,
  onSelectPaidPlan,
  compactHeader = false,
}: SaasPlansSectionProps) {
  const trial = SAAS_PLANS.trial;
  const monthly = SAAS_PLANS.pro_monthly;
  const annual = SAAS_PLANS.pro_annual;

  return (
    <div className="space-y-8">
      {!compactHeader && (
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#7C2D4F]">
            Planes y precios en pesos mexicanos
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-zinc-950 mt-1.5">
            Empieza con 7 días gratis y crece sin límites
          </h2>
          <p className="text-sm text-zinc-600 mt-2 leading-relaxed">
            Cada negocio obtiene su propio portal público de reservas, acceso de clientes sin contraseña mediante código personal y panel Canvas Studio aislado en Firebase, con pagos recurrentes gestionados por Stripe.
          </p>
        </div>
      )}

      {/* 3 Plan Cards — Hairline discipline, zero floating badges/pills */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch">
        {/* Card 1: 7-Day Free Trial */}
        <article className="bg-white border border-zinc-200 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="font-display text-lg font-semibold text-zinc-950">{trial.name}</h3>
              {currentPlan === 'trial' && (
                <span className="text-xs font-semibold text-[#7C2D4F]">Plan actual</span>
              )}
            </div>
            <p className="text-xs text-zinc-500 mt-1">{trial.tagline}</p>

            <div className="mt-5 pb-5 border-b border-zinc-100">
              <div className="flex items-baseline gap-1.5">
                <span className="font-display text-3xl font-semibold tracking-tight text-zinc-950 tabular-nums">
                  $0
                </span>
                <span className="text-sm text-zinc-500">MXN · {trial.intervalLabel}</span>
              </div>
              <p className="text-xs text-zinc-500 mt-1.5">
                Sin tarjeta requerida. Funciones con límites de evaluación.
              </p>
            </div>

            <ul className="mt-5 space-y-2.5 text-sm text-zinc-700">
              {trial.highlights.map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-zinc-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-6 pt-4 border-t border-zinc-100">
            {currentPlan === 'trial' ? (
              <div className="w-full py-2.5 px-4 text-center text-xs font-medium text-zinc-500 bg-zinc-50 border border-zinc-200 rounded-lg">
                Prueba activa en tu estudio
              </div>
            ) : onStartTrial ? (
              <button
                type="button"
                onClick={onStartTrial}
                className="w-full py-2.5 px-4 text-sm font-medium rounded-lg border border-zinc-300 text-zinc-900 hover:bg-zinc-50 transition-colors cursor-pointer"
              >
                Comenzar prueba de 7 días
              </button>
            ) : (
              <div className="w-full py-2.5 px-4 text-center text-xs text-zinc-500">
                Incluido al crear cuenta nueva
              </div>
            )}
          </div>
        </article>

        {/* Card 2: Monthly $99 MXN */}
        <article className="bg-white border border-zinc-200 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="font-display text-lg font-semibold text-zinc-950">{monthly.name}</h3>
              {currentPlan === 'pro_monthly' && isPaidActive && (
                <span className="text-xs font-semibold text-emerald-700">Plan activo</span>
              )}
            </div>
            <p className="text-xs text-zinc-500 mt-1">{monthly.tagline}</p>

            <div className="mt-5 pb-5 border-b border-zinc-100">
              <div className="flex items-baseline gap-1.5">
                <span className="font-display text-3xl font-semibold tracking-tight text-zinc-950 tabular-nums">
                  ${monthly.priceMxn}
                </span>
                <span className="text-sm text-zinc-500">{monthly.intervalLabel}</span>
              </div>
              <p className="text-xs text-zinc-500 mt-1.5">
                Cancela cuando quieras desde tu portal de Stripe.
              </p>
            </div>

            <ul className="mt-5 space-y-2.5 text-sm text-zinc-700">
              {monthly.highlights.map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-[#7C2D4F] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-6 pt-4 border-t border-zinc-100">
            <button
              type="button"
              disabled={busyPlan !== null || (currentPlan === 'pro_monthly' && isPaidActive)}
              onClick={() => onSelectPaidPlan('pro_monthly')}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-medium rounded-lg bg-[#18181B] text-white hover:bg-zinc-800 disabled:opacity-50 transition-colors cursor-pointer"
            >
              <CreditCard className="w-4 h-4" aria-hidden="true" />
              <span>
                {busyPlan === 'pro_monthly'
                  ? 'Abriendo Stripe…'
                  : currentPlan === 'pro_monthly' && isPaidActive
                    ? 'Plan Mensual activo'
                    : 'Elegir Mensual · $99 MXN'}
              </span>
            </button>
          </div>
        </article>

        {/* Card 3: Annual $999 MXN — Explicitly highlights 2 months free */}
        <article className="bg-white border-2 border-[#7C2D4F] rounded-xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="font-display text-lg font-semibold text-zinc-950">{annual.name}</h3>
              <span className="text-xs font-semibold text-[#7C2D4F]">
                {currentPlan === 'pro_annual' && isPaidActive ? 'Plan activo' : '2 meses gratis'}
              </span>
            </div>
            <p className="text-xs text-zinc-500 mt-1">{annual.tagline}</p>

            <div className="mt-5 pb-5 border-b border-zinc-100">
              <div className="flex items-baseline gap-1.5">
                <span className="font-display text-3xl font-semibold tracking-tight text-zinc-950 tabular-nums">
                  ${annual.priceMxn}
                </span>
                <span className="text-sm text-zinc-500">{annual.intervalLabel}</span>
              </div>
              <p className="text-xs font-medium text-[#7C2D4F] mt-1.5">
                2 meses gratis · Equivalente a $83.25 MXN/mes (ahorras $189 MXN)
              </p>
            </div>

            <ul className="mt-5 space-y-2.5 text-sm text-zinc-700">
              {annual.highlights.map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-[#7C2D4F] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-6 pt-4 border-t border-zinc-100">
            <button
              type="button"
              disabled={busyPlan !== null || (currentPlan === 'pro_annual' && isPaidActive)}
              onClick={() => onSelectPaidPlan('pro_annual')}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-medium rounded-lg bg-[#7C2D4F] text-white hover:bg-[#64223F] disabled:opacity-50 transition-colors cursor-pointer"
            >
              <CreditCard className="w-4 h-4" aria-hidden="true" />
              <span>
                {busyPlan === 'pro_annual'
                  ? 'Abriendo Stripe…'
                  : currentPlan === 'pro_annual' && isPaidActive
                    ? 'Plan Anual activo'
                    : 'Elegir Anual · $999 MXN'}
              </span>
            </button>
          </div>
        </article>
      </div>

      {/* Concrete Limits Comparison Table */}
      <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-zinc-200 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-zinc-950">
            Comparativa de límites y funciones por plan
          </h3>
          <span className="inline-flex items-center gap-1.5 text-xs text-zinc-500">
            <Lock className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {stripeConfigured
                ? 'Pagos recurrentes protegidos por Stripe'
                : 'Facturación recurrente en MXN vía Stripe'}
            </span>
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-zinc-200 text-xs text-zinc-500 bg-zinc-50/70">
                <th className="py-3 px-5 font-medium">Capacidad</th>
                <th className="py-3 px-4 font-medium">Prueba 7 días ($0)</th>
                <th className="py-3 px-4 font-medium">Mensual ($99 MXN)</th>
                <th className="py-3 px-4 font-medium text-[#7C2D4F]">
                  Anual ($999 MXN · 2 meses gratis)
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {COMPARISON_ROWS.map((row) => (
                <tr key={row.feature} className="hover:bg-zinc-50/60">
                  <td className="py-3 px-5 font-medium text-zinc-900">{row.feature}</td>
                  <td className="py-3 px-4 text-zinc-600">{row.trial}</td>
                  <td className="py-3 px-4 text-zinc-900 font-medium">{row.monthly}</td>
                  <td className="py-3 px-4 text-zinc-950 font-medium">{row.annual}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

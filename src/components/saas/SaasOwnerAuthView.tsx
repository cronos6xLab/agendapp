import { FormEvent, useState } from 'react';
import { type User } from 'firebase/auth';
import { ArrowLeft, ArrowRight, Building2, LogOut, Plus } from 'lucide-react';
import { CreateTenantPayload } from '../../types';
import { normalizePrefix } from '../../utils/accessCode';
import { isValidTenantSlug, normalizeTenantSlug, PlanId } from '../../utils/plans';

interface OwnerTenantSummary {
  tenantId: string;
  slug: string;
  nombre_negocio: string;
  plan: PlanId;
}

interface SaasOwnerAuthViewProps {
  user: User | null;
  authReady: boolean;
  ownerTenants: OwnerTenantSummary[];
  loadingTenants: boolean;
  authError: string | null;
  onGoogleSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onCreateTenant: (payload: CreateTenantPayload) => Promise<{ ok: boolean; error?: string }>;
  onOpenTenant: (tenantId: string) => void;
  onOpenDemoAdmin: () => void;
  onBackToPortal: () => void;
}

export function SaasOwnerAuthView({
  user,
  authReady,
  ownerTenants,
  loadingTenants,
  authError,
  onGoogleSignIn,
  onSignOut,
  onCreateTenant,
  onOpenTenant,
  onOpenDemoAdmin,
  onBackToPortal,
}: SaasOwnerAuthViewProps) {
  const [signingIn, setSigningIn] = useState(false);
  const [showCreateForm, setShowCreateForm] = useState(false);

  // Onboarding form fields
  const [nombreNegocio, setNombreNegocio] = useState('');
  const [customSlug, setCustomSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [whatsapp, setWhatsapp] = useState('525512345678');
  const [direccion, setDireccion] = useState('');
  const [horario, setHorario] = useState('Lun – Sáb · 09:00 a 19:00');
  const [prefijo, setPrefijo] = useState('MS-');
  const [primerServicio, setPrimerServicio] = useState('Consulta o Sesión Inicial');
  const [precioServicio, setPrecioServicio] = useState(450);
  const [primerEspecialista, setPrimerEspecialista] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const effectiveSlug = normalizeTenantSlug(slugTouched ? customSlug : nombreNegocio);
  const originBase =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}`
      : 'https://tu-studio.app/';

  const handleGoogleClick = async () => {
    setSigningIn(true);
    try {
      await onGoogleSignIn();
    } finally {
      setSigningIn(false);
    }
  };

  const handleCreateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    if (!nombreNegocio.trim()) {
      setCreateError('Ingresa el nombre de tu negocio o estudio.');
      return;
    }
    if (!isValidTenantSlug(effectiveSlug)) {
      setCreateError(
        'El enlace público debe tener al menos 3 caracteres (solo letras minúsculas, números y guiones).'
      );
      return;
    }
    setCreating(true);
    const res = await onCreateTenant({
      nombre_negocio: nombreNegocio.trim(),
      slug: effectiveSlug,
      whatsapp_negocio: whatsapp.trim(),
      direccion: direccion.trim() || 'Dirección por confirmar',
      horario_general: horario.trim() || 'Lun – Sáb · 09:00 a 19:00',
      prefijo_codigo: normalizePrefix(prefijo || nombreNegocio.slice(0, 2)),
      primer_servicio: primerServicio.trim() || 'Sesión Principal',
      precio_servicio: Number(precioServicio) || 450,
      primer_especialista: primerEspecialista.trim() || user?.displayName || 'Especialista Principal',
    });
    setCreating(false);
    if (!res.ok) {
      setCreateError(res.error || 'No se pudo crear el espacio del negocio.');
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#FAFAF9] flex items-center justify-center px-4">
        <p className="text-sm text-zinc-500">Verificando sesión…</p>
      </div>
    );
  }

  // Case 1: Not logged in with Firebase Auth
  if (!user) {
    return (
      <div className="min-h-screen bg-[#FAFAF9] flex flex-col justify-center py-12 px-4 sm:px-6">
        <div className="max-w-lg w-full mx-auto bg-white border border-zinc-200 rounded-xl p-8">
          <button
            type="button"
            onClick={onBackToPortal}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 hover:text-zinc-950 mb-6 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Volver al Portal Público</span>
          </button>

          <p className="text-xs font-semibold uppercase tracking-wider text-[#7C2D4F]">
            Canvas Studio · Cuenta SaaS
          </p>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-zinc-950 mt-1.5">
            Crea tu estudio y empieza 7 días gratis
          </h1>
          <p className="mt-2 text-sm text-zinc-600 leading-relaxed">
            Inicia sesión con tu cuenta de Google para crear tu espacio propio en Firebase, obtener tu enlace público de reservas y gestionar tus planes con Stripe.
          </p>

          <div className="mt-6 space-y-3">
            <button
              type="button"
              disabled={signingIn}
              onClick={handleGoogleClick}
              className="w-full inline-flex items-center justify-center gap-2.5 py-3 px-4 text-sm font-medium rounded-lg bg-[#7C2D4F] text-white hover:bg-[#64223F] disabled:opacity-50 transition-colors cursor-pointer"
            >
              <span>{signingIn ? 'Conectando con Google…' : 'Continuar con Google'}</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>

            {authError && (
              <p role="alert" className="text-xs font-medium text-rose-700">
                {authError}
              </p>
            )}
          </div>

          <div className="mt-6 pt-5 border-t border-zinc-100 space-y-2 text-xs text-zinc-600">
            <p className="font-medium text-zinc-800">Incluido en tu prueba gratuita de 7 días:</p>
            <p>
              Hasta 15 reservas, 3 servicios, 2 especialistas y 25 clientes. Después elige Plan Mensual ($99 MXN/mes) o Plan Anual ($999 MXN/año con 2 meses gratis).
            </p>
          </div>

          <div className="mt-6 pt-5 border-t border-zinc-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span className="text-xs text-zinc-500">¿Solo quieres probar el panel antes de crear cuenta?</span>
            <button
              type="button"
              onClick={onOpenDemoAdmin}
              className="text-xs font-semibold text-[#7C2D4F] hover:underline whitespace-nowrap shrink-0 text-left sm:text-right cursor-pointer"
            >
              Abrir Demo Local (PIN 2026) →
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Case 2: Logged in and loading tenants
  if (loadingTenants) {
    return (
      <div className="min-h-screen bg-[#FAFAF9] flex items-center justify-center px-4">
        <p className="text-sm text-zinc-500">Cargando tu estudio en Firebase…</p>
      </div>
    );
  }

  const mustShowOnboarding = ownerTenants.length === 0 || showCreateForm;

  // Case 3: Logged in, show Studio Selector if user already owns studios and didn't request new studio form
  if (!mustShowOnboarding) {
    return (
      <div className="min-h-screen bg-[#FAFAF9] py-12 px-4 sm:px-6">
        <div className="max-w-2xl mx-auto space-y-6">
          <div className="flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={onBackToPortal}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 hover:text-zinc-950 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Portal Público</span>
            </button>
            <div className="flex items-center gap-3 text-xs text-zinc-500">
              <span>{user.email}</span>
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-1 text-zinc-700 hover:text-zinc-950 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Salir</span>
              </button>
            </div>
          </div>

          <div className="bg-white border border-zinc-200 rounded-xl p-6 sm:p-8 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h1 className="font-display text-2xl font-semibold text-zinc-950">Tus estudios</h1>
                <p className="text-sm text-zinc-500 mt-0.5">
                  Selecciona un negocio para abrir su panel Canvas Studio o crea uno nuevo.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateForm(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-zinc-300 text-zinc-800 hover:bg-zinc-50 self-start sm:self-auto cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Nuevo negocio</span>
              </button>
            </div>

            <div className="divide-y divide-zinc-200 border border-zinc-200 rounded-lg">
              {ownerTenants.map((t) => (
                <div
                  key={t.tenantId}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-3">
                    <Building2 className="w-5 h-5 text-[#7C2D4F] shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                      <p className="font-medium text-zinc-950">{t.nombre_negocio}</p>
                      <p className="text-xs font-mono text-zinc-500 mt-0.5">?negocio={t.slug}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenTenant(t.tenantId)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-[#7C2D4F] text-white hover:bg-[#64223F] self-start sm:self-auto cursor-pointer"
                  >
                    <span>Abrir Canvas Studio</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Case 4: 1-Minute Studio Onboarding Form
  return (
    <div className="min-h-screen bg-[#FAFAF9] py-10 px-4 sm:px-6">
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => (ownerTenants.length > 0 ? setShowCreateForm(false) : onBackToPortal())}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 hover:text-zinc-950 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{ownerTenants.length > 0 ? 'Volver a mis estudios' : 'Volver al Portal'}</span>
          </button>
          <div className="flex items-center gap-3 text-xs text-zinc-500">
            <span>{user.email}</span>
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1 text-zinc-700 hover:text-zinc-950 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Salir</span>
            </button>
          </div>
        </div>

        <form
          onSubmit={handleCreateSubmit}
          className="bg-white border border-zinc-200 rounded-xl p-6 sm:p-8 space-y-6"
        >
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#7C2D4F]">
              Paso único · Prueba Gratis de 7 días
            </p>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-zinc-950 mt-1">
              Configura tu negocio
            </h1>
            <p className="text-sm text-zinc-600 mt-1">
              Al finalizar recibirás tu portal público propio y acceso inmediato a tu panel Canvas Studio.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label
                htmlFor="onboard-name"
                className="block text-xs font-medium text-zinc-700 mb-1.5"
              >
                Nombre de tu negocio o estudio
              </label>
              <input
                id="onboard-name"
                type="text"
                required
                value={nombreNegocio}
                onChange={(e) => {
                  setNombreNegocio(e.target.value);
                  if (!slugTouched) {
                    const letters = e.target.value
                      .toUpperCase()
                      .replace(/[^A-Z]/g, '')
                      .slice(0, 2);
                    if (letters.length >= 2) setPrefijo(`${letters}-`);
                  }
                }}
                placeholder="Ej. Aura Brow & Skin Studio"
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-zinc-300 focus:outline-none focus:border-[#7C2D4F]"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="onboard-slug"
                className="block text-xs font-medium text-zinc-700 mb-1.5"
              >
                Enlace público de tus clientes
              </label>
              <input
                id="onboard-slug"
                type="text"
                required
                value={slugTouched ? customSlug : effectiveSlug}
                onChange={(e) => {
                  setSlugTouched(true);
                  setCustomSlug(e.target.value);
                }}
                placeholder="aura-brow-studio"
                className="w-full px-3.5 py-2 text-sm font-mono rounded-lg border border-zinc-300 focus:outline-none focus:border-[#7C2D4F]"
              />
              <p className="text-xs text-zinc-500 mt-1.5 break-all">
                URL de reservas:{' '}
                <span className="font-mono text-zinc-800">
                  {originBase}?negocio={effectiveSlug || 'tu-negocio'}
                </span>
              </p>
            </div>

            <div>
              <label
                htmlFor="onboard-wa"
                className="block text-xs font-medium text-zinc-700 mb-1.5"
              >
                WhatsApp del negocio (con lada)
              </label>
              <input
                id="onboard-wa"
                type="tel"
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                placeholder="525512345678"
                className="w-full px-3.5 py-2 text-sm font-mono rounded-lg border border-zinc-300 focus:outline-none focus:border-[#7C2D4F]"
              />
            </div>

            <div>
              <label
                htmlFor="onboard-prefix"
                className="block text-xs font-medium text-zinc-700 mb-1.5"
              >
                Prefijo de códigos de cliente
              </label>
              <input
                id="onboard-prefix"
                type="text"
                maxLength={5}
                value={prefijo}
                onChange={(e) => setPrefijo(e.target.value.toUpperCase())}
                placeholder="AU-"
                className="w-full px-3.5 py-2 text-sm font-mono uppercase rounded-lg border border-zinc-300 focus:outline-none focus:border-[#7C2D4F]"
              />
            </div>

            <div>
              <label
                htmlFor="onboard-dir"
                className="block text-xs font-medium text-zinc-700 mb-1.5"
              >
                Dirección
              </label>
              <input
                id="onboard-dir"
                type="text"
                value={direccion}
                onChange={(e) => setDireccion(e.target.value)}
                placeholder="Col. Roma Norte, CDMX"
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-zinc-300 focus:outline-none focus:border-[#7C2D4F]"
              />
            </div>

            <div>
              <label
                htmlFor="onboard-hours"
                className="block text-xs font-medium text-zinc-700 mb-1.5"
              >
                Horario general
              </label>
              <input
                id="onboard-hours"
                type="text"
                value={horario}
                onChange={(e) => setHorario(e.target.value)}
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-zinc-300 focus:outline-none focus:border-[#7C2D4F]"
              />
            </div>
          </div>

          <div className="pt-4 border-t border-zinc-100 grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label
                htmlFor="onboard-srv"
                className="block text-xs font-medium text-zinc-700 mb-1.5"
              >
                Tu primer servicio
              </label>
              <input
                id="onboard-srv"
                type="text"
                value={primerServicio}
                onChange={(e) => setPrimerServicio(e.target.value)}
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-zinc-300 focus:outline-none focus:border-[#7C2D4F]"
              />
            </div>
            <div>
              <label
                htmlFor="onboard-price"
                className="block text-xs font-medium text-zinc-700 mb-1.5"
              >
                Precio (MXN)
              </label>
              <input
                id="onboard-price"
                type="number"
                min={0}
                step={50}
                value={precioServicio}
                onChange={(e) => setPrecioServicio(Number(e.target.value))}
                className="w-full px-3.5 py-2 text-sm font-mono rounded-lg border border-zinc-300 focus:outline-none focus:border-[#7C2D4F]"
              />
            </div>
            <div className="sm:col-span-3">
              <label
                htmlFor="onboard-esp"
                className="block text-xs font-medium text-zinc-700 mb-1.5"
              >
                Primer especialista en agenda
              </label>
              <input
                id="onboard-esp"
                type="text"
                value={primerEspecialista}
                onChange={(e) => setPrimerEspecialista(e.target.value)}
                placeholder={user.displayName || 'Tu nombre o especialista principal'}
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-zinc-300 focus:outline-none focus:border-[#7C2D4F]"
              />
            </div>
          </div>

          {createError && (
            <p role="alert" className="text-xs font-medium text-rose-700">
              {createError}
            </p>
          )}

          <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-zinc-500">
              Activará automáticamente la Prueba Gratis de 7 días (sin cargos).
            </p>
            <button
              type="submit"
              disabled={creating}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium rounded-lg bg-[#7C2D4F] text-white hover:bg-[#64223F] disabled:opacity-50 cursor-pointer"
            >
              <span>{creating ? 'Creando estudio…' : 'Crear mi estudio gratis'}</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

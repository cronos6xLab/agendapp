import { FormEvent, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  CalendarOff,
  CreditCard,
  Lock,
  Menu,
  Scissors,
  Settings,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import {
  ConfigSistema,
  CrearReservaPayload,
  CrearReservaResponse,
  DatabaseState,
  Especialista,
  EstadoReserva,
  Excepcion,
  Servicio,
  StripeStatusResponse,
  TenantWorkspaceData,
} from '../../types';
import { evaluateTenantQuotas } from '../../utils/plans';
import { CopyButton } from '../CopyButton';
import { AdminAgendaView } from './AdminAgendaView';
import { AdminClientesView } from './AdminClientesView';
import { AdminCatalogsView } from './AdminCatalogsView';
import { AdminSettingsView } from './AdminSettingsView';
import { AdminBillingView } from './AdminBillingView';

export type AdminSection =
  | 'agenda'
  | 'clientes'
  | 'especialistas'
  | 'servicios'
  | 'excepciones'
  | 'facturacion'
  | 'ajustes';

interface CanvasStudioShellProps {
  workspace: DatabaseState | null;
  saasTenant: TenantWorkspaceData | null;
  ownerEmail?: string | null;
  adminPin: string | null;
  isDemoMode: boolean;
  pinError: string | null;
  initialSection?: AdminSection;
  stripeStatus: StripeStatusResponse;
  billingNotice: { type: 'success' | 'info' | 'error'; message: string } | null;
  onUnlock: (pin: string) => Promise<void>;
  onLockAndExit: () => void;
  onBackToPortal: () => void;
  onOpenSaasSignUp: () => void;
  onStartStripeCheckout: (planId: 'pro_monthly' | 'pro_annual') => Promise<void>;
  onOpenStripePortal: () => Promise<void>;
  onCreateManualBooking: (payload: CrearReservaPayload) => Promise<CrearReservaResponse>;
  onUpdateStatus: (codigoCita: string, estado: EstadoReserva) => Promise<void>;
  onSaveClientNotes: (codigoAcceso: string, notas: string, activo: boolean) => Promise<void>;
  onRegenerateClientCode: (
    codigoActual: string
  ) => Promise<{ ok: boolean; codigo_nuevo?: string; error?: string }>;
  onSaveEspecialista: (esp: Especialista) => Promise<{ ok: boolean; error?: string }>;
  onSaveServicio: (srv: Servicio) => Promise<{ ok: boolean; error?: string }>;
  onAddExcepcion: (exc: Excepcion) => Promise<void>;
  onDeleteExcepcion: (id: string) => Promise<void>;
  onSaveConfig: (updated: Partial<ConfigSistema>) => Promise<void>;
  onResetDemoData: () => Promise<void>;
}

const SECTION_LABELS: Record<AdminSection, string> = {
  agenda: 'Operación / Agenda y Reservas',
  clientes: 'Catálogos y Equipo / Clientes',
  especialistas: 'Catálogos y Equipo / Especialistas',
  servicios: 'Catálogos y Equipo / Servicios',
  excepciones: 'Catálogos y Equipo / Excepciones',
  facturacion: 'Suscripción / Plan y Facturación',
  ajustes: 'Sistema / Ajustes y Sistema',
};

export function CanvasStudioShell({
  workspace,
  saasTenant,
  ownerEmail,
  adminPin,
  isDemoMode,
  pinError,
  initialSection = 'agenda',
  stripeStatus,
  billingNotice,
  onUnlock,
  onLockAndExit,
  onBackToPortal,
  onOpenSaasSignUp,
  onStartStripeCheckout,
  onOpenStripePortal,
  onCreateManualBooking,
  onUpdateStatus,
  onSaveClientNotes,
  onRegenerateClientCode,
  onSaveEspecialista,
  onSaveServicio,
  onAddExcepcion,
  onDeleteExcepcion,
  onSaveConfig,
  onResetDemoData,
}: CanvasStudioShellProps) {
  const [pinInput, setPinInput] = useState('');
  const [unlocking, setUnlocking] = useState(false);
  const [activeSection, setActiveSection] = useState<AdminSection>(initialSection);
  const [openClientCode, setOpenClientCode] = useState<string | null>(null);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  useEffect(() => {
    setActiveSection(initialSection);
  }, [initialSection]);

  const handlePinSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!pinInput.trim()) return;
    setUnlocking(true);
    await onUnlock(pinInput.trim());
    setUnlocking(false);
  };

  // PIN Gate only applies when NOT logged in as a Firebase SaaS owner
  if (!saasTenant && (!adminPin || !workspace)) {
    return (
      <div className="min-h-screen bg-[#FAFAF9] flex flex-col items-center justify-center px-4 py-12">
        <div className="w-full max-w-md bg-white border border-zinc-200 rounded-xl p-8">
          <button
            type="button"
            onClick={onBackToPortal}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 hover:text-zinc-950 mb-6 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Volver al Portal Público</span>
          </button>

          <div className="flex items-center gap-2 text-[#7C2D4F] text-xs font-semibold mb-2">
            <Lock className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Panel Canvas Studio · Modo Demo Local</span>
          </div>
          <h1 className="font-display text-2xl font-semibold text-zinc-950">
            Acceso administrativo
          </h1>
          <p className="mt-1.5 text-sm text-zinc-600">
            Ingresa el PIN del estudio demo para explorar la gestión de reservas, clientes, notas internas y ajustes.
          </p>

          <form onSubmit={handlePinSubmit} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="admin-pin-input"
                className="block text-sm font-medium text-zinc-900 mb-1.5"
              >
                PIN de administrador
              </label>
              <input
                id="admin-pin-input"
                type="password"
                inputMode="numeric"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="Ingresa el PIN"
                className="w-full px-4 py-2.5 text-base font-mono tracking-widest rounded-lg border border-zinc-300 focus:outline-none focus:border-[#7C2D4F]"
              />
            </div>

            {pinError && (
              <p role="alert" className="text-xs font-medium text-rose-700">
                {pinError}
              </p>
            )}

            <button
              type="submit"
              disabled={unlocking || !pinInput.trim()}
              className="w-full py-2.5 px-4 text-sm font-medium rounded-lg bg-[#18181B] text-white hover:bg-zinc-800 disabled:opacity-50 transition-colors cursor-pointer"
            >
              {unlocking ? 'Verificando…' : 'Entrar a Canvas Studio'}
            </button>
          </form>

          {isDemoMode && (
            <div className="mt-5 pt-4 border-t border-zinc-100 flex items-center justify-between text-xs text-zinc-500">
              <span>
                PIN en Modo Demo Local:{' '}
                <span className="font-mono font-semibold text-zinc-800">2026</span>
              </span>
              <button
                type="button"
                onClick={() => setPinInput('2026')}
                className="font-medium text-[#7C2D4F] hover:underline cursor-pointer"
              >
                Autocompletar
              </button>
            </div>
          )}

          <div className="mt-4 pt-4 border-t border-zinc-100 text-center">
            <button
              type="button"
              onClick={onOpenSaasSignUp}
              className="text-xs font-medium text-[#7C2D4F] hover:underline cursor-pointer"
            >
              ¿Quieres tu propio negocio en la nube? Inicia sesión con Google →
            </button>
          </div>
        </div>
      </div>
    );
  }

  const activeWorkspace: DatabaseState | null = saasTenant ?? workspace;
  if (!activeWorkspace) return null;

  const quotas = saasTenant
    ? evaluateTenantQuotas({
        plan: saasTenant.plan,
        subscriptionStatus: saasTenant.subscriptionStatus,
        trialEndsAt: saasTenant.trialEndsAt,
        reservasEsteMes: saasTenant.reservas.length,
        serviciosCount: saasTenant.servicios.length,
        especialistasCount: saasTenant.especialistas.length,
        clientesCount: saasTenant.clientes.length,
      })
    : null;

  const publicTenantUrl =
    saasTenant && typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}?negocio=${encodeURIComponent(saasTenant.slug)}`
      : null;

  const navigateSection = (section: AdminSection) => {
    setActiveSection(section);
    setMobileSidebarOpen(false);
  };

  const navItemClass = (section: AdminSection) =>
    `w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
      activeSection === section
        ? 'bg-[#FDF2F6] text-[#7C2D4F]'
        : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950'
    }`;

  const sidebarContent = (
    <div className="flex flex-col h-full">
      <div className="h-16 px-5 flex items-center justify-between border-b border-zinc-200">
        <div className="min-w-0">
          <span className="font-display text-lg font-semibold tracking-tight text-zinc-950 block truncate">
            {saasTenant ? saasTenant.config.nombre_negocio : 'Canvas Studio'}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setMobileSidebarOpen(false)}
          aria-label="Cerrar menú lateral"
          className="lg:hidden p-1.5 rounded-md text-zinc-500 hover:bg-zinc-100 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav aria-label="Menú de Canvas Studio" className="flex-1 p-4 space-y-6 overflow-y-auto">
        <div>
          <p className="px-3 mb-2 text-xs font-medium text-zinc-400">Operación</p>
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => navigateSection('agenda')}
              className={navItemClass('agenda')}
            >
              <Calendar className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Agenda y Reservas</span>
            </button>
          </div>
        </div>

        <div>
          <p className="px-3 mb-2 text-xs font-medium text-zinc-400">Catálogos y Equipo</p>
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => navigateSection('clientes')}
              className={navItemClass('clientes')}
            >
              <Users className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Clientes</span>
            </button>
            <button
              type="button"
              onClick={() => navigateSection('especialistas')}
              className={navItemClass('especialistas')}
            >
              <UserCog className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Especialistas</span>
            </button>
            <button
              type="button"
              onClick={() => navigateSection('servicios')}
              className={navItemClass('servicios')}
            >
              <Scissors className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Servicios</span>
            </button>
            <button
              type="button"
              onClick={() => navigateSection('excepciones')}
              className={navItemClass('excepciones')}
            >
              <CalendarOff className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Excepciones</span>
            </button>
          </div>
        </div>

        <div>
          <p className="px-3 mb-2 text-xs font-medium text-zinc-400">Cuenta y Sistema</p>
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => navigateSection('facturacion')}
              className={navItemClass('facturacion')}
            >
              <CreditCard className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Plan y Facturación</span>
            </button>
            <button
              type="button"
              onClick={() => navigateSection('ajustes')}
              className={navItemClass('ajustes')}
            >
              <Settings className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Ajustes y Sistema</span>
            </button>
          </div>
        </div>
      </nav>

      <div className="p-4 border-t border-zinc-200 space-y-2">
        {ownerEmail && (
          <p className="text-[11px] text-zinc-500 truncate px-1" title={ownerEmail}>
            {ownerEmail}
          </p>
        )}
        <button
          type="button"
          onClick={onBackToPortal}
          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-zinc-300 text-zinc-800 hover:bg-zinc-50 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Ir al Portal Público</span>
        </button>
        <button
          type="button"
          onClick={onLockAndExit}
          className="w-full py-1.5 text-xs text-zinc-500 hover:text-zinc-900 cursor-pointer"
        >
          {saasTenant ? 'Cerrar sesión de cuenta' : 'Cerrar sesión admin'}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#FAFAF9] flex">
      {/* Desktop Sidebar (256px) */}
      <aside className="hidden lg:block w-64 shrink-0 bg-white border-r border-zinc-200 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Sidebar Overlay */}
      {mobileSidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 bg-white h-full border-r border-zinc-200">{sidebarContent}</div>
          <button
            type="button"
            aria-label="Cerrar menú"
            onClick={() => setMobileSidebarOpen(false)}
            className="flex-1 bg-zinc-950/40"
          />
        </div>
      )}

      {/* Main Content Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 h-16 bg-white/95 backdrop-blur-sm border-b border-zinc-200 px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label="Abrir navegación de Canvas Studio"
              className="lg:hidden p-2 rounded-lg text-zinc-700 hover:bg-zinc-100 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <p className="text-sm text-zinc-600 truncate">{SECTION_LABELS[activeSection]}</p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {publicTenantUrl ? (
              <CopyButton text={publicTenantUrl} label="Copiar enlace público" variant="default" />
            ) : (
              <span className="hidden sm:inline text-xs text-zinc-500">Demo Local</span>
            )}
            <button
              type="button"
              onClick={onBackToPortal}
              className="px-3.5 py-1.5 text-xs font-medium rounded-lg border border-zinc-300 text-zinc-800 hover:bg-zinc-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Ver Portal Público
            </button>
          </div>
        </header>

        {/* Compact Trial Bar when SaaS tenant is on 7-day free trial */}
        {quotas && !quotas.isPaid && activeSection !== 'facturacion' && (
          <div className="bg-white border-b border-zinc-200 px-4 sm:px-8 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <p className="text-zinc-700">
              {quotas.trialExpired ? (
                <span className="font-semibold text-rose-700">
                  Tu prueba de 7 días finalizó. Activa Plan Mensual ($99 MXN) o Plan Anual ($999 MXN · 2 meses gratis) para reactivar reservas.
                </span>
              ) : (
                <>
                  <strong className="font-semibold text-zinc-950">Prueba Gratis:</strong> quedan{' '}
                  <span className="font-mono font-semibold tabular-nums">
                    {quotas.trialDaysRemaining}
                  </span>{' '}
                  {quotas.trialDaysRemaining === 1 ? 'día' : 'días'} · Reservas{' '}
                  <span className="font-mono tabular-nums">
                    {quotas.reservas.current}/{quotas.reservas.limit}
                  </span>{' '}
                  · Servicios{' '}
                  <span className="font-mono tabular-nums">
                    {quotas.servicios.current}/{quotas.servicios.limit}
                  </span>
                </>
              )}
            </p>
            <button
              type="button"
              onClick={() => setActiveSection('facturacion')}
              className="font-semibold text-[#7C2D4F] hover:underline whitespace-nowrap cursor-pointer"
            >
              Actualizar a Pro ($99 MXN/mes) →
            </button>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-8 max-w-6xl w-full mx-auto">
          {activeSection === 'agenda' && (
            <AdminAgendaView
              reservas={activeWorkspace.reservas}
              clientes={activeWorkspace.clientes}
              servicios={activeWorkspace.servicios}
              especialistas={activeWorkspace.especialistas}
              excepciones={activeWorkspace.excepciones}
              config={activeWorkspace.config}
              adminPin={adminPin || ''}
              tenantSlug={saasTenant?.slug}
              onCreateManualBooking={onCreateManualBooking}
              onUpdateStatus={onUpdateStatus}
              onOpenClientProfile={(code) => {
                setOpenClientCode(code);
                setActiveSection('clientes');
              }}
            />
          )}

          {activeSection === 'clientes' && (
            <AdminClientesView
              clientes={activeWorkspace.clientes}
              reservas={activeWorkspace.reservas}
              historial={activeWorkspace.historial}
              config={activeWorkspace.config}
              tenantSlug={saasTenant?.slug}
              initialOpenCode={openClientCode}
              onClearInitialOpenCode={() => setOpenClientCode(null)}
              onSaveNotes={onSaveClientNotes}
              onRegenerateCode={onRegenerateClientCode}
            />
          )}

          {(activeSection === 'especialistas' ||
            activeSection === 'servicios' ||
            activeSection === 'excepciones') && (
            <AdminCatalogsView
              section={activeSection}
              especialistas={activeWorkspace.especialistas}
              servicios={activeWorkspace.servicios}
              excepciones={activeWorkspace.excepciones}
              config={activeWorkspace.config}
              maxServicios={quotas ? quotas.servicios.limit : null}
              maxEspecialistas={quotas ? quotas.especialistas.limit : null}
              onOpenBilling={() => setActiveSection('facturacion')}
              onSaveEspecialista={onSaveEspecialista}
              onSaveServicio={onSaveServicio}
              onAddExcepcion={onAddExcepcion}
              onDeleteExcepcion={onDeleteExcepcion}
            />
          )}

          {activeSection === 'facturacion' && (
            <AdminBillingView
              saasTenant={saasTenant}
              reservasCount={activeWorkspace.reservas.length}
              serviciosCount={activeWorkspace.servicios.length}
              especialistasCount={activeWorkspace.especialistas.length}
              clientesCount={activeWorkspace.clientes.length}
              stripeStatus={stripeStatus}
              billingNotice={billingNotice}
              onStartStripeCheckout={onStartStripeCheckout}
              onOpenStripePortal={onOpenStripePortal}
              onOpenSaasSignUp={onOpenSaasSignUp}
            />
          )}

          {activeSection === 'ajustes' && (
            <AdminSettingsView
              config={activeWorkspace.config}
              isSaasMode={Boolean(saasTenant)}
              tenantSlug={saasTenant?.slug}
              allowCodeLength8={quotas ? quotas.allowCodeLength8 : true}
              allowCustomWhatsAppTemplates={quotas ? quotas.allowCustomWhatsAppTemplates : true}
              onOpenBilling={() => setActiveSection('facturacion')}
              onSaveConfig={onSaveConfig}
              onResetDemoData={onResetDemoData}
            />
          )}
        </main>
      </div>
    </div>
  );
}

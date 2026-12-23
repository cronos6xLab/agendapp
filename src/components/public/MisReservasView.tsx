import { FormEvent, useMemo, useState } from 'react';
import {
  Calendar,
  CalendarClock,
  Download,
  ExternalLink,
  KeyRound,
  LogOut,
  MessageCircle,
  X,
} from 'lucide-react';
import {
  ClientePublico,
  ConfigSistema,
  Especialista,
  Excepcion,
  HistorialItem,
  Reserva,
} from '../../types';
import {
  buildMagicLink,
  buildWhatsAppUrl,
} from '../../utils/accessCode';
import {
  addDaysISO,
  buildGoogleCalendarUrl,
  downloadICSFile,
  formatCurrency,
  formatDateES,
  getAvailableTimeSlots,
  getTodayISO,
  OccupiedSlot,
} from '../../utils/calendar';
import { CopyButton } from '../CopyButton';
import { StatusText } from '../StatusText';

interface MisReservasViewProps {
  config: Omit<ConfigSistema, 'admin_pin'>;
  especialistas: Especialista[];
  excepciones: Excepcion[];
  ocupados: OccupiedSlot[];
  demoCodes?: Array<{ codigo_acceso: string; nombre: string }>;
  cliente: ClientePublico | null;
  proximasCitas: Reserva[];
  historial: HistorialItem[];
  loginError: string | null;
  isLoading: boolean;
  onLogin: (codigo: string) => Promise<void>;
  onLogout: () => void;
  onReagendar: (codigoCita: string, nuevaFecha: string, nuevaHora: string) => Promise<string | null>;
  onCancelar: (codigoCita: string, motivo: string) => Promise<string | null>;
  onGoToBooking: () => void;
}

export function MisReservasView({
  config,
  especialistas,
  excepciones,
  ocupados,
  demoCodes,
  cliente,
  proximasCitas,
  historial,
  loginError,
  isLoading,
  onLogin,
  onLogout,
  onReagendar,
  onCancelar,
  onGoToBooking,
}: MisReservasViewProps) {
  const [codeInput, setCodeInput] = useState('');
  const [activeBlock, setActiveBlock] = useState<'proximas' | 'historial'>('proximas');

  // Reschedule modal state
  const [rescheduleTarget, setRescheduleTarget] = useState<Reserva | null>(null);
  const [newDate, setNewDate] = useState('');
  const [newTime, setNewTime] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  // Cancel modal state
  const [cancelTarget, setCancelTarget] = useState<Reserva | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!codeInput.trim()) return;
    await onLogin(codeInput);
  };

  const forgotWhatsAppUrl = buildWhatsAppUrl(
    config.whatsapp_negocio,
    `Hola ${config.nombre_negocio}, olvidé mi código de acceso de cliente para consultar mis reservas. ¿Podrían ayudarme a recuperarlo?`
  );

  const openReschedule = (reserva: Reserva) => {
    setActionError(null);
    setRescheduleTarget(reserva);
    setNewDate(reserva.fecha);
    setNewTime('');
  };

  const availableRescheduleSlots = useMemo(() => {
    if (!rescheduleTarget || !newDate) return [];
    const esp = especialistas.find((e) => e.id === rescheduleTarget.especialista_id);
    if (!esp) return [];
    return getAvailableTimeSlots({
      fecha: newDate,
      especialista: esp,
      duracionMin: rescheduleTarget.duracion_min,
      ocupados,
      excepciones,
      excludeCodigoCita: rescheduleTarget.codigo_cita,
    });
  }, [rescheduleTarget, newDate, especialistas, ocupados, excepciones]);

  const confirmReschedule = async () => {
    if (!rescheduleTarget || !newDate || !newTime) return;
    setActionBusy(true);
    setActionError(null);
    const err = await onReagendar(rescheduleTarget.codigo_cita, newDate, newTime);
    setActionBusy(false);
    if (err) {
      setActionError(err);
    } else {
      setRescheduleTarget(null);
    }
  };

  const confirmCancel = async () => {
    if (!cancelTarget) return;
    setActionBusy(true);
    setActionError(null);
    const err = await onCancelar(cancelTarget.codigo_cita, cancelReason);
    setActionBusy(false);
    if (err) {
      setActionError(err);
    } else {
      setCancelTarget(null);
      setCancelReason('');
    }
  };

  // ============================================================================
  // UNAUTHENTICATED VIEW — Single-field Client Access Code Login
  // ============================================================================
  if (!cliente) {
    const examplePlaceholder =
      config.longitud_codigo === 8
        ? `Ej. ${config.prefijo_codigo}K7M9-P2W4`
        : `Ej. ${config.prefijo_codigo}K7M9-P2`;

    return (
      <section className="max-w-xl mx-auto px-4 sm:px-6 py-12 sm:py-16">
        <div className="bg-white border border-zinc-200 rounded-xl p-6 sm:p-10">
          <div className="mb-8">
            <p className="text-xs font-medium text-[#7C2D4F] mb-2">
              Acceso rápido sin contraseña
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-zinc-950 text-balance">
              Consulta tus reservas e historial
            </h1>
            <p className="mt-2.5 text-sm text-zinc-600 leading-relaxed">
              Ingresa tu código personal de cliente para ver tus próximas citas, reagendar o consultar tu historial desde cualquier dispositivo.
            </p>
          </div>

          <form onSubmit={handleLoginSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="codigo-acceso-input"
                className="block text-sm font-medium text-zinc-900 mb-1.5"
              >
                Ingresa tu código de cliente
              </label>
              <input
                id="codigo-acceso-input"
                name="codigo_acceso"
                type="text"
                autoComplete="off"
                spellCheck={false}
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value)}
                placeholder={examplePlaceholder}
                className="w-full px-4 py-3 text-base font-mono tracking-wider uppercase rounded-lg border border-zinc-300 bg-white text-zinc-950 placeholder:text-zinc-400 placeholder:normal-case placeholder:tracking-normal focus:outline-none focus:border-[#7C2D4F] focus:ring-2 focus:ring-[#7C2D4F]/15"
              />
            </div>

            {loginError && (
              <div
                role="alert"
                className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-800 leading-relaxed"
              >
                {loginError}
              </div>
            )}

            <button
              type="submit"
              disabled={isLoading || !codeInput.trim()}
              className="w-full py-3 px-4 rounded-lg bg-[#7C2D4F] text-white text-sm font-medium hover:bg-[#64223F] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              {isLoading ? 'Verificando código…' : 'Ver mis reservas'}
            </button>
          </form>

          <div className="mt-7 pt-6 border-t border-zinc-200 space-y-3 text-sm">
            <p className="text-zinc-600">
              ¿Primera vez aquí? Al agendar tu cita recibirás tu código automáticamente.{' '}
              <button
                type="button"
                onClick={onGoToBooking}
                className="font-medium text-zinc-950 underline underline-offset-4 hover:text-[#7C2D4F] cursor-pointer"
              >
                Agendar ahora
              </button>
            </p>
            <p>
              <a
                href={forgotWhatsAppUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-medium text-[#7C2D4F] hover:text-[#64223F] underline underline-offset-4"
              >
                <MessageCircle className="w-4 h-4" aria-hidden="true" />
                <span>¿Olvidaste tu código? Escríbenos por WhatsApp</span>
              </a>
            </p>
          </div>

          {config.modo_backend === 'demo' && demoCodes && demoCodes.length > 0 && (
            <div className="mt-6 pt-5 border-t border-zinc-100">
              <p className="text-xs text-zinc-500 mb-2.5">
                Modo Demo Local activo — códigos de prueba disponibles:
              </p>
              <div className="flex flex-wrap gap-2">
                {demoCodes.map((demo) => (
                  <div
                    key={demo.codigo_acceso}
                    className="inline-flex items-center gap-1.5 bg-zinc-50 border border-zinc-200 rounded-md pl-2.5 pr-1 py-1"
                  >
                    <button
                      type="button"
                      onClick={() => setCodeInput(demo.codigo_acceso)}
                      className="text-xs font-mono font-medium text-zinc-800 hover:text-[#7C2D4F] cursor-pointer"
                      title={`Usar código de ${demo.nombre}`}
                    >
                      {demo.codigo_acceso}
                    </button>
                    <span className="text-xs text-zinc-400">·</span>
                    <span className="text-xs text-zinc-500">{demo.nombre.split(' ')[0]}</span>
                    <CopyButton
                      text={demo.codigo_acceso}
                      variant="icon"
                      ariaLabel={`Copiar código de prueba ${demo.codigo_acceso}`}
                    />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>
    );
  }

  // ============================================================================
  // AUTHENTICATED VIEW — Client Dashboard ("Hola, {nombre}")
  // ============================================================================
  const magicLink = buildMagicLink(cliente.codigo_acceso);

  return (
    <section className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-10">
      {/* Compact Client Session Header */}
      <div className="bg-white border border-zinc-200 rounded-xl p-5 sm:p-6 mb-8">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-semibold tracking-tight text-zinc-950">
              Hola, {cliente.nombre}
            </h1>
            <p className="mt-1 text-xs text-zinc-500 tabular-nums">
              {[
                cliente.telefono,
                cliente.correo,
                `${cliente.total_citas} ${cliente.total_citas === 1 ? 'cita registrada' : 'citas registradas'}`,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>

          <div className="flex flex-wrap lg:flex-nowrap items-center gap-2 shrink-0">
            <div className="inline-flex items-center gap-2 pl-3 pr-1.5 py-1 rounded-lg bg-zinc-50 border border-zinc-200">
              <KeyRound className="w-3.5 h-3.5 text-[#7C2D4F] shrink-0" aria-hidden="true" />
              <span className="font-mono text-sm font-semibold tracking-wide text-zinc-950">
                {cliente.codigo_acceso}
              </span>
              <CopyButton
                text={cliente.codigo_acceso}
                label="Copiar"
                variant="subtle"
                ariaLabel={`Copiar tu código ${cliente.codigo_acceso}`}
              />
            </div>

            <CopyButton
              text={magicLink}
              label="Copiar enlace"
              copiedLabel="Enlace copiado"
              variant="default"
              ariaLabel="Copiar enlace directo a Mis reservas"
            />

            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-zinc-300 text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Cambiar código / Cerrar sesión</span>
            </button>
          </div>
        </div>
      </div>

      {/* Tabs + Primary Action */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div
          role="tablist"
          aria-label="Secciones de tus citas"
          className="inline-flex items-center gap-1 p-1 bg-zinc-100 rounded-lg self-start"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeBlock === 'proximas'}
            onClick={() => setActiveBlock('proximas')}
            className={`px-4 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeBlock === 'proximas'
                ? 'bg-white text-zinc-950 shadow-xs'
                : 'text-zinc-600 hover:text-zinc-950'
            }`}
          >
            Próximas citas ({proximasCitas.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeBlock === 'historial'}
            onClick={() => setActiveBlock('historial')}
            className={`px-4 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeBlock === 'historial'
                ? 'bg-white text-zinc-950 shadow-xs'
                : 'text-zinc-600 hover:text-zinc-950'
            }`}
          >
            Historial completo ({historial.length})
          </button>
        </div>

        <button
          type="button"
          onClick={onGoToBooking}
          className="inline-flex items-center justify-center px-4 py-2 text-sm font-medium rounded-lg bg-[#7C2D4F] text-white hover:bg-[#64223F] transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
        >
          Agendar nueva cita
        </button>
      </div>

      {/* TAB 1: Próximas citas */}
      {activeBlock === 'proximas' && (
        <div className="space-y-4">
          {proximasCitas.length === 0 ? (
            <div className="bg-white border border-zinc-200 rounded-xl p-10 text-center">
              <p className="font-display text-lg font-medium text-zinc-950">
                No tienes próximas citas agendadas
              </p>
              <p className="mt-1.5 text-sm text-zinc-500">
                Tu nueva reserva se vinculará automáticamente a tu código{' '}
                <span className="font-mono font-medium text-zinc-800">{cliente.codigo_acceso}</span>.
              </p>
              <button
                type="button"
                onClick={onGoToBooking}
                className="mt-5 inline-flex items-center justify-center px-5 py-2.5 text-sm font-medium rounded-lg bg-[#7C2D4F] text-white hover:bg-[#64223F] transition-colors cursor-pointer"
              >
                Agendar una cita
              </button>
            </div>
          ) : (
            proximasCitas.map((reserva) => (
              <article
                key={reserva.codigo_cita}
                className="bg-white border border-zinc-200 rounded-xl p-5 sm:p-6"
              >
                <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-zinc-500">
                      <span className="font-mono font-medium text-zinc-700">
                        Folio {reserva.codigo_cita}
                      </span>
                      <span aria-hidden="true">·</span>
                      <StatusText estado={reserva.estado} />
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{reserva.duracion_min} min</span>
                    </div>
                    <h2 className="font-display text-lg font-semibold text-zinc-950">
                      {reserva.servicio_nombre}
                    </h2>
                    <p className="text-sm text-zinc-600">
                      Con <span className="font-medium text-zinc-900">{reserva.especialista_nombre}</span>
                      {' · '}
                      <span>{formatDateES(reserva.fecha)}</span> a las{' '}
                      <span className="font-mono font-medium text-zinc-900 tabular-nums">
                        {reserva.hora}
                      </span>
                    </p>
                    {reserva.notas && (
                      <p className="text-xs text-zinc-500 pt-1">Nota: {reserva.notas}</p>
                    )}
                  </div>

                  <div className="text-left lg:text-right shrink-0">
                    <p className="font-mono text-base font-semibold text-zinc-950 tabular-nums">
                      {formatCurrency(reserva.precio, config.moneda)}
                    </p>
                    <p className="text-xs text-zinc-500 mt-0.5">{config.direccion}</p>
                  </div>
                </div>

                <div className="mt-5 pt-4 border-t border-zinc-100 flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => openReschedule(reserva)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-zinc-300 bg-white text-zinc-900 hover:bg-zinc-50 transition-colors cursor-pointer"
                  >
                    <CalendarClock className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Reagendar</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setActionError(null);
                      setCancelTarget(reserva);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-zinc-300 bg-white text-rose-700 hover:bg-rose-50 hover:border-rose-200 transition-colors cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Cancelar</span>
                  </button>

                  <a
                    href={buildGoogleCalendarUrl(reserva, config.nombre_negocio, config.direccion)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950 transition-colors"
                  >
                    <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Google Calendar</span>
                    <ExternalLink className="w-3 h-3 text-zinc-400" aria-hidden="true" />
                  </a>

                  <button
                    type="button"
                    onClick={() =>
                      downloadICSFile(reserva, config.nombre_negocio, config.direccion)
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950 transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Descargar .ics</span>
                  </button>
                </div>
              </article>
            ))
          )}
        </div>
      )}

      {/* TAB 2: Historial completo */}
      {activeBlock === 'historial' && (
        <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden">
          {historial.length === 0 ? (
            <div className="p-10 text-center">
              <p className="font-display text-lg font-medium text-zinc-950">
                Aún no hay movimientos en tu historial
              </p>
              <p className="mt-1 text-sm text-zinc-500">
                Aquí verás tus citas completadas, finalizadas automáticamente, reagendadas y canceladas.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-zinc-100">
              {historial.map((item) => (
                <div
                  key={item.id}
                  className="p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-500">
                      <span className="font-mono font-medium text-zinc-700">
                        {item.codigo_cita}
                      </span>
                      <span aria-hidden="true">·</span>
                      <StatusText estado={item.estado} />
                      <span aria-hidden="true">·</span>
                      <span>{formatDateES(item.fecha)}</span>
                      <span className="font-mono tabular-nums">{item.hora}</span>
                    </div>
                    <p className="text-sm font-semibold text-zinc-950">{item.servicio_nombre}</p>
                    <p className="text-xs text-zinc-500">
                      {item.especialista_nombre} · {item.detalle}
                    </p>
                  </div>
                  <div className="font-mono text-sm font-medium text-zinc-800 tabular-nums shrink-0">
                    {formatCurrency(item.precio, config.moneda)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Reschedule Modal */}
      {rescheduleTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reagendar-modal-title"
          className="fixed inset-0 z-50 bg-zinc-950/45 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-zinc-200 rounded-xl w-full max-w-md p-6">
            <div className="flex items-start justify-between gap-4 mb-5">
              <div>
                <h2
                  id="reagendar-modal-title"
                  className="font-display text-lg font-semibold text-zinc-950"
                >
                  Reagendar cita {rescheduleTarget.codigo_cita}
                </h2>
                <p className="text-xs text-zinc-500 mt-0.5">
                  {rescheduleTarget.servicio_nombre} · {rescheduleTarget.especialista_nombre}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRescheduleTarget(null)}
                aria-label="Cerrar ventana"
                className="p-1.5 rounded-md text-zinc-500 hover:bg-zinc-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label
                  htmlFor="reagendar-fecha"
                  className="block text-xs font-medium text-zinc-700 mb-1.5"
                >
                  Nueva fecha
                </label>
                <input
                  id="reagendar-fecha"
                  type="date"
                  min={getTodayISO()}
                  max={addDaysISO(getTodayISO(), 60)}
                  value={newDate}
                  onChange={(e) => {
                    setNewDate(e.target.value);
                    setNewTime('');
                  }}
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-zinc-300 focus:outline-none focus:border-[#7C2D4F]"
                />
              </div>

              <div>
                <p className="text-xs font-medium text-zinc-700 mb-2">Horarios disponibles</p>
                {availableRescheduleSlots.length === 0 ? (
                  <p className="text-xs text-zinc-500 py-3">
                    No hay horarios disponibles en esa fecha. Prueba con otro día.
                  </p>
                ) : (
                  <div className="grid grid-cols-4 gap-2 max-h-44 overflow-y-auto">
                    {availableRescheduleSlots.map((slot) => (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => setNewTime(slot)}
                        className={`py-2 text-xs font-mono rounded-lg border transition-colors cursor-pointer ${
                          newTime === slot
                            ? 'bg-[#7C2D4F] text-white border-[#7C2D4F]'
                            : 'bg-white text-zinc-800 border-zinc-200 hover:border-zinc-400'
                        }`}
                      >
                        {slot}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {actionError && (
                <p role="alert" className="text-xs text-rose-700">
                  {actionError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setRescheduleTarget(null)}
                  className="px-4 py-2 text-sm font-medium rounded-lg border border-zinc-300 text-zinc-700 hover:bg-zinc-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={!newDate || !newTime || actionBusy}
                  onClick={confirmReschedule}
                  className="px-4 py-2 text-sm font-medium rounded-lg bg-[#7C2D4F] text-white hover:bg-[#64223F] disabled:opacity-50 cursor-pointer"
                >
                  {actionBusy ? 'Guardando…' : 'Confirmar cambio'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Cancel Modal */}
      {cancelTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="cancelar-modal-title"
          className="fixed inset-0 z-50 bg-zinc-950/45 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-zinc-200 rounded-xl w-full max-w-md p-6">
            <h2
              id="cancelar-modal-title"
              className="font-display text-lg font-semibold text-zinc-950"
            >
              Cancelar cita {cancelTarget.codigo_cita}
            </h2>
            <p className="text-sm text-zinc-600 mt-1.5">
              ¿Deseas cancelar tu cita de{' '}
              <span className="font-medium text-zinc-900">{cancelTarget.servicio_nombre}</span> el{' '}
              {formatDateES(cancelTarget.fecha)} a las {cancelTarget.hora}? Quedará registrada en tu
              historial.
            </p>

            <div className="mt-4">
              <label
                htmlFor="cancelar-motivo"
                className="block text-xs font-medium text-zinc-700 mb-1.5"
              >
                Motivo (opcional)
              </label>
              <input
                id="cancelar-motivo"
                type="text"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Ej. Cambio de planes"
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-zinc-300 focus:outline-none focus:border-[#7C2D4F]"
              />
            </div>

            {actionError && (
              <p role="alert" className="mt-3 text-xs text-rose-700">
                {actionError}
              </p>
            )}

            <div className="flex items-center justify-end gap-2.5 mt-6">
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="px-4 py-2 text-sm font-medium rounded-lg border border-zinc-300 text-zinc-700 hover:bg-zinc-50 cursor-pointer"
              >
                Mantener cita
              </button>
              <button
                type="button"
                disabled={actionBusy}
                onClick={confirmCancel}
                className="px-4 py-2 text-sm font-medium rounded-lg bg-rose-700 text-white hover:bg-rose-800 disabled:opacity-50 cursor-pointer"
              >
                {actionBusy ? 'Cancelando…' : 'Confirmar cancelación'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

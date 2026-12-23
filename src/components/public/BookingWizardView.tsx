import { FormEvent, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  KeyRound,
  MessageCircle,
  UserCheck,
} from 'lucide-react';
import {
  ClientePublico,
  ConfigSistema,
  CrearReservaPayload,
  CrearReservaResponse,
  Especialista,
  Excepcion,
  Servicio,
} from '../../types';
import {
  buildMagicLink,
  buildWhatsAppUrl,
  renderWhatsAppTemplate,
} from '../../utils/accessCode';
import {
  addDaysISO,
  formatCurrency,
  formatDateES,
  getAvailableTimeSlots,
  getTodayISO,
  OccupiedSlot,
} from '../../utils/calendar';
import { CopyButton } from '../CopyButton';

const STUDIO_BANNER_SRC = '/src/assets/images/velvet_studio_interior_1798050041501.jpg';

interface BookingWizardViewProps {
  config: Omit<ConfigSistema, 'admin_pin'>;
  servicios: Servicio[];
  especialistas: Especialista[];
  excepciones: Excepcion[];
  ocupados: OccupiedSlot[];
  initialServiceId?: string;
  loggedClient: ClientePublico | null;
  onVerifyExistingCode: (codigo: string) => Promise<{ ok: boolean; error?: string }>;
  onCreateReservation: (payload: CrearReservaPayload) => Promise<CrearReservaResponse>;
  onOpenMyBookingsWithCode: (codigoAcceso: string) => Promise<void>;
}

export function BookingWizardView({
  config,
  servicios,
  especialistas,
  excepciones,
  ocupados,
  initialServiceId,
  loggedClient,
  onVerifyExistingCode,
  onCreateReservation,
  onOpenMyBookingsWithCode,
}: BookingWizardViewProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [selectedServiceId, setSelectedServiceId] = useState<string>(
    initialServiceId || servicios[0]?.id || ''
  );
  const [selectedSpecialistId, setSelectedSpecialistId] = useState<string>(
    especialistas[0]?.id || ''
  );
  const [selectedDate, setSelectedDate] = useState<string>(addDaysISO(getTodayISO(), 1));
  const [selectedTime, setSelectedTime] = useState<string>('');

  // Step 3 form fields
  const [nombre, setNombre] = useState('');
  const [telefono, setTelefono] = useState('');
  const [correo, setCorreo] = useState('');
  const [notas, setNotas] = useState('');

  // Optional existing code linking when not logged in
  const [showExistingCodeBox, setShowExistingCodeBox] = useState(false);
  const [existingCodeInput, setExistingCodeInput] = useState('');
  const [existingCodeError, setExistingCodeError] = useState<string | null>(null);
  const [linkingBusy, setLinkingBusy] = useState(false);

  const [submitBusy, setSubmitBusy] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [successData, setSuccessData] = useState<CrearReservaResponse | null>(null);
  const [bannerError, setBannerError] = useState(false);

  const selectedService = useMemo(
    () => servicios.find((s) => s.id === selectedServiceId) || servicios[0],
    [servicios, selectedServiceId]
  );

  const selectedSpecialist = useMemo(
    () => especialistas.find((e) => e.id === selectedSpecialistId) || especialistas[0],
    [especialistas, selectedSpecialistId]
  );

  const quickDates = useMemo(() => {
    const today = getTodayISO();
    return Array.from({ length: 7 }, (_, i) => addDaysISO(today, i + 1));
  }, []);

  const availableSlots = useMemo(() => {
    if (!selectedSpecialist || !selectedService || !selectedDate) return [];
    return getAvailableTimeSlots({
      fecha: selectedDate,
      especialista: selectedSpecialist,
      duracionMin: selectedService.duracion_min,
      ocupados,
      excepciones,
    });
  }, [selectedSpecialist, selectedService, selectedDate, ocupados, excepciones]);

  const handleLinkExistingCode = async () => {
    if (!existingCodeInput.trim()) return;
    setLinkingBusy(true);
    setExistingCodeError(null);
    const res = await onVerifyExistingCode(existingCodeInput);
    setLinkingBusy(false);
    if (!res.ok) {
      setExistingCodeError(res.error || 'No encontramos ese código de cliente.');
    } else {
      setShowExistingCodeBox(false);
      setExistingCodeInput('');
    }
  };

  const handleConfirmBooking = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    const finalNombre = loggedClient ? loggedClient.nombre : nombre.trim();
    if (!finalNombre) {
      setSubmitError('Por favor escribe tu nombre para confirmar la reserva.');
      return;
    }
    if (!loggedClient && config.correo_obligatorio && !correo.trim()) {
      setSubmitError('El correo electrónico es obligatorio para completar tu cita.');
      return;
    }
    if (!loggedClient && config.telefono_obligatorio && !telefono.trim()) {
      setSubmitError('El teléfono / WhatsApp es obligatorio para completar tu cita.');
      return;
    }
    if (!selectedService || !selectedSpecialist || !selectedDate || !selectedTime) {
      setSubmitError('Selecciona servicio, especialista, fecha y horario.');
      return;
    }

    setSubmitBusy(true);
    const res = await onCreateReservation({
      codigo_acceso: loggedClient?.codigo_acceso,
      nombre: finalNombre,
      telefono: loggedClient ? undefined : telefono.trim(),
      correo: loggedClient ? undefined : correo.trim(),
      servicio_id: selectedService.id,
      especialista_id: selectedSpecialist.id,
      fecha: selectedDate,
      hora: selectedTime,
      notas: notas.trim(),
      origen: 'publico',
    });
    setSubmitBusy(false);

    if (!res.ok) {
      setSubmitError(res.error || 'No se pudo completar tu reserva.');
      return;
    }

    setSuccessData(res);
  };

  const resetWizard = () => {
    setSuccessData(null);
    setStep(1);
    setSelectedTime('');
    setNotas('');
    setSubmitError(null);
  };

  // ============================================================================
  // SUCCESS SCREEN — Highlights Personal Access Code + 3 Quick Action Buttons
  // ============================================================================
  if (successData && successData.codigo_acceso && successData.reserva) {
    const magicLink = buildMagicLink(successData.codigo_acceso);
    const saveWhatsAppMessage = renderWhatsAppTemplate(
      config.plantillas_whatsapp.confirmacion,
      {
        nombre: successData.reserva.cliente_nombre,
        negocio: config.nombre_negocio,
        servicio: successData.reserva.servicio_nombre,
        especialista: successData.reserva.especialista_nombre,
        fecha: formatDateES(successData.reserva.fecha),
        hora: successData.reserva.hora,
        codigo_cita: successData.codigo_cita || successData.reserva.codigo_cita,
        codigo_acceso: successData.codigo_acceso,
        enlace_mis_reservas: magicLink,
      }
    );
    const saveWhatsAppUrl = buildWhatsAppUrl(undefined, saveWhatsAppMessage);

    return (
      <section className="max-w-3xl mx-auto px-4 sm:px-6 py-10 sm:py-14">
        <div className="bg-white border border-zinc-200 rounded-xl p-6 sm:p-10">
          <div className="flex items-center gap-2 text-emerald-700 text-sm font-semibold mb-3">
            <Check className="w-4 h-4" aria-hidden="true" />
            <span>Reserva confirmada</span>
          </div>

          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-zinc-950 text-balance">
            Te esperamos el {formatDateES(successData.reserva.fecha)} a las {successData.reserva.hora}
          </h1>
          <p className="mt-2 text-sm text-zinc-600">
            {successData.reserva.servicio_nombre} con {successData.reserva.especialista_nombre} ·{' '}
            <span className="font-mono tabular-nums">
              {formatCurrency(successData.reserva.precio, config.moneda)}
            </span>
          </p>

          {/* Primary Featured Card: Personal Access Code */}
          <div className="mt-7 p-6 rounded-xl bg-[#FDF2F6] border border-[#7C2D4F]/20">
            <p className="text-xs font-semibold text-[#7C2D4F]">
              Tu código personal para ver tus citas e historial
            </p>
            <div className="mt-2 flex flex-wrap items-baseline justify-between gap-3">
              <p
                data-testid="success-access-code"
                className="font-mono text-3xl sm:text-4xl font-semibold tracking-wide text-zinc-950"
              >
                {successData.codigo_acceso}
              </p>
              <p className="text-xs text-zinc-600 font-mono">
                Folio de reserva:{' '}
                <span className="font-semibold text-zinc-800">{successData.codigo_cita}</span>
              </p>
            </div>
            <p className="mt-2.5 text-xs text-zinc-600 leading-relaxed">
              {successData.cliente_nuevo
                ? 'Guarda este código reutilizable. Con él podrás consultar, reagendar o ver tu historial desde cualquier dispositivo sin correo ni contraseña.'
                : 'Tu nueva reserva quedó vinculada automáticamente a tu código de cliente habitual.'}
            </p>

            {/* 3 Quick Action Buttons — balanced flex layout with zero clipping */}
            <div className="mt-5 flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5">
              <CopyButton
                text={successData.codigo_acceso}
                label="Copiar código"
                copiedLabel="Código copiado"
                variant="primary"
                className="sm:flex-1"
              />
              <CopyButton
                text={magicLink}
                label="Copiar enlace directo"
                copiedLabel="Enlace copiado"
                variant="default"
                className="sm:flex-1 py-2.5 text-sm"
              />
              <a
                href={saveWhatsAppUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="sm:flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg border border-emerald-700/25 bg-emerald-700 text-white hover:bg-emerald-800 transition-colors whitespace-nowrap shrink-0"
              >
                <MessageCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Guardarlo por WhatsApp</span>
              </a>
            </div>
          </div>

          <div className="mt-7 pt-6 border-t border-zinc-200 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => onOpenMyBookingsWithCode(successData.codigo_acceso!)}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-lg bg-[#7C2D4F] text-white hover:bg-[#64223F] transition-colors cursor-pointer"
            >
              <span>Ver en Mis reservas</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={resetWizard}
              className="text-sm font-medium text-zinc-600 hover:text-zinc-950 underline underline-offset-4 cursor-pointer"
            >
              Agendar otra cita
            </button>
          </div>
        </div>
      </section>
    );
  }

  // ============================================================================
  // BOOKING WIZARD (Steps 1 → 2 → 3)
  // ============================================================================
  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-10">
      {/* Compact Editorial Studio Hero Strip */}
      <div className="relative rounded-xl overflow-hidden border border-zinc-200 mb-8 min-h-[180px] sm:min-h-[210px] flex items-end bg-zinc-900">
        {!bannerError ? (
          <img
            src={STUDIO_BANNER_SRC}
            alt={`Interior de ${config.nombre_negocio}`}
            referrerPolicy="no-referrer"
            onError={() => setBannerError(true)}
            className="absolute inset-0 w-full h-full object-cover"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-zinc-900 via-zinc-800 to-[#4a1c30]" />
        )}
        <div
          className="absolute inset-0 bg-gradient-to-t from-zinc-950/85 via-zinc-950/45 to-zinc-950/15"
          aria-hidden="true"
        />
        <div className="relative z-10 w-full p-6 sm:p-8 flex flex-col md:flex-row md:items-end md:justify-between gap-4">
          <div className="max-w-2xl">
            <h1 className="font-display text-2xl sm:text-4xl font-semibold tracking-tight text-white text-balance">
              Reserva tu momento en {config.nombre_negocio}
            </h1>
            <p className="mt-2 text-sm text-zinc-200">
              {config.direccion} · {config.horario_general}
            </p>
          </div>
          {loggedClient && (
            <div className="text-left md:text-right text-xs text-zinc-200 shrink-0">
              <p className="font-medium text-white">Sesión activa: {loggedClient.nombre}</p>
              <p className="font-mono tracking-wider text-zinc-200 mt-0.5">
                Código {loggedClient.codigo_acceso}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Stepper Indicator — compact labels on mobile 390px so it never overflows */}
      <div className="flex items-center justify-between border-b border-zinc-200 pb-4 mb-8">
        <ol className="flex items-center justify-between sm:justify-start w-full sm:w-auto gap-3 sm:gap-8 text-xs sm:text-sm">
          {[
            { num: 1 as const, short: '01. Servicio', full: '01. Servicio y especialista' },
            { num: 2 as const, short: '02. Horario', full: '02. Fecha y horario' },
            { num: 3 as const, short: '03. Confirmar', full: '03. Resumen y confirmación' },
          ].map((item) => {
            const isCurrent = step === item.num;
            const isPast = step > item.num;
            return (
              <li key={item.num}>
                <button
                  type="button"
                  disabled={item.num > step && !(item.num === 2 && selectedService)}
                  onClick={() => {
                    if (item.num <= step) setStep(item.num);
                  }}
                  className={`font-medium transition-colors whitespace-nowrap cursor-pointer disabled:cursor-default ${
                    isCurrent
                      ? 'text-[#7C2D4F]'
                      : isPast
                        ? 'text-zinc-900 hover:text-[#7C2D4F]'
                        : 'text-zinc-400'
                  }`}
                >
                  <span className="sm:hidden">{item.short}</span>
                  <span className="hidden sm:inline">{item.full}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>

      {/* Empty catalog guard for newly created or paused studios */}
      {step === 1 && (servicios.length === 0 || especialistas.length === 0) ? (
        <div className="bg-white border border-zinc-200 rounded-xl p-8 sm:p-10 text-center max-w-xl mx-auto">
          <h2 className="font-display text-xl font-semibold text-zinc-950">
            Agenda temporalmente sin servicios disponibles
          </h2>
          <p className="mt-2 text-sm text-zinc-600">
            {config.nombre_negocio} aún no tiene servicios o especialistas activos en línea. Escríbenos por WhatsApp para coordinar tu cita.
          </p>
          {config.whatsapp_negocio && (
            <a
              href={buildWhatsAppUrl(
                config.whatsapp_negocio,
                `Hola ${config.nombre_negocio}, me gustaría agendar una cita.`
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-lg bg-emerald-700 text-white hover:bg-emerald-800"
            >
              <MessageCircle className="w-4 h-4" aria-hidden="true" />
              <span>Escribir por WhatsApp</span>
            </a>
          )}
        </div>
      ) : null}

      {/* STEP 1: Service & Specialist */}
      {step === 1 && servicios.length > 0 && especialistas.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-8 space-y-4">
            <h2 className="font-display text-xl font-semibold text-zinc-950">
              Elige tu servicio
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {servicios.map((srv) => {
                const selected = srv.id === selectedService?.id;
                return (
                  <button
                    key={srv.id}
                    type="button"
                    onClick={() => setSelectedServiceId(srv.id)}
                    className={`text-left p-5 rounded-xl border transition-colors cursor-pointer ${
                      selected
                        ? 'bg-[#FDF2F6] border-[#7C2D4F]'
                        : 'bg-white border-zinc-200 hover:border-zinc-400'
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-2 text-xs text-zinc-500">
                      <span>{srv.categoria}</span>
                      <span className="tabular-nums">{srv.duracion_min} min</span>
                    </div>
                    <p className="mt-1.5 font-display text-base font-semibold text-zinc-950">
                      {srv.nombre}
                    </p>
                    <p className="mt-1 text-xs text-zinc-600 leading-relaxed line-clamp-2">
                      {srv.descripcion}
                    </p>
                    <p className="mt-3 font-mono text-sm font-semibold text-zinc-950 tabular-nums">
                      {formatCurrency(srv.precio, config.moneda)}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-4 bg-white border border-zinc-200 rounded-xl p-6 space-y-5">
            <div>
              <h2 className="font-display text-lg font-semibold text-zinc-950">
                Especialista
              </h2>
              <p className="text-xs text-zinc-500 mt-0.5">
                Selecciona con quién deseas tu cita.
              </p>
            </div>

            <div className="space-y-2.5">
              {especialistas.map((esp) => {
                const selected = esp.id === selectedSpecialist?.id;
                return (
                  <button
                    key={esp.id}
                    type="button"
                    onClick={() => setSelectedSpecialistId(esp.id)}
                    className={`w-full text-left px-4 py-3 rounded-lg border transition-colors cursor-pointer ${
                      selected
                        ? 'bg-zinc-950 text-white border-zinc-950'
                        : 'bg-white text-zinc-900 border-zinc-200 hover:border-zinc-400'
                    }`}
                  >
                    <p className="text-sm font-semibold">{esp.nombre}</p>
                    <p
                      className={`text-xs mt-0.5 ${selected ? 'text-zinc-300' : 'text-zinc-500'}`}
                    >
                      {esp.especialidad}
                    </p>
                  </button>
                );
              })}
            </div>

            <div className="pt-4 border-t border-zinc-100">
              <button
                type="button"
                disabled={!selectedService || !selectedSpecialist}
                onClick={() => setStep(2)}
                className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-lg bg-[#7C2D4F] text-white text-sm font-medium hover:bg-[#64223F] transition-colors cursor-pointer"
              >
                <span>Elegir fecha y horario</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* STEP 2: Date & Time */}
      {step === 2 && (
        <div className="bg-white border border-zinc-200 rounded-xl p-6 sm:p-8 max-w-4xl">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
            <div>
              <h2 className="font-display text-xl font-semibold text-zinc-950">
                Selecciona fecha y horario
              </h2>
              <p className="text-sm text-zinc-500 mt-0.5">
                {selectedService?.nombre} · {selectedSpecialist?.nombre} ({selectedService?.duracion_min} min)
              </p>
            </div>
            <button
              type="button"
              onClick={() => setStep(1)}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-zinc-600 hover:text-zinc-950 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Cambiar servicio</span>
            </button>
          </div>

          <div className="space-y-6">
            <div>
              <p className="text-xs font-medium text-zinc-700 mb-2.5">Próximos días</p>
              <div className="flex flex-wrap gap-2">
                {quickDates.map((iso) => {
                  const isSelected = iso === selectedDate;
                  return (
                    <button
                      key={iso}
                      type="button"
                      onClick={() => {
                        setSelectedDate(iso);
                        setSelectedTime('');
                      }}
                      className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-zinc-950 text-white border-zinc-950'
                          : 'bg-white text-zinc-700 border-zinc-200 hover:border-zinc-400'
                      }`}
                    >
                      {formatDateES(iso).replace(/,\s*\d{4}$/, '')}
                    </button>
                  );
                })}
                <input
                  type="date"
                  aria-label="Elegir otra fecha"
                  min={getTodayISO()}
                  max={addDaysISO(getTodayISO(), 60)}
                  value={selectedDate}
                  onChange={(e) => {
                    setSelectedDate(e.target.value);
                    setSelectedTime('');
                  }}
                  className="px-3 py-2 text-xs rounded-lg border border-zinc-300 text-zinc-800 focus:outline-none focus:border-[#7C2D4F]"
                />
              </div>
            </div>

            <div>
              <p className="text-xs font-medium text-zinc-700 mb-2.5">
                Horarios disponibles para {formatDateES(selectedDate)}
              </p>
              {availableSlots.length === 0 ? (
                <div className="p-5 rounded-lg bg-zinc-50 border border-zinc-200 text-sm text-zinc-600">
                  No hay horarios disponibles para {selectedSpecialist?.nombre} en esta fecha. Selecciona otro día o especialista.
                </div>
              ) : (
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
                  {availableSlots.map((slot) => (
                    <button
                      key={slot}
                      type="button"
                      onClick={() => setSelectedTime(slot)}
                      className={`py-2.5 text-sm font-mono font-medium rounded-lg border transition-colors cursor-pointer tabular-nums ${
                        selectedTime === slot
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
          </div>

          <div className="mt-8 pt-6 border-t border-zinc-200 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="px-4 py-2.5 text-sm font-medium rounded-lg border border-zinc-300 text-zinc-700 hover:bg-zinc-50 cursor-pointer"
            >
              Atrás
            </button>
            <button
              type="button"
              disabled={!selectedTime}
              onClick={() => setStep(3)}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-lg bg-[#7C2D4F] text-white hover:bg-[#64223F] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <span>Continuar al resumen</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 3: Summary & Confirmation (Optional Email + Code Linking) */}
      {step === 3 && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Booking Summary */}
          <aside className="lg:col-span-5 bg-white border border-zinc-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-zinc-950">
                Resumen de tu cita
              </h2>
              <button
                type="button"
                onClick={() => setStep(2)}
                className="text-xs font-medium text-[#7C2D4F] hover:underline cursor-pointer"
              >
                Editar
              </button>
            </div>

            <dl className="divide-y divide-zinc-100 text-sm">
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-zinc-500">Servicio</dt>
                <dd className="font-medium text-zinc-950 text-right">{selectedService?.nombre}</dd>
              </div>
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-zinc-500">Especialista</dt>
                <dd className="font-medium text-zinc-950">{selectedSpecialist?.nombre}</dd>
              </div>
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-zinc-500">Fecha</dt>
                <dd className="font-medium text-zinc-950">{formatDateES(selectedDate)}</dd>
              </div>
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-zinc-500">Horario</dt>
                <dd className="font-mono font-medium text-zinc-950 tabular-nums">
                  {selectedTime} ({selectedService?.duracion_min} min)
                </dd>
              </div>
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-zinc-500">Total estimado</dt>
                <dd className="font-mono text-base font-semibold text-zinc-950 tabular-nums">
                  {selectedService ? formatCurrency(selectedService.precio, config.moneda) : '—'}
                </dd>
              </div>
            </dl>
          </aside>

          {/* Client Info Form */}
          <form
            onSubmit={handleConfirmBooking}
            className="lg:col-span-7 bg-white border border-zinc-200 rounded-xl p-6 sm:p-8 space-y-5"
          >
            <div>
              <h2 className="font-display text-xl font-semibold text-zinc-950">
                Tus datos para confirmar
              </h2>
              <p className="text-xs text-zinc-500 mt-1">
                {loggedClient
                  ? 'Tus datos están listos y la cita se sumará a tu código personal.'
                  : 'No necesitas crear cuenta ni contraseña. Al confirmar recibirás tu código personal de cliente.'}
              </p>
            </div>

            {loggedClient ? (
              <div className="p-4 rounded-lg bg-[#FDF2F6] border border-[#7C2D4F]/20 flex items-start gap-3">
                <UserCheck className="w-5 h-5 text-[#7C2D4F] shrink-0 mt-0.5" aria-hidden="true" />
                <div className="text-sm">
                  <p className="font-semibold text-zinc-950">{loggedClient.nombre}</p>
                  <p className="text-xs text-zinc-600 mt-0.5">
                    Vinculado automáticamente al código{' '}
                    <span className="font-mono font-semibold text-zinc-900">
                      {loggedClient.codigo_acceso}
                    </span>
                    {loggedClient.telefono ? ` · ${loggedClient.telefono}` : ''}
                  </p>
                </div>
              </div>
            ) : (
              <>
                {/* Compact option: Already have a client code? */}
                <div className="p-4 rounded-lg bg-zinc-50 border border-zinc-200">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-medium text-zinc-800">
                      <KeyRound className="w-3.5 h-3.5 text-[#7C2D4F]" aria-hidden="true" />
                      <span>¿Ya tienes código de cliente?</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setShowExistingCodeBox((v) => !v);
                        setExistingCodeError(null);
                      }}
                      className="text-xs font-semibold text-[#7C2D4F] hover:underline cursor-pointer"
                    >
                      {showExistingCodeBox ? 'Ocultar' : 'Ingresar mi código'}
                    </button>
                  </div>

                  {showExistingCodeBox && (
                    <div className="mt-3 space-y-2">
                      <p className="text-xs text-zinc-500">
                        Vincúlalo para sumar esta cita a tu historial existente y evitar códigos duplicados.
                      </p>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={existingCodeInput}
                          onChange={(e) => setExistingCodeInput(e.target.value)}
                          placeholder={`Ej. ${config.prefijo_codigo}K7M9-P2`}
                          aria-label="Tu código de cliente existente"
                          className="flex-1 px-3 py-2 text-sm font-mono uppercase rounded-lg border border-zinc-300 bg-white focus:outline-none focus:border-[#7C2D4F]"
                        />
                        <button
                          type="button"
                          disabled={linkingBusy || !existingCodeInput.trim()}
                          onClick={handleLinkExistingCode}
                          className="px-4 py-2 text-xs font-medium rounded-lg bg-zinc-950 text-white hover:bg-zinc-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          {linkingBusy ? 'Buscando…' : 'Vincular código'}
                        </button>
                      </div>
                      {existingCodeError && (
                        <p role="alert" className="text-xs text-rose-700">
                          {existingCodeError}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="booking-nombre"
                    className="block text-sm font-medium text-zinc-900 mb-1.5"
                  >
                    Nombre completo
                  </label>
                  <input
                    id="booking-nombre"
                    type="text"
                    required
                    value={nombre}
                    onChange={(e) => setNombre(e.target.value)}
                    placeholder="Ej. Elena Vargas"
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-zinc-300 focus:outline-none focus:border-[#7C2D4F]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="booking-telefono"
                      className="block text-sm font-medium text-zinc-900 mb-1.5"
                    >
                      WhatsApp / Teléfono{' '}
                      {!config.telefono_obligatorio && (
                        <span className="font-normal text-zinc-500">(opcional)</span>
                      )}
                    </label>
                    <input
                      id="booking-telefono"
                      type="tel"
                      required={config.telefono_obligatorio}
                      value={telefono}
                      onChange={(e) => setTelefono(e.target.value)}
                      placeholder="Ej. 55 1234 5678"
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-zinc-300 focus:outline-none focus:border-[#7C2D4F]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="booking-correo"
                      className="block text-sm font-medium text-zinc-900 mb-1.5"
                    >
                      Correo electrónico{' '}
                      {!config.correo_obligatorio && (
                        <span className="font-normal text-zinc-500">(opcional)</span>
                      )}
                    </label>
                    <input
                      id="booking-correo"
                      type="email"
                      required={config.correo_obligatorio}
                      value={correo}
                      onChange={(e) => setCorreo(e.target.value)}
                      placeholder="tu@correo.com"
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-zinc-300 focus:outline-none focus:border-[#7C2D4F]"
                    />
                  </div>
                </div>
              </>
            )}

            <div>
              <label
                htmlFor="booking-notas"
                className="block text-sm font-medium text-zinc-900 mb-1.5"
              >
                Comentarios o preferencias <span className="font-normal text-zinc-500">(opcional)</span>
              </label>
              <textarea
                id="booking-notas"
                rows={2}
                value={notas}
                onChange={(e) => setNotas(e.target.value)}
                placeholder="Alergias, preferencias o detalles importantes…"
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-zinc-300 focus:outline-none focus:border-[#7C2D4F]"
              />
            </div>

            {submitError && (
              <div
                role="alert"
                className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-800"
              >
                {submitError}
              </div>
            )}

            <div className="pt-2 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="px-4 py-2.5 text-sm font-medium rounded-lg border border-zinc-300 text-zinc-700 hover:bg-zinc-50 cursor-pointer"
              >
                Atrás
              </button>
              <button
                type="submit"
                disabled={submitBusy}
                className="px-6 py-3 text-sm font-medium rounded-lg bg-[#7C2D4F] text-white hover:bg-[#64223F] disabled:opacity-50 transition-colors cursor-pointer"
              >
                {submitBusy ? 'Confirmando reserva…' : 'Confirmar reserva'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

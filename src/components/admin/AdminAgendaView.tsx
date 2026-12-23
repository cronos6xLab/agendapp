import { FormEvent, useMemo, useState } from 'react';
import {
  CheckCircle2,
  KeyRound,
  MessageCircle,
  Plus,
  Search,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  Cliente,
  ConfigSistema,
  CrearReservaPayload,
  CrearReservaResponse,
  Especialista,
  EstadoReserva,
  Excepcion,
  Reserva,
  Servicio,
} from '../../types';
import {
  buildMagicLink,
  buildWhatsAppUrl,
  codesMatch,
  renderWhatsAppTemplate,
} from '../../utils/accessCode';
import {
  addDaysISO,
  formatCurrency,
  formatDateES,
  getAvailableTimeSlots,
  getTodayISO,
} from '../../utils/calendar';
import { CopyButton } from '../CopyButton';
import { StatusText } from '../StatusText';

interface AdminAgendaViewProps {
  reservas: Reserva[];
  clientes: Cliente[];
  servicios: Servicio[];
  especialistas: Especialista[];
  excepciones: Excepcion[];
  config: ConfigSistema;
  adminPin: string;
  tenantSlug?: string;
  onCreateManualBooking: (payload: CrearReservaPayload) => Promise<CrearReservaResponse>;
  onUpdateStatus: (codigoCita: string, estado: EstadoReserva) => Promise<void>;
  onOpenClientProfile: (codigoAcceso: string) => void;
}

export function AdminAgendaView({
  reservas,
  clientes,
  servicios,
  especialistas,
  excepciones,
  config,
  adminPin,
  tenantSlug,
  onCreateManualBooking,
  onUpdateStatus,
  onOpenClientProfile,
}: AdminAgendaViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'todas' | 'activas' | 'completadas' | 'canceladas'>('todas');
  const [selectedReserva, setSelectedReserva] = useState<Reserva | null>(null);

  // Manual booking modal state
  const [showNewModal, setShowNewModal] = useState(false);
  const [clientMode, setClientMode] = useState<'existente' | 'nuevo'>('existente');
  const [clientQuery, setClientQuery] = useState('');
  const [selectedClientCode, setSelectedClientCode] = useState(clientes[0]?.codigo_acceso || '');
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [serviceId, setServiceId] = useState(servicios[0]?.id || '');
  const [specialistId, setSpecialistId] = useState(especialistas[0]?.id || '');
  const [fecha, setFecha] = useState(addDaysISO(getTodayISO(), 1));
  const [hora, setHora] = useState('');
  const [notas, setNotas] = useState('');
  const [manualError, setManualError] = useState<string | null>(null);
  const [manualBusy, setManualBusy] = useState(false);
  const [createdManualResult, setCreatedManualResult] = useState<CrearReservaResponse | null>(null);

  const filteredReservas = useMemo(() => {
    const q = search.trim().toLowerCase();
    return reservas.filter((r) => {
      if (statusFilter === 'activas' && !['confirmada', 'pendiente', 'reagendada'].includes(r.estado)) {
        return false;
      }
      if (statusFilter === 'completadas' && !['completada', 'finalizada_auto'].includes(r.estado)) {
        return false;
      }
      if (statusFilter === 'canceladas' && r.estado !== 'cancelada') {
        return false;
      }
      if (!q) return true;
      return (
        r.cliente_nombre.toLowerCase().includes(q) ||
        r.codigo_cita.toLowerCase().includes(q) ||
        r.codigo_acceso.toLowerCase().includes(q) ||
        r.servicio_nombre.toLowerCase().includes(q) ||
        r.especialista_nombre.toLowerCase().includes(q)
      );
    });
  }, [reservas, search, statusFilter]);

  const matchingClients = useMemo(() => {
    const q = clientQuery.trim().toLowerCase();
    return clientes
      .filter((c) => c.activo)
      .filter((c) => {
        if (!q) return true;
        return (
          c.nombre.toLowerCase().includes(q) ||
          c.codigo_acceso.toLowerCase().includes(q) ||
          c.telefono.toLowerCase().includes(q)
        );
      });
  }, [clientes, clientQuery]);

  const manualSlots = useMemo(() => {
    const srv = servicios.find((s) => s.id === serviceId);
    const esp = especialistas.find((e) => e.id === specialistId);
    if (!srv || !esp || !fecha) return [];
    const ocupados = reservas
      .filter((r) => r.estado !== 'cancelada')
      .map((r) => ({
        fecha: r.fecha,
        hora: r.hora,
        duracion_min: r.duracion_min,
        especialista_id: r.especialista_id,
        codigo_cita: r.codigo_cita,
      }));
    return getAvailableTimeSlots({
      fecha,
      especialista: esp,
      duracionMin: srv.duracion_min,
      ocupados,
      excepciones,
    });
  }, [servicios, especialistas, serviceId, specialistId, fecha, reservas, excepciones]);

  const activeCount = reservas.filter((r) =>
    ['confirmada', 'pendiente', 'reagendada'].includes(r.estado)
  ).length;
  const completedCount = reservas.filter((r) =>
    ['completada', 'finalizada_auto'].includes(r.estado)
  ).length;

  const openNewModal = () => {
    const activeClientes = clientes.filter((c) => c.activo);
    const activeServicios = servicios.filter((s) => s.activo);
    const activeEspecialistas = especialistas.filter((e) => e.activo);
    setManualError(null);
    setCreatedManualResult(null);
    setHora('');
    setNotas('');
    setNewName('');
    setNewPhone('');
    setNewEmail('');
    setClientQuery('');
    setClientMode(activeClientes.length > 0 ? 'existente' : 'nuevo');
    setSelectedClientCode(activeClientes[0]?.codigo_acceso || '');
    if (!activeServicios.some((s) => s.id === serviceId)) {
      setServiceId(activeServicios[0]?.id || '');
    }
    if (!activeEspecialistas.some((e) => e.id === specialistId)) {
      setSpecialistId(activeEspecialistas[0]?.id || '');
    }
    setShowNewModal(true);
  };

  const handleManualSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setManualError(null);

    let payload: CrearReservaPayload;
    if (clientMode === 'existente') {
      const targetClient = clientes.find((c) => codesMatch(c.codigo_acceso, selectedClientCode));
      if (!targetClient) {
        setManualError('Selecciona un cliente existente de la lista.');
        return;
      }
      payload = {
        codigo_acceso: targetClient.codigo_acceso,
        nombre: targetClient.nombre,
        telefono: targetClient.telefono,
        correo: targetClient.correo,
        servicio_id: serviceId,
        especialista_id: specialistId,
        fecha,
        hora,
        notas,
        origen: 'admin',
        admin_pin: adminPin,
      };
    } else {
      if (!newName.trim()) {
        setManualError('Ingresa el nombre del nuevo cliente.');
        return;
      }
      payload = {
        nombre: newName.trim(),
        telefono: newPhone.trim(),
        correo: newEmail.trim(),
        servicio_id: serviceId,
        especialista_id: specialistId,
        fecha,
        hora,
        notas,
        origen: 'admin',
        admin_pin: adminPin,
      };
    }

    if (!hora) {
      setManualError('Selecciona un horario disponible.');
      return;
    }

    setManualBusy(true);
    const res = await onCreateManualBooking(payload);
    setManualBusy(false);

    if (!res.ok) {
      setManualError(res.error || 'Error al registrar la cita manual.');
      return;
    }
    setCreatedManualResult(res);
  };

  const buildWhatsAppForReserva = (
    res: Reserva,
    templateKey: 'envio_codigo' | 'recordatorio'
  ) => {
    const magicLink = buildMagicLink(res.codigo_acceso, undefined, tenantSlug);
    const msg = renderWhatsAppTemplate(config.plantillas_whatsapp[templateKey], {
      nombre: res.cliente_nombre,
      negocio: config.nombre_negocio,
      servicio: res.servicio_nombre,
      especialista: res.especialista_nombre,
      fecha: formatDateES(res.fecha),
      hora: res.hora,
      codigo_cita: res.codigo_cita,
      codigo_acceso: res.codigo_acceso,
      enlace_mis_reservas: magicLink,
    });
    return buildWhatsAppUrl(res.cliente_telefono, msg);
  };

  return (
    <div className="space-y-6">
      {/* Header & Primary Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-zinc-950">
            Agenda y Reservas
          </h1>
          <p className="text-sm text-zinc-500 mt-0.5">
            Gestiona citas vinculadas al Código de Acceso de Cliente.
          </p>
        </div>
        <button
          type="button"
          onClick={openNewModal}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm font-medium rounded-lg bg-[#7C2D4F] text-white hover:bg-[#64223F] transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>Nueva Cita Manual</span>
        </button>
      </div>

      {/* Compact Metric Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-zinc-200 rounded-xl p-4">
          <p className="text-xs text-zinc-500">Citas activas</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-zinc-950 tabular-nums">
            {activeCount}
          </p>
        </div>
        <div className="bg-white border border-zinc-200 rounded-xl p-4">
          <p className="text-xs text-zinc-500">Completadas</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-zinc-950 tabular-nums">
            {completedCount}
          </p>
        </div>
        <div className="bg-white border border-zinc-200 rounded-xl p-4">
          <p className="text-xs text-zinc-500">Clientes con código</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-zinc-950 tabular-nums">
            {clientes.length}
          </p>
        </div>
        <div className="bg-white border border-zinc-200 rounded-xl p-4">
          <p className="text-xs text-zinc-500">Total reservas</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-zinc-950 tabular-nums">
            {reservas.length}
          </p>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search
            className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={`Buscar por cliente, código ${config.prefijo_codigo}…, folio C-… o servicio`}
            aria-label="Buscar reservas"
            className="w-full pl-10 pr-4 py-2 text-sm rounded-lg border border-zinc-300 bg-white focus:outline-none focus:border-[#7C2D4F]"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-zinc-100 rounded-lg self-start">
          {(
            [
              { id: 'todas', label: 'Todas' },
              { id: 'activas', label: 'Activas' },
              { id: 'completadas', label: 'Completadas' },
              { id: 'canceladas', label: 'Canceladas' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                statusFilter === tab.id
                  ? 'bg-white text-zinc-950 shadow-xs'
                  : 'text-zinc-600 hover:text-zinc-950'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* High-Density Reservations Table */}
      <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden">
        {filteredReservas.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-zinc-900">No hay reservas que coincidan</p>
            <p className="text-xs text-zinc-500 mt-1">
              Prueba limpiando el buscador o registra una nueva cita manual.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-200 bg-zinc-50/70 text-xs font-medium text-zinc-500">
                  <th className="py-3 px-4">Folio</th>
                  <th className="py-3 px-4">Cliente y Código</th>
                  <th className="py-3 px-4">Servicio</th>
                  <th className="py-3 px-4">Especialista</th>
                  <th className="py-3 px-4">Fecha y Hora</th>
                  <th className="py-3 px-4">Estado</th>
                  <th className="py-3 px-4 text-right">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 text-sm">
                {filteredReservas.map((res) => (
                  <tr key={res.codigo_cita} className="hover:bg-zinc-50/70 transition-colors">
                    <td className="py-3 px-4 font-mono text-xs font-semibold text-zinc-700 whitespace-nowrap">
                      {res.codigo_cita}
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-zinc-950">{res.cliente_nombre}</p>
                      <p className="font-mono text-xs text-[#7C2D4F]">{res.codigo_acceso}</p>
                    </td>
                    <td className="py-3 px-4 text-zinc-800 max-w-[220px] truncate">
                      {res.servicio_nombre}
                    </td>
                    <td className="py-3 px-4 text-zinc-600 whitespace-nowrap">
                      {res.especialista_nombre}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className="text-zinc-900">{formatDateES(res.fecha)}</span>
                      <span className="text-zinc-400 mx-1.5">·</span>
                      <span className="font-mono text-xs font-medium text-zinc-900 tabular-nums">
                        {res.hora}
                      </span>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <StatusText estado={res.estado} />
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setSelectedReserva(res)}
                        className="text-xs font-medium text-[#7C2D4F] hover:text-[#64223F] underline underline-offset-4 cursor-pointer"
                      >
                        Ver detalle
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Appointment Detail Modal (with codigo_acceso + Copy + WhatsApp 1-click) */}
      {selectedReserva && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="detalle-cita-title"
          className="fixed inset-0 z-50 bg-zinc-950/45 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-zinc-200 rounded-xl w-full max-w-lg p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-zinc-200">
              <div>
                <div className="flex items-center gap-2 text-xs text-zinc-500">
                  <span className="font-mono font-semibold text-zinc-800">
                    Folio {selectedReserva.codigo_cita}
                  </span>
                  <span aria-hidden="true">·</span>
                  <StatusText estado={selectedReserva.estado} />
                </div>
                <h2
                  id="detalle-cita-title"
                  className="font-display text-xl font-semibold text-zinc-950 mt-1"
                >
                  {selectedReserva.servicio_nombre}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedReserva(null)}
                aria-label="Cerrar detalle de cita"
                className="p-1.5 rounded-md text-zinc-500 hover:bg-zinc-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Client Access Code Highlight Block */}
            <div className="mt-5 p-4 rounded-xl bg-[#FDF2F6] border border-[#7C2D4F]/20">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#7C2D4F]">
                  Código de acceso del cliente
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const code = selectedReserva.codigo_acceso;
                    setSelectedReserva(null);
                    onOpenClientProfile(code);
                  }}
                  className="text-xs font-medium text-zinc-700 hover:text-zinc-950 underline underline-offset-4 cursor-pointer"
                >
                  Abrir ficha del cliente
                </button>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-3">
                <span className="font-mono text-xl font-semibold tracking-wider text-zinc-950">
                  {selectedReserva.codigo_acceso}
                </span>
                <CopyButton
                  text={selectedReserva.codigo_acceso}
                  label="Copiar código"
                  variant="default"
                />
              </div>
              <div className="mt-3 pt-3 border-t border-[#7C2D4F]/15 grid grid-cols-1 sm:grid-cols-2 gap-2">
                <a
                  href={buildWhatsAppForReserva(selectedReserva, 'envio_codigo')}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-emerald-700 text-white hover:bg-emerald-800 transition-colors"
                >
                  <MessageCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Enviar código por WhatsApp</span>
                </a>
                <a
                  href={buildWhatsAppForReserva(selectedReserva, 'recordatorio')}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-emerald-700/30 bg-white text-emerald-800 hover:bg-emerald-50 transition-colors"
                >
                  <MessageCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Enviar recordatorio</span>
                </a>
              </div>
            </div>

            <dl className="mt-5 divide-y divide-zinc-100 text-sm">
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-zinc-500">Cliente</dt>
                <dd className="font-medium text-zinc-950">{selectedReserva.cliente_nombre}</dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-zinc-500">Teléfono / Correo</dt>
                <dd className="text-zinc-800 text-right">
                  {selectedReserva.cliente_telefono || 'Sin teléfono'}
                  {selectedReserva.cliente_correo ? ` · ${selectedReserva.cliente_correo}` : ''}
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-zinc-500">Especialista</dt>
                <dd className="font-medium text-zinc-950">{selectedReserva.especialista_nombre}</dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-zinc-500">Fecha y hora</dt>
                <dd className="font-medium text-zinc-950">
                  {formatDateES(selectedReserva.fecha)} ·{' '}
                  <span className="font-mono tabular-nums">{selectedReserva.hora}</span>
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-zinc-500">Importe</dt>
                <dd className="font-mono font-semibold text-zinc-950 tabular-nums">
                  {formatCurrency(selectedReserva.precio, config.moneda)}
                </dd>
              </div>
              {selectedReserva.notas && (
                <div className="py-2.5 flex justify-between gap-4">
                  <dt className="text-zinc-500">Notas</dt>
                  <dd className="text-zinc-700 text-right">{selectedReserva.notas}</dd>
                </div>
              )}
            </dl>

            <div className="mt-6 pt-4 border-t border-zinc-200 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap gap-2">
                {selectedReserva.estado !== 'completada' &&
                  selectedReserva.estado !== 'cancelada' && (
                    <button
                      type="button"
                      onClick={async () => {
                        await onUpdateStatus(selectedReserva.codigo_cita, 'completada');
                        setSelectedReserva(null);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-zinc-950 text-white hover:bg-zinc-800 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Marcar completada</span>
                    </button>
                  )}
                {selectedReserva.estado !== 'cancelada' && (
                  <button
                    type="button"
                    onClick={async () => {
                      await onUpdateStatus(selectedReserva.codigo_cita, 'cancelada');
                      setSelectedReserva(null);
                    }}
                    className="px-3.5 py-2 text-xs font-medium rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 cursor-pointer"
                  >
                    Cancelar cita
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedReserva(null)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-zinc-300 text-zinc-700 hover:bg-zinc-50 cursor-pointer"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* + Nueva Cita Manual Modal */}
      {showNewModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="nueva-cita-manual-title"
          className="fixed inset-0 z-50 bg-zinc-950/45 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-zinc-200 rounded-xl w-full max-w-xl p-6 max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-zinc-200">
              <div>
                <h2
                  id="nueva-cita-manual-title"
                  className="font-display text-xl font-semibold text-zinc-950"
                >
                  Nueva cita manual
                </h2>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Reutiliza el código de un cliente registrado o genera uno automáticamente.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                aria-label="Cerrar modal de nueva cita"
                className="p-1.5 rounded-md text-zinc-500 hover:bg-zinc-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {createdManualResult && createdManualResult.codigo_acceso && createdManualResult.reserva ? (
              <div className="mt-5 space-y-5">
                <div className="p-5 rounded-xl bg-[#FDF2F6] border border-[#7C2D4F]/20">
                  <p className="text-xs font-semibold text-[#7C2D4F]">
                    {createdManualResult.cliente_nuevo
                      ? 'Cita creada y nuevo código de cliente generado'
                      : 'Cita creada y vinculada al código existente'}
                  </p>
                  <p className="mt-2 font-mono text-2xl font-semibold tracking-wider text-zinc-950">
                    {createdManualResult.codigo_acceso}
                  </p>
                  <p className="text-xs text-zinc-600 mt-1 font-mono">
                    Folio: {createdManualResult.codigo_cita} · {createdManualResult.reserva.cliente_nombre}
                  </p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <CopyButton
                      text={createdManualResult.codigo_acceso}
                      label="Copiar código"
                      variant="primary"
                    />
                    <a
                      href={buildWhatsAppForReserva(createdManualResult.reserva, 'envio_codigo')}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium rounded-lg bg-emerald-700 text-white hover:bg-emerald-800"
                    >
                      <MessageCircle className="w-4 h-4" aria-hidden="true" />
                      <span>Enviar código por WhatsApp</span>
                    </a>
                  </div>
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setShowNewModal(false)}
                    className="px-4 py-2 text-sm font-medium rounded-lg bg-zinc-950 text-white hover:bg-zinc-800 cursor-pointer"
                  >
                    Listo
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleManualSubmit} className="mt-5 space-y-5">
                {/* Existing vs New client selector */}
                <div className="grid grid-cols-2 gap-2 p-1 bg-zinc-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setClientMode('existente')}
                    className={`inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      clientMode === 'existente'
                        ? 'bg-white text-zinc-950 shadow-xs'
                        : 'text-zinc-600 hover:text-zinc-950'
                    }`}
                  >
                    <Users className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Cliente existente</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setClientMode('nuevo')}
                    className={`inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      clientMode === 'nuevo'
                        ? 'bg-white text-zinc-950 shadow-xs'
                        : 'text-zinc-600 hover:text-zinc-950'
                    }`}
                  >
                    <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Cliente nuevo</span>
                  </button>
                </div>

                {clientMode === 'existente' ? (
                  <div className="space-y-2.5">
                    <label
                      htmlFor="manual-client-search"
                      className="block text-xs font-medium text-zinc-700"
                    >
                      Buscar y seleccionar cliente (reutiliza su código)
                    </label>
                    <input
                      id="manual-client-search"
                      type="search"
                      value={clientQuery}
                      onChange={(e) => setClientQuery(e.target.value)}
                      placeholder={`Filtrar por nombre, código ${config.prefijo_codigo}… o teléfono`}
                      className="w-full px-3.5 py-2 text-sm rounded-lg border border-zinc-300 focus:outline-none focus:border-[#7C2D4F]"
                    />
                    <div className="max-h-36 overflow-y-auto border border-zinc-200 rounded-lg divide-y divide-zinc-100">
                      {matchingClients.length === 0 ? (
                        <p className="p-3 text-xs text-zinc-500">
                          No hay clientes activos con ese filtro.
                        </p>
                      ) : (
                        matchingClients.map((cl) => {
                          const isSelected = codesMatch(cl.codigo_acceso, selectedClientCode);
                          return (
                            <button
                              key={cl.codigo_acceso}
                              type="button"
                              onClick={() => setSelectedClientCode(cl.codigo_acceso)}
                              className={`w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs transition-colors cursor-pointer ${
                                isSelected ? 'bg-[#FDF2F6]' : 'hover:bg-zinc-50'
                              }`}
                            >
                              <div>
                                <p className="font-medium text-zinc-950">{cl.nombre}</p>
                                <p className="text-zinc-500">{cl.telefono || 'Sin teléfono'}</p>
                              </div>
                              <span className="inline-flex items-center gap-1 font-mono font-semibold text-[#7C2D4F]">
                                <KeyRound className="w-3 h-3" aria-hidden="true" />
                                {cl.codigo_acceso}
                              </span>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div>
                      <label
                        htmlFor="manual-new-name"
                        className="block text-xs font-medium text-zinc-700 mb-1"
                      >
                        Nombre completo (se generará su código automáticamente)
                      </label>
                      <input
                        id="manual-new-name"
                        type="text"
                        required
                        value={newName}
                        onChange={(e) => setNewName(e.target.value)}
                        placeholder="Ej. Daniela Cruz"
                        className="w-full px-3.5 py-2 text-sm rounded-lg border border-zinc-300 focus:outline-none focus:border-[#7C2D4F]"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label
                          htmlFor="manual-new-phone"
                          className="block text-xs font-medium text-zinc-700 mb-1"
                        >
                          Teléfono / WhatsApp (opcional)
                        </label>
                        <input
                          id="manual-new-phone"
                          type="tel"
                          value={newPhone}
                          onChange={(e) => setNewPhone(e.target.value)}
                          placeholder="55 1234 5678"
                          className="w-full px-3.5 py-2 text-sm rounded-lg border border-zinc-300 focus:outline-none focus:border-[#7C2D4F]"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="manual-new-email"
                          className="block text-xs font-medium text-zinc-700 mb-1"
                        >
                          Correo (opcional)
                        </label>
                        <input
                          id="manual-new-email"
                          type="email"
                          value={newEmail}
                          onChange={(e) => setNewEmail(e.target.value)}
                          placeholder="cliente@correo.com"
                          className="w-full px-3.5 py-2 text-sm rounded-lg border border-zinc-300 focus:outline-none focus:border-[#7C2D4F]"
                        />
                      </div>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="manual-service"
                      className="block text-xs font-medium text-zinc-700 mb-1"
                    >
                      Servicio
                    </label>
                    <select
                      id="manual-service"
                      value={serviceId}
                      onChange={(e) => {
                        setServiceId(e.target.value);
                        setHora('');
                      }}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 bg-white focus:outline-none focus:border-[#7C2D4F]"
                    >
                      {servicios
                        .filter((s) => s.activo)
                        .map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.nombre} ({s.duracion_min} min)
                          </option>
                        ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="manual-specialist"
                      className="block text-xs font-medium text-zinc-700 mb-1"
                    >
                      Especialista
                    </label>
                    <select
                      id="manual-specialist"
                      value={specialistId}
                      onChange={(e) => {
                        setSpecialistId(e.target.value);
                        setHora('');
                      }}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 bg-white focus:outline-none focus:border-[#7C2D4F]"
                    >
                      {especialistas
                        .filter((e) => e.activo)
                        .map((e) => (
                          <option key={e.id} value={e.id}>
                            {e.nombre}
                          </option>
                        ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="manual-date"
                      className="block text-xs font-medium text-zinc-700 mb-1"
                    >
                      Fecha
                    </label>
                    <input
                      id="manual-date"
                      type="date"
                      min={getTodayISO()}
                      value={fecha}
                      onChange={(e) => {
                        setFecha(e.target.value);
                        setHora('');
                      }}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 focus:outline-none focus:border-[#7C2D4F]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="manual-time"
                      className="block text-xs font-medium text-zinc-700 mb-1"
                    >
                      Horario disponible
                    </label>
                    <select
                      id="manual-time"
                      value={hora}
                      onChange={(e) => setHora(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-zinc-300 bg-white focus:outline-none focus:border-[#7C2D4F]"
                    >
                      <option value="">Selecciona horario…</option>
                      {manualSlots.map((slot) => (
                        <option key={slot} value={slot}>
                          {slot}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="manual-notas"
                    className="block text-xs font-medium text-zinc-700 mb-1"
                  >
                    Notas internas de la cita (opcional)
                  </label>
                  <input
                    id="manual-notas"
                    type="text"
                    value={notas}
                    onChange={(e) => setNotas(e.target.value)}
                    placeholder="Ej. Reservada por teléfono en recepción"
                    className="w-full px-3.5 py-2 text-sm rounded-lg border border-zinc-300 focus:outline-none focus:border-[#7C2D4F]"
                  />
                </div>

                {manualError && (
                  <p role="alert" className="text-xs text-rose-700">
                    {manualError}
                  </p>
                )}

                <div className="pt-2 flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setShowNewModal(false)}
                    className="px-4 py-2 text-sm font-medium rounded-lg border border-zinc-300 text-zinc-700 hover:bg-zinc-50 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={manualBusy}
                    className="px-5 py-2 text-sm font-medium rounded-lg bg-[#7C2D4F] text-white hover:bg-[#64223F] disabled:opacity-50 cursor-pointer"
                  >
                    {manualBusy ? 'Guardando…' : 'Guardar cita manual'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

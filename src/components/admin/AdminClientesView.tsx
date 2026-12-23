import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  MessageCircle,
  RefreshCw,
  Save,
  Search,
  X,
} from 'lucide-react';
import {
  Cliente,
  ConfigSistema,
  HistorialItem,
  Reserva,
} from '../../types';
import {
  buildMagicLink,
  buildWhatsAppUrl,
  codesMatch,
  renderWhatsAppTemplate,
} from '../../utils/accessCode';
import {
  formatCurrency,
  formatDateES,
  formatShortDateES,
} from '../../utils/calendar';
import { CopyButton } from '../CopyButton';
import { ClientActiveText, StatusText } from '../StatusText';

interface AdminClientesViewProps {
  clientes: Cliente[];
  reservas: Reserva[];
  historial: HistorialItem[];
  config: ConfigSistema;
  tenantSlug?: string;
  initialOpenCode?: string | null;
  onClearInitialOpenCode?: () => void;
  onSaveNotes: (codigoAcceso: string, notas: string, activo: boolean) => Promise<void>;
  onRegenerateCode: (
    codigoActual: string
  ) => Promise<{ ok: boolean; codigo_nuevo?: string; error?: string }>;
}

export function AdminClientesView({
  clientes,
  reservas,
  historial,
  config,
  tenantSlug,
  initialOpenCode,
  onClearInitialOpenCode,
  onSaveNotes,
  onRegenerateCode,
}: AdminClientesViewProps) {
  const [query, setQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<'todos' | 'activos' | 'inactivos'>('todos');
  const [selectedCode, setSelectedCode] = useState<string | null>(initialOpenCode || null);

  // Detail modal states
  const [notesDraft, setNotesDraft] = useState('');
  const [activoDraft, setActivoDraft] = useState(true);
  const [savingNotes, setSavingNotes] = useState(false);
  const [notesSavedToast, setNotesSavedToast] = useState(false);

  // Regenerate confirmation states
  const [confirmRegen, setConfirmRegen] = useState(false);
  const [regenBusy, setRegenBusy] = useState(false);
  const [regenNotice, setRegenNotice] = useState<string | null>(null);

  const selectedClient = useMemo(
    () =>
      selectedCode
        ? clientes.find((c) => codesMatch(c.codigo_acceso, selectedCode)) || null
        : null,
    [clientes, selectedCode]
  );

  useEffect(() => {
    if (initialOpenCode) {
      setSelectedCode(initialOpenCode);
      onClearInitialOpenCode?.();
    }
  }, [initialOpenCode, onClearInitialOpenCode]);

  useEffect(() => {
    if (selectedClient) {
      setNotesDraft(selectedClient.notas_internas || '');
      setActivoDraft(selectedClient.activo);
      setConfirmRegen(false);
      setNotesSavedToast(false);
    }
  }, [selectedClient?.codigo_acceso]);

  const filteredClientes = useMemo(() => {
    const q = query.trim().toLowerCase();
    return clientes.filter((c) => {
      if (activeFilter === 'activos' && !c.activo) return false;
      if (activeFilter === 'inactivos' && c.activo) return false;
      if (!q) return true;
      return (
        c.nombre.toLowerCase().includes(q) ||
        c.codigo_acceso.toLowerCase().includes(q) ||
        c.telefono.toLowerCase().includes(q) ||
        c.correo.toLowerCase().includes(q)
      );
    });
  }, [clientes, query, activeFilter]);

  const clientReservas = useMemo(() => {
    if (!selectedClient) return [];
    return reservas.filter((r) => codesMatch(r.codigo_acceso, selectedClient.codigo_acceso));
  }, [reservas, selectedClient]);

  const clientHistorial = useMemo(() => {
    if (!selectedClient) return [];
    return historial.filter((h) => codesMatch(h.codigo_acceso, selectedClient.codigo_acceso));
  }, [historial, selectedClient]);

  const handleSaveNotes = async () => {
    if (!selectedClient) return;
    setSavingNotes(true);
    await onSaveNotes(selectedClient.codigo_acceso, notesDraft, activoDraft);
    setSavingNotes(false);
    setNotesSavedToast(true);
    setTimeout(() => setNotesSavedToast(false), 2000);
  };

  const handleConfirmRegenerate = async () => {
    if (!selectedClient) return;
    setRegenBusy(true);
    setRegenNotice(null);
    const oldCode = selectedClient.codigo_acceso;
    const res = await onRegenerateCode(oldCode);
    setRegenBusy(false);
    setConfirmRegen(false);
    if (res.ok && res.codigo_nuevo) {
      setSelectedCode(res.codigo_nuevo);
      setRegenNotice(
        `Código regenerado correctamente. ${oldCode} quedó invalidado y todas las reservas se actualizaron a ${res.codigo_nuevo}.`
      );
    } else {
      setRegenNotice(res.error || 'No se pudo regenerar el código.');
    }
  };

  const buildWhatsAppForClient = (cliente: Cliente) => {
    const magicLink = buildMagicLink(cliente.codigo_acceso, undefined, tenantSlug);
    const msg = renderWhatsAppTemplate(config.plantillas_whatsapp.envio_codigo, {
      nombre: cliente.nombre,
      negocio: config.nombre_negocio,
      codigo_acceso: cliente.codigo_acceso,
      enlace_mis_reservas: magicLink,
    });
    return buildWhatsAppUrl(cliente.telefono, msg);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-zinc-950">
          Clientes
        </h1>
        <p className="text-sm text-zinc-500 mt-0.5">
          Directorio de clientes con códigos personales reutilizables, notas internas e historial completo.
        </p>
      </div>

      {/* Real-time search & status filter */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search
            className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Buscar por nombre, código ${config.prefijo_codigo}… o teléfono`}
            aria-label="Buscar clientes"
            className="w-full pl-10 pr-4 py-2 text-sm rounded-lg border border-zinc-300 bg-white focus:outline-none focus:border-[#7C2D4F]"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-zinc-100 rounded-lg self-start">
          {(
            [
              { id: 'todos', label: `Todos (${clientes.length})` },
              { id: 'activos', label: 'Activos' },
              { id: 'inactivos', label: 'Inactivos' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeFilter === tab.id
                  ? 'bg-white text-zinc-950 shadow-xs'
                  : 'text-zinc-600 hover:text-zinc-950'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* High-density Client Table */}
      <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden">
        {filteredClientes.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-zinc-900">No se encontraron clientes</p>
            <p className="text-xs text-zinc-500 mt-1">
              Ajusta tu búsqueda por nombre, código de acceso o teléfono.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-200 bg-zinc-50/70 text-xs font-medium text-zinc-500">
                  <th className="py-3 px-4">Código de acceso</th>
                  <th className="py-3 px-4">Nombre</th>
                  <th className="py-3 px-4">Contacto</th>
                  <th className="py-3 px-4 text-right">Citas totales</th>
                  <th className="py-3 px-4">Última visita</th>
                  <th className="py-3 px-4">Estado</th>
                  <th className="py-3 px-4 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 text-sm">
                {filteredClientes.map((cliente) => (
                  <tr
                    key={cliente.codigo_acceso}
                    className="hover:bg-zinc-50/70 transition-colors"
                  >
                    <td className="py-3 px-4 font-mono text-xs font-semibold text-[#7C2D4F] whitespace-nowrap">
                      {cliente.codigo_acceso}
                    </td>
                    <td className="py-3 px-4 font-medium text-zinc-950 whitespace-nowrap">
                      {cliente.nombre}
                    </td>
                    <td className="py-3 px-4 text-xs text-zinc-600">
                      <span>{cliente.telefono || 'Sin teléfono'}</span>
                      {cliente.correo && (
                        <>
                          <span className="mx-1.5 text-zinc-300">·</span>
                          <span>{cliente.correo}</span>
                        </>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-medium text-zinc-900 tabular-nums">
                      {cliente.total_citas}
                    </td>
                    <td className="py-3 px-4 text-xs text-zinc-600 whitespace-nowrap">
                      {formatShortDateES(cliente.ultima_visita)}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <ClientActiveText activo={cliente.activo} />
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <CopyButton
                          text={cliente.codigo_acceso}
                          variant="icon"
                          ariaLabel={`Copiar código de ${cliente.nombre}`}
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setRegenNotice(null);
                            setSelectedCode(cliente.codigo_acceso);
                          }}
                          className="text-xs font-medium text-[#7C2D4F] hover:text-[#64223F] underline underline-offset-4 cursor-pointer"
                        >
                          Abrir perfil
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Client Detail Drawer / Modal */}
      {selectedClient && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="perfil-cliente-title"
          className="fixed inset-0 z-50 bg-zinc-950/45 flex justify-end"
        >
          <div className="bg-white w-full max-w-2xl h-full overflow-y-auto border-l border-zinc-200 p-6 sm:p-8 flex flex-col gap-6">
            {/* Drawer Header */}
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-zinc-200">
              <div>
                <div className="flex items-center gap-2 text-xs text-zinc-500">
                  <ClientActiveText activo={selectedClient.activo} />
                  <span aria-hidden="true">·</span>
                  <span>Registro: {formatShortDateES(selectedClient.fecha_registro)}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{selectedClient.total_citas} citas totales</span>
                </div>
                <h2
                  id="perfil-cliente-title"
                  className="font-display text-2xl font-semibold text-zinc-950 mt-1"
                >
                  {selectedClient.nombre}
                </h2>
                <p className="text-xs text-zinc-600 mt-1">
                  {selectedClient.telefono || 'Sin teléfono'}
                  {selectedClient.correo ? ` · ${selectedClient.correo}` : ' · Sin correo registrado'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedCode(null)}
                aria-label="Cerrar ficha de cliente"
                className="p-2 rounded-lg text-zinc-500 hover:bg-zinc-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Access Code & 3 Key Actions */}
            <div className="p-5 rounded-xl bg-[#FDF2F6] border border-[#7C2D4F]/20 space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <p className="text-xs font-medium text-[#7C2D4F]">Código de acceso personal</p>
                  <p
                    data-testid="admin-client-detail-code"
                    className="font-mono text-2xl font-semibold tracking-wide text-zinc-950 mt-1"
                  >
                    {selectedClient.codigo_acceso}
                  </p>
                </div>
                <CopyButton
                  text={buildMagicLink(selectedClient.codigo_acceso, undefined, tenantSlug)}
                  label="Copiar enlace directo"
                  copiedLabel="Enlace copiado"
                  variant="subtle"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <CopyButton
                  text={selectedClient.codigo_acceso}
                  label="Copiar código"
                  variant="default"
                  className="w-full"
                />

                <a
                  href={buildWhatsAppForClient(selectedClient)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-emerald-700 text-white hover:bg-emerald-800 transition-colors whitespace-nowrap"
                >
                  <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Enviar por WhatsApp</span>
                </a>

                <button
                  type="button"
                  onClick={() => setConfirmRegen(true)}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-rose-300 bg-white text-rose-700 hover:bg-rose-50 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Regenerar código</span>
                </button>
              </div>

              {/* Explicit Regeneration Confirmation */}
              {confirmRegen && (
                <div className="p-4 rounded-lg bg-white border border-rose-300 space-y-3">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle
                      className="w-4 h-4 text-rose-700 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <div className="text-xs text-zinc-700 leading-relaxed">
                      <p className="font-semibold text-zinc-950">
                        ¿Confirmas regenerar el código de {selectedClient.nombre}?
                      </p>
                      <p className="mt-1">
                        El código anterior{' '}
                        <span className="font-mono font-semibold">{selectedClient.codigo_acceso}</span>{' '}
                        quedará invalidado de inmediato y todas sus reservas e historial se
                        vincularán al nuevo código.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmRegen(false)}
                      className="px-3 py-1.5 text-xs font-medium rounded-md border border-zinc-300 text-zinc-700 hover:bg-zinc-50 cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={regenBusy}
                      onClick={handleConfirmRegenerate}
                      className="px-3.5 py-1.5 text-xs font-medium rounded-md bg-rose-700 text-white hover:bg-rose-800 disabled:opacity-50 cursor-pointer"
                    >
                      {regenBusy ? 'Regenerando…' : 'Sí, invalidar y regenerar'}
                    </button>
                  </div>
                </div>
              )}

              {regenNotice && (
                <p
                  role="status"
                  className="text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg p-3"
                >
                  {regenNotice}
                </p>
              )}
            </div>

            {/* Editable Internal Notes & Active Toggle */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="client-internal-notes"
                  className="text-sm font-semibold text-zinc-950"
                >
                  Notas internas
                </label>
                <label className="inline-flex items-center gap-2 text-xs text-zinc-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={activoDraft}
                    onChange={(e) => setActivoDraft(e.target.checked)}
                    className="rounded border-zinc-300 accent-[#7C2D4F]"
                  />
                  <span>Perfil activo para iniciar sesión</span>
                </label>
              </div>
              <textarea
                id="client-internal-notes"
                rows={3}
                value={notesDraft}
                onChange={(e) => setNotesDraft(e.target.value)}
                placeholder="Alergias, fórmulas, preferencias de especialista o recordatorios internos…"
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-zinc-300 focus:outline-none focus:border-[#7C2D4F]"
              />
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-emerald-700 font-medium">
                  {notesSavedToast ? 'Cambios guardados en Clientes.' : ''}
                </span>
                <button
                  type="button"
                  disabled={savingNotes}
                  onClick={handleSaveNotes}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-zinc-950 text-white hover:bg-zinc-800 disabled:opacity-50 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{savingNotes ? 'Guardando…' : 'Guardar notas'}</span>
                </button>
              </div>
            </div>

            {/* Client Full Reservation & History List */}
            <div className="space-y-4 pt-2 border-t border-zinc-200">
              <h3 className="font-display text-base font-semibold text-zinc-950">
                Reservas activas y recientes ({clientReservas.length})
              </h3>
              {clientReservas.length === 0 ? (
                <p className="text-xs text-zinc-500">Sin reservas registradas.</p>
              ) : (
                <div className="divide-y divide-zinc-100 border border-zinc-200 rounded-lg">
                  {clientReservas.map((r) => (
                    <div
                      key={r.codigo_cita}
                      className="p-3.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div>
                        <p className="font-medium text-zinc-950">{r.servicio_nombre}</p>
                        <p className="text-zinc-500 mt-0.5">
                          <span className="font-mono">{r.codigo_cita}</span> · {r.especialista_nombre}{' '}
                          · {formatDateES(r.fecha)} {r.hora}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <StatusText estado={r.estado} />
                        <p className="font-mono text-zinc-700 mt-0.5 tabular-nums">
                          {formatCurrency(r.precio, config.moneda)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <h3 className="font-display text-base font-semibold text-zinc-950 pt-2">
                Historial completo ({clientHistorial.length})
              </h3>
              {clientHistorial.length === 0 ? (
                <p className="text-xs text-zinc-500">Sin registros previos en historial.</p>
              ) : (
                <div className="divide-y divide-zinc-100 border border-zinc-200 rounded-lg">
                  {clientHistorial.map((h) => (
                    <div
                      key={h.id}
                      className="p-3.5 flex items-start justify-between gap-3 text-xs"
                    >
                      <div>
                        <p className="font-medium text-zinc-950">{h.servicio_nombre}</p>
                        <p className="text-zinc-500 mt-0.5">
                          <span className="font-mono">{h.codigo_cita}</span> · {formatDateES(h.fecha)}{' '}
                          {h.hora} · {h.detalle}
                        </p>
                      </div>
                      <StatusText estado={h.estado} />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

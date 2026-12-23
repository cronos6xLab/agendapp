import { FormEvent, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { ConfigSistema, Especialista, Excepcion, Servicio } from '../../types';
import { formatCurrency, formatDateES, getTodayISO } from '../../utils/calendar';

interface AdminCatalogsViewProps {
  section: 'especialistas' | 'servicios' | 'excepciones';
  especialistas: Especialista[];
  servicios: Servicio[];
  excepciones: Excepcion[];
  config: ConfigSistema;
  maxServicios?: number | null;
  maxEspecialistas?: number | null;
  onOpenBilling?: () => void;
  onSaveEspecialista: (esp: Especialista) => Promise<{ ok: boolean; error?: string }>;
  onSaveServicio: (srv: Servicio) => Promise<{ ok: boolean; error?: string }>;
  onAddExcepcion: (exc: Excepcion) => Promise<void>;
  onDeleteExcepcion: (id: string) => Promise<void>;
}

export function AdminCatalogsView({
  section,
  especialistas,
  servicios,
  excepciones,
  config,
  maxServicios = null,
  maxEspecialistas = null,
  onOpenBilling,
  onSaveEspecialista,
  onSaveServicio,
  onAddExcepcion,
  onDeleteExcepcion,
}: AdminCatalogsViewProps) {
  // New Exception form
  const [excFecha, setExcFecha] = useState(getTodayISO());
  const [excEspId, setExcEspId] = useState('');
  const [excTipo, setExcTipo] = useState<'bloqueo_dia' | 'horario_especial'>('bloqueo_dia');
  const [excMotivo, setExcMotivo] = useState('');
  const [excInicio, setExcInicio] = useState('10:00');
  const [excFin, setExcFin] = useState('15:00');

  // New Service quick form
  const [srvNombre, setSrvNombre] = useState('');
  const [srvCat, setSrvCat] = useState('Piel');
  const [srvDur, setSrvDur] = useState(45);
  const [srvPrecio, setSrvPrecio] = useState(650);

  // New Specialist quick form
  const [espNombre, setEspNombre] = useState('');
  const [espEspecialidad, setEspEspecialidad] = useState('Cuidado Facial y Diseño');
  const [espInicio, setEspInicio] = useState('09:00');
  const [espFin, setEspFin] = useState('18:00');

  // Quota error banner
  const [quotaError, setQuotaError] = useState<string | null>(null);

  const handleAddException = async (e: FormEvent) => {
    e.preventDefault();
    if (!excFecha || !excMotivo.trim()) return;
    await onAddExcepcion({
      id: `exc-${Date.now()}`,
      fecha: excFecha,
      especialista_id: excEspId,
      motivo: excMotivo.trim(),
      tipo: excTipo,
      hora_inicio: excTipo === 'horario_especial' ? excInicio : undefined,
      hora_fin: excTipo === 'horario_especial' ? excFin : undefined,
    });
    setExcMotivo('');
  };

  const handleAddService = async (e: FormEvent) => {
    e.preventDefault();
    if (!srvNombre.trim()) return;
    setQuotaError(null);
    const res = await onSaveServicio({
      id: `srv-${Date.now()}`,
      nombre: srvNombre.trim(),
      categoria: srvCat,
      duracion_min: Number(srvDur) || 45,
      precio: Number(srvPrecio) || 500,
      descripcion: 'Servicio agregado desde Canvas Studio.',
      activo: true,
    });
    if (!res.ok) {
      setQuotaError(res.error || 'No se pudo agregar el servicio.');
      return;
    }
    setSrvNombre('');
  };

  const handleAddSpecialist = async (e: FormEvent) => {
    e.preventDefault();
    if (!espNombre.trim()) return;
    setQuotaError(null);
    const res = await onSaveEspecialista({
      id: `esp-${Date.now()}`,
      nombre: espNombre.trim(),
      especialidad: espEspecialidad.trim() || 'Atención General',
      horario_inicio: espInicio,
      horario_fin: espFin,
      dias_laborales: [1, 2, 3, 4, 5, 6],
      activo: true,
    });
    if (!res.ok) {
      setQuotaError(res.error || 'No se pudo agregar el especialista.');
      return;
    }
    setEspNombre('');
  };

  if (section === 'especialistas') {
    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h1 className="font-display text-2xl font-semibold text-zinc-950">Especialistas</h1>
            <p className="text-sm text-zinc-500 mt-0.5">
              Equipo activo en agenda y horarios base de atención.
            </p>
          </div>
          {maxEspecialistas !== null && (
            <p className="text-xs text-zinc-500 font-mono tabular-nums">
              Uso del plan: {especialistas.length} / {maxEspecialistas} especialistas
            </p>
          )}
        </div>

        {quotaError && (
          <div
            role="alert"
            className="p-4 rounded-xl bg-rose-50/80 border border-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-rose-900"
          >
            <p>{quotaError}</p>
            {onOpenBilling && (
              <button
                type="button"
                onClick={onOpenBilling}
                className="px-3 py-1.5 font-medium rounded-lg bg-[#7C2D4F] text-white hover:bg-[#64223F] whitespace-nowrap shrink-0 self-start sm:self-auto cursor-pointer"
              >
                Ver planes Pro
              </button>
            )}
          </div>
        )}

        <form
          onSubmit={handleAddSpecialist}
          className="bg-white border border-zinc-200 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
        >
          <div className="sm:col-span-3">
            <label htmlFor="new-esp-name" className="block text-xs font-medium text-zinc-700 mb-1">
              Nuevo especialista
            </label>
            <input
              id="new-esp-name"
              type="text"
              value={espNombre}
              onChange={(e) => setEspNombre(e.target.value)}
              placeholder="Ej. Renata Morales"
              className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 focus:outline-none focus:border-[#7C2D4F]"
            />
          </div>
          <div className="sm:col-span-3">
            <label htmlFor="new-esp-spec" className="block text-xs font-medium text-zinc-700 mb-1">
              Especialidad
            </label>
            <input
              id="new-esp-spec"
              type="text"
              value={espEspecialidad}
              onChange={(e) => setEspEspecialidad(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 focus:outline-none focus:border-[#7C2D4F]"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="new-esp-start" className="block text-xs font-medium text-zinc-700 mb-1">
              Entrada
            </label>
            <input
              id="new-esp-start"
              type="time"
              value={espInicio}
              onChange={(e) => setEspInicio(e.target.value)}
              className="w-full px-2.5 py-2 text-sm font-mono rounded-lg border border-zinc-300"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="new-esp-end" className="block text-xs font-medium text-zinc-700 mb-1">
              Salida
            </label>
            <input
              id="new-esp-end"
              type="time"
              value={espFin}
              onChange={(e) => setEspFin(e.target.value)}
              className="w-full px-2.5 py-2 text-sm font-mono rounded-lg border border-zinc-300"
            />
          </div>
          <div className="sm:col-span-2">
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 text-sm font-medium rounded-lg bg-[#7C2D4F] text-white hover:bg-[#64223F] cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Agregar</span>
            </button>
          </div>
        </form>

        <div className="bg-white border border-zinc-200 rounded-xl divide-y divide-zinc-100">
          {especialistas.map((esp) => (
            <div
              key={esp.id}
              className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div>
                <p className="font-medium text-zinc-950">{esp.nombre}</p>
                <p className="text-xs text-zinc-500 mt-0.5">
                  {esp.especialidad} · Horario{' '}
                  <span className="font-mono tabular-nums">
                    {esp.horario_inicio} – {esp.horario_fin}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSaveEspecialista({ ...esp, activo: !esp.activo })}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-lg border transition-colors self-start sm:self-auto cursor-pointer ${
                  esp.activo
                    ? 'border-zinc-300 text-zinc-800 hover:bg-zinc-50'
                    : 'border-emerald-300 text-emerald-700 hover:bg-emerald-50'
                }`}
              >
                {esp.activo ? 'Activo · Pausar' : 'Pausado · Activar'}
              </button>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (section === 'servicios') {
    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h1 className="font-display text-2xl font-semibold text-zinc-950">Servicios</h1>
            <p className="text-sm text-zinc-500 mt-0.5">
              Catálogo sincronizado con el portal público de citas.
            </p>
          </div>
          {maxServicios !== null && (
            <p className="text-xs text-zinc-500 font-mono tabular-nums">
              Uso del plan: {servicios.length} / {maxServicios} servicios
            </p>
          )}
        </div>

        {quotaError && (
          <div
            role="alert"
            className="p-4 rounded-xl bg-rose-50/80 border border-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-rose-900"
          >
            <p>{quotaError}</p>
            {onOpenBilling && (
              <button
                type="button"
                onClick={onOpenBilling}
                className="px-3 py-1.5 font-medium rounded-lg bg-[#7C2D4F] text-white hover:bg-[#64223F] whitespace-nowrap shrink-0 self-start sm:self-auto cursor-pointer"
              >
                Ver planes Pro
              </button>
            )}
          </div>
        )}

        <form
          onSubmit={handleAddService}
          className="bg-white border border-zinc-200 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
        >
          <div className="sm:col-span-4">
            <label htmlFor="new-srv-name" className="block text-xs font-medium text-zinc-700 mb-1">
              Nuevo servicio
            </label>
            <input
              id="new-srv-name"
              type="text"
              value={srvNombre}
              onChange={(e) => setSrvNombre(e.target.value)}
              placeholder="Ej. Diseño de Labios Hidratante"
              className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 focus:outline-none focus:border-[#7C2D4F]"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="new-srv-cat" className="block text-xs font-medium text-zinc-700 mb-1">
              Categoría
            </label>
            <input
              id="new-srv-cat"
              type="text"
              value={srvCat}
              onChange={(e) => setSrvCat(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 focus:outline-none focus:border-[#7C2D4F]"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="new-srv-dur" className="block text-xs font-medium text-zinc-700 mb-1">
              Minutos
            </label>
            <input
              id="new-srv-dur"
              type="number"
              min={15}
              step={15}
              value={srvDur}
              onChange={(e) => setSrvDur(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-zinc-300 focus:outline-none focus:border-[#7C2D4F]"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="new-srv-price" className="block text-xs font-medium text-zinc-700 mb-1">
              Precio ({config.moneda})
            </label>
            <input
              id="new-srv-price"
              type="number"
              min={0}
              step={50}
              value={srvPrecio}
              onChange={(e) => setSrvPrecio(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-zinc-300 focus:outline-none focus:border-[#7C2D4F]"
            />
          </div>
          <div className="sm:col-span-2">
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 text-sm font-medium rounded-lg bg-[#7C2D4F] text-white hover:bg-[#64223F] cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Agregar</span>
            </button>
          </div>
        </form>

        <div className="bg-white border border-zinc-200 rounded-xl divide-y divide-zinc-100">
          {servicios.map((srv) => (
            <div
              key={srv.id}
              className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div>
                <p className="font-medium text-zinc-950">{srv.nombre}</p>
                <p className="text-xs text-zinc-500 mt-0.5">
                  {srv.categoria} · <span className="tabular-nums">{srv.duracion_min} min</span> ·{' '}
                  <span className="font-mono font-medium text-zinc-800 tabular-nums">
                    {formatCurrency(srv.precio, config.moneda)}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSaveServicio({ ...srv, activo: !srv.activo })}
                className="px-3.5 py-1.5 text-xs font-medium rounded-lg border border-zinc-300 text-zinc-700 hover:bg-zinc-50 self-start sm:self-auto cursor-pointer"
              >
                {srv.activo ? 'Visible · Ocultar' : 'Oculto · Mostrar'}
              </button>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-zinc-950">Excepciones</h1>
        <p className="text-sm text-zinc-500 mt-0.5">
          Bloqueos de día completo o jornadas con horario especial.
        </p>
      </div>

      <form
        onSubmit={handleAddException}
        className="bg-white border border-zinc-200 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
      >
        <div className="sm:col-span-3">
          <label htmlFor="exc-fecha" className="block text-xs font-medium text-zinc-700 mb-1">
            Fecha
          </label>
          <input
            id="exc-fecha"
            type="date"
            value={excFecha}
            onChange={(e) => setExcFecha(e.target.value)}
            className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300"
          />
        </div>
        <div className="sm:col-span-3">
          <label htmlFor="exc-esp" className="block text-xs font-medium text-zinc-700 mb-1">
            Alcance
          </label>
          <select
            id="exc-esp"
            value={excEspId}
            onChange={(e) => setExcEspId(e.target.value)}
            className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 bg-white"
          >
            <option value="">Todo el estudio</option>
            {especialistas.map((e) => (
              <option key={e.id} value={e.id}>
                {e.nombre}
              </option>
            ))}
          </select>
        </div>
        <div className="sm:col-span-3">
          <label htmlFor="exc-tipo" className="block text-xs font-medium text-zinc-700 mb-1">
            Tipo
          </label>
          <select
            id="exc-tipo"
            value={excTipo}
            onChange={(e) => setExcTipo(e.target.value as 'bloqueo_dia' | 'horario_especial')}
            className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 bg-white"
          >
            <option value="bloqueo_dia">Bloqueo todo el día</option>
            <option value="horario_especial">Horario especial</option>
          </select>
        </div>
        <div className="sm:col-span-3">
          <label htmlFor="exc-motivo" className="block text-xs font-medium text-zinc-700 mb-1">
            Motivo
          </label>
          <input
            id="exc-motivo"
            type="text"
            value={excMotivo}
            onChange={(e) => setExcMotivo(e.target.value)}
            placeholder="Ej. Día festivo"
            className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-300"
          />
        </div>
        {excTipo === 'horario_especial' && (
          <>
            <div className="sm:col-span-3">
              <label htmlFor="exc-inicio" className="block text-xs font-medium text-zinc-700 mb-1">
                Hora inicio
              </label>
              <input
                id="exc-inicio"
                type="time"
                value={excInicio}
                onChange={(e) => setExcInicio(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-zinc-300"
              />
            </div>
            <div className="sm:col-span-3">
              <label htmlFor="exc-fin" className="block text-xs font-medium text-zinc-700 mb-1">
                Hora fin
              </label>
              <input
                id="exc-fin"
                type="time"
                value={excFin}
                onChange={(e) => setExcFin(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-zinc-300"
              />
            </div>
          </>
        )}
        <div className="sm:col-span-12 flex justify-end">
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg bg-[#7C2D4F] text-white hover:bg-[#64223F] cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Registrar excepción</span>
          </button>
        </div>
      </form>

      <div className="bg-white border border-zinc-200 rounded-xl divide-y divide-zinc-100">
        {excepciones.length === 0 ? (
          <p className="p-6 text-sm text-zinc-500">No hay excepciones activas.</p>
        ) : (
          excepciones.map((ex) => {
            const esp = especialistas.find((e) => e.id === ex.especialista_id);
            return (
              <div
                key={ex.id}
                className="p-4 flex items-center justify-between gap-4 text-sm"
              >
                <div>
                  <p className="font-medium text-zinc-950 capitalize">
                    {formatDateES(ex.fecha)} · {ex.motivo}
                  </p>
                  <p className="text-xs text-zinc-500 mt-0.5">
                    {esp ? esp.nombre : 'Todo el estudio'} ·{' '}
                    {ex.tipo === 'bloqueo_dia'
                      ? 'Día bloqueado'
                      : `Horario especial ${ex.hora_inicio} – ${ex.hora_fin}`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteExcepcion(ex.id)}
                  aria-label={`Eliminar excepción ${ex.motivo}`}
                  className="p-2 text-zinc-500 hover:text-rose-700 rounded-md hover:bg-rose-50 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

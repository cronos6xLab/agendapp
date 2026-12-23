import { FormEvent, useEffect, useState } from 'react';
import { RotateCcw, Save } from 'lucide-react';
import { ConfigSistema, PlantillasWhatsApp } from '../../types';
import {
  buildMagicLink,
  formatAccessCode,
  normalizePrefix,
  renderWhatsAppTemplate,
} from '../../utils/accessCode';

interface AdminSettingsViewProps {
  config: ConfigSistema;
  isSaasMode?: boolean;
  tenantSlug?: string;
  allowCodeLength8?: boolean;
  allowCustomWhatsAppTemplates?: boolean;
  onOpenBilling?: () => void;
  onSaveConfig: (updated: Partial<ConfigSistema>) => Promise<void>;
  onResetDemoData: () => Promise<void>;
}

const TEMPLATE_VARIABLES = [
  '{codigo_acceso}',
  '{enlace_mis_reservas}',
  '{nombre}',
  '{codigo_cita}',
  '{servicio}',
  '{especialista}',
  '{fecha}',
  '{hora}',
  '{negocio}',
] as const;

const TEMPLATE_TABS: Array<{ key: keyof PlantillasWhatsApp; label: string }> = [
  { key: 'confirmacion', label: 'Confirmación' },
  { key: 'recordatorio', label: 'Recordatorio' },
  { key: 'reagendado', label: 'Reagendado' },
  { key: 'envio_codigo', label: 'Envío de código' },
];

export function AdminSettingsView({
  config,
  isSaasMode = false,
  tenantSlug,
  allowCodeLength8 = true,
  allowCustomWhatsAppTemplates = true,
  onOpenBilling,
  onSaveConfig,
  onResetDemoData,
}: AdminSettingsViewProps) {
  const [draft, setDraft] = useState<ConfigSistema>(config);
  const [activeTemplate, setActiveTemplate] = useState<keyof PlantillasWhatsApp>('confirmacion');
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    setDraft(config);
  }, [config]);

  const previewCode = formatAccessCode(
    normalizePrefix(draft.prefijo_codigo),
    draft.longitud_codigo === 8 ? 'K7M9P2W4' : 'K7M9P2'
  );

  const sampleRenderedTemplate = renderWhatsAppTemplate(
    draft.plantillas_whatsapp[activeTemplate],
    {
      nombre: 'Sofía Ramírez',
      negocio: draft.nombre_negocio,
      servicio: 'Laminado de Cejas + Diseño Orgánico',
      especialista: 'Valeria Soto',
      fecha: 'Lunes, 28 de diciembre',
      hora: '11:00',
      codigo_cita: 'C-4829',
      codigo_acceso: previewCode,
      enlace_mis_reservas: buildMagicLink(previewCode, undefined, tenantSlug),
    }
  );

  const handleInsertVariable = (token: string) => {
    setDraft((prev) => ({
      ...prev,
      plantillas_whatsapp: {
        ...prev.plantillas_whatsapp,
        [activeTemplate]: `${prev.plantillas_whatsapp[activeTemplate]} ${token}`,
      },
    }));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedNotice(null);
    await onSaveConfig(draft);
    setSaving(false);
    setSavedNotice('Configuración guardada correctamente.');
    setTimeout(() => setSavedNotice(null), 2500);
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-zinc-950">
            Ajustes y Sistema
          </h1>
          <p className="text-sm text-zinc-500 mt-0.5">
            Configura los datos de tu estudio, códigos de acceso de cliente, privacidad y plantillas de WhatsApp.
          </p>
        </div>
        {savedNotice && (
          <p role="status" className="text-xs font-semibold text-emerald-700">
            {savedNotice}
          </p>
        )}
      </div>

      <form onSubmit={handleSubmit} className="space-y-8">
        {/* Section 1: Client Access Code & Privacy Settings */}
        <section className="bg-white border border-zinc-200 rounded-xl p-6 space-y-6">
          <div>
            <h2 className="font-display text-lg font-semibold text-zinc-950">
              Códigos de Acceso de Cliente y Privacidad
            </h2>
            <p className="text-xs text-zinc-500 mt-0.5">
              Alfabeto no ambiguo (<span className="font-mono">ABCDEFGHJKMNPQRSTUVWXYZ23456789</span>, sin 0, O, 1, I, L) y generación aleatoria no secuencial.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-end">
            <div>
              <label
                htmlFor="cfg-prefijo"
                className="block text-xs font-medium text-zinc-700 mb-1.5"
              >
                Prefijo del código (2–4 letras)
              </label>
              <input
                id="cfg-prefijo"
                type="text"
                maxLength={5}
                value={draft.prefijo_codigo}
                onChange={(e) => setDraft({ ...draft, prefijo_codigo: e.target.value.toUpperCase() })}
                placeholder="VB-"
                className="w-full px-3.5 py-2 text-sm font-mono uppercase rounded-lg border border-zinc-300 focus:outline-none focus:border-[#7C2D4F]"
              />
            </div>

            <div>
              <span className="block text-xs font-medium text-zinc-700 mb-1.5">
                Longitud aleatoria
              </span>
              <div className="grid grid-cols-2 gap-2 p-1 bg-zinc-100 rounded-lg">
                {([6, 8] as const).map((len) => {
                  const locked = len === 8 && !allowCodeLength8;
                  return (
                    <button
                      key={len}
                      type="button"
                      disabled={locked}
                      onClick={() => setDraft({ ...draft, longitud_codigo: len })}
                      className={`py-1.5 text-xs font-medium rounded-md transition-colors ${
                        locked
                          ? 'text-zinc-400 cursor-not-allowed'
                          : draft.longitud_codigo === len
                            ? 'bg-white text-zinc-950 shadow-xs cursor-pointer'
                            : 'text-zinc-600 hover:text-zinc-950 cursor-pointer'
                      }`}
                    >
                      {len} caracteres{locked ? ' (Pro)' : ''}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="p-3 rounded-lg bg-zinc-50 border border-zinc-200">
              <p className="text-xs text-zinc-500">Vista previa del formato</p>
              <p className="font-mono text-base font-semibold tracking-wider text-zinc-950 mt-0.5">
                {previewCode}
              </p>
            </div>
          </div>

          <div className="divide-y divide-zinc-100 border-t border-zinc-100 pt-2">
            <label className="py-3.5 flex items-start justify-between gap-4 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-zinc-950">
                  Enmascarar teléfono y correo en la vista pública del historial
                </p>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Muestra los datos de contacto parcialmente ocultos en Mis Reservas (ej.{' '}
                  <span className="font-mono">••• ••• 5678</span> y{' '}
                  <span className="font-mono">s••••@correo.mx</span>).
                </p>
              </div>
              <input
                type="checkbox"
                checked={draft.enmascarar_contacto_publico}
                onChange={(e) =>
                  setDraft({ ...draft, enmascarar_contacto_publico: e.target.checked })
                }
                className="mt-1 w-4 h-4 accent-[#7C2D4F]"
              />
            </label>

            <label className="py-3.5 flex items-start justify-between gap-4 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-zinc-950">
                  Exigir correo electrónico obligatorio al reservar
                </p>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Desactivado por defecto para permitir reservas e inicio de sesión sin correo.
                </p>
              </div>
              <input
                type="checkbox"
                checked={draft.correo_obligatorio}
                onChange={(e) => setDraft({ ...draft, correo_obligatorio: e.target.checked })}
                className="mt-1 w-4 h-4 accent-[#7C2D4F]"
              />
            </label>

            <label className="py-3.5 flex items-start justify-between gap-4 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-zinc-950">
                  Exigir teléfono / WhatsApp obligatorio al reservar
                </p>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Si está desactivado, los clientes pueden reservar únicamente con su nombre y recibir su código personal.
                </p>
              </div>
              <input
                type="checkbox"
                checked={draft.telefono_obligatorio}
                onChange={(e) => setDraft({ ...draft, telefono_obligatorio: e.target.checked })}
                className="mt-1 w-4 h-4 accent-[#7C2D4F]"
              />
            </label>
          </div>
        </section>

        {/* Section 2: 4 Editable WhatsApp Templates */}
        <section className="bg-white border border-zinc-200 rounded-xl p-6 space-y-5">
          <div>
            <h2 className="font-display text-lg font-semibold text-zinc-950">
              Plantillas de WhatsApp (4 plantillas editables)
            </h2>
            <p className="text-xs text-zinc-500 mt-0.5">
              Incluye las variables <span className="font-mono">{'{codigo_acceso}'}</span> y{' '}
              <span className="font-mono">{'{enlace_mis_reservas}'}</span> en tus mensajes.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-zinc-100 rounded-lg self-start">
            {TEMPLATE_TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setActiveTemplate(t.key)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTemplate === t.key
                    ? 'bg-white text-zinc-950 shadow-xs'
                    : 'text-zinc-600 hover:text-zinc-950'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {!allowCustomWhatsAppTemplates && (
            <div className="p-3.5 rounded-lg bg-zinc-50 border border-zinc-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-zinc-700">
              <span>
                En la Prueba Gratis de 7 días las plantillas usan el formato base. Activa Plan Mensual ($99 MXN) o Anual ($999 MXN) para editarlas.
              </span>
              {onOpenBilling && (
                <button
                  type="button"
                  onClick={onOpenBilling}
                  className="font-semibold text-[#7C2D4F] hover:underline whitespace-nowrap cursor-pointer"
                >
                  Actualizar plan →
                </button>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 space-y-3">
              <label
                htmlFor="whatsapp-template-editor"
                className="block text-xs font-medium text-zinc-700"
              >
                Texto de plantilla: {TEMPLATE_TABS.find((t) => t.key === activeTemplate)?.label}
              </label>
              <textarea
                id="whatsapp-template-editor"
                rows={7}
                readOnly={!allowCustomWhatsAppTemplates}
                value={draft.plantillas_whatsapp[activeTemplate]}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    plantillas_whatsapp: {
                      ...draft.plantillas_whatsapp,
                      [activeTemplate]: e.target.value,
                    },
                  })
                }
                className={`w-full px-3.5 py-2.5 text-sm rounded-lg border border-zinc-300 focus:outline-none focus:border-[#7C2D4F] font-sans leading-relaxed ${
                  !allowCustomWhatsAppTemplates ? 'bg-zinc-50 text-zinc-600' : ''
                }`}
              />
              {allowCustomWhatsAppTemplates && (
                <div>
                  <p className="text-xs text-zinc-500 mb-2">Insertar variable disponible:</p>
                  <div className="flex flex-wrap gap-1.5">
                    {TEMPLATE_VARIABLES.map((token) => (
                      <button
                        key={token}
                        type="button"
                        onClick={() => handleInsertVariable(token)}
                        className="px-2.5 py-1 text-xs font-mono rounded-md border border-zinc-200 bg-zinc-50 text-zinc-800 hover:border-[#7C2D4F] hover:text-[#7C2D4F] transition-colors cursor-pointer"
                      >
                        {token}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="lg:col-span-5 bg-zinc-50 border border-zinc-200 rounded-lg p-4">
              <p className="text-xs font-medium text-zinc-500 mb-2">Vista previa del mensaje</p>
              <pre className="whitespace-pre-wrap font-sans text-xs text-zinc-800 leading-relaxed">
                {sampleRenderedTemplate}
              </pre>
            </div>
          </div>
        </section>

        {/* Section 3: Business Profile */}
        <section className="bg-white border border-zinc-200 rounded-xl p-6 space-y-5">
          <div>
            <h2 className="font-display text-lg font-semibold text-zinc-950">
              Perfil del negocio
            </h2>
            <p className="text-xs text-zinc-500 mt-0.5">
              Estos datos se muestran en tu portal público de reservas, invitaciones de calendario y mensajes de WhatsApp.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="cfg-negocio" className="block text-xs font-medium text-zinc-700 mb-1">
                Nombre del negocio
              </label>
              <input
                id="cfg-negocio"
                type="text"
                value={draft.nombre_negocio}
                onChange={(e) => setDraft({ ...draft, nombre_negocio: e.target.value })}
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-zinc-300 focus:outline-none focus:border-[#7C2D4F]"
              />
            </div>
            <div>
              <label htmlFor="cfg-whatsapp" className="block text-xs font-medium text-zinc-700 mb-1">
                WhatsApp del negocio (con lada, sin +)
              </label>
              <input
                id="cfg-whatsapp"
                type="text"
                inputMode="tel"
                value={draft.whatsapp_negocio}
                onChange={(e) => setDraft({ ...draft, whatsapp_negocio: e.target.value })}
                className="w-full px-3.5 py-2 text-sm font-mono rounded-lg border border-zinc-300 focus:outline-none focus:border-[#7C2D4F]"
              />
            </div>
            <div>
              <label htmlFor="cfg-direccion" className="block text-xs font-medium text-zinc-700 mb-1">
                Dirección
              </label>
              <input
                id="cfg-direccion"
                type="text"
                value={draft.direccion}
                onChange={(e) => setDraft({ ...draft, direccion: e.target.value })}
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-zinc-300 focus:outline-none focus:border-[#7C2D4F]"
              />
            </div>
            <div>
              <label htmlFor="cfg-horario" className="block text-xs font-medium text-zinc-700 mb-1">
                Horario visible en el portal
              </label>
              <input
                id="cfg-horario"
                type="text"
                value={draft.horario_general}
                onChange={(e) => setDraft({ ...draft, horario_general: e.target.value })}
                placeholder="Lun – Sáb · 09:00 a 19:00"
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-zinc-300 focus:outline-none focus:border-[#7C2D4F]"
              />
            </div>

            {!isSaasMode && (
              <div>
                <label htmlFor="cfg-pin" className="block text-xs font-medium text-zinc-700 mb-1">
                  PIN de acceso (Modo Demo Local)
                </label>
                <input
                  id="cfg-pin"
                  type="text"
                  inputMode="numeric"
                  value={draft.admin_pin}
                  onChange={(e) => setDraft({ ...draft, admin_pin: e.target.value })}
                  className="w-full px-3.5 py-2 text-sm font-mono rounded-lg border border-zinc-300 focus:outline-none focus:border-[#7C2D4F]"
                />
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-zinc-200">
            {!isSaasMode ? (
              <button
                type="button"
                onClick={onResetDemoData}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-zinc-300 text-zinc-700 hover:bg-zinc-50 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Restablecer datos semilla Demo</span>
              </button>
            ) : (
              <p className="text-xs text-zinc-500">
                Sincronizado en tiempo real con Firebase Firestore.
              </p>
            )}

            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 text-sm font-medium rounded-lg bg-[#7C2D4F] text-white hover:bg-[#64223F] disabled:opacity-50 cursor-pointer"
            >
              <Save className="w-4 h-4" aria-hidden="true" />
              <span>{saving ? 'Guardando…' : 'Guardar configuración'}</span>
            </button>
          </div>
        </section>
      </form>
    </div>
  );
}

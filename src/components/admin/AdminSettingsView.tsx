import { FormEvent, useState } from 'react';
import { Code2, RotateCcw, Save } from 'lucide-react';
import { ConfigSistema, PlantillasWhatsApp } from '../../types';
import {
  CODIGO_GS_SOURCE,
  JSON_CONTRACT_ACTIONS,
  SHEETS_SCHEMA_SPEC,
} from '../../data/googleAppsScript';
import {
  buildMagicLink,
  formatAccessCode,
  normalizePrefix,
  renderWhatsAppTemplate,
} from '../../utils/accessCode';
import { CopyButton } from '../CopyButton';

interface AdminSettingsViewProps {
  config: ConfigSistema;
  isSaasMode?: boolean;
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
  allowCodeLength8 = true,
  allowCustomWhatsAppTemplates = true,
  onOpenBilling,
  onSaveConfig,
  onResetDemoData,
}: AdminSettingsViewProps) {
  const [draft, setDraft] = useState<ConfigSistema>(config);
  const [activeTemplate, setActiveTemplate] = useState<keyof PlantillasWhatsApp>('confirmacion');
  const [activeDocsTab, setActiveDocsTab] = useState<'contrato' | 'hojas' | 'script'>('contrato');
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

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
      fecha: 'lunes, 28 de diciembre',
      hora: '11:00',
      codigo_cita: 'C-4829',
      codigo_acceso: previewCode,
      enlace_mis_reservas: buildMagicLink(previewCode),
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
            Configura códigos de acceso de cliente, privacidad, plantillas de WhatsApp y conexión Google Sheets.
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

        {/* Section 3: Business Profile & Backend Mode */}
        <section className="bg-white border border-zinc-200 rounded-xl p-6 space-y-5">
          <h2 className="font-display text-lg font-semibold text-zinc-950">
            Datos del estudio y modo de persistencia
          </h2>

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
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-zinc-300"
              />
            </div>
            <div>
              <label htmlFor="cfg-whatsapp" className="block text-xs font-medium text-zinc-700 mb-1">
                WhatsApp del negocio (con lada, sin +)
              </label>
              <input
                id="cfg-whatsapp"
                type="text"
                value={draft.whatsapp_negocio}
                onChange={(e) => setDraft({ ...draft, whatsapp_negocio: e.target.value })}
                className="w-full px-3.5 py-2 text-sm font-mono rounded-lg border border-zinc-300"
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
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-zinc-300"
              />
            </div>
            <div>
              <label htmlFor="cfg-pin" className="block text-xs font-medium text-zinc-700 mb-1">
                PIN de administrador (protege acciones admin en Sheets)
              </label>
              <input
                id="cfg-pin"
                type="text"
                value={draft.admin_pin}
                onChange={(e) => setDraft({ ...draft, admin_pin: e.target.value })}
                className="w-full px-3.5 py-2 text-sm font-mono rounded-lg border border-zinc-300"
              />
            </div>
          </div>

          {!isSaasMode && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-zinc-100">
              <div>
                <span className="block text-xs font-medium text-zinc-700 mb-1.5">
                  Origen de datos
                </span>
                <div className="grid grid-cols-2 gap-2 p-1 bg-zinc-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setDraft({ ...draft, modo_backend: 'demo' })}
                    className={`py-2 text-xs font-medium rounded-md cursor-pointer ${
                      draft.modo_backend === 'demo'
                        ? 'bg-white text-zinc-950 shadow-xs'
                        : 'text-zinc-600'
                    }`}
                  >
                    Modo Demo Local
                  </button>
                  <button
                    type="button"
                    onClick={() => setDraft({ ...draft, modo_backend: 'sheets' })}
                    className={`py-2 text-xs font-medium rounded-md cursor-pointer ${
                      draft.modo_backend === 'sheets'
                        ? 'bg-white text-zinc-950 shadow-xs'
                        : 'text-zinc-600'
                    }`}
                  >
                    Google Sheets (codigo.gs)
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="cfg-webhook"
                  className="block text-xs font-medium text-zinc-700 mb-1.5"
                >
                  URL de implementación Web App de Apps Script
                </label>
                <input
                  id="cfg-webhook"
                  type="url"
                  value={draft.sheets_webhook_url}
                  onChange={(e) => setDraft({ ...draft, sheets_webhook_url: e.target.value })}
                  placeholder="https://script.google.com/macros/s/…/exec"
                  className="w-full px-3.5 py-2 text-sm font-mono rounded-lg border border-zinc-300"
                />
              </div>
            </div>
          )}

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

      {/* Section 4: Technical Note — JSON Contract, Sheets Schema & codigo.gs */}
      <section className="bg-white border border-zinc-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Code2 className="w-5 h-5 text-[#7C2D4F] shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h2 className="font-display text-lg font-semibold text-zinc-950">
                Nota técnica: Contrato JSON, Hoja Clientes y codigo.gs
              </h2>
              <p className="text-xs text-zinc-500 mt-0.5">
                Arquitectura segura en Google Sheets sin exposición de hojas completas en el navegador.
              </p>
            </div>
          </div>

          <div className="inline-flex items-center gap-1 p-1 bg-zinc-100 rounded-lg self-start">
            {(
              [
                { id: 'contrato', label: 'Contrato JSON' },
                { id: 'hojas', label: 'Hojas (7)' },
                { id: 'script', label: 'codigo.gs' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveDocsTab(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                  activeDocsTab === tab.id
                    ? 'bg-white text-zinc-950 shadow-xs'
                    : 'text-zinc-600 hover:text-zinc-950'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {activeDocsTab === 'contrato' && (
          <div className="divide-y divide-zinc-200 border border-zinc-200 rounded-lg">
            {JSON_CONTRACT_ACTIONS.map((item) => (
              <div key={item.action} className="p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-sm font-semibold text-[#7C2D4F]">
                    {item.action}
                  </span>
                  <span className="text-xs text-zinc-500">{item.acceso}</span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div>
                    <p className="text-zinc-500 mb-1">Request (POST JSON)</p>
                    <pre className="p-2.5 rounded-md bg-zinc-50 border border-zinc-200 overflow-x-auto font-mono text-[11px] text-zinc-800">
                      {item.request}
                    </pre>
                  </div>
                  <div>
                    <p className="text-zinc-500 mb-1">Response</p>
                    <pre className="p-2.5 rounded-md bg-zinc-50 border border-zinc-200 overflow-x-auto font-mono text-[11px] text-zinc-800">
                      {item.response}
                    </pre>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {activeDocsTab === 'hojas' && (
          <div className="divide-y divide-zinc-200 border border-zinc-200 rounded-lg">
            {SHEETS_SCHEMA_SPEC.map((spec) => (
              <div key={spec.hoja} className="p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="font-mono text-sm font-semibold text-zinc-950">{spec.hoja}</h3>
                  <p className="text-xs text-zinc-500">{spec.descripcion}</p>
                </div>
                <p className="mt-2 font-mono text-xs text-zinc-700 leading-relaxed">
                  {spec.columnas.join(' · ')}
                </p>
              </div>
            ))}
          </div>
        )}

        {activeDocsTab === 'script' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs text-zinc-600">
                Incluye <span className="font-mono">loginPorCodigo</span> con{' '}
                <span className="font-mono">CacheService</span>,{' '}
                <span className="font-mono">crearReserva</span> con{' '}
                <span className="font-mono">LockService</span> y protección por{' '}
                <span className="font-mono">admin_pin</span>.
              </p>
              <CopyButton text={CODIGO_GS_SOURCE} label="Copiar codigo.gs" variant="default" />
            </div>
            <pre className="p-4 rounded-lg bg-zinc-950 text-zinc-100 font-mono text-xs overflow-x-auto max-h-96 leading-relaxed">
              {CODIGO_GS_SOURCE}
            </pre>
          </div>
        )}
      </section>
    </div>
  );
}

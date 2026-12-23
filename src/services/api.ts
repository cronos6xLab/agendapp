import {
  CancelarReservaPayload,
  Cliente,
  ClientePublico,
  ConfigSistema,
  CrearReservaPayload,
  CrearReservaResponse,
  DatabaseState,
  Especialista,
  EstadoReserva,
  Excepcion,
  HistorialItem,
  LoginPorCodigoResponse,
  PublicCatalogResponse,
  ReagendarReservaPayload,
  RegenerarCodigoResponse,
  Reserva,
  Servicio,
} from '../types';
import { createSeedDatabase, DEMO_SEED_CLIENTS } from '../data/seedData';
import {
  codesMatch,
  generateAccessCode,
  generateBookingFolio,
  isValidAccessCodeFormat,
  maskEmail,
  maskPhone,
  normalizeAccessCode,
  normalizePrefix,
} from '../utils/accessCode';
import { getTodayISO, isUpcomingReserva } from '../utils/calendar';

const DB_STORAGE_KEY = 'velvet_beauty_studio_db_v1';
const CLIENT_SESSION_KEY = 'velvet_beauty_client_code_v1';
const FAILED_LOGIN_WINDOW_MS = 5 * 60 * 1000;
const MAX_FAILED_ATTEMPTS = 6;

// In-memory storage fallback for Node/test environments where localStorage is absent
let memoryStore: Record<string, string> = {};
let failedLoginTimestamps: number[] = [];

function getStorageItem(key: string): string | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(key);
    }
  } catch {
    // Fallback to memory store
  }
  return memoryStore[key] ?? null;
}

function setStorageItem(key: string, value: string): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, value);
      return;
    }
  } catch {
    // Fallback to memory store
  }
  memoryStore[key] = value;
}

function removeStorageItem(key: string): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(key);
      return;
    }
  } catch {
    // Fallback to memory store
  }
  delete memoryStore[key];
}

export function resetRateLimiterForTests(): void {
  failedLoginTimestamps = [];
}

export function getSavedClientCode(): string | null {
  return getStorageItem(CLIENT_SESSION_KEY);
}

export function saveClientCodeSession(codigoAcceso: string): void {
  setStorageItem(CLIENT_SESSION_KEY, codigoAcceso);
}

export function clearClientCodeSession(): void {
  removeStorageItem(CLIENT_SESSION_KEY);
}

export function loadLocalDb(): DatabaseState {
  const raw = getStorageItem(DB_STORAGE_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as DatabaseState;
      if (parsed && Array.isArray(parsed.clientes) && parsed.config) {
        return parsed;
      }
    } catch {
      // Corrupt state: recreate seed
    }
  }
  const seed = createSeedDatabase();
  saveLocalDb(seed);
  return seed;
}

export function saveLocalDb(db: DatabaseState): void {
  setStorageItem(DB_STORAGE_KEY, JSON.stringify(db));
}

export function resetDemoDatabase(): DatabaseState {
  const fresh = createSeedDatabase();
  saveLocalDb(fresh);
  failedLoginTimestamps = [];
  return fresh;
}

function toClientePublico(cliente: Cliente, enmascarar: boolean): ClientePublico {
  const maskedPhone = maskPhone(cliente.telefono);
  const maskedEmail = maskEmail(cliente.correo);
  return {
    codigo_acceso: cliente.codigo_acceso,
    nombre: cliente.nombre,
    telefono: enmascarar ? maskedPhone : cliente.telefono,
    correo: enmascarar ? maskedEmail : cliente.correo,
    telefono_enmascarado: maskedPhone,
    correo_enmascarado: maskedEmail,
    fecha_registro: cliente.fecha_registro,
    ultima_visita: cliente.ultima_visita,
    total_citas: cliente.total_citas,
    activo: cliente.activo,
  };
}

function verifyAdminPin(db: DatabaseState, pin?: string): boolean {
  return Boolean(pin && pin.trim() === db.config.admin_pin.trim());
}

async function postToSheetsWebhook<T>(
  webhookUrl: string,
  action: string,
  payload: Record<string, unknown>
): Promise<T> {
  const response = await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action, ...payload }),
  });
  if (!response.ok) {
    throw new Error(`Error de red al conectar con Google Sheets (${response.status})`);
  }
  return (await response.json()) as T;
}

function isSheetsActive(db: DatabaseState): boolean {
  return db.config.modo_backend === 'sheets' && Boolean(db.config.sheets_webhook_url.trim());
}

/**
 * Fetches public catalog (services, specialists, exceptions, busy slots & non-secret config).
 * Does NOT download Clientes, Reservas details, or Historial!
 */
export async function getCatalogoPublico(): Promise<PublicCatalogResponse> {
  const db = loadLocalDb();
  if (isSheetsActive(db)) {
    return postToSheetsWebhook<PublicCatalogResponse>(
      db.config.sheets_webhook_url,
      'getCatalogoPublico',
      {}
    );
  }

  const { admin_pin: _omitted, ...publicConfig } = db.config;
  const ocupados = db.reservas
    .filter((r) => r.estado !== 'cancelada')
    .map((r) => ({
      fecha: r.fecha,
      hora: r.hora,
      duracion_min: r.duracion_min,
      especialista_id: r.especialista_id,
      codigo_cita: r.codigo_cita,
    }));

  return {
    config: publicConfig,
    servicios: db.servicios.filter((s) => s.activo),
    especialistas: db.especialistas.filter((e) => e.activo),
    excepciones: db.excepciones,
    ocupados,
    demoCodes: DEMO_SEED_CLIENTS.map((c) => {
      const current = db.clientes.find((cl) => cl.nombre === c.nombre);
      return {
        codigo_acceso: current?.codigo_acceso ?? c.codigo_acceso,
        nombre: c.nombre,
      };
    }),
  };
}

/**
 * Action: loginPorCodigo
 * Validates code format, applies anti-brute-force throttling, looks up ONLY the matching client,
 * and returns { cliente, proximasCitas, historial } with optional contact masking.
 */
export async function loginPorCodigo(rawCode: string): Promise<LoginPorCodigoResponse> {
  const db = loadLocalDb();
  const normalized = normalizeAccessCode(rawCode, db.config.prefijo_codigo);

  if (isSheetsActive(db)) {
    return postToSheetsWebhook<LoginPorCodigoResponse>(
      db.config.sheets_webhook_url,
      'loginPorCodigo',
      { codigo_acceso: normalized }
    );
  }

  // Rate-limit check (mirrors CacheService throttling in codigo.gs)
  const now = Date.now();
  failedLoginTimestamps = failedLoginTimestamps.filter((ts) => now - ts < FAILED_LOGIN_WINDOW_MS);
  if (failedLoginTimestamps.length >= MAX_FAILED_ATTEMPTS) {
    return {
      ok: false,
      rateLimited: true,
      error:
        'Demasiados intentos fallidos recientes. Por seguridad espera unos minutos o escríbenos por WhatsApp para recuperar tu código.',
    };
  }

  if (!normalized || !isValidAccessCodeFormat(normalized, db.config.prefijo_codigo)) {
    failedLoginTimestamps.push(now);
    return {
      ok: false,
      error:
        'No encontramos reservas asociadas a ese código. Verifica que esté bien escrito o contáctanos por WhatsApp.',
    };
  }

  const cliente = db.clientes.find(
    (c) => c.activo && codesMatch(c.codigo_acceso, normalized)
  );

  if (!cliente) {
    failedLoginTimestamps.push(now);
    return {
      ok: false,
      error:
        'No encontramos reservas asociadas a ese código. Verifica que esté bien escrito o contáctanos por WhatsApp.',
    };
  }

  // Clear failed attempts on valid login
  failedLoginTimestamps = [];

  const enmascarar = db.config.enmascarar_contacto_publico;
  const proximasCitas = db.reservas
    .filter((r) => codesMatch(r.codigo_acceso, cliente.codigo_acceso) && isUpcomingReserva(r))
    .map((r) => ({
      ...r,
      cliente_telefono: enmascarar ? maskPhone(r.cliente_telefono) : r.cliente_telefono,
      cliente_correo: enmascarar ? maskEmail(r.cliente_correo) : r.cliente_correo,
    }))
    .sort((a, b) => `${a.fecha} ${a.hora}`.localeCompare(`${b.fecha} ${b.hora}`));

  const historial = db.historial
    .filter((h) => codesMatch(h.codigo_acceso, cliente.codigo_acceso))
    .sort((a, b) => b.registrado_en.localeCompare(a.registrado_en));

  return {
    ok: true,
    cliente: toClientePublico(cliente, enmascarar),
    proximasCitas,
    historial,
  };
}

/**
 * Action: crearReserva
 * Reuses an existing codigo_acceso (updating ultima_visita & total_citas) or generates a new unique
 * non-sequential code checking collisions in Clientes. Returns { codigo_cita, codigo_acceso }.
 */
export async function crearReserva(payload: CrearReservaPayload): Promise<CrearReservaResponse> {
  const db = loadLocalDb();

  if (isSheetsActive(db)) {
    return postToSheetsWebhook<CrearReservaResponse>(
      db.config.sheets_webhook_url,
      'crearReserva',
      payload as unknown as Record<string, unknown>
    );
  }

  const nombre = (payload.nombre || '').trim();
  const telefono = (payload.telefono || '').trim();
  const correo = (payload.correo || '').trim();

  if (payload.origen !== 'admin') {
    if (db.config.correo_obligatorio && !correo) {
      return { ok: false, error: 'El correo electrónico es obligatorio para confirmar tu reserva.' };
    }
    if (db.config.telefono_obligatorio && !telefono) {
      return { ok: false, error: 'El teléfono / WhatsApp es obligatorio para confirmar tu reserva.' };
    }
  }

  const servicio = db.servicios.find((s) => s.id === payload.servicio_id);
  const especialista = db.especialistas.find((e) => e.id === payload.especialista_id);
  if (!servicio || !especialista) {
    return { ok: false, error: 'El servicio o especialista seleccionado no está disponible.' };
  }

  if (!payload.fecha || !payload.hora) {
    return { ok: false, error: 'Selecciona una fecha y horario válidos.' };
  }

  // Verify slot isn't already taken by an active appointment
  const conflict = db.reservas.find(
    (r) =>
      r.estado !== 'cancelada' &&
      r.fecha === payload.fecha &&
      r.hora === payload.hora &&
      r.especialista_id === especialista.id
  );
  if (conflict) {
    return {
      ok: false,
      error: 'Ese horario acaba de ser reservado. Por favor elige otro horario disponible.',
    };
  }

  let cliente: Cliente | undefined;
  let clienteNuevo = false;

  if (payload.codigo_acceso && payload.codigo_acceso.trim()) {
    const normalized = normalizeAccessCode(payload.codigo_acceso, db.config.prefijo_codigo);
    cliente = db.clientes.find((c) => c.activo && codesMatch(c.codigo_acceso, normalized));
    if (!cliente) {
      return {
        ok: false,
        error:
          'El código de cliente ingresado no existe o está inactivo. Verifica el código o continúa sin código para recibir uno nuevo.',
      };
    }
    // Update client contact if previously blank and newly provided
    if (telefono && !cliente.telefono) cliente.telefono = telefono;
    if (correo && !cliente.correo) cliente.correo = correo;
    cliente.total_citas = (cliente.total_citas || 0) + 1;
    cliente.ultima_visita = payload.fecha;
  } else {
    if (!nombre) {
      return { ok: false, error: 'Por favor ingresa tu nombre completo.' };
    }
    const existingCodes = db.clientes.map((c) => c.codigo_acceso);
    const nuevoCodigo = generateAccessCode(
      db.config.prefijo_codigo,
      db.config.longitud_codigo,
      existingCodes
    );
    cliente = {
      codigo_acceso: nuevoCodigo,
      nombre,
      telefono,
      correo,
      fecha_registro: getTodayISO(),
      ultima_visita: payload.fecha,
      total_citas: 1,
      notas_internas: '',
      activo: true,
    };
    db.clientes.unshift(cliente);
    clienteNuevo = true;
  }

  const codigoCita = generateBookingFolio([
    ...db.reservas.map((r) => r.codigo_cita),
    ...db.historial.map((h) => h.codigo_cita),
  ]);

  const nuevaReserva: Reserva = {
    codigo_cita: codigoCita,
    codigo_acceso: cliente.codigo_acceso,
    cliente_nombre: cliente.nombre,
    cliente_telefono: telefono || cliente.telefono,
    cliente_correo: correo || cliente.correo,
    servicio_id: servicio.id,
    servicio_nombre: servicio.nombre,
    duracion_min: servicio.duracion_min,
    precio: servicio.precio,
    especialista_id: especialista.id,
    especialista_nombre: especialista.nombre,
    fecha: payload.fecha,
    hora: payload.hora,
    estado: 'confirmada',
    notas: (payload.notas || '').trim(),
    creado_en: new Date().toISOString(),
  };

  db.reservas.unshift(nuevaReserva);
  saveLocalDb(db);

  return {
    ok: true,
    codigo_cita: codigoCita,
    codigo_acceso: cliente.codigo_acceso,
    cliente_nuevo: clienteNuevo,
    reserva: nuevaReserva,
    cliente: toClientePublico(cliente, db.config.enmascarar_contacto_publico),
  };
}

/**
 * Action: reagendarReserva
 * Verifies ownership (codigo_acceso owns codigo_cita) when invoked from public portal,
 * or verifies admin_pin when invoked from Canvas Studio.
 */
export async function reagendarReserva(
  payload: ReagendarReservaPayload
): Promise<{ ok: boolean; error?: string; reserva?: Reserva }> {
  const db = loadLocalDb();
  if (isSheetsActive(db)) {
    return postToSheetsWebhook(
      db.config.sheets_webhook_url,
      'reagendarReserva',
      payload as unknown as Record<string, unknown>
    );
  }

  const reserva = db.reservas.find((r) => r.codigo_cita === payload.codigo_cita);
  if (!reserva) {
    return { ok: false, error: 'No se encontró la reserva solicitada.' };
  }

  const isAdmin = verifyAdminPin(db, payload.admin_pin);
  const ownsReserva =
    Boolean(payload.codigo_acceso) &&
    codesMatch(reserva.codigo_acceso, payload.codigo_acceso || '');

  if (!isAdmin && !ownsReserva) {
    return {
      ok: false,
      error: 'No tienes permiso para modificar esta reserva. Verifica tu código de acceso.',
    };
  }

  const conflict = db.reservas.find(
    (r) =>
      r.codigo_cita !== reserva.codigo_cita &&
      r.estado !== 'cancelada' &&
      r.fecha === payload.nueva_fecha &&
      r.hora === payload.nueva_hora &&
      r.especialista_id === reserva.especialista_id
  );
  if (conflict) {
    return { ok: false, error: 'El nuevo horario seleccionado ya está ocupado.' };
  }

  const prevFecha = reserva.fecha;
  const prevHora = reserva.hora;
  reserva.fecha = payload.nueva_fecha;
  reserva.hora = payload.nueva_hora;
  reserva.estado = 'reagendada';

  const historialEntry: HistorialItem = {
    id: `his-${Date.now()}`,
    codigo_cita: reserva.codigo_cita,
    codigo_acceso: reserva.codigo_acceso,
    cliente_nombre: reserva.cliente_nombre,
    servicio_nombre: reserva.servicio_nombre,
    especialista_nombre: reserva.especialista_nombre,
    fecha: reserva.fecha,
    hora: reserva.hora,
    precio: reserva.precio,
    estado: 'reagendada',
    evento: 'reagendada',
    detalle: `Reagendada del ${prevFecha} ${prevHora} al ${reserva.fecha} ${reserva.hora}.`,
    registrado_en: new Date().toISOString(),
  };
  db.historial.unshift(historialEntry);

  const cliente = db.clientes.find((c) => codesMatch(c.codigo_acceso, reserva.codigo_acceso));
  if (cliente) {
    cliente.ultima_visita = reserva.fecha;
  }

  saveLocalDb(db);
  return { ok: true, reserva };
}

/**
 * Action: cancelarReserva
 * Verifies ownership via codigo_acceso + codigo_cita (or admin_pin).
 */
export async function cancelarReserva(
  payload: CancelarReservaPayload
): Promise<{ ok: boolean; error?: string }> {
  const db = loadLocalDb();
  if (isSheetsActive(db)) {
    return postToSheetsWebhook(
      db.config.sheets_webhook_url,
      'cancelarReserva',
      payload as unknown as Record<string, unknown>
    );
  }

  const reserva = db.reservas.find((r) => r.codigo_cita === payload.codigo_cita);
  if (!reserva) {
    return { ok: false, error: 'No se encontró la reserva solicitada.' };
  }

  const isAdmin = verifyAdminPin(db, payload.admin_pin);
  const ownsReserva =
    Boolean(payload.codigo_acceso) &&
    codesMatch(reserva.codigo_acceso, payload.codigo_acceso || '');

  if (!isAdmin && !ownsReserva) {
    return {
      ok: false,
      error: 'No tienes permiso para cancelar esta reserva. Verifica tu código de acceso.',
    };
  }

  reserva.estado = 'cancelada';

  const historialEntry: HistorialItem = {
    id: `his-${Date.now()}`,
    codigo_cita: reserva.codigo_cita,
    codigo_acceso: reserva.codigo_acceso,
    cliente_nombre: reserva.cliente_nombre,
    servicio_nombre: reserva.servicio_nombre,
    especialista_nombre: reserva.especialista_nombre,
    fecha: reserva.fecha,
    hora: reserva.hora,
    precio: reserva.precio,
    estado: 'cancelada',
    evento: 'cancelada',
    detalle: payload.motivo?.trim()
      ? `Cancelada: ${payload.motivo.trim()}`
      : isAdmin
        ? 'Cancelada desde Canvas Studio.'
        : 'Cancelada por el cliente desde Mis Reservas.',
    registrado_en: new Date().toISOString(),
  };
  db.historial.unshift(historialEntry);
  saveLocalDb(db);
  return { ok: true };
}

// ============================================================================
// ADMIN-PROTECTED ACTIONS (require valid admin_pin)
// ============================================================================

export async function verificarPinAdmin(adminPin: string): Promise<{ ok: boolean; error?: string }> {
  const db = loadLocalDb();
  if (isSheetsActive(db)) {
    return postToSheetsWebhook(db.config.sheets_webhook_url, 'verificarPinAdmin', {
      admin_pin: adminPin,
    });
  }
  if (verifyAdminPin(db, adminPin)) {
    return { ok: true };
  }
  return { ok: false, error: 'PIN de administrador incorrecto.' };
}

export async function getAdminWorkspace(
  adminPin: string
): Promise<{ ok: boolean; error?: string; data?: DatabaseState }> {
  const db = loadLocalDb();
  if (isSheetsActive(db)) {
    return postToSheetsWebhook(db.config.sheets_webhook_url, 'getAdminWorkspace', {
      admin_pin: adminPin,
    });
  }
  if (!verifyAdminPin(db, adminPin)) {
    return { ok: false, error: 'Acceso denegado: PIN de administrador inválido.' };
  }
  return { ok: true, data: db };
}

export async function getClientes(
  adminPin: string
): Promise<{ ok: boolean; error?: string; clientes?: Cliente[] }> {
  const db = loadLocalDb();
  if (isSheetsActive(db)) {
    return postToSheetsWebhook(db.config.sheets_webhook_url, 'getClientes', {
      admin_pin: adminPin,
    });
  }
  if (!verifyAdminPin(db, adminPin)) {
    return { ok: false, error: 'Acceso denegado: PIN de administrador inválido.' };
  }
  return { ok: true, clientes: db.clientes };
}

export async function editarNotasCliente(params: {
  admin_pin: string;
  codigo_acceso: string;
  notas_internas: string;
  activo?: boolean;
}): Promise<{ ok: boolean; error?: string; cliente?: Cliente }> {
  const db = loadLocalDb();
  if (isSheetsActive(db)) {
    return postToSheetsWebhook(db.config.sheets_webhook_url, 'editarNotasCliente', params);
  }
  if (!verifyAdminPin(db, params.admin_pin)) {
    return { ok: false, error: 'Acceso denegado: PIN de administrador inválido.' };
  }
  const cliente = db.clientes.find((c) => codesMatch(c.codigo_acceso, params.codigo_acceso));
  if (!cliente) {
    return { ok: false, error: 'Cliente no encontrado.' };
  }
  cliente.notas_internas = params.notas_internas;
  if (typeof params.activo === 'boolean') {
    cliente.activo = params.activo;
  }
  saveLocalDb(db);
  return { ok: true, cliente };
}

export async function regenerarCodigoCliente(params: {
  admin_pin: string;
  codigo_acceso_actual: string;
}): Promise<RegenerarCodigoResponse> {
  const db = loadLocalDb();
  if (isSheetsActive(db)) {
    return postToSheetsWebhook(db.config.sheets_webhook_url, 'regenerarCodigoCliente', params);
  }
  if (!verifyAdminPin(db, params.admin_pin)) {
    return { ok: false, error: 'Acceso denegado: PIN de administrador inválido.' };
  }

  const cliente = db.clientes.find((c) =>
    codesMatch(c.codigo_acceso, params.codigo_acceso_actual)
  );
  if (!cliente) {
    return { ok: false, error: 'Cliente no encontrado.' };
  }

  const codigoAnterior = cliente.codigo_acceso;
  const existingCodes = db.clientes.map((c) => c.codigo_acceso);
  const codigoNuevo = generateAccessCode(
    db.config.prefijo_codigo,
    db.config.longitud_codigo,
    existingCodes
  );

  cliente.codigo_acceso = codigoNuevo;

  let citasActualizadas = 0;
  for (const r of db.reservas) {
    if (codesMatch(r.codigo_acceso, codigoAnterior)) {
      r.codigo_acceso = codigoNuevo;
      citasActualizadas++;
    }
  }
  for (const h of db.historial) {
    if (codesMatch(h.codigo_acceso, codigoAnterior)) {
      h.codigo_acceso = codigoNuevo;
    }
  }

  // If the current browser happened to have the old code saved, clear it so old code is immediately invalidated
  const activeSession = getSavedClientCode();
  if (activeSession && codesMatch(activeSession, codigoAnterior)) {
    clearClientCodeSession();
  }

  saveLocalDb(db);
  return {
    ok: true,
    codigo_anterior: codigoAnterior,
    codigo_nuevo: codigoNuevo,
    cliente,
    citas_actualizadas: citasActualizadas,
  };
}

export async function actualizarEstadoReserva(params: {
  admin_pin: string;
  codigo_cita: string;
  nuevo_estado: EstadoReserva;
}): Promise<{ ok: boolean; error?: string; reserva?: Reserva }> {
  const db = loadLocalDb();
  if (isSheetsActive(db)) {
    return postToSheetsWebhook(db.config.sheets_webhook_url, 'actualizarEstadoReserva', params);
  }
  if (!verifyAdminPin(db, params.admin_pin)) {
    return { ok: false, error: 'Acceso denegado: PIN de administrador inválido.' };
  }
  const reserva = db.reservas.find((r) => r.codigo_cita === params.codigo_cita);
  if (!reserva) {
    return { ok: false, error: 'Reserva no encontrada.' };
  }
  reserva.estado = params.nuevo_estado;

  if (
    params.nuevo_estado === 'completada' ||
    params.nuevo_estado === 'finalizada_auto' ||
    params.nuevo_estado === 'cancelada'
  ) {
    db.historial.unshift({
      id: `his-${Date.now()}`,
      codigo_cita: reserva.codigo_cita,
      codigo_acceso: reserva.codigo_acceso,
      cliente_nombre: reserva.cliente_nombre,
      servicio_nombre: reserva.servicio_nombre,
      especialista_nombre: reserva.especialista_nombre,
      fecha: reserva.fecha,
      hora: reserva.hora,
      precio: reserva.precio,
      estado: params.nuevo_estado,
      evento: params.nuevo_estado,
      detalle:
        params.nuevo_estado === 'completada'
          ? 'Marcada como completada en Canvas Studio.'
          : params.nuevo_estado === 'finalizada_auto'
            ? 'Finalizada automáticamente.'
            : 'Cancelada desde Canvas Studio.',
      registrado_en: new Date().toISOString(),
    });
  }

  saveLocalDb(db);
  return { ok: true, reserva };
}

export async function guardarConfigSistema(params: {
  admin_pin: string;
  config: Partial<ConfigSistema>;
}): Promise<{ ok: boolean; error?: string; config?: ConfigSistema }> {
  const db = loadLocalDb();
  if (!verifyAdminPin(db, params.admin_pin)) {
    return { ok: false, error: 'Acceso denegado: PIN de administrador inválido.' };
  }

  const merged: ConfigSistema = {
    ...db.config,
    ...params.config,
    prefijo_codigo: normalizePrefix(params.config.prefijo_codigo ?? db.config.prefijo_codigo),
    longitud_codigo: params.config.longitud_codigo === 8 ? 8 : 6,
    plantillas_whatsapp: {
      ...db.config.plantillas_whatsapp,
      ...(params.config.plantillas_whatsapp || {}),
    },
  };

  db.config = merged;
  saveLocalDb(db);

  if (isSheetsActive(db)) {
    try {
      await postToSheetsWebhook(db.config.sheets_webhook_url, 'guardarConfig', {
        admin_pin: params.admin_pin,
        config: merged,
      });
    } catch {
      // Keep local config saved even if remote webhook is unreachable during configuration
    }
  }

  return { ok: true, config: merged };
}

export async function guardarServicio(params: {
  admin_pin: string;
  servicio: Servicio;
}): Promise<{ ok: boolean; error?: string }> {
  const db = loadLocalDb();
  if (!verifyAdminPin(db, params.admin_pin)) {
    return { ok: false, error: 'PIN inválido.' };
  }
  const idx = db.servicios.findIndex((s) => s.id === params.servicio.id);
  if (idx >= 0) db.servicios[idx] = params.servicio;
  else db.servicios.push(params.servicio);
  saveLocalDb(db);
  return { ok: true };
}

export async function guardarEspecialista(params: {
  admin_pin: string;
  especialista: Especialista;
}): Promise<{ ok: boolean; error?: string }> {
  const db = loadLocalDb();
  if (!verifyAdminPin(db, params.admin_pin)) {
    return { ok: false, error: 'PIN inválido.' };
  }
  const idx = db.especialistas.findIndex((e) => e.id === params.especialista.id);
  if (idx >= 0) db.especialistas[idx] = params.especialista;
  else db.especialistas.push(params.especialista);
  saveLocalDb(db);
  return { ok: true };
}

export async function guardarExcepcion(params: {
  admin_pin: string;
  excepcion: Excepcion;
}): Promise<{ ok: boolean; error?: string }> {
  const db = loadLocalDb();
  if (!verifyAdminPin(db, params.admin_pin)) {
    return { ok: false, error: 'PIN inválido.' };
  }
  db.excepciones.unshift(params.excepcion);
  saveLocalDb(db);
  return { ok: true };
}

export async function eliminarExcepcion(params: {
  admin_pin: string;
  id: string;
}): Promise<{ ok: boolean; error?: string }> {
  const db = loadLocalDb();
  if (!verifyAdminPin(db, params.admin_pin)) {
    return { ok: false, error: 'PIN inválido.' };
  }
  db.excepciones = db.excepciones.filter((e) => e.id !== params.id);
  saveLocalDb(db);
  return { ok: true };
}

/**
 * Google Apps Script (codigo.gs) reference implementation and JSON API contract
 * documentation for Google Sheets mode.
 */

export const CODIGO_GS_SOURCE = `/**
 * Velvet Beauty — Backend Google Sheets (codigo.gs)
 * Hojas requeridas: Clientes, Reservas, Historial, Especialistas, Servicios, Excepciones, Config
 */

const SAFE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // Sin 0, O, 1, I, L
const MAX_LOGIN_FAILS = 6;
const RATE_LIMIT_SECONDS = 300; // 5 minutos

function doPost(e) {
  try {
    const payload = JSON.parse(e.postData.contents || '{}');
    const action = payload.action;

    switch (action) {
      case 'getCatalogoPublico':
        return jsonResponse(handleGetCatalogoPublico());
      case 'loginPorCodigo':
        return jsonResponse(handleLoginPorCodigo(payload));
      case 'crearReserva':
        return jsonResponse(handleCrearReserva(payload));
      case 'reagendarReserva':
        return jsonResponse(handleReagendarReserva(payload));
      case 'cancelarReserva':
        return jsonResponse(handleCancelarReserva(payload));
      case 'verificarPinAdmin':
        return jsonResponse({ ok: isValidAdminPin(payload.admin_pin) });
      case 'getClientes':
        return jsonResponse(handleAdminGetClientes(payload));
      case 'editarNotasCliente':
        return jsonResponse(handleAdminEditarNotasCliente(payload));
      case 'regenerarCodigoCliente':
        return jsonResponse(handleAdminRegenerarCodigoCliente(payload));
      case 'getAdminWorkspace':
        return jsonResponse(handleAdminWorkspace(payload));
      case 'guardarConfig':
        return jsonResponse(handleAdminGuardarConfig(payload));
      default:
        return jsonResponse({ ok: false, error: 'Acción no reconocida: ' + action });
    }
  } catch (err) {
    return jsonResponse({ ok: false, error: err.message || 'Error interno en servidor' });
  }
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function getSheetObjects(sheetName) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(sheetName);
  if (!sheet) return [];
  const data = sheet.getDataRange().getValues();
  if (data.length < 2) return [];
  const headers = data[0].map(String);
  return data.slice(1).map((row, idx) => {
    const obj = { _rowIndex: idx + 2 };
    headers.forEach((h, i) => { obj[h] = row[i]; });
    return obj;
  });
}

function stripCode(code) {
  return String(code || '').toUpperCase().replace(/[\\s-]+/g, '').trim();
}

function normalizePrefix(pref) {
  const clean = String(pref || 'VB').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
  return (clean.length >= 2 ? clean : 'VB') + '-';
}

function formatCode(prefix, body) {
  const p = normalizePrefix(prefix);
  if (body.length === 8) return p + body.slice(0, 4) + '-' + body.slice(4, 8);
  return p + body.slice(0, 4) + '-' + body.slice(4, 6);
}

function isValidCodeFormat(raw) {
  const stripped = stripCode(raw);
  if (!/^[A-Z]{2,4}[A-Z0-9]{6,8}$/.test(stripped)) return false;
  const body = stripped.slice(stripped.length - (stripped.length >= 10 ? 8 : 6));
  if (/[0O1IL]/.test(body)) return false;
  return true;
}

function generateUniqueAccessCode(prefix, length, existingSet) {
  for (let attempt = 0; attempt < 150; attempt++) {
    let body = '';
    for (let i = 0; i < length; i++) {
      body += SAFE_ALPHABET.charAt(Math.floor(Math.random() * SAFE_ALPHABET.length));
    }
    if (/^\\d+$/.test(body)) continue;
    const candidate = formatCode(prefix, body);
    if (!existingSet[stripCode(candidate)]) return candidate;
  }
  throw new Error('No se pudo generar un código único');
}

function maskPhone(phone) {
  const digits = String(phone || '').replace(/\\D/g, '');
  if (digits.length < 4) return digits ? '••••' : '';
  return '••• ••• ' + digits.slice(-4);
}

function maskEmail(email) {
  const str = String(email || '').trim();
  const idx = str.indexOf('@');
  if (idx <= 0) return '';
  return str.charAt(0) + '••••' + str.slice(idx);
}

function getConfigMap() {
  const rows = getSheetObjects('Config');
  const map = {};
  rows.forEach((r) => { map[r.clave] = r.valor; });
  return map;
}

function isValidAdminPin(pin) {
  const cfg = getConfigMap();
  const storedPin = String(cfg.admin_pin || PropertiesService.getScriptProperties().getProperty('ADMIN_PIN') || '2026');
  return String(pin || '').trim() === storedPin.trim();
}

/**
 * 1. loginPorCodigo — Validación de formato, límite anti-fuerza bruta (CacheService)
 * y consulta filtrada en servidor (NUNCA devuelve hojas completas al cliente).
 */
function handleLoginPorCodigo(payload) {
  const cache = CacheService.getScriptCache();
  const rateKey = 'login_fails_global';
  const currentFails = Number(cache.get(rateKey) || '0');

  if (currentFails >= MAX_LOGIN_FAILS) {
    return {
      ok: false,
      rateLimited: true,
      error: 'Demasiados intentos fallidos recientes. Espera unos minutos o contáctanos por WhatsApp.'
    };
  }

  const rawInput = stripCode(payload.codigo_acceso);
  if (!rawInput || !isValidCodeFormat(rawInput)) {
    cache.put(rateKey, String(currentFails + 1), RATE_LIMIT_SECONDS);
    return {
      ok: false,
      error: 'No encontramos reservas asociadas a ese código. Verifica que esté bien escrito o contáctanos por WhatsApp.'
    };
  }

  const clientes = getSheetObjects('Clientes');
  const cliente = clientes.find((c) => String(c.activo) !== 'false' && stripCode(c.codigo_acceso) === rawInput);

  if (!cliente) {
    cache.put(rateKey, String(currentFails + 1), RATE_LIMIT_SECONDS);
    return {
      ok: false,
      error: 'No encontramos reservas asociadas a ese código. Verifica que esté bien escrito o contáctanos por WhatsApp.'
    };
  }

  cache.remove(rateKey);
  const cfg = getConfigMap();
  const enmascarar = String(cfg.enmascarar_contacto_publico) !== 'false';

  const proximasCitas = getSheetObjects('Reservas')
    .filter((r) =>
      stripCode(r.codigo_acceso) === rawInput &&
      ['confirmada', 'pendiente', 'reagendada'].includes(String(r.estado))
    )
    .map((r) => ({
      ...r,
      cliente_telefono: enmascarar ? maskPhone(r.cliente_telefono) : r.cliente_telefono,
      cliente_correo: enmascarar ? maskEmail(r.cliente_correo) : r.cliente_correo
    }));

  const historial = getSheetObjects('Historial')
    .filter((h) => stripCode(h.codigo_acceso) === rawInput);

  return {
    ok: true,
    cliente: {
      codigo_acceso: cliente.codigo_acceso,
      nombre: cliente.nombre,
      telefono: enmascarar ? maskPhone(cliente.telefono) : cliente.telefono,
      correo: enmascarar ? maskEmail(cliente.correo) : cliente.correo,
      telefono_enmascarado: maskPhone(cliente.telefono),
      correo_enmascarado: maskEmail(cliente.correo),
      fecha_registro: cliente.fecha_registro,
      ultima_visita: cliente.ultima_visita,
      total_citas: Number(cliente.total_citas || 0),
      activo: true
    },
    proximasCitas,
    historial
  };
}

/**
 * 2. crearReserva — Ejecución atómica con LockService.
 * Reutiliza codigo_acceso si existe o genera uno único verificando colisión en Clientes.
 */
function handleCrearReserva(payload) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const clientesSheet = ss.getSheetByName('Clientes');
    const reservasSheet = ss.getSheetByName('Reservas');
    const cfg = getConfigMap();
    const clientes = getSheetObjects('Clientes');

    let codigoAcceso = '';
    let clienteNombre = payload.nombre || '';
    const today = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');

    if (payload.codigo_acceso) {
      const target = stripCode(payload.codigo_acceso);
      const found = clientes.find((c) => stripCode(c.codigo_acceso) === target && String(c.activo) !== 'false');
      if (!found) return { ok: false, error: 'El código de cliente no existe o está inactivo.' };
      codigoAcceso = found.codigo_acceso;
      clienteNombre = found.nombre;
      // Actualiza ultima_visita (col 6) y total_citas (col 7)
      clientesSheet.getRange(found._rowIndex, 6).setValue(payload.fecha);
      clientesSheet.getRange(found._rowIndex, 7).setValue(Number(found.total_citas || 0) + 1);
    } else {
      const existingMap = {};
      clientes.forEach((c) => { existingMap[stripCode(c.codigo_acceso)] = true; });
      const length = Number(cfg.longitud_codigo) === 8 ? 8 : 6;
      codigoAcceso = generateUniqueAccessCode(cfg.prefijo_codigo || 'VB-', length, existingMap);
      clientesSheet.appendRow([
        codigoAcceso,
        clienteNombre,
        payload.telefono || '',
        payload.correo || '',
        today,
        payload.fecha,
        1,
        '',
        true
      ]);
    }

    const codigoCita = 'C-' + Math.floor(1000 + Math.random() * 9000);
    reservasSheet.appendRow([
      codigoCita,
      codigoAcceso,
      clienteNombre,
      payload.telefono || '',
      payload.correo || '',
      payload.servicio_id,
      payload.especialista_id,
      payload.fecha,
      payload.hora,
      'confirmada',
      payload.notas || '',
      new Date().toISOString()
    ]);

    return { ok: true, codigo_cita: codigoCita, codigo_acceso: codigoAcceso };
  } finally {
    lock.releaseLock();
  }
}

/**
 * 3. reagendarReserva & cancelarReserva — Verificación obligatoria de propiedad
 * (codigo_acceso debe coincidir con la fila de codigo_cita, o admin_pin válido).
 */
function handleReagendarReserva(payload) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const reservas = getSheetObjects('Reservas');
    const target = reservas.find((r) => r.codigo_cita === payload.codigo_cita);
    if (!target) return { ok: false, error: 'Reserva no encontrada.' };

    const isOwner = stripCode(target.codigo_acceso) === stripCode(payload.codigo_acceso);
    if (!isOwner && !isValidAdminPin(payload.admin_pin)) {
      return { ok: false, error: 'Esta cita no pertenece al código de acceso proporcionado.' };
    }

    const sheet = ss.getSheetByName('Reservas');
    sheet.getRange(target._rowIndex, 8).setValue(payload.nueva_fecha);
    sheet.getRange(target._rowIndex, 9).setValue(payload.nueva_hora);
    sheet.getRange(target._rowIndex, 10).setValue('reagendada');
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

function handleCancelarReserva(payload) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const reservas = getSheetObjects('Reservas');
    const target = reservas.find((r) => r.codigo_cita === payload.codigo_cita);
    if (!target) return { ok: false, error: 'Reserva no encontrada.' };

    const isOwner = stripCode(target.codigo_acceso) === stripCode(payload.codigo_acceso);
    if (!isOwner && !isValidAdminPin(payload.admin_pin)) {
      return { ok: false, error: 'Esta cita no pertenece al código de acceso proporcionado.' };
    }

    ss.getSheetByName('Reservas').getRange(target._rowIndex, 10).setValue('cancelada');
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

/**
 * 4. Acciones administrativas protegidas por admin_pin
 */
function handleAdminGetClientes(payload) {
  if (!isValidAdminPin(payload.admin_pin)) return { ok: false, error: 'No autorizado.' };
  return { ok: true, clientes: getSheetObjects('Clientes') };
}

function handleAdminEditarNotasCliente(payload) {
  if (!isValidAdminPin(payload.admin_pin)) return { ok: false, error: 'No autorizado.' };
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const clientes = getSheetObjects('Clientes');
  const found = clientes.find((c) => stripCode(c.codigo_acceso) === stripCode(payload.codigo_acceso));
  if (!found) return { ok: false, error: 'Cliente no encontrado.' };
  ss.getSheetByName('Clientes').getRange(found._rowIndex, 8).setValue(payload.notas_internas || '');
  return { ok: true };
}

function handleAdminRegenerarCodigoCliente(payload) {
  if (!isValidAdminPin(payload.admin_pin)) return { ok: false, error: 'No autorizado.' };
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const cfg = getConfigMap();
    const clientes = getSheetObjects('Clientes');
    const oldRaw = stripCode(payload.codigo_acceso_actual);
    const found = clientes.find((c) => stripCode(c.codigo_acceso) === oldRaw);
    if (!found) return { ok: false, error: 'Cliente no encontrado.' };

    const existingMap = {};
    clientes.forEach((c) => { existingMap[stripCode(c.codigo_acceso)] = true; });
    const length = Number(cfg.longitud_codigo) === 8 ? 8 : 6;
    const codigoNuevo = generateUniqueAccessCode(cfg.prefijo_codigo || 'VB-', length, existingMap);

    ss.getSheetByName('Clientes').getRange(found._rowIndex, 1).setValue(codigoNuevo);

    // Actualiza referencias en Reservas e Historial
    const reservasSheet = ss.getSheetByName('Reservas');
    getSheetObjects('Reservas').forEach((r) => {
      if (stripCode(r.codigo_acceso) === oldRaw) {
        reservasSheet.getRange(r._rowIndex, 2).setValue(codigoNuevo);
      }
    });
    const historialSheet = ss.getSheetByName('Historial');
    getSheetObjects('Historial').forEach((h) => {
      if (stripCode(h.codigo_acceso) === oldRaw) {
        historialSheet.getRange(h._rowIndex, 3).setValue(codigoNuevo);
      }
    });

    return { ok: true, codigo_anterior: found.codigo_acceso, codigo_nuevo: codigoNuevo };
  } finally {
    lock.releaseLock();
  }
}
`;

export const SHEETS_SCHEMA_SPEC = [
  {
    hoja: 'Clientes',
    descripcion: 'Directorio maestro de perfiles de cliente identificados por su código único.',
    columnas: [
      'codigo_acceso (PK)',
      'nombre',
      'telefono',
      'correo',
      'fecha_registro',
      'ultima_visita',
      'total_citas',
      'notas_internas',
      'activo',
    ],
  },
  {
    hoja: 'Reservas',
    descripcion: 'Citas activas y agendadas, vinculadas al cliente vía codigo_acceso + folio único codigo_cita.',
    columnas: [
      'codigo_cita (PK)',
      'codigo_acceso (FK → Clientes)',
      'cliente_nombre',
      'cliente_telefono',
      'cliente_correo',
      'servicio_id',
      'especialista_id',
      'fecha',
      'hora',
      'estado',
      'notas',
      'creado_en',
    ],
  },
  {
    hoja: 'Historial',
    descripcion: 'Bitácora inmutable de citas completadas, finalizadas automáticamente, canceladas y reagendadas.',
    columnas: [
      'id',
      'codigo_cita',
      'codigo_acceso (FK → Clientes)',
      'cliente_nombre',
      'servicio_nombre',
      'especialista_nombre',
      'fecha',
      'hora',
      'precio',
      'estado',
      'evento',
      'detalle',
      'registrado_en',
    ],
  },
  {
    hoja: 'Especialistas',
    descripcion: 'Equipo de especialistas, especialidad y disponibilidad semanal.',
    columnas: ['id', 'nombre', 'especialidad', 'horario_inicio', 'horario_fin', 'dias_laborales', 'activo'],
  },
  {
    hoja: 'Servicios',
    descripcion: 'Catálogo de servicios, duración en minutos y precio.',
    columnas: ['id', 'nombre', 'categoria', 'duracion_min', 'precio', 'descripcion', 'activo'],
  },
  {
    hoja: 'Excepciones',
    descripcion: 'Bloqueos de día completo o jornadas con horario especial.',
    columnas: ['id', 'fecha', 'especialista_id', 'motivo', 'tipo', 'hora_inicio', 'hora_fin'],
  },
  {
    hoja: 'Config',
    descripcion: 'Parámetros clave-valor: prefijo_codigo, longitud_codigo, enmascarar_contacto_publico, correo_obligatorio, plantillas_whatsapp, admin_pin.',
    columnas: ['clave', 'valor'],
  },
] as const;

export const JSON_CONTRACT_ACTIONS = [
  {
    action: 'loginPorCodigo',
    acceso: 'Público (con límite anti-fuerza bruta en CacheService)',
    request: `{ "action": "loginPorCodigo", "codigo_acceso": "VB-K7M9-P2" }`,
    response: `{ "ok": true, "cliente": { "codigo_acceso": "VB-K7M9-P2", "nombre": "Sofía Ramírez", "telefono": "••• ••• 4821", "correo": "s••••@correo.mx", "total_citas": 4 }, "proximasCitas": [...], "historial": [...] }`,
  },
  {
    action: 'crearReserva',
    acceso: 'Público / Admin (LockService atómico)',
    request: `{ "action": "crearReserva", "codigo_acceso": "VB-K7M9-P2 (opcional)", "nombre": "Sofía Ramírez", "telefono": "", "correo": "", "servicio_id": "srv-1", "especialista_id": "esp-1", "fecha": "2026-12-28", "hora": "11:00" }`,
    response: `{ "ok": true, "codigo_cita": "C-5842", "codigo_acceso": "VB-K7M9-P2", "cliente_nuevo": false }`,
  },
  {
    action: 'reagendarReserva',
    acceso: 'Cliente dueño (codigo_acceso + codigo_cita) o Admin (admin_pin)',
    request: `{ "action": "reagendarReserva", "codigo_cita": "C-4829", "codigo_acceso": "VB-K7M9-P2", "nueva_fecha": "2026-12-30", "nueva_hora": "14:00" }`,
    response: `{ "ok": true, "reserva": { ... } }`,
  },
  {
    action: 'cancelarReserva',
    acceso: 'Cliente dueño (codigo_acceso + codigo_cita) o Admin (admin_pin)',
    request: `{ "action": "cancelarReserva", "codigo_cita": "C-4829", "codigo_acceso": "VB-K7M9-P2", "motivo": "Cambio de agenda" }`,
    response: `{ "ok": true }`,
  },
  {
    action: 'getClientes',
    acceso: 'Admin (requiere admin_pin)',
    request: `{ "action": "getClientes", "admin_pin": "2026" }`,
    response: `{ "ok": true, "clientes": [{ "codigo_acceso": "VB-K7M9-P2", "nombre": "...", "total_citas": 4, "ultima_visita": "...", "notas_internas": "...", "activo": true }] }`,
  },
  {
    action: 'editarNotasCliente',
    acceso: 'Admin (requiere admin_pin)',
    request: `{ "action": "editarNotasCliente", "admin_pin": "2026", "codigo_acceso": "VB-K7M9-P2", "notas_internas": "Prefiere tinte cenizo." }`,
    response: `{ "ok": true, "cliente": { ... } }`,
  },
  {
    action: 'regenerarCodigoCliente',
    acceso: 'Admin (requiere admin_pin, LockService)',
    request: `{ "action": "regenerarCodigoCliente", "admin_pin": "2026", "codigo_acceso_actual": "VB-K7M9-P2" }`,
    response: `{ "ok": true, "codigo_anterior": "VB-K7M9-P2", "codigo_nuevo": "VB-X8Q3-T5", "citas_actualizadas": 2 }`,
  },
] as const;

import { type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  CancelarReservaPayload,
  Cliente,
  ClientePublico,
  ConfigSistema,
  CrearReservaPayload,
  CrearReservaResponse,
  CreateTenantPayload,
  Especialista,
  EstadoReserva,
  Excepcion,
  HistorialItem,
  LoginPorCodigoResponse,
  PlantillasWhatsApp,
  PublicCatalogResponse,
  ReagendarReservaPayload,
  RegenerarCodigoResponse,
  Reserva,
  Servicio,
  TenantBillingInfo,
  TenantWorkspaceData,
} from '../types';
import {
  generateAccessCode,
  generateBookingFolio,
  isValidAccessCodeFormat,
  maskEmail,
  maskPhone,
  normalizeAccessCode,
  normalizePrefix,
} from '../utils/accessCode';
import { getTodayISO, hasSlotConflict, isUpcomingReserva, OccupiedSlot } from '../utils/calendar';
import {
  computeTrialEndsAt,
  evaluateTenantQuotas,
  isValidTenantSlug,
  normalizeTenantSlug,
  PlanId,
  SubscriptionStatus,
} from '../utils/plans';

const DEFAULT_PLANTILLAS: PlantillasWhatsApp = {
  confirmacion:
    'Hola {nombre}, tu cita en {negocio} quedó confirmada.\n\nServicio: {servicio}\nEspecialista: {especialista}\nFecha y hora: {fecha} a las {hora}\nFolio de cita: {codigo_cita}\n\nTu código personal de cliente: {codigo_acceso}\nConsulta, reagenda o revisa tu historial aquí: {enlace_mis_reservas}',
  recordatorio:
    'Hola {nombre}, te recordamos tu cita de {servicio} el {fecha} a las {hora} con {especialista} en {negocio}.\n\nSi necesitas reagendar, entra con tu código {codigo_acceso} en {enlace_mis_reservas}',
  reagendado:
    'Hola {nombre}, confirmamos el cambio de tu cita ({codigo_cita}) para el {fecha} a las {hora} con {especialista}.\n\nConsulta tus próximas citas con tu código {codigo_acceso}: {enlace_mis_reservas}',
  envio_codigo:
    'Hola {nombre}, aquí tienes tu código personal de cliente en {negocio}: {codigo_acceso}\n\nÁbrelo directamente en un clic para ver tus citas e historial: {enlace_mis_reservas}',
};

const FAILED_LOGIN_WINDOW_MS = 5 * 60 * 1000;
const MAX_FAILED_ATTEMPTS = 6;
let failedTenantLogins: number[] = [];

function clamp(str: string, max: number): string {
  return (str || '').trim().slice(0, max);
}

interface RawTenantDoc {
  ownerId: string;
  slug: string;
  nombre_negocio: string;
  whatsapp_negocio: string;
  direccion: string;
  horario_general: string;
  moneda: string;
  prefijo_codigo: string;
  longitud_codigo: 6 | 8;
  enmascarar_contacto_publico: boolean;
  correo_obligatorio: boolean;
  telefono_obligatorio: boolean;
  plantillas_whatsapp: PlantillasWhatsApp;
  plan: PlanId;
  subscriptionStatus: SubscriptionStatus;
  trialEndsAt: string;
  currentPeriodEnd?: string;
  activo: boolean;
}

function tenantDocToConfig(t: RawTenantDoc): ConfigSistema {
  return {
    nombre_negocio: t.nombre_negocio,
    whatsapp_negocio: t.whatsapp_negocio,
    direccion: t.direccion,
    horario_general: t.horario_general,
    moneda: t.moneda || 'MXN',
    prefijo_codigo: t.prefijo_codigo || 'VB-',
    longitud_codigo: t.longitud_codigo === 8 ? 8 : 6,
    enmascarar_contacto_publico: Boolean(t.enmascarar_contacto_publico),
    correo_obligatorio: Boolean(t.correo_obligatorio),
    telefono_obligatorio: Boolean(t.telefono_obligatorio),
    admin_pin: '',
    plantillas_whatsapp: t.plantillas_whatsapp || DEFAULT_PLANTILLAS,
  };
}

export async function ensureUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        email: clamp(user.email || 'usuario@studio.mx', 160),
        displayName: clamp(user.displayName || user.email?.split('@')[0] || 'Propietario', 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function getOwnerTenants(
  uid: string
): Promise<Array<{ tenantId: string; slug: string; nombre_negocio: string; plan: PlanId }>> {
  const path = 'tenants';
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(10));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as RawTenantDoc;
      return {
        tenantId: d.id,
        slug: data.slug || d.id,
        nombre_negocio: data.nombre_negocio,
        plan: data.plan || 'trial',
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createTenantWorkspace(
  user: User,
  payload: CreateTenantPayload
): Promise<{ ok: boolean; tenantId?: string; error?: string }> {
  const slug = normalizeTenantSlug(payload.slug || payload.nombre_negocio);
  if (!isValidTenantSlug(slug)) {
    return {
      ok: false,
      error: 'El enlace del negocio debe tener entre 3 y 50 caracteres (solo letras minúsculas, números y guiones).',
    };
  }

  const tenantRef = doc(db, 'tenants', slug);
  try {
    const existing = await getDoc(tenantRef);
    if (existing.exists()) {
      return {
        ok: false,
        error: `El enlace "${slug}" ya está en uso por otro negocio. Elige otro nombre de enlace.`,
      };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `tenants/${slug}`);
  }

  const trialEndsAt = computeTrialEndsAt();
  const prefijo = normalizePrefix(payload.prefijo_codigo || slug.slice(0, 2));
  const nombreNegocio = clamp(payload.nombre_negocio, 100);
  const whatsapp = clamp(payload.whatsapp_negocio, 30);
  const direccion = clamp(payload.direccion || 'Dirección por definir', 200);
  const horario = clamp(payload.horario_general || 'Lun – Sáb · 09:00 a 19:00', 100);

  // Create parent tenant first so subcollection rules passing tenantExists/isTenantOwner succeed cleanly
  try {
    await setDoc(tenantRef, {
      ownerId: user.uid,
      slug,
      nombre_negocio: nombreNegocio,
      whatsapp_negocio: whatsapp,
      direccion,
      horario_general: horario,
      moneda: 'MXN',
      prefijo_codigo: prefijo,
      longitud_codigo: 6,
      enmascarar_contacto_publico: true,
      correo_obligatorio: false,
      telefono_obligatorio: false,
      plantillas_whatsapp: DEFAULT_PLANTILLAS,
      plan: 'trial',
      subscriptionStatus: 'trialing',
      trialEndsAt,
      activo: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `tenants/${slug}`);
  }

  // Create billing doc + 1 starter service + 1 starter specialist + link user profile
  const batch = writeBatch(db);
  batch.set(doc(db, 'tenants', slug, 'billing', 'current'), {
    ownerId: user.uid,
    plan: 'trial',
    status: 'trialing',
    trialEndsAt,
    updatedAt: serverTimestamp(),
  });

  const starterSrvId = 'srv-1';
  batch.set(doc(db, 'tenants', slug, 'servicios', starterSrvId), {
    id: starterSrvId,
    nombre: clamp(payload.primer_servicio || 'Sesión Principal', 100),
    categoria: 'General',
    duracion_min: 45,
    precio: Math.max(0, Number(payload.precio_servicio) || 450),
    descripcion: 'Servicio inicial configurado al crear tu estudio.',
    activo: true,
  });

  const starterEspId = 'esp-1';
  batch.set(doc(db, 'tenants', slug, 'especialistas', starterEspId), {
    id: starterEspId,
    nombre: clamp(payload.primer_especialista || user.displayName || 'Especialista Principal', 100),
    especialidad: 'Atención General',
    horario_inicio: '09:00',
    horario_fin: '18:00',
    dias_laborales: [1, 2, 3, 4, 5, 6],
    activo: true,
  });

  batch.update(doc(db, 'users', user.uid), {
    defaultTenantId: slug,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `tenants/${slug}/init`);
  }

  return { ok: true, tenantId: slug };
}

export async function loadTenantWorkspaceForOwner(
  tenantId: string
): Promise<TenantWorkspaceData | null> {
  try {
    const tenantSnap = await getDoc(doc(db, 'tenants', tenantId));
    if (!tenantSnap.exists()) return null;
    const rawTenant = tenantSnap.data() as RawTenantDoc;

    const [
      billingSnap,
      serviciosSnap,
      especialistasSnap,
      excepcionesSnap,
      clientesSnap,
      reservasSnap,
      historialSnap,
    ] = await Promise.all([
      getDoc(doc(db, 'tenants', tenantId, 'billing', 'current')),
      getDocs(query(collection(db, 'tenants', tenantId, 'servicios'), limit(100))),
      getDocs(query(collection(db, 'tenants', tenantId, 'especialistas'), limit(100))),
      getDocs(query(collection(db, 'tenants', tenantId, 'excepciones'), limit(100))),
      getDocs(query(collection(db, 'tenants', tenantId, 'clientes'), limit(250))),
      getDocs(query(collection(db, 'tenants', tenantId, 'reservas'), limit(250))),
      getDocs(query(collection(db, 'tenants', tenantId, 'historial'), limit(250))),
    ]);

    const billing: TenantBillingInfo = billingSnap.exists()
      ? (billingSnap.data() as TenantBillingInfo)
      : {
          ownerId: rawTenant.ownerId,
          plan: rawTenant.plan,
          status: rawTenant.subscriptionStatus,
          trialEndsAt: rawTenant.trialEndsAt,
          currentPeriodEnd: rawTenant.currentPeriodEnd,
        };

    const reservas = reservasSnap.docs
      .map((d) => d.data() as Reserva)
      .sort((a, b) => b.creado_en.localeCompare(a.creado_en));

    const historial = historialSnap.docs
      .map((d) => d.data() as HistorialItem)
      .sort((a, b) => b.registrado_en.localeCompare(a.registrado_en));

    const clientes = clientesSnap.docs
      .map((d) => d.data() as Cliente)
      .sort((a, b) => b.ultima_visita.localeCompare(a.ultima_visita));

    return {
      tenantId,
      ownerId: rawTenant.ownerId,
      slug: rawTenant.slug,
      plan: rawTenant.plan,
      subscriptionStatus: rawTenant.subscriptionStatus,
      trialEndsAt: rawTenant.trialEndsAt,
      currentPeriodEnd: rawTenant.currentPeriodEnd,
      billing,
      config: tenantDocToConfig(rawTenant),
      servicios: serviciosSnap.docs.map((d) => d.data() as Servicio),
      especialistas: especialistasSnap.docs.map((d) => d.data() as Especialista),
      excepciones: excepcionesSnap.docs.map((d) => d.data() as Excepcion),
      clientes,
      reservas,
      historial,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `tenants/${tenantId}`);
  }
}

export async function loadPublicTenantCatalog(
  tenantId: string
): Promise<PublicCatalogResponse | null> {
  try {
    const tenantSnap = await getDoc(doc(db, 'tenants', tenantId));
    if (!tenantSnap.exists()) return null;
    const rawTenant = tenantSnap.data() as RawTenantDoc;

    const [serviciosSnap, especialistasSnap, excepcionesSnap, slotsSnap] = await Promise.all([
      getDocs(query(collection(db, 'tenants', tenantId, 'servicios'), limit(100))),
      getDocs(query(collection(db, 'tenants', tenantId, 'especialistas'), limit(100))),
      getDocs(query(collection(db, 'tenants', tenantId, 'excepciones'), limit(100))),
      getDocs(query(collection(db, 'tenants', tenantId, 'slots'), limit(300))),
    ]);

    const { admin_pin: _omitted, ...publicConfig } = tenantDocToConfig(rawTenant);
    const activeSlots = slotsSnap.docs
      .map((d) => d.data() as {
        codigo_cita: string;
        fecha: string;
        hora: string;
        duracion_min: number;
        especialista_id: string;
        activo: boolean;
      })
      .filter((s) => s.activo);

    return {
      config: publicConfig,
      servicios: serviciosSnap.docs.map((d) => d.data() as Servicio).filter((s) => s.activo),
      especialistas: especialistasSnap.docs
        .map((d) => d.data() as Especialista)
        .filter((e) => e.activo),
      excepciones: excepcionesSnap.docs.map((d) => d.data() as Excepcion),
      ocupados: activeSlots,
      tenantMeta: {
        slug: rawTenant.slug,
        plan: rawTenant.plan,
        subscriptionStatus: rawTenant.subscriptionStatus,
        trialEndsAt: rawTenant.trialEndsAt,
        activeBookingsCount: slotsSnap.size,
      },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `tenants/${tenantId}/publicCatalog`);
  }
}

/**
 * Exact-get passwordless login on Firestore (/tenants/{slug}/accesoPublico/{codigoAcceso})
 * NEVER lists clientes or downloads other clients' data!
 */
export async function loginPorCodigoTenant(
  tenantId: string,
  rawCode: string,
  defaultPrefix = 'VB-'
): Promise<LoginPorCodigoResponse> {
  const now = Date.now();
  failedTenantLogins = failedTenantLogins.filter((ts) => now - ts < FAILED_LOGIN_WINDOW_MS);
  if (failedTenantLogins.length >= MAX_FAILED_ATTEMPTS) {
    return {
      ok: false,
      rateLimited: true,
      error:
        'Demasiados intentos fallidos recientes. Por seguridad espera unos minutos o contáctanos por WhatsApp.',
    };
  }

  const normalized = normalizeAccessCode(rawCode, defaultPrefix);
  if (!normalized || !isValidAccessCodeFormat(normalized, defaultPrefix)) {
    failedTenantLogins.push(now);
    return {
      ok: false,
      error:
        'No encontramos reservas asociadas a ese código. Verifica que esté bien escrito o contáctanos por WhatsApp.',
    };
  }

  try {
    const accessRef = doc(db, 'tenants', tenantId, 'accesoPublico', normalized);
    const accessSnap = await getDoc(accessRef);
    if (!accessSnap.exists()) {
      failedTenantLogins.push(now);
      return {
        ok: false,
        error:
          'No encontramos reservas asociadas a ese código. Verifica que esté bien escrito o contáctanos por WhatsApp.',
      };
    }

    const accessData = accessSnap.data() as {
      codigo_acceso: string;
      nombre: string;
      telefono_enmascarado: string;
      correo_enmascarado: string;
      fecha_registro: string;
      ultima_visita: string;
      total_citas: number;
      activo: boolean;
    };

    if (!accessData.activo) {
      failedTenantLogins.push(now);
      return {
        ok: false,
        error:
          'No encontramos reservas asociadas a ese código. Verifica que esté bien escrito o contáctanos por WhatsApp.',
      };
    }

    failedTenantLogins = [];

    const [citasSnap, historialSnap] = await Promise.all([
      getDocs(
        query(
          collection(db, 'tenants', tenantId, 'accesoPublico', normalized, 'citas'),
          where('codigo_acceso', '==', normalized),
          limit(100)
        )
      ),
      getDocs(
        query(
          collection(db, 'tenants', tenantId, 'accesoPublico', normalized, 'historial'),
          where('codigo_acceso', '==', normalized),
          limit(100)
        )
      ),
    ]);

    const proximasCitas = citasSnap.docs
      .map((d) => d.data() as Reserva)
      .filter((r) => isUpcomingReserva(r))
      .sort((a, b) => `${a.fecha} ${a.hora}`.localeCompare(`${b.fecha} ${b.hora}`));

    const historial = historialSnap.docs
      .map((d) => d.data() as HistorialItem)
      .sort((a, b) => b.registrado_en.localeCompare(a.registrado_en));

    const clientePublico: ClientePublico = {
      codigo_acceso: accessData.codigo_acceso,
      nombre: accessData.nombre,
      telefono: accessData.telefono_enmascarado,
      correo: accessData.correo_enmascarado,
      telefono_enmascarado: accessData.telefono_enmascarado,
      correo_enmascarado: accessData.correo_enmascarado,
      fecha_registro: accessData.fecha_registro,
      ultima_visita: accessData.ultima_visita,
      total_citas: accessData.total_citas,
      activo: accessData.activo,
    };

    return { ok: true, cliente: clientePublico, proximasCitas, historial };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `tenants/${tenantId}/accesoPublico/${normalized}`);
  }
}

export async function crearReservaTenant(
  tenantId: string,
  payload: CrearReservaPayload,
  catalog: PublicCatalogResponse
): Promise<CrearReservaResponse> {
  // Enforce SaaS Trial / Pro limits before writing
  if (catalog.tenantMeta) {
    const quota = evaluateTenantQuotas({
      plan: catalog.tenantMeta.plan,
      subscriptionStatus: catalog.tenantMeta.subscriptionStatus,
      trialEndsAt: catalog.tenantMeta.trialEndsAt,
      reservasEsteMes: catalog.tenantMeta.activeBookingsCount,
      serviciosCount: catalog.servicios.length,
      especialistasCount: catalog.especialistas.length,
      clientesCount: 0,
    });
    if (!quota.reservas.allowed) {
      return {
        ok: false,
        error:
          quota.reservas.reason ||
          'Este negocio alcanzó el límite de reservas de su plan actual.',
      };
    }
  }

  const servicio = catalog.servicios.find((s) => s.id === payload.servicio_id);
  const especialista = catalog.especialistas.find((e) => e.id === payload.especialista_id);
  if (!servicio || !especialista) {
    return { ok: false, error: 'Servicio o especialista no disponible.' };
  }

  if (!payload.fecha || !payload.hora) {
    return { ok: false, error: 'Selecciona una fecha y horario válidos.' };
  }

  // Query fresh slots for the requested date to prevent double-booking race conditions
  const freshSlotsSnap = await getDocs(
    query(
      collection(db, 'tenants', tenantId, 'slots'),
      where('fecha', '==', payload.fecha),
      limit(100)
    )
  );
  const freshOcupados: OccupiedSlot[] = freshSlotsSnap.docs
    .map((d) => d.data() as OccupiedSlot & { activo?: boolean })
    .filter((s) => s.activo !== false);

  if (
    hasSlotConflict({
      fecha: payload.fecha,
      hora: payload.hora,
      duracionMin: servicio.duracion_min,
      especialistaId: especialista.id,
      ocupados: freshOcupados,
    })
  ) {
    return {
      ok: false,
      error: 'Ese horario acaba de ser reservado. Por favor selecciona otro horario disponible.',
    };
  }

  const nombre = clamp(payload.nombre, 100);
  const telefono = clamp(payload.telefono || '', 32);
  const correo = clamp(payload.correo || '', 160);
  const enmascarar = catalog.config.enmascarar_contacto_publico;

  let codigoAcceso = '';
  let clienteNuevo = false;
  let totalCitasNuevo = 1;
  let fechaRegistro = getTodayISO();
  let finalNombre = nombre;
  let maskedPhone = enmascarar ? maskPhone(telefono) : telefono;
  let maskedEmail = enmascarar ? maskEmail(correo) : correo;

  if (payload.codigo_acceso && payload.codigo_acceso.trim()) {
    const normalized = normalizeAccessCode(payload.codigo_acceso, catalog.config.prefijo_codigo);
    const existingSnap = await getDoc(doc(db, 'tenants', tenantId, 'accesoPublico', normalized));
    if (!existingSnap.exists()) {
      return {
        ok: false,
        error: 'El código de cliente ingresado no existe en este negocio.',
      };
    }
    const existingData = existingSnap.data() as {
      codigo_acceso: string;
      nombre: string;
      telefono_enmascarado: string;
      correo_enmascarado: string;
      fecha_registro: string;
      total_citas: number;
      activo: boolean;
    };
    if (!existingData.activo) {
      return { ok: false, error: 'Ese código de cliente está inactivo.' };
    }
    codigoAcceso = existingData.codigo_acceso;
    finalNombre = existingData.nombre;
    maskedPhone = existingData.telefono_enmascarado;
    maskedEmail = existingData.correo_enmascarado;
    fechaRegistro = existingData.fecha_registro;
    totalCitasNuevo = (existingData.total_citas || 0) + 1;
  } else {
    if (!nombre) return { ok: false, error: 'Ingresa tu nombre completo.' };
    const codeLen = catalog.tenantMeta?.plan === 'trial' ? 6 : catalog.config.longitud_codigo;
    // Generate unique code checking collision against accesoPublico
    let candidate = '';
    for (let i = 0; i < 10; i++) {
      candidate = generateAccessCode(catalog.config.prefijo_codigo, codeLen);
      const probe = await getDoc(doc(db, 'tenants', tenantId, 'accesoPublico', candidate));
      if (!probe.exists()) break;
    }
    codigoAcceso = candidate;
    clienteNuevo = true;
  }

  const codigoCita = generateBookingFolio(catalog.ocupados.map((o) => o.codigo_cita));
  const nowIso = new Date().toISOString();

  const reservaPrivada: Reserva = {
    codigo_cita: codigoCita,
    codigo_acceso: codigoAcceso,
    cliente_nombre: finalNombre,
    cliente_telefono: telefono,
    cliente_correo: correo,
    servicio_id: servicio.id,
    servicio_nombre: servicio.nombre,
    duracion_min: servicio.duracion_min,
    precio: servicio.precio,
    especialista_id: especialista.id,
    especialista_nombre: especialista.nombre,
    fecha: payload.fecha,
    hora: payload.hora,
    estado: 'confirmada',
    notas: clamp(payload.notas || '', 500),
    creado_en: nowIso,
  };

  const reservaPublica: Reserva = {
    ...reservaPrivada,
    cliente_telefono: maskedPhone,
    cliente_correo: maskedEmail,
  };

  const batch = writeBatch(db);

  if (clienteNuevo) {
    batch.set(doc(db, 'tenants', tenantId, 'clientes', codigoAcceso), {
      codigo_acceso: codigoAcceso,
      nombre: finalNombre,
      telefono,
      correo,
      fecha_registro: fechaRegistro,
      ultima_visita: payload.fecha,
      total_citas: 1,
      notas_internas: '',
      activo: true,
    });
    batch.set(doc(db, 'tenants', tenantId, 'accesoPublico', codigoAcceso), {
      codigo_acceso: codigoAcceso,
      nombre: finalNombre,
      telefono_enmascarado: maskedPhone,
      correo_enmascarado: maskedEmail,
      fecha_registro: fechaRegistro,
      ultima_visita: payload.fecha,
      total_citas: 1,
      activo: true,
    });
  } else {
    batch.update(doc(db, 'tenants', tenantId, 'clientes', codigoAcceso), {
      ultima_visita: payload.fecha,
      total_citas: totalCitasNuevo,
    });
    batch.update(doc(db, 'tenants', tenantId, 'accesoPublico', codigoAcceso), {
      ultima_visita: payload.fecha,
      total_citas: totalCitasNuevo,
    });
  }

  batch.set(doc(db, 'tenants', tenantId, 'reservas', codigoCita), reservaPrivada);
  batch.set(
    doc(db, 'tenants', tenantId, 'accesoPublico', codigoAcceso, 'citas', codigoCita),
    reservaPublica
  );
  batch.set(doc(db, 'tenants', tenantId, 'slots', codigoCita), {
    codigo_cita: codigoCita,
    fecha: payload.fecha,
    hora: payload.hora,
    duracion_min: servicio.duracion_min,
    especialista_id: especialista.id,
    activo: true,
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `tenants/${tenantId}/reservas/${codigoCita}`);
  }

  return {
    ok: true,
    codigo_cita: codigoCita,
    codigo_acceso: codigoAcceso,
    cliente_nuevo: clienteNuevo,
    reserva: reservaPublica,
    cliente: {
      codigo_acceso: codigoAcceso,
      nombre: finalNombre,
      telefono: maskedPhone,
      correo: maskedEmail,
      telefono_enmascarado: maskedPhone,
      correo_enmascarado: maskedEmail,
      fecha_registro: fechaRegistro,
      ultima_visita: payload.fecha,
      total_citas: totalCitasNuevo,
      activo: true,
    },
  };
}

export async function reagendarReservaTenant(
  tenantId: string,
  payload: ReagendarReservaPayload,
  reservaActual: Reserva
): Promise<{ ok: boolean; error?: string }> {
  // Verify the new slot does not overlap another active appointment on Firestore
  const freshSlotsSnap = await getDocs(
    query(
      collection(db, 'tenants', tenantId, 'slots'),
      where('fecha', '==', payload.nueva_fecha),
      limit(100)
    )
  );
  const freshOcupados: OccupiedSlot[] = freshSlotsSnap.docs
    .map((d) => d.data() as OccupiedSlot & { activo?: boolean })
    .filter((s) => s.activo !== false);

  if (
    hasSlotConflict({
      fecha: payload.nueva_fecha,
      hora: payload.nueva_hora,
      duracionMin: reservaActual.duracion_min,
      especialistaId: reservaActual.especialista_id,
      ocupados: freshOcupados,
      excludeCodigoCita: reservaActual.codigo_cita,
    })
  ) {
    return {
      ok: false,
      error: 'El nuevo horario seleccionado ya está ocupado. Elige otro horario disponible.',
    };
  }

  const codigoAcceso = payload.codigo_acceso || reservaActual.codigo_acceso;
  const histId = `his-${Date.now()}`;
  const histItem: HistorialItem = {
    id: histId,
    codigo_cita: reservaActual.codigo_cita,
    codigo_acceso: codigoAcceso,
    cliente_nombre: reservaActual.cliente_nombre,
    servicio_nombre: reservaActual.servicio_nombre,
    especialista_nombre: reservaActual.especialista_nombre,
    fecha: payload.nueva_fecha,
    hora: payload.nueva_hora,
    precio: reservaActual.precio,
    estado: 'reagendada',
    evento: 'reagendada',
    detalle: `Reagendada del ${reservaActual.fecha} ${reservaActual.hora} al ${payload.nueva_fecha} ${payload.nueva_hora}.`,
    registrado_en: new Date().toISOString(),
  };

  const batch = writeBatch(db);
  batch.update(doc(db, 'tenants', tenantId, 'reservas', reservaActual.codigo_cita), {
    fecha: payload.nueva_fecha,
    hora: payload.nueva_hora,
    estado: 'reagendada',
  });
  batch.update(
    doc(db, 'tenants', tenantId, 'accesoPublico', codigoAcceso, 'citas', reservaActual.codigo_cita),
    {
      fecha: payload.nueva_fecha,
      hora: payload.nueva_hora,
      estado: 'reagendada',
    }
  );
  batch.update(doc(db, 'tenants', tenantId, 'slots', reservaActual.codigo_cita), {
    fecha: payload.nueva_fecha,
    hora: payload.nueva_hora,
    activo: true,
  });
  batch.set(doc(db, 'tenants', tenantId, 'historial', histId), histItem);
  batch.set(
    doc(db, 'tenants', tenantId, 'accesoPublico', codigoAcceso, 'historial', histId),
    histItem
  );

  try {
    await batch.commit();
    return { ok: true };
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `tenants/${tenantId}/reservas/${reservaActual.codigo_cita}`
    );
  }
}

export async function cancelarReservaTenant(
  tenantId: string,
  payload: CancelarReservaPayload,
  reservaActual: Reserva
): Promise<{ ok: boolean; error?: string }> {
  const codigoAcceso = payload.codigo_acceso || reservaActual.codigo_acceso;
  const histId = `his-${Date.now()}`;
  const histItem: HistorialItem = {
    id: histId,
    codigo_cita: reservaActual.codigo_cita,
    codigo_acceso: codigoAcceso,
    cliente_nombre: reservaActual.cliente_nombre,
    servicio_nombre: reservaActual.servicio_nombre,
    especialista_nombre: reservaActual.especialista_nombre,
    fecha: reservaActual.fecha,
    hora: reservaActual.hora,
    precio: reservaActual.precio,
    estado: 'cancelada',
    evento: 'cancelada',
    detalle: payload.motivo?.trim()
      ? `Cancelada: ${clamp(payload.motivo, 220)}`
      : 'Cancelada por el cliente desde Mis Reservas.',
    registrado_en: new Date().toISOString(),
  };

  const batch = writeBatch(db);
  batch.update(doc(db, 'tenants', tenantId, 'reservas', reservaActual.codigo_cita), {
    estado: 'cancelada',
  });
  batch.update(
    doc(db, 'tenants', tenantId, 'accesoPublico', codigoAcceso, 'citas', reservaActual.codigo_cita),
    {
      estado: 'cancelada',
    }
  );
  batch.update(doc(db, 'tenants', tenantId, 'slots', reservaActual.codigo_cita), {
    activo: false,
  });
  batch.set(doc(db, 'tenants', tenantId, 'historial', histId), histItem);
  batch.set(
    doc(db, 'tenants', tenantId, 'accesoPublico', codigoAcceso, 'historial', histId),
    histItem
  );

  try {
    await batch.commit();
    return { ok: true };
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `tenants/${tenantId}/reservas/${reservaActual.codigo_cita}`
    );
  }
}

// ============================================================================
// OWNER-ONLY CANVAS STUDIO MUTATIONS
// ============================================================================

export async function updateTenantConfig(
  tenantId: string,
  config: Partial<ConfigSistema>,
  currentWorkspace: TenantWorkspaceData
): Promise<void> {
  const quotas = evaluateTenantQuotas({
    plan: currentWorkspace.plan,
    subscriptionStatus: currentWorkspace.subscriptionStatus,
    trialEndsAt: currentWorkspace.trialEndsAt,
    reservasEsteMes: currentWorkspace.reservas.length,
    serviciosCount: currentWorkspace.servicios.length,
    especialistasCount: currentWorkspace.especialistas.length,
    clientesCount: currentWorkspace.clientes.length,
  });

  const mergedPrefijo = normalizePrefix(
    config.prefijo_codigo ?? currentWorkspace.config.prefijo_codigo
  );
  const requestedLen = config.longitud_codigo ?? currentWorkspace.config.longitud_codigo;
  const finalLen: 6 | 8 = quotas.allowCodeLength8 && requestedLen === 8 ? 8 : 6;
  const finalPlantillas = quotas.allowCustomWhatsAppTemplates
    ? {
        ...currentWorkspace.config.plantillas_whatsapp,
        ...(config.plantillas_whatsapp || {}),
      }
    : currentWorkspace.config.plantillas_whatsapp;

  const path = `tenants/${tenantId}`;
  try {
    await updateDoc(doc(db, 'tenants', tenantId), {
      nombre_negocio: clamp(config.nombre_negocio ?? currentWorkspace.config.nombre_negocio, 100),
      whatsapp_negocio: clamp(
        config.whatsapp_negocio ?? currentWorkspace.config.whatsapp_negocio,
        30
      ),
      direccion: clamp(config.direccion ?? currentWorkspace.config.direccion, 200),
      horario_general: clamp(
        config.horario_general ?? currentWorkspace.config.horario_general,
        100
      ),
      moneda: clamp(config.moneda ?? currentWorkspace.config.moneda, 10),
      prefijo_codigo: mergedPrefijo,
      longitud_codigo: finalLen,
      enmascarar_contacto_publico:
        config.enmascarar_contacto_publico ?? currentWorkspace.config.enmascarar_contacto_publico,
      correo_obligatorio:
        config.correo_obligatorio ?? currentWorkspace.config.correo_obligatorio,
      telefono_obligatorio:
        config.telefono_obligatorio ?? currentWorkspace.config.telefono_obligatorio,
      plantillas_whatsapp: finalPlantillas,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveTenantServicio(
  tenantId: string,
  servicio: Servicio,
  currentWorkspace: TenantWorkspaceData
): Promise<{ ok: boolean; error?: string }> {
  const isNew = !currentWorkspace.servicios.some((s) => s.id === servicio.id);
  if (isNew) {
    const quotas = evaluateTenantQuotas({
      plan: currentWorkspace.plan,
      subscriptionStatus: currentWorkspace.subscriptionStatus,
      trialEndsAt: currentWorkspace.trialEndsAt,
      reservasEsteMes: currentWorkspace.reservas.length,
      serviciosCount: currentWorkspace.servicios.length,
      especialistasCount: currentWorkspace.especialistas.length,
      clientesCount: currentWorkspace.clientes.length,
    });
    if (!quotas.servicios.allowed) {
      return { ok: false, error: quotas.servicios.reason };
    }
  }

  const path = `tenants/${tenantId}/servicios/${servicio.id}`;
  try {
    await setDoc(doc(db, 'tenants', tenantId, 'servicios', servicio.id), {
      id: servicio.id,
      nombre: clamp(servicio.nombre, 100),
      categoria: clamp(servicio.categoria, 50),
      duracion_min: Math.max(5, Math.min(480, Number(servicio.duracion_min) || 45)),
      precio: Math.max(0, Number(servicio.precio) || 0),
      descripcion: clamp(servicio.descripcion, 300),
      activo: Boolean(servicio.activo),
    });
    return { ok: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveTenantEspecialista(
  tenantId: string,
  esp: Especialista,
  currentWorkspace: TenantWorkspaceData
): Promise<{ ok: boolean; error?: string }> {
  const isNew = !currentWorkspace.especialistas.some((e) => e.id === esp.id);
  if (isNew) {
    const quotas = evaluateTenantQuotas({
      plan: currentWorkspace.plan,
      subscriptionStatus: currentWorkspace.subscriptionStatus,
      trialEndsAt: currentWorkspace.trialEndsAt,
      reservasEsteMes: currentWorkspace.reservas.length,
      serviciosCount: currentWorkspace.servicios.length,
      especialistasCount: currentWorkspace.especialistas.length,
      clientesCount: currentWorkspace.clientes.length,
    });
    if (!quotas.especialistas.allowed) {
      return { ok: false, error: quotas.especialistas.reason };
    }
  }

  const path = `tenants/${tenantId}/especialistas/${esp.id}`;
  try {
    await setDoc(doc(db, 'tenants', tenantId, 'especialistas', esp.id), {
      id: esp.id,
      nombre: clamp(esp.nombre, 100),
      especialidad: clamp(esp.especialidad, 100),
      horario_inicio: esp.horario_inicio.slice(0, 5),
      horario_fin: esp.horario_fin.slice(0, 5),
      dias_laborales: esp.dias_laborales.length > 0 ? esp.dias_laborales.slice(0, 7) : [1, 2, 3, 4, 5],
      activo: Boolean(esp.activo),
    });
    return { ok: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function addTenantExcepcion(tenantId: string, exc: Excepcion): Promise<void> {
  const path = `tenants/${tenantId}/excepciones/${exc.id}`;
  const clean: Record<string, unknown> = {
    id: exc.id,
    fecha: exc.fecha.slice(0, 10),
    especialista_id: clamp(exc.especialista_id, 64),
    motivo: clamp(exc.motivo, 160),
    tipo: exc.tipo,
  };
  if (exc.hora_inicio) clean.hora_inicio = exc.hora_inicio.slice(0, 5);
  if (exc.hora_fin) clean.hora_fin = exc.hora_fin.slice(0, 5);
  try {
    await setDoc(doc(db, 'tenants', tenantId, 'excepciones', exc.id), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteTenantExcepcion(tenantId: string, id: string): Promise<void> {
  const path = `tenants/${tenantId}/excepciones/${id}`;
  try {
    await deleteDoc(doc(db, 'tenants', tenantId, 'excepciones', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function updateTenantReservaStatus(
  tenantId: string,
  reserva: Reserva,
  nuevoEstado: EstadoReserva
): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'tenants', tenantId, 'reservas', reserva.codigo_cita), {
    estado: nuevoEstado,
  });
  batch.update(
    doc(db, 'tenants', tenantId, 'accesoPublico', reserva.codigo_acceso, 'citas', reserva.codigo_cita),
    { estado: nuevoEstado }
  );
  if (nuevoEstado === 'cancelada' || nuevoEstado === 'completada' || nuevoEstado === 'finalizada_auto') {
    batch.update(doc(db, 'tenants', tenantId, 'slots', reserva.codigo_cita), { activo: false });
    const histId = `his-${Date.now()}`;
    const item: HistorialItem = {
      id: histId,
      codigo_cita: reserva.codigo_cita,
      codigo_acceso: reserva.codigo_acceso,
      cliente_nombre: reserva.cliente_nombre,
      servicio_nombre: reserva.servicio_nombre,
      especialista_nombre: reserva.especialista_nombre,
      fecha: reserva.fecha,
      hora: reserva.hora,
      precio: reserva.precio,
      estado: nuevoEstado,
      evento: nuevoEstado,
      detalle:
        nuevoEstado === 'completada'
          ? 'Marcada como completada en Canvas Studio.'
          : nuevoEstado === 'finalizada_auto'
            ? 'Finalizada automáticamente.'
            : 'Cancelada desde Canvas Studio.',
      registrado_en: new Date().toISOString(),
    };
    batch.set(doc(db, 'tenants', tenantId, 'historial', histId), item);
    batch.set(
      doc(db, 'tenants', tenantId, 'accesoPublico', reserva.codigo_acceso, 'historial', histId),
      item
    );
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `tenants/${tenantId}/reservas/${reserva.codigo_cita}`
    );
  }
}

export async function editTenantClientNotes(
  tenantId: string,
  codigoAcceso: string,
  notasInternas: string,
  activo: boolean
): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'tenants', tenantId, 'clientes', codigoAcceso), {
    notas_internas: clamp(notasInternas, 1000),
    activo,
  });
  batch.update(doc(db, 'tenants', tenantId, 'accesoPublico', codigoAcceso), {
    activo,
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tenants/${tenantId}/clientes/${codigoAcceso}`);
  }
}

export async function regenerateTenantClientCode(
  tenantId: string,
  oldCode: string,
  workspace: TenantWorkspaceData
): Promise<RegenerarCodigoResponse> {
  const cliente = workspace.clientes.find((c) => c.codigo_acceso === oldCode);
  if (!cliente) return { ok: false, error: 'Cliente no encontrado.' };

  const codeLen = workspace.plan === 'trial' ? 6 : workspace.config.longitud_codigo;
  const newCode = generateAccessCode(
    workspace.config.prefijo_codigo,
    codeLen,
    workspace.clientes.map((c) => c.codigo_acceso)
  );

  const enmascarar = workspace.config.enmascarar_contacto_publico;
  const maskedPhone = enmascarar ? maskPhone(cliente.telefono) : cliente.telefono;
  const maskedEmail = enmascarar ? maskEmail(cliente.correo) : cliente.correo;

  const batch = writeBatch(db);
  batch.set(doc(db, 'tenants', tenantId, 'clientes', newCode), {
    ...cliente,
    codigo_acceso: newCode,
  });
  batch.delete(doc(db, 'tenants', tenantId, 'clientes', oldCode));

  batch.set(doc(db, 'tenants', tenantId, 'accesoPublico', newCode), {
    codigo_acceso: newCode,
    nombre: cliente.nombre,
    telefono_enmascarado: maskedPhone,
    correo_enmascarado: maskedEmail,
    fecha_registro: cliente.fecha_registro,
    ultima_visita: cliente.ultima_visita,
    total_citas: cliente.total_citas,
    activo: cliente.activo,
  });
  batch.delete(doc(db, 'tenants', tenantId, 'accesoPublico', oldCode));

  let citasActualizadas = 0;
  for (const r of workspace.reservas) {
    if (r.codigo_acceso === oldCode) {
      citasActualizadas++;
      batch.update(doc(db, 'tenants', tenantId, 'reservas', r.codigo_cita), {
        codigo_acceso: newCode,
      });
      batch.set(
        doc(db, 'tenants', tenantId, 'accesoPublico', newCode, 'citas', r.codigo_cita),
        {
          ...r,
          codigo_acceso: newCode,
          cliente_telefono: maskedPhone,
          cliente_correo: maskedEmail,
        }
      );
      batch.delete(
        doc(db, 'tenants', tenantId, 'accesoPublico', oldCode, 'citas', r.codigo_cita)
      );
    }
  }

  for (const h of workspace.historial) {
    if (h.codigo_acceso === oldCode) {
      batch.update(doc(db, 'tenants', tenantId, 'historial', h.id), {
        codigo_acceso: newCode,
      });
      batch.set(
        doc(db, 'tenants', tenantId, 'accesoPublico', newCode, 'historial', h.id),
        { ...h, codigo_acceso: newCode }
      );
      batch.delete(
        doc(db, 'tenants', tenantId, 'accesoPublico', oldCode, 'historial', h.id)
      );
    }
  }

  try {
    await batch.commit();
    return {
      ok: true,
      codigo_anterior: oldCode,
      codigo_nuevo: newCode,
      cliente: { ...cliente, codigo_acceso: newCode },
      citas_actualizadas: citasActualizadas,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `tenants/${tenantId}/regenerar/${oldCode}`);
  }
}

export async function syncVerifiedStripeSubscription(params: {
  tenantId: string;
  planId: 'pro_monthly' | 'pro_annual';
  stripeCustomerId: string;
  stripeSubscriptionId: string;
  sessionId: string;
  currentPeriodEnd: string;
}): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'tenants', params.tenantId), {
    plan: params.planId,
    subscriptionStatus: 'active',
    currentPeriodEnd: params.currentPeriodEnd,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'tenants', params.tenantId, 'billing', 'current'), {
    plan: params.planId,
    status: 'active',
    stripeCustomerId: params.stripeCustomerId,
    stripeSubscriptionId: params.stripeSubscriptionId,
    lastCheckoutSessionId: params.sessionId,
    currentPeriodEnd: params.currentPeriodEnd,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `tenants/${params.tenantId}/billing/current`
    );
  }
}

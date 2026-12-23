export type EstadoReserva =
  | 'confirmada'
  | 'pendiente'
  | 'reagendada'
  | 'completada'
  | 'finalizada_auto'
  | 'cancelada';

export interface Cliente {
  codigo_acceso: string;
  nombre: string;
  telefono: string;
  correo: string;
  fecha_registro: string; // YYYY-MM-DD
  ultima_visita: string; // YYYY-MM-DD
  total_citas: number;
  notas_internas: string;
  activo: boolean;
}

export interface ClientePublico {
  codigo_acceso: string;
  nombre: string;
  telefono: string;
  correo: string;
  telefono_enmascarado: string;
  correo_enmascarado: string;
  fecha_registro: string;
  ultima_visita: string;
  total_citas: number;
  activo: boolean;
}

export interface Reserva {
  codigo_cita: string;
  codigo_acceso: string;
  cliente_nombre: string;
  cliente_telefono: string;
  cliente_correo: string;
  servicio_id: string;
  servicio_nombre: string;
  duracion_min: number;
  precio: number;
  especialista_id: string;
  especialista_nombre: string;
  fecha: string; // YYYY-MM-DD
  hora: string; // HH:mm
  estado: EstadoReserva;
  notas: string;
  creado_en: string; // ISO string
}

export interface HistorialItem {
  id: string;
  codigo_cita: string;
  codigo_acceso: string;
  cliente_nombre: string;
  servicio_nombre: string;
  especialista_nombre: string;
  fecha: string; // YYYY-MM-DD
  hora: string; // HH:mm
  precio: number;
  estado: EstadoReserva;
  evento: 'completada' | 'finalizada_auto' | 'cancelada' | 'reagendada' | 'creada';
  detalle: string;
  registrado_en: string; // ISO string
}

export interface Especialista {
  id: string;
  nombre: string;
  especialidad: string;
  horario_inicio: string; // HH:mm
  horario_fin: string; // HH:mm
  dias_laborales: number[]; // 0=Dom .. 6=Sab
  activo: boolean;
}

export interface Servicio {
  id: string;
  nombre: string;
  categoria: string;
  duracion_min: number;
  precio: number;
  descripcion: string;
  activo: boolean;
}

export interface Excepcion {
  id: string;
  fecha: string; // YYYY-MM-DD
  especialista_id: string; // '' = todo el estudio
  motivo: string;
  tipo: 'bloqueo_dia' | 'horario_especial';
  hora_inicio?: string;
  hora_fin?: string;
}

export interface PlantillasWhatsApp {
  confirmacion: string;
  recordatorio: string;
  reagendado: string;
  envio_codigo: string;
}

export interface ConfigSistema {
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
  modo_backend: 'demo' | 'sheets';
  sheets_webhook_url: string;
  admin_pin: string;
  plantillas_whatsapp: PlantillasWhatsApp;
}

export interface DatabaseState {
  clientes: Cliente[];
  reservas: Reserva[];
  historial: HistorialItem[];
  especialistas: Especialista[];
  servicios: Servicio[];
  excepciones: Excepcion[];
  config: ConfigSistema;
}

export interface LoginPorCodigoResponse {
  ok: boolean;
  error?: string;
  rateLimited?: boolean;
  cliente?: ClientePublico;
  proximasCitas?: Reserva[];
  historial?: HistorialItem[];
}

export interface CrearReservaPayload {
  codigo_acceso?: string;
  nombre: string;
  telefono?: string;
  correo?: string;
  servicio_id: string;
  especialista_id: string;
  fecha: string;
  hora: string;
  notas?: string;
  origen?: 'publico' | 'admin';
  admin_pin?: string;
}

export interface CrearReservaResponse {
  ok: boolean;
  error?: string;
  codigo_cita?: string;
  codigo_acceso?: string;
  cliente_nuevo?: boolean;
  reserva?: Reserva;
  cliente?: ClientePublico;
}

export interface ReagendarReservaPayload {
  codigo_cita: string;
  codigo_acceso?: string;
  nueva_fecha: string;
  nueva_hora: string;
  admin_pin?: string;
}

export interface CancelarReservaPayload {
  codigo_cita: string;
  codigo_acceso?: string;
  motivo?: string;
  admin_pin?: string;
}

export interface RegenerarCodigoResponse {
  ok: boolean;
  error?: string;
  codigo_anterior?: string;
  codigo_nuevo?: string;
  cliente?: Cliente;
  citas_actualizadas?: number;
}

export interface PublicCatalogResponse {
  config: Omit<ConfigSistema, 'admin_pin'>;
  servicios: Servicio[];
  especialistas: Especialista[];
  excepciones: Excepcion[];
  ocupados: Array<{
    fecha: string;
    hora: string;
    duracion_min: number;
    especialista_id: string;
    codigo_cita: string;
  }>;
  demoCodes?: Array<{ codigo_acceso: string; nombre: string }>;
  tenantMeta?: {
    slug: string;
    plan: 'trial' | 'pro_monthly' | 'pro_annual';
    subscriptionStatus: 'trialing' | 'active' | 'past_due' | 'canceled';
    trialEndsAt: string;
    activeBookingsCount: number;
  };
}

export interface TenantBillingInfo {
  ownerId: string;
  plan: 'trial' | 'pro_monthly' | 'pro_annual';
  status: 'trialing' | 'active' | 'past_due' | 'canceled';
  stripeCustomerId?: string;
  stripeSubscriptionId?: string;
  lastCheckoutSessionId?: string;
  trialEndsAt: string;
  currentPeriodEnd?: string;
}

export interface TenantWorkspaceData extends DatabaseState {
  tenantId: string;
  ownerId: string;
  slug: string;
  plan: 'trial' | 'pro_monthly' | 'pro_annual';
  subscriptionStatus: 'trialing' | 'active' | 'past_due' | 'canceled';
  trialEndsAt: string;
  currentPeriodEnd?: string;
  billing: TenantBillingInfo;
}

export interface CreateTenantPayload {
  nombre_negocio: string;
  slug: string;
  whatsapp_negocio: string;
  direccion: string;
  horario_general: string;
  prefijo_codigo: string;
  primer_servicio: string;
  precio_servicio: number;
  primer_especialista: string;
}

export interface StripeStatusResponse {
  ok: boolean;
  configured: boolean;
  mode: 'live' | 'test' | 'unconfigured';
}


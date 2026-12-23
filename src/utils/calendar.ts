import { Especialista, Excepcion, Reserva } from '../types';

export function getTodayISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDaysISO(baseISO: string, days: number): string {
  const [y, m, d] = baseISO.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  const ny = dt.getFullYear();
  const nm = String(dt.getMonth() + 1).padStart(2, '0');
  const nd = String(dt.getDate()).padStart(2, '0');
  return `${ny}-${nm}-${nd}`;
}

export function parseTimeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function minutesToTime(totalMin: number): string {
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatDateES(isoDate: string): string {
  if (!isoDate) return '—';
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const date = new Date(y, m - 1, d);
  const formatted = new Intl.DateTimeFormat('es-MX', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

export function formatShortDateES(isoDate: string): string {
  if (!isoDate) return '—';
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const date = new Date(y, m - 1, d);
  return new Intl.DateTimeFormat('es-MX', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatCurrency(amount: number, currency = 'MXN'): string {
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(amount);
}

export function isUpcomingReserva(reserva: Pick<Reserva, 'fecha' | 'hora' | 'estado'>): boolean {
  if (
    reserva.estado === 'cancelada' ||
    reserva.estado === 'completada' ||
    reserva.estado === 'finalizada_auto'
  ) {
    return false;
  }
  return true;
}

export interface OccupiedSlot {
  fecha: string;
  hora: string;
  duracion_min: number;
  especialista_id: string;
  codigo_cita?: string;
}

/**
 * Checks whether a candidate appointment interval [hora, hora + duracionMin) overlaps
 * any existing occupied slot for the same specialist on the same date.
 */
export function hasSlotConflict(params: {
  fecha: string;
  hora: string;
  duracionMin: number;
  especialistaId: string;
  ocupados: OccupiedSlot[];
  excludeCodigoCita?: string;
}): boolean {
  const { fecha, hora, duracionMin, especialistaId, ocupados, excludeCodigoCita } = params;
  const start = parseTimeToMinutes(hora);
  const end = start + Math.max(15, duracionMin || 45);

  return ocupados.some((o) => {
    if (o.fecha !== fecha || o.especialista_id !== especialistaId) return false;
    if (excludeCodigoCita && o.codigo_cita === excludeCodigoCita) return false;
    const busyStart = parseTimeToMinutes(o.hora);
    const busyEnd = busyStart + Math.max(15, o.duracion_min || 45);
    return start < busyEnd && end > busyStart;
  });
}

/**
 * Computes available 30-min start slots for a given date, specialist, and service duration.
 * Automatically filters out already-elapsed times when booking for today.
 */
export function getAvailableTimeSlots(params: {
  fecha: string;
  especialista: Especialista;
  duracionMin: number;
  ocupados: OccupiedSlot[];
  excepciones: Excepcion[];
  excludeCodigoCita?: string;
  nowMinutes?: number;
}): string[] {
  const {
    fecha,
    especialista,
    duracionMin,
    ocupados,
    excepciones,
    excludeCodigoCita,
    nowMinutes,
  } = params;
  if (!fecha || !especialista.activo) return [];

  const [y, m, d] = fecha.split('-').map(Number);
  const dayOfWeek = new Date(y, m - 1, d).getDay();

  // Check exceptions for this date (studio-wide or specialist-specific)
  const dateExceptions = excepciones.filter(
    (ex) => ex.fecha === fecha && (!ex.especialista_id || ex.especialista_id === especialista.id)
  );

  if (dateExceptions.some((ex) => ex.tipo === 'bloqueo_dia')) {
    return [];
  }

  let startMin = parseTimeToMinutes(especialista.horario_inicio);
  let endMin = parseTimeToMinutes(especialista.horario_fin);

  const specialHours = dateExceptions.find((ex) => ex.tipo === 'horario_especial');
  if (specialHours?.hora_inicio && specialHours?.hora_fin) {
    startMin = parseTimeToMinutes(specialHours.hora_inicio);
    endMin = parseTimeToMinutes(specialHours.hora_fin);
  } else if (!especialista.dias_laborales.includes(dayOfWeek)) {
    return [];
  }

  // Prevent booking times that have already passed today (with 15-min lead buffer)
  let minAllowedStart = -1;
  if (fecha === getTodayISO()) {
    if (typeof nowMinutes === 'number') {
      minAllowedStart = nowMinutes + 15;
    } else {
      const now = new Date();
      minAllowedStart = now.getHours() * 60 + now.getMinutes() + 15;
    }
  }

  const busyIntervals = ocupados
    .filter(
      (o) =>
        o.fecha === fecha &&
        o.especialista_id === especialista.id &&
        (!excludeCodigoCita || o.codigo_cita !== excludeCodigoCita)
    )
    .map((o) => {
      const s = parseTimeToMinutes(o.hora);
      return { start: s, end: s + (o.duracion_min || 45) };
    });

  const slots: string[] = [];
  for (let t = startMin; t + duracionMin <= endMin; t += 30) {
    if (minAllowedStart >= 0 && t < minAllowedStart) continue;
    const slotEnd = t + duracionMin;
    const overlaps = busyIntervals.some((b) => t < b.end && slotEnd > b.start);
    if (!overlaps) {
      slots.push(minutesToTime(t));
    }
  }
  return slots;
}

function toICSDateTime(fecha: string, hora: string, addMinutes = 0): string {
  const [y, m, d] = fecha.split('-').map(Number);
  const [hh, mm] = hora.split(':').map(Number);
  const dt = new Date(y, m - 1, d, hh, mm + addMinutes, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}${pad(dt.getMonth() + 1)}${pad(dt.getDate())}T${pad(dt.getHours())}${pad(dt.getMinutes())}00`;
}

export function buildGoogleCalendarUrl(
  reserva: Reserva,
  nombreNegocio: string,
  direccion: string
): string {
  const start = toICSDateTime(reserva.fecha, reserva.hora, 0);
  const end = toICSDateTime(reserva.fecha, reserva.hora, reserva.duracion_min || 45);
  const title = `${reserva.servicio_nombre} — ${nombreNegocio}`;
  const details = `Folio de reserva: ${reserva.codigo_cita}\nCódigo de cliente: ${reserva.codigo_acceso}\nEspecialista: ${reserva.especialista_nombre}`;
  const query = new URLSearchParams({
    action: 'TEMPLATE',
    text: title,
    dates: `${start}/${end}`,
    details,
    location: direccion,
  });
  return `https://calendar.google.com/calendar/render?${query.toString()}`;
}

export function generateICSContent(
  reserva: Reserva,
  nombreNegocio: string,
  direccion: string
): string {
  const dtStart = toICSDateTime(reserva.fecha, reserva.hora, 0);
  const dtEnd = toICSDateTime(reserva.fecha, reserva.hora, reserva.duracion_min || 45);
  const nowStamp = toICSDateTime(getTodayISO(), '12:00', 0);
  const escapeICS = (text: string) =>
    text.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');

  const safeSlug =
    nombreNegocio
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '')
      .slice(0, 32) || 'canvasstudio';

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:-//${escapeICS(nombreNegocio)}//Canvas Studio Citas//ES`,
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${reserva.codigo_cita}@${safeSlug}.citas`,
    `DTSTAMP:${nowStamp}`,
    `DTSTART:${dtStart}`,
    `DTEND:${dtEnd}`,
    `SUMMARY:${escapeICS(`${reserva.servicio_nombre} — ${nombreNegocio}`)}`,
    `DESCRIPTION:${escapeICS(`Folio: ${reserva.codigo_cita}\nCódigo de cliente: ${reserva.codigo_acceso}\nEspecialista: ${reserva.especialista_nombre}`)}`,
    `LOCATION:${escapeICS(direccion)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}

export function downloadICSFile(
  reserva: Reserva,
  nombreNegocio: string,
  direccion: string
): void {
  const content = generateICSContent(reserva, nombreNegocio, direccion);
  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `cita-${reserva.codigo_cita}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

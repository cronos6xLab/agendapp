import { EstadoReserva } from '../types';

const STATUS_MAP: Record<EstadoReserva, { label: string; colorClass: string }> = {
  confirmada: { label: 'Confirmada', colorClass: 'text-emerald-700' },
  pendiente: { label: 'Pendiente', colorClass: 'text-amber-700' },
  reagendada: { label: 'Reagendada', colorClass: 'text-amber-700' },
  completada: { label: 'Completada', colorClass: 'text-emerald-700' },
  finalizada_auto: { label: 'Finalizada automáticamente', colorClass: 'text-zinc-600' },
  cancelada: { label: 'Cancelada', colorClass: 'text-rose-700' },
};

export function StatusText({ estado }: { estado: EstadoReserva }) {
  const item = STATUS_MAP[estado] || { label: estado, colorClass: 'text-zinc-600' };
  return (
    <span className={`text-xs font-semibold tracking-tight ${item.colorClass}`}>
      {item.label}
    </span>
  );
}

export function ClientActiveText({ activo }: { activo: boolean }) {
  return (
    <span
      className={`text-xs font-semibold ${activo ? 'text-emerald-700' : 'text-rose-700'}`}
    >
      {activo ? 'Activo' : 'Inactivo'}
    </span>
  );
}

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cancelarReserva,
  crearReserva,
  editarNotasCliente,
  getClientes,
  guardarConfigSistema,
  loginPorCodigo,
  reagendarReserva,
  regenerarCodigoCliente,
  resetDemoDatabase,
  resetRateLimiterForTests,
} from './api';
import { addDaysISO, getTodayISO } from '../utils/calendar';

test('loginPorCodigo normalizes input, masks contact by default, and returns only client records', async () => {
  resetDemoDatabase();
  resetRateLimiterForTests();

  const res = await loginPorCodigo('vb k7m9p2');
  assert.equal(res.ok, true);
  assert.equal(res.cliente?.codigo_acceso, 'VB-K7M9-P2');
  assert.equal(res.cliente?.nombre, 'Sofía Ramírez');
  assert.equal(res.cliente?.telefono, '••• ••• 4821');
  assert.equal(res.cliente?.correo, 's••••@correo.mx');
  assert.ok((res.proximasCitas?.length || 0) >= 2);
  assert.ok((res.historial?.length || 0) >= 2);

  // Every returned appointment belongs strictly to VB-K7M9-P2
  for (const r of res.proximasCitas || []) {
    assert.equal(r.codigo_acceso, 'VB-K7M9-P2');
  }
});

test('loginPorCodigo enforces anti-brute-force rate limit after repeated failed attempts', async () => {
  resetDemoDatabase();
  resetRateLimiterForTests();

  for (let i = 0; i < 6; i++) {
    const attempt = await loginPorCodigo('VB-ZZZZ-ZZ');
    assert.equal(attempt.ok, false);
    assert.equal(attempt.rateLimited, undefined);
  }

  const blocked = await loginPorCodigo('VB-K7M9-P2');
  assert.equal(blocked.ok, false);
  assert.equal(blocked.rateLimited, true);
  resetRateLimiterForTests();
});

test('crearReserva allows booking without email and auto-generates unique client code', async () => {
  resetDemoDatabase();
  resetRateLimiterForTests();

  const fecha = addDaysISO(getTodayISO(), 3);
  const res = await crearReserva({
    nombre: 'Elena Vargas',
    telefono: '',
    correo: '',
    servicio_id: 'srv-1',
    especialista_id: 'esp-1',
    fecha,
    hora: '13:00',
    origen: 'publico',
  });

  assert.equal(res.ok, true);
  assert.equal(res.cliente_nuevo, true);
  assert.ok(res.codigo_acceso?.startsWith('VB-'));
  assert.ok(res.codigo_cita?.startsWith('C-'));

  // Newly generated code can log in immediately
  const login = await loginPorCodigo(res.codigo_acceso!);
  assert.equal(login.ok, true);
  assert.equal(login.cliente?.nombre, 'Elena Vargas');
  assert.equal(login.proximasCitas?.length, 1);
});

test('crearReserva reuses existing codigo_acceso and increments total_citas without duplicating client', async () => {
  resetDemoDatabase();
  resetRateLimiterForTests();

  const fecha = addDaysISO(getTodayISO(), 4);
  const res = await crearReserva({
    codigo_acceso: 'vb r4t8 w6',
    nombre: 'Mateo Delgado',
    servicio_id: 'srv-5',
    especialista_id: 'esp-3',
    fecha,
    hora: '12:00',
    origen: 'publico',
  });

  assert.equal(res.ok, true);
  assert.equal(res.cliente_nuevo, false);
  assert.equal(res.codigo_acceso, 'VB-R4T8-W6');
  assert.equal(res.cliente?.total_citas, 4); // seed had 3
});

test('reagendarReserva and cancelarReserva enforce codigo_acceso ownership check', async () => {
  resetDemoDatabase();
  resetRateLimiterForTests();

  // Attempt to cancel Sofía's appointment C-4829 using Mateo's code VB-R4T8-W6 -> rejected
  const unauthorized = await cancelarReserva({
    codigo_cita: 'C-4829',
    codigo_acceso: 'VB-R4T8-W6',
  });
  assert.equal(unauthorized.ok, false);

  // Attempt with Sofía's own code -> succeeds
  const rescheduled = await reagendarReserva({
    codigo_cita: 'C-4829',
    codigo_acceso: 'vb k7m9p2',
    nueva_fecha: addDaysISO(getTodayISO(), 6),
    nueva_hora: '15:00',
  });
  assert.equal(rescheduled.ok, true);
  assert.equal(rescheduled.reserva?.estado, 'reagendada');
});

test('admin endpoints require valid admin_pin and regenerarCodigoCliente invalidates old code', async () => {
  resetDemoDatabase();
  resetRateLimiterForTests();

  const denied = await getClientes('0000');
  assert.equal(denied.ok, false);

  const allowed = await getClientes('2026');
  assert.equal(allowed.ok, true);
  assert.equal(allowed.clientes?.length, 3);

  const editRes = await editarNotasCliente({
    admin_pin: '2026',
    codigo_acceso: 'VB-N3H5-J9',
    notas_internas: 'Nota actualizada en prueba',
  });
  assert.equal(editRes.ok, true);
  assert.equal(editRes.cliente?.notas_internas, 'Nota actualizada en prueba');

  const regen = await regenerarCodigoCliente({
    admin_pin: '2026',
    codigo_acceso_actual: 'VB-N3H5-J9',
  });
  assert.equal(regen.ok, true);
  assert.ok(regen.codigo_nuevo && regen.codigo_nuevo !== 'VB-N3H5-J9');

  // Old code must now fail login
  const oldLogin = await loginPorCodigo('VB-N3H5-J9');
  assert.equal(oldLogin.ok, false);

  // New code logs in and preserves all appointments and history
  const newLogin = await loginPorCodigo(regen.codigo_nuevo!);
  assert.equal(newLogin.ok, true);
  assert.equal(newLogin.cliente?.nombre, 'Camila Mendoza');
  assert.ok((newLogin.proximasCitas?.length || 0) >= 1);
  assert.ok((newLogin.historial?.length || 0) >= 1);
});

test('guardarConfigSistema toggles correo_obligatorio and enforces validation on public booking', async () => {
  resetDemoDatabase();
  resetRateLimiterForTests();

  await guardarConfigSistema({
    admin_pin: '2026',
    config: { correo_obligatorio: true, longitud_codigo: 8, prefijo_codigo: 'CS-' },
  });

  const rejected = await crearReserva({
    nombre: 'Sin Correo',
    correo: '',
    servicio_id: 'srv-1',
    especialista_id: 'esp-1',
    fecha: addDaysISO(getTodayISO(), 3),
    hora: '14:00',
    origen: 'publico',
  });
  assert.equal(rejected.ok, false);

  const accepted = await crearReserva({
    nombre: 'Con Correo',
    correo: 'con@correo.mx',
    servicio_id: 'srv-1',
    especialista_id: 'esp-1',
    fecha: addDaysISO(getTodayISO(), 3),
    hora: '14:00',
    origen: 'publico',
  });
  assert.equal(accepted.ok, true);
  assert.match(accepted.codigo_acceso!, /^CS-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
});

test('crearReserva rejects partially overlapping appointments (not just identical start times)', async () => {
  resetDemoDatabase();
  resetRateLimiterForTests();

  const fecha = addDaysISO(getTodayISO(), 8);
  // Book a 60-min service (srv-2) at 11:00 -> occupies 11:00-12:00
  const first = await crearReserva({
    nombre: 'Cliente Uno',
    servicio_id: 'srv-2',
    especialista_id: 'esp-2',
    fecha,
    hora: '11:00',
    origen: 'publico',
  });
  assert.equal(first.ok, true);

  // Attempting to book 11:30 for same specialist must fail due to [11:00, 12:00) overlap
  const overlap = await crearReserva({
    nombre: 'Cliente Dos',
    servicio_id: 'srv-1',
    especialista_id: 'esp-2',
    fecha,
    hora: '11:30',
    origen: 'publico',
  });
  assert.equal(overlap.ok, false);

  // Booking at 12:00 (adjacent, no overlap) must succeed
  const adjacent = await crearReserva({
    nombre: 'Cliente Tres',
    servicio_id: 'srv-1',
    especialista_id: 'esp-2',
    fecha,
    hora: '12:00',
    origen: 'publico',
  });
  assert.equal(adjacent.ok, true);
});


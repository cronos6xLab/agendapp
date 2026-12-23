import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, signInWithGoogle, signOutUser } from './firebase';
import {
  ClientePublico,
  ConfigSistema,
  CrearReservaPayload,
  CreateTenantPayload,
  DatabaseState,
  Especialista,
  EstadoReserva,
  Excepcion,
  HistorialItem,
  PublicCatalogResponse,
  Reserva,
  Servicio,
  StripeStatusResponse,
  TenantWorkspaceData,
} from './types';
import {
  actualizarEstadoReserva,
  cancelarReserva,
  clearClientCodeSession,
  crearReserva,
  editarNotasCliente,
  eliminarExcepcion,
  getAdminWorkspace,
  getCatalogoPublico,
  getSavedClientCode,
  guardarConfigSistema,
  guardarEspecialista,
  guardarExcepcion,
  guardarServicio,
  loginPorCodigo,
  reagendarReserva,
  regenerarCodigoCliente,
  resetDemoDatabase,
  saveClientCodeSession,
  verificarPinAdmin,
} from './services/api';
import {
  addTenantExcepcion,
  cancelarReservaTenant,
  crearReservaTenant,
  createTenantWorkspace,
  deleteTenantExcepcion,
  editTenantClientNotes,
  ensureUserProfile,
  getOwnerTenants,
  loadPublicTenantCatalog,
  loadTenantWorkspaceForOwner,
  loginPorCodigoTenant,
  reagendarReservaTenant,
  regenerateTenantClientCode,
  saveTenantEspecialista,
  saveTenantServicio,
  syncVerifiedStripeSubscription,
  updateTenantConfig,
  updateTenantReservaStatus,
} from './services/firestoreSaas';
import {
  createStripeCheckoutSession,
  fetchStripeStatus,
  openStripeBillingPortal,
  verifyStripeCheckoutSession,
} from './services/stripeClient';
import { PlanId } from './utils/plans';
import { PublicHeader, PublicTab } from './components/public/PublicHeader';
import { BookingWizardView } from './components/public/BookingWizardView';
import { MisReservasView } from './components/public/MisReservasView';
import { ServicesCatalogView } from './components/public/ServicesCatalogView';
import { AdminSection, CanvasStudioShell } from './components/admin/CanvasStudioShell';
import { SaasPlansSection } from './components/saas/SaasPlansSection';
import { SaasOwnerAuthView } from './components/saas/SaasOwnerAuthView';

function getTenantSessionKey(slug: string | null): string {
  return slug ? `saas_client_code_${slug}` : 'velvet_client_code';
}

function readSavedCode(slug: string | null): string | null {
  if (!slug) return getSavedClientCode();
  try {
    return localStorage.getItem(getTenantSessionKey(slug));
  } catch {
    return null;
  }
}

function writeSavedCode(slug: string | null, code: string): void {
  if (!slug) {
    saveClientCodeSession(code);
    return;
  }
  try {
    localStorage.setItem(getTenantSessionKey(slug), code);
  } catch {
    // ignore storage errors
  }
}

function removeSavedCode(slug: string | null): void {
  if (!slug) {
    clearClientCodeSession();
    return;
  }
  try {
    localStorage.removeItem(getTenantSessionKey(slug));
  } catch {
    // ignore
  }
}

export default function App() {
  const [surface, setSurface] = useState<'public' | 'saas-auth' | 'admin'>('public');
  const [publicTab, setPublicTab] = useState<PublicTab>('agendar');
  const [adminInitialSection, setAdminInitialSection] = useState<AdminSection>('agenda');
  const [preselectedServiceId, setPreselectedServiceId] = useState<string | undefined>(undefined);

  // Active public tenant slug (?negocio=<slug>) — null means Velvet Demo Studio
  const [publicTenantSlug, setPublicTenantSlug] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const s = params.get('negocio');
    return s && s.trim() ? s.trim().toLowerCase() : null;
  });
  const [tenantNotFoundSlug, setTenantNotFoundSlug] = useState<string | null>(null);

  // Public catalog state
  const [catalog, setCatalog] = useState<PublicCatalogResponse | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(true);

  // Client access-code session state
  const [cliente, setCliente] = useState<ClientePublico | null>(null);
  const [proximasCitas, setProximasCitas] = useState<Reserva[]>([]);
  const [historial, setHistorial] = useState<HistorialItem[]>([]);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loginBusy, setLoginBusy] = useState(false);

  // Demo Local Admin state
  const [adminPin, setAdminPin] = useState<string | null>(null);
  const [adminPinError, setAdminPinError] = useState<string | null>(null);
  const [adminWorkspace, setAdminWorkspace] = useState<DatabaseState | null>(null);

  // Firebase SaaS Owner state
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [ownerTenants, setOwnerTenants] = useState<
    Array<{ tenantId: string; slug: string; nombre_negocio: string; plan: PlanId }>
  >([]);
  const [loadingTenants, setLoadingTenants] = useState(false);
  const [activeSaasTenant, setActiveSaasTenant] = useState<TenantWorkspaceData | null>(null);

  // Stripe status & notices
  const [stripeStatus, setStripeStatus] = useState<StripeStatusResponse>({
    ok: true,
    configured: false,
    mode: 'unconfigured',
  });
  const [billingNotice, setBillingNotice] = useState<{
    type: 'success' | 'info' | 'error';
    message: string;
  } | null>(null);
  const pendingStripeSessionRef = useRef<string | null>(
    new URLSearchParams(window.location.search).get('stripe_session_id')
  );
  const pendingStripeCanceledRef = useRef<boolean>(
    new URLSearchParams(window.location.search).get('stripe_canceled') === '1'
  );

  // Fetch Stripe server status once
  useEffect(() => {
    fetchStripeStatus().then(setStripeStatus);
  }, []);

  // Load Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (!user) {
        setOwnerTenants([]);
        setActiveSaasTenant(null);
        return;
      }
      setLoadingTenants(true);
      try {
        await ensureUserProfile(user);
        const list = await getOwnerTenants(user.uid);
        setOwnerTenants(list);
      } catch (err) {
        console.error('Error loading owner tenants:', err);
      } finally {
        setLoadingTenants(false);
      }
    });
    return () => unsub();
  }, []);

  const refreshSaasTenant = useCallback(async (tenantId: string) => {
    const ws = await loadTenantWorkspaceForOwner(tenantId);
    if (ws) {
      setActiveSaasTenant(ws);
    }
    return ws;
  }, []);

  // Handle return from Stripe Checkout (?stripe_session_id=... or ?stripe_canceled=1)
  useEffect(() => {
    if (!authReady) return;

    const sessionId = pendingStripeSessionRef.current;
    const wasCanceled = pendingStripeCanceledRef.current;

    if (wasCanceled) {
      pendingStripeCanceledRef.current = false;
      const url = new URL(window.location.href);
      url.searchParams.delete('stripe_canceled');
      window.history.replaceState({}, '', url.pathname + url.search + url.hash);
      setBillingNotice({
        type: 'info',
        message: 'El proceso de pago en Stripe fue cancelado. Tu plan actual no sufrió cambios.',
      });
      if (firebaseUser && ownerTenants.length > 0) {
        refreshSaasTenant(ownerTenants[0].tenantId).then(() => {
          setAdminInitialSection('facturacion');
          setSurface('admin');
        });
      }
      return;
    }

    if (!sessionId || !firebaseUser) return;
    pendingStripeSessionRef.current = null;

    (async () => {
      setBillingNotice({ type: 'info', message: 'Verificando tu suscripción con Stripe…' });
      setAdminInitialSection('facturacion');
      setSurface('admin');

      const res = await verifyStripeCheckoutSession(sessionId);
      const url = new URL(window.location.href);
      url.searchParams.delete('stripe_session_id');
      window.history.replaceState({}, '', url.pathname + url.search + url.hash);

      if (
        res.ok &&
        res.verified &&
        res.tenantId &&
        res.planId &&
        res.stripeCustomerId &&
        res.stripeSubscriptionId &&
        res.currentPeriodEnd
      ) {
        await syncVerifiedStripeSubscription({
          tenantId: res.tenantId,
          planId: res.planId,
          stripeCustomerId: res.stripeCustomerId,
          stripeSubscriptionId: res.stripeSubscriptionId,
          sessionId,
          currentPeriodEnd: res.currentPeriodEnd,
        });
        await refreshSaasTenant(res.tenantId);
        setBillingNotice({
          type: 'success',
          message:
            res.planId === 'pro_annual'
              ? '¡Plan Anual ($999 MXN · 2 meses gratis) activado! Todos los límites de tu estudio quedaron desbloqueados.'
              : '¡Plan Mensual ($99 MXN/mes) activado! Todos los límites de tu estudio quedaron desbloqueados.',
        });
      } else {
        setBillingNotice({
          type: 'error',
          message: res.error || 'No se pudo confirmar la sesión de pago en Stripe.',
        });
      }
    })();
  }, [authReady, firebaseUser, ownerTenants, refreshSaasTenant]);

  const refreshCatalog = useCallback(
    async (slugOverride?: string | null) => {
      const targetSlug = slugOverride !== undefined ? slugOverride : publicTenantSlug;
      setTenantNotFoundSlug(null);
      if (targetSlug) {
        const tenantCatalog = await loadPublicTenantCatalog(targetSlug);
        if (!tenantCatalog) {
          setTenantNotFoundSlug(targetSlug);
          const fallback = await getCatalogoPublico();
          setCatalog(fallback);
        } else {
          setCatalog(tenantCatalog);
        }
        setCatalogLoading(false);
        return;
      }
      const data = await getCatalogoPublico();
      setCatalog(data);
      setCatalogLoading(false);
    },
    [publicTenantSlug]
  );

  const performClientLogin = useCallback(
    async (
      codigoRaw: string,
      options?: { silent?: boolean; openTab?: boolean; slugOverride?: string | null; prefix?: string }
    ) => {
      const targetSlug = options?.slugOverride !== undefined ? options.slugOverride : publicTenantSlug;
      if (!options?.silent) {
        setLoginBusy(true);
        setLoginError(null);
      }

      const res = targetSlug
        ? await loginPorCodigoTenant(
            targetSlug,
            codigoRaw,
            options?.prefix || catalog?.config.prefijo_codigo || 'VB-'
          )
        : await loginPorCodigo(codigoRaw);

      if (!options?.silent) {
        setLoginBusy(false);
      }

      if (res.ok && res.cliente) {
        setCliente(res.cliente);
        setProximasCitas(res.proximasCitas || []);
        setHistorial(res.historial || []);
        setLoginError(null);
        writeSavedCode(targetSlug, res.cliente.codigo_acceso);
        if (options?.openTab) {
          setSurface('public');
          setPublicTab('mis-reservas');
        }
        return { ok: true as const };
      }

      if (options?.silent) {
        removeSavedCode(targetSlug);
        setCliente(null);
        setProximasCitas([]);
        setHistorial([]);
      } else {
        setLoginError(
          res.error ||
            'No encontramos reservas asociadas a ese código. Verifica que esté bien escrito o contáctanos por WhatsApp.'
        );
      }
      return { ok: false as const, error: res.error };
    },
    [publicTenantSlug, catalog?.config.prefijo_codigo]
  );

  // Initial load: catalog + Magic Link (?acceso=CODIGO) + persisted localStorage session
  useEffect(() => {
    let active = true;

    async function bootstrap() {
      await refreshCatalog();
      if (!active) return;

      const params = new URLSearchParams(window.location.search);
      const magicCode = params.get('acceso');

      if (magicCode && magicCode.trim()) {
        setSurface('public');
        setPublicTab('mis-reservas');
        await performClientLogin(magicCode.trim(), { openTab: true });
        // Clean only ?acceso, preserving ?negocio if present
        const url = new URL(window.location.href);
        url.searchParams.delete('acceso');
        window.history.replaceState({}, '', url.pathname + url.search + url.hash);
        return;
      }

      const savedCode = readSavedCode(publicTenantSlug);
      if (savedCode) {
        await performClientLogin(savedCode, { silent: true });
      }
    }

    bootstrap();
    return () => {
      active = false;
    };
  }, [refreshCatalog, performClientLogin, publicTenantSlug]);

  const handleClientLogout = () => {
    removeSavedCode(publicTenantSlug);
    setCliente(null);
    setProximasCitas([]);
    setHistorial([]);
    setLoginError(null);
  };

  const handleReagendar = async (
    codigoCita: string,
    nuevaFecha: string,
    nuevaHora: string
  ): Promise<string | null> => {
    if (!cliente) return 'Inicia sesión con tu código para reagendar.';
    if (publicTenantSlug) {
      const actual = proximasCitas.find((c) => c.codigo_cita === codigoCita);
      if (!actual) return 'Cita no encontrada.';
      const res = await reagendarReservaTenant(
        publicTenantSlug,
        {
          codigo_cita: codigoCita,
          codigo_acceso: cliente.codigo_acceso,
          nueva_fecha: nuevaFecha,
          nueva_hora: nuevaHora,
        },
        actual
      );
      if (!res.ok) return res.error || 'No se pudo reagendar la cita.';
    } else {
      const res = await reagendarReserva({
        codigo_cita: codigoCita,
        codigo_acceso: cliente.codigo_acceso,
        nueva_fecha: nuevaFecha,
        nueva_hora: nuevaHora,
      });
      if (!res.ok) return res.error || 'No se pudo reagendar la cita.';
    }
    await refreshCatalog();
    await performClientLogin(cliente.codigo_acceso, { silent: true });
    return null;
  };

  const handleCancelar = async (codigoCita: string, motivo: string): Promise<string | null> => {
    if (!cliente) return 'Inicia sesión con tu código para cancelar.';
    if (publicTenantSlug) {
      const actual = proximasCitas.find((c) => c.codigo_cita === codigoCita);
      if (!actual) return 'Cita no encontrada.';
      const res = await cancelarReservaTenant(
        publicTenantSlug,
        {
          codigo_cita: codigoCita,
          codigo_acceso: cliente.codigo_acceso,
          motivo,
        },
        actual
      );
      if (!res.ok) return res.error || 'No se pudo cancelar la cita.';
    } else {
      const res = await cancelarReserva({
        codigo_cita: codigoCita,
        codigo_acceso: cliente.codigo_acceso,
        motivo,
      });
      if (!res.ok) return res.error || 'No se pudo cancelar la cita.';
    }
    await refreshCatalog();
    await performClientLogin(cliente.codigo_acceso, { silent: true });
    return null;
  };

  const handleCreatePublicReservation = async (payload: CrearReservaPayload) => {
    const res =
      publicTenantSlug && catalog
        ? await crearReservaTenant(publicTenantSlug, payload, catalog)
        : await crearReserva(payload);
    if (res.ok && res.codigo_acceso) {
      await refreshCatalog();
      await performClientLogin(res.codigo_acceso, { silent: true });
    }
    return res;
  };

  // ============================================================================
  // OWNER SAAS & DEMO ADMIN NAVIGATION
  // ============================================================================
  const refreshAdminWorkspace = useCallback(async (pin: string) => {
    const res = await getAdminWorkspace(pin);
    if (res.ok && res.data) {
      setAdminWorkspace(res.data);
    }
  }, []);

  const handleOpenOwnerConsole = async (targetSection: AdminSection = 'agenda') => {
    setAdminInitialSection(targetSection);
    if (firebaseUser && ownerTenants.length > 0) {
      await refreshSaasTenant(ownerTenants[0].tenantId);
      setSurface('admin');
      return;
    }
    setSurface('saas-auth');
  };

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    try {
      const user = await signInWithGoogle();
      await ensureUserProfile(user);
      const list = await getOwnerTenants(user.uid);
      setOwnerTenants(list);
      if (list.length > 0) {
        await refreshSaasTenant(list[0].tenantId);
        setSurface('admin');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo iniciar sesión con Google.';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError('No se pudo completar el inicio de sesión con Google. Intenta nuevamente.');
      }
    }
  };

  const handleCreateTenant = async (payload: CreateTenantPayload) => {
    if (!firebaseUser) return { ok: false, error: 'Debes iniciar sesión con Google primero.' };
    const res = await createTenantWorkspace(firebaseUser, payload);
    if (res.ok && res.tenantId) {
      const list = await getOwnerTenants(firebaseUser.uid);
      setOwnerTenants(list);
      await refreshSaasTenant(res.tenantId);
      setAdminInitialSection('agenda');
      setSurface('admin');
      setBillingNotice({
        type: 'success',
        message: '¡Estudio creado! Tu prueba gratuita de 7 días está activa.',
      });
    }
    return res;
  };

  const handleStartStripeCheckout = async (planId: 'pro_monthly' | 'pro_annual') => {
    if (!activeSaasTenant) {
      setSurface('saas-auth');
      return;
    }
    setBillingNotice(null);
    const res = await createStripeCheckoutSession({
      planId,
      tenantId: activeSaasTenant.tenantId,
      businessName: activeSaasTenant.config.nombre_negocio,
    });
    if (res.ok && res.url) {
      window.location.assign(res.url);
      return;
    }
    setBillingNotice({
      type: 'error',
      message:
        res.error ||
        'Stripe aún no está configurado en el servidor. Agrega STRIPE_SECRET_KEY en los Secrets del proyecto.',
    });
  };

  const handleOpenStripePortal = async () => {
    if (!activeSaasTenant?.billing?.stripeCustomerId) return;
    setBillingNotice(null);
    const res = await openStripeBillingPortal({
      stripeCustomerId: activeSaasTenant.billing.stripeCustomerId,
      tenantId: activeSaasTenant.tenantId,
    });
    if (res.ok && res.url) {
      window.location.assign(res.url);
      return;
    }
    setBillingNotice({
      type: 'error',
      message: res.error || 'No se pudo abrir el portal de facturación de Stripe.',
    });
  };

  const handleAdminUnlock = async (pin: string) => {
    setAdminPinError(null);
    const verify = await verificarPinAdmin(pin);
    if (!verify.ok) {
      setAdminPinError(verify.error || 'PIN de administrador incorrecto.');
      return;
    }
    setAdminPin(pin);
    await refreshAdminWorkspace(pin);
  };

  const handleBackToPortal = async () => {
    // If owner is viewing their SaaS studio, take them straight to their own studio's public portal!
    if (activeSaasTenant) {
      const slug = activeSaasTenant.slug;
      setPublicTenantSlug(slug);
      const url = new URL(window.location.href);
      url.searchParams.set('negocio', slug);
      window.history.replaceState({}, '', url.pathname + url.search);
      setSurface('public');
      setPublicTab('agendar');
      await refreshCatalog(slug);
      return;
    }

    setSurface('public');
    await refreshCatalog();
    const saved = readSavedCode(publicTenantSlug);
    if (saved) {
      await performClientLogin(saved, { silent: true });
    } else {
      setCliente(null);
      setProximasCitas([]);
      setHistorial([]);
    }
  };

  if (catalogLoading || !catalog) {
    return (
      <div className="min-h-screen bg-[#FAFAF9] flex items-center justify-center">
        <p className="text-sm text-zinc-500">Cargando plataforma…</p>
      </div>
    );
  }

  // Surface 1: SaaS Owner Authentication & Onboarding
  if (surface === 'saas-auth') {
    return (
      <SaasOwnerAuthView
        user={firebaseUser}
        authReady={authReady}
        ownerTenants={ownerTenants}
        loadingTenants={loadingTenants}
        authError={authError}
        onGoogleSignIn={handleGoogleSignIn}
        onSignOut={async () => {
          await signOutUser();
          setActiveSaasTenant(null);
        }}
        onCreateTenant={handleCreateTenant}
        onOpenTenant={async (tenantId) => {
          await refreshSaasTenant(tenantId);
          setSurface('admin');
        }}
        onOpenDemoAdmin={() => {
          setActiveSaasTenant(null);
          setSurface('admin');
        }}
        onBackToPortal={() => setSurface('public')}
      />
    );
  }

  // Surface 2: Canvas Studio Admin (Firebase SaaS Tenant OR Demo Local PIN)
  if (surface === 'admin') {
    const isSaas = Boolean(activeSaasTenant);

    return (
      <CanvasStudioShell
        workspace={adminWorkspace}
        saasTenant={activeSaasTenant}
        ownerEmail={firebaseUser?.email}
        adminPin={adminPin}
        isDemoMode={catalog.config.modo_backend === 'demo'}
        pinError={adminPinError}
        initialSection={adminInitialSection}
        stripeStatus={stripeStatus}
        billingNotice={billingNotice}
        onUnlock={handleAdminUnlock}
        onLockAndExit={async () => {
          if (isSaas) {
            await signOutUser();
            setActiveSaasTenant(null);
            setSurface('public');
            return;
          }
          setAdminPin(null);
          setAdminWorkspace(null);
          setAdminPinError(null);
          handleBackToPortal();
        }}
        onBackToPortal={handleBackToPortal}
        onOpenSaasSignUp={() => setSurface('saas-auth')}
        onStartStripeCheckout={handleStartStripeCheckout}
        onOpenStripePortal={handleOpenStripePortal}
        onCreateManualBooking={async (payload) => {
          if (activeSaasTenant) {
            const tenantCatalog = await loadPublicTenantCatalog(activeSaasTenant.tenantId);
            if (!tenantCatalog) return { ok: false, error: 'No se encontró el estudio.' };
            const res = await crearReservaTenant(
              activeSaasTenant.tenantId,
              { ...payload, origen: 'admin' },
              tenantCatalog
            );
            if (res.ok) {
              await refreshSaasTenant(activeSaasTenant.tenantId);
            }
            return res;
          }
          const res = await crearReserva(payload);
          if (res.ok && adminPin) {
            await refreshAdminWorkspace(adminPin);
            await refreshCatalog();
          }
          return res;
        }}
        onUpdateStatus={async (codigoCita: string, estado: EstadoReserva) => {
          if (activeSaasTenant) {
            const target = activeSaasTenant.reservas.find((r) => r.codigo_cita === codigoCita);
            if (!target) return;
            await updateTenantReservaStatus(activeSaasTenant.tenantId, target, estado);
            await refreshSaasTenant(activeSaasTenant.tenantId);
            return;
          }
          if (!adminPin) return;
          await actualizarEstadoReserva({
            admin_pin: adminPin,
            codigo_cita: codigoCita,
            nuevo_estado: estado,
          });
          await refreshAdminWorkspace(adminPin);
          await refreshCatalog();
        }}
        onSaveClientNotes={async (codigoAcceso, notas, activo) => {
          if (activeSaasTenant) {
            await editTenantClientNotes(activeSaasTenant.tenantId, codigoAcceso, notas, activo);
            await refreshSaasTenant(activeSaasTenant.tenantId);
            return;
          }
          if (!adminPin) return;
          await editarNotasCliente({
            admin_pin: adminPin,
            codigo_acceso: codigoAcceso,
            notas_internas: notas,
            activo,
          });
          await refreshAdminWorkspace(adminPin);
        }}
        onRegenerateClientCode={async (codigoActual) => {
          if (activeSaasTenant) {
            const res = await regenerateTenantClientCode(
              activeSaasTenant.tenantId,
              codigoActual,
              activeSaasTenant
            );
            if (res.ok) {
              await refreshSaasTenant(activeSaasTenant.tenantId);
            }
            return res;
          }
          if (!adminPin) return { ok: false, error: 'Sesión administrativa no activa.' };
          const res = await regenerarCodigoCliente({
            admin_pin: adminPin,
            codigo_acceso_actual: codigoActual,
          });
          if (res.ok) {
            await refreshAdminWorkspace(adminPin);
            await refreshCatalog();
          }
          return res;
        }}
        onSaveEspecialista={async (esp: Especialista) => {
          if (activeSaasTenant) {
            const res = await saveTenantEspecialista(
              activeSaasTenant.tenantId,
              esp,
              activeSaasTenant
            );
            if (res.ok) {
              await refreshSaasTenant(activeSaasTenant.tenantId);
            }
            return res;
          }
          if (!adminPin) return { ok: false, error: 'Sesión administrativa no activa.' };
          await guardarEspecialista({ admin_pin: adminPin, especialista: esp });
          await refreshAdminWorkspace(adminPin);
          await refreshCatalog();
          return { ok: true };
        }}
        onSaveServicio={async (srv: Servicio) => {
          if (activeSaasTenant) {
            const res = await saveTenantServicio(activeSaasTenant.tenantId, srv, activeSaasTenant);
            if (res.ok) {
              await refreshSaasTenant(activeSaasTenant.tenantId);
            }
            return res;
          }
          if (!adminPin) return { ok: false, error: 'Sesión administrativa no activa.' };
          await guardarServicio({ admin_pin: adminPin, servicio: srv });
          await refreshAdminWorkspace(adminPin);
          await refreshCatalog();
          return { ok: true };
        }}
        onAddExcepcion={async (exc: Excepcion) => {
          if (activeSaasTenant) {
            await addTenantExcepcion(activeSaasTenant.tenantId, exc);
            await refreshSaasTenant(activeSaasTenant.tenantId);
            return;
          }
          if (!adminPin) return;
          await guardarExcepcion({ admin_pin: adminPin, excepcion: exc });
          await refreshAdminWorkspace(adminPin);
          await refreshCatalog();
        }}
        onDeleteExcepcion={async (id: string) => {
          if (activeSaasTenant) {
            await deleteTenantExcepcion(activeSaasTenant.tenantId, id);
            await refreshSaasTenant(activeSaasTenant.tenantId);
            return;
          }
          if (!adminPin) return;
          await eliminarExcepcion({ admin_pin: adminPin, id });
          await refreshAdminWorkspace(adminPin);
          await refreshCatalog();
        }}
        onSaveConfig={async (updated: Partial<ConfigSistema>) => {
          if (activeSaasTenant) {
            await updateTenantConfig(activeSaasTenant.tenantId, updated, activeSaasTenant);
            await refreshSaasTenant(activeSaasTenant.tenantId);
            return;
          }
          if (!adminPin) return;
          const res = await guardarConfigSistema({ admin_pin: adminPin, config: updated });
          if (res.ok && res.config) {
            setAdminPin(res.config.admin_pin);
            await refreshAdminWorkspace(res.config.admin_pin);
            await refreshCatalog();
          }
        }}
        onResetDemoData={async () => {
          resetDemoDatabase();
          clearClientCodeSession();
          setCliente(null);
          setProximasCitas([]);
          setHistorial([]);
          setAdminPin('2026');
          await refreshAdminWorkspace('2026');
          await refreshCatalog();
        }}
      />
    );
  }

  // Surface 3: Public Portal (Demo Velvet Beauty Studio OR Real SaaS Tenant ?negocio=<slug>)
  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAF9]">
      <PublicHeader
        brandName={catalog.config.nombre_negocio.replace(/\s+Studio$/i, '')}
        activeTab={publicTab}
        onSelectTab={(tab) => {
          setPublicTab(tab);
          setLoginError(null);
        }}
        onOpenOwnerConsole={() => handleOpenOwnerConsole('agenda')}
        hasClientSession={Boolean(cliente)}
        isOwnerSignedIn={Boolean(firebaseUser)}
      />

      {tenantNotFoundSlug && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-2.5 text-center text-xs text-amber-900">
          No encontramos el negocio <span className="font-mono font-semibold">{tenantNotFoundSlug}</span>. Mostrando el estudio interactivo de demostración.
        </div>
      )}

      <main className="flex-1">
        {publicTab === 'agendar' && (
          <BookingWizardView
            key={`${publicTenantSlug || 'demo'}-${preselectedServiceId || 'default-booking'}`}
            config={catalog.config}
            servicios={catalog.servicios}
            especialistas={catalog.especialistas}
            excepciones={catalog.excepciones}
            ocupados={catalog.ocupados}
            initialServiceId={preselectedServiceId}
            loggedClient={cliente}
            onVerifyExistingCode={(code) => performClientLogin(code)}
            onCreateReservation={handleCreatePublicReservation}
            onOpenMyBookingsWithCode={async (code) => {
              await performClientLogin(code, { openTab: true });
            }}
          />
        )}

        {publicTab === 'mis-reservas' && (
          <MisReservasView
            config={catalog.config}
            especialistas={catalog.especialistas}
            excepciones={catalog.excepciones}
            ocupados={catalog.ocupados}
            demoCodes={catalog.demoCodes}
            cliente={cliente}
            proximasCitas={proximasCitas}
            historial={historial}
            loginError={loginError}
            isLoading={loginBusy}
            onLogin={async (code) => {
              await performClientLogin(code);
            }}
            onLogout={handleClientLogout}
            onReagendar={handleReagendar}
            onCancelar={handleCancelar}
            onGoToBooking={() => setPublicTab('agendar')}
          />
        )}

        {publicTab === 'servicios' && (
          <ServicesCatalogView
            servicios={catalog.servicios}
            config={catalog.config}
            onSelectServiceToBook={(serviceId) => {
              setPreselectedServiceId(serviceId);
              setPublicTab('agendar');
            }}
          />
        )}

        {publicTab === 'planes' && (
          <section className="max-w-6xl mx-auto px-4 sm:px-6 py-10 sm:py-14 space-y-10">
            <SaasPlansSection
              stripeConfigured={stripeStatus.configured}
              onStartTrial={() => handleOpenOwnerConsole('agenda')}
              onSelectPaidPlan={async () => {
                await handleOpenOwnerConsole('facturacion');
              }}
            />

            <div className="bg-white border border-zinc-200 rounded-xl p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h3 className="font-display text-lg font-semibold text-zinc-950">
                  ¿Listo para abrir el portal de citas de tu negocio?
                </h3>
                <p className="text-sm text-zinc-600 mt-1">
                  Crea tu cuenta en menos de un minuto con Google, prueba 7 días gratis y comparte tu propio enlace de reservas hoy mismo.
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleOpenOwnerConsole('agenda')}
                className="px-5 py-2.5 text-sm font-medium rounded-lg bg-[#7C2D4F] text-white hover:bg-[#64223F] whitespace-nowrap shrink-0 self-start md:self-auto cursor-pointer"
              >
                {firebaseUser ? 'Ir a mi Canvas Studio' : 'Crear cuenta gratis (7 días)'}
              </button>
            </div>
          </section>
        )}
      </main>

      <footer className="border-t border-zinc-200 bg-white mt-12">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-zinc-500">
          <p>
            {catalog.config.nombre_negocio} · {catalog.config.direccion}
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => setPublicTab('mis-reservas')}
              className="hover:text-zinc-900 cursor-pointer"
            >
              Mis reservas
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => setPublicTab('planes')}
              className="hover:text-zinc-900 cursor-pointer"
            >
              Planes SaaS
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => handleOpenOwnerConsole('agenda')}
              className="hover:text-zinc-900 cursor-pointer"
            >
              Panel Canvas Studio
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}

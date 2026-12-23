import 'dotenv/config';
import express from 'express';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import Stripe from 'stripe';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Load Firebase web config (for verifying Firebase ID tokens via Google Identity Toolkit)
let firebaseApiKey = '';
try {
  const cfgRaw = fs.readFileSync(path.resolve(__dirname, 'firebase-applet-config.json'), 'utf8');
  const parsed = JSON.parse(cfgRaw) as { apiKey?: string };
  firebaseApiKey = parsed.apiKey || '';
} catch {
  firebaseApiKey = '';
}

const stripeSecretKey = (process.env.STRIPE_SECRET_KEY || '').trim();
const stripeWebhookSecret = (process.env.STRIPE_WEBHOOK_SECRET || '').trim();
const stripePriceMonthly = (process.env.STRIPE_PRICE_MONTHLY || '').trim();
const stripePriceAnnual = (process.env.STRIPE_PRICE_ANNUAL || '').trim();

const stripeClient = stripeSecretKey ? new Stripe(stripeSecretKey) : null;

interface VerifiedUser {
  uid: string;
  email: string;
  emailVerified: boolean;
}

/**
 * Verifies a Firebase Auth ID token server-side via Firebase Identity Toolkit lookup.
 * Requires no Admin IAM permissions and works on all Firebase projects.
 */
async function verifyFirebaseBearerToken(authHeader?: string): Promise<VerifiedUser | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const idToken = authHeader.slice(7).trim();
  if (!idToken || !firebaseApiKey) return null;

  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const user = data.users?.[0];
    if (!user?.localId) return null;
    return {
      uid: user.localId,
      email: user.email || '',
      emailVerified: Boolean(user.emailVerified),
    };
  } catch {
    return null;
  }
}

/**
 * Computes a safe, trusted origin for Stripe Checkout return URLs (blocks open redirects).
 */
function resolveTrustedOrigin(req: express.Request): string {
  const envUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (envUrl && /^https?:\/\//i.test(envUrl) && !envUrl.includes('MY_APP_URL')) {
    return envUrl;
  }
  const forwardedProto = (req.headers['x-forwarded-proto'] as string)?.split(',')[0]?.trim();
  const proto = forwardedProto === 'https' ? 'https' : req.protocol === 'https' ? 'https' : 'http';
  const rawHost =
    (req.headers['x-forwarded-host'] as string)?.split(',')[0]?.trim() ||
    req.get('host') ||
    `localhost:${PORT}`;
  const safeHost = /^[a-zA-Z0-9.-]+(:[0-9]{1,5})?$/.test(rawHost) ? rawHost : `localhost:${PORT}`;
  return `${proto}://${safeHost}`;
}

const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$/;
const CUSTOMER_ID_RE = /^cus_[a-zA-Z0-9]+$/;
const SESSION_ID_RE = /^cs_[a-zA-Z0-9_]+$/;

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  // 1. Stripe Webhook MUST receive raw body before express.json()
  app.post(
    '/api/stripe/webhook',
    express.raw({ type: 'application/json' }),
    (req, res) => {
      if (!stripeClient || !stripeWebhookSecret) {
        res.status(400).json({ ok: false, error: 'Stripe webhook no configurado.' });
        return;
      }
      const sig = req.headers['stripe-signature'];
      if (typeof sig !== 'string') {
        res.status(400).json({ ok: false, error: 'Falta firma stripe-signature.' });
        return;
      }

      try {
        const event = stripeClient.webhooks.constructEvent(req.body, sig, stripeWebhookSecret);
        // Acknowledge verified webhook events cleanly
        switch (event.type) {
          case 'checkout.session.completed':
          case 'customer.subscription.updated':
          case 'customer.subscription.deleted':
          case 'invoice.payment_failed':
            res.json({ received: true, type: event.type });
            return;
          default:
            res.json({ received: true });
            return;
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Firma de webhook inválida';
        res.status(400).json({ ok: false, error: message });
      }
    }
  );

  // JSON parser for API routes
  app.use(express.json({ limit: '64kb' }));

  // 2. Public Stripe status & pricing catalog (zero secrets returned)
  app.get('/api/stripe/status', (_req, res) => {
    const mode = !stripeSecretKey
      ? 'unconfigured'
      : stripeSecretKey.startsWith('sk_live_')
        ? 'live'
        : 'test';

    res.json({
      ok: true,
      configured: Boolean(stripeClient),
      mode,
      plans: [
        { id: 'trial', priceMxn: 0, interval: 'trial', days: 7 },
        { id: 'pro_monthly', priceMxn: 99, interval: 'month' },
        { id: 'pro_annual', priceMxn: 999, interval: 'year', promo: '2 meses gratis' },
      ],
    });
  });

  // 3. Create Stripe Checkout Session (Authenticated Firebase Owner only)
  app.post('/api/stripe/create-checkout-session', async (req, res) => {
    const user = await verifyFirebaseBearerToken(req.headers.authorization);
    if (!user || !user.emailVerified) {
      res.status(401).json({ ok: false, error: 'Inicia sesión con tu cuenta verificada para suscribirte.' });
      return;
    }

    const { planId, tenantId, businessName } = req.body as {
      planId?: string;
      tenantId?: string;
      businessName?: string;
    };

    if (planId !== 'pro_monthly' && planId !== 'pro_annual') {
      res.status(400).json({ ok: false, error: 'Plan seleccionado no válido.' });
      return;
    }
    if (!tenantId || !SLUG_RE.test(tenantId)) {
      res.status(400).json({ ok: false, error: 'Identificador de negocio inválido.' });
      return;
    }

    if (!stripeClient) {
      res.json({
        ok: false,
        configured: false,
        error:
          'Stripe aún no tiene STRIPE_SECRET_KEY configurada en Secrets. Agrégala para procesar pagos reales con tarjeta en MXN.',
      });
      return;
    }

    try {
      const origin = resolveTrustedOrigin(req);
      const safeName = String(businessName || tenantId).slice(0, 80);
      const isAnnual = planId === 'pro_annual';
      const configuredPriceId = isAnnual ? stripePriceAnnual : stripePriceMonthly;

      const lineItem: Stripe.Checkout.SessionCreateParams.LineItem = configuredPriceId
        ? { price: configuredPriceId, quantity: 1 }
        : {
            quantity: 1,
            price_data: {
              currency: 'mxn',
              unit_amount: isAnnual ? 99900 : 9900,
              recurring: { interval: isAnnual ? 'year' : 'month' },
              product_data: {
                name: isAnnual
                  ? 'Canvas Studio Pro — Plan Anual (2 meses gratis)'
                  : 'Canvas Studio Pro — Plan Mensual',
                description: `Suscripción ilimitada para ${safeName}: reservas, servicios, especialistas y plantillas de WhatsApp.`,
              },
            },
          };

      const session = await stripeClient.checkout.sessions.create({
        mode: 'subscription',
        customer_email: user.email || undefined,
        line_items: [lineItem],
        allow_promotion_codes: true,
        metadata: {
          tenantId,
          ownerUid: user.uid,
          planId,
        },
        subscription_data: {
          metadata: {
            tenantId,
            ownerUid: user.uid,
            planId,
          },
        },
        success_url: `${origin}/?negocio=${encodeURIComponent(tenantId)}&stripe_session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${origin}/?negocio=${encodeURIComponent(tenantId)}&stripe_canceled=1`,
      });

      res.json({
        ok: true,
        configured: true,
        sessionId: session.id,
        url: session.url,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'No se pudo iniciar Stripe Checkout.';
      res.status(500).json({ ok: false, error: message });
    }
  });

  // 4. Verify Completed Stripe Checkout Session (Authenticated Owner only)
  app.post('/api/stripe/verify-session', async (req, res) => {
    const user = await verifyFirebaseBearerToken(req.headers.authorization);
    if (!user || !user.emailVerified) {
      res.status(401).json({ ok: false, error: 'Autenticación requerida.' });
      return;
    }

    const { sessionId } = req.body as { sessionId?: string };
    if (!sessionId || !SESSION_ID_RE.test(sessionId)) {
      res.status(400).json({ ok: false, error: 'ID de sesión Stripe inválido.' });
      return;
    }
    if (!stripeClient) {
      res.status(400).json({ ok: false, error: 'Stripe no está configurado en el servidor.' });
      return;
    }

    try {
      const session = await stripeClient.checkout.sessions.retrieve(sessionId, {
        expand: ['subscription'],
      });

      if (session.metadata?.ownerUid !== user.uid) {
        res.status(403).json({ ok: false, error: 'Esta sesión de pago no pertenece a tu cuenta.' });
        return;
      }

      const paid =
        session.payment_status === 'paid' ||
        session.status === 'complete';

      if (!paid) {
        res.json({ ok: false, verified: false, error: 'El pago aún no ha sido confirmado.' });
        return;
      }

      const planId =
        session.metadata?.planId === 'pro_annual' ? 'pro_annual' : 'pro_monthly';
      const tenantId = session.metadata?.tenantId || '';
      const stripeCustomerId =
        typeof session.customer === 'string'
          ? session.customer
          : session.customer?.id || '';
      const subObj =
        typeof session.subscription === 'object' && session.subscription
          ? session.subscription
          : null;
      const stripeSubscriptionId =
        typeof session.subscription === 'string'
          ? session.subscription
          : subObj?.id || '';

      // Compute current period end safely
      const fallbackEnd = new Date();
      fallbackEnd.setDate(fallbackEnd.getDate() + (planId === 'pro_annual' ? 365 : 30));
      const periodEndUnix =
        subObj && 'items' in subObj
          ? subObj.items?.data?.[0]?.current_period_end
          : undefined;
      const currentPeriodEnd = periodEndUnix
        ? new Date(periodEndUnix * 1000).toISOString()
        : fallbackEnd.toISOString();

      res.json({
        ok: true,
        verified: true,
        tenantId,
        planId,
        status: 'active',
        stripeCustomerId,
        stripeSubscriptionId,
        currentPeriodEnd,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Error al verificar sesión con Stripe.';
      res.status(500).json({ ok: false, error: message });
    }
  });

  // 5. Stripe Customer Billing Portal (Authenticated Owner only)
  app.post('/api/stripe/customer-portal', async (req, res) => {
    const user = await verifyFirebaseBearerToken(req.headers.authorization);
    if (!user || !user.emailVerified) {
      res.status(401).json({ ok: false, error: 'Autenticación requerida.' });
      return;
    }

    const { stripeCustomerId, tenantId } = req.body as {
      stripeCustomerId?: string;
      tenantId?: string;
    };

    if (!stripeCustomerId || !CUSTOMER_ID_RE.test(stripeCustomerId)) {
      res.status(400).json({ ok: false, error: 'No existe un cliente Stripe activo para gestionar.' });
      return;
    }
    if (!stripeClient) {
      res.status(400).json({ ok: false, error: 'Stripe no está configurado.' });
      return;
    }

    try {
      // Verify the authenticated Firebase owner actually owns this Stripe customer (prevents IDOR)
      const customer = await stripeClient.customers.retrieve(stripeCustomerId);
      if ('deleted' in customer && customer.deleted) {
        res.status(404).json({ ok: false, error: 'Cliente de facturación no encontrado.' });
        return;
      }
      const subs = await stripeClient.subscriptions.list({
        customer: stripeCustomerId,
        limit: 5,
      });
      const ownsByUid = subs.data.some((s) => s.metadata?.ownerUid === user.uid);
      const ownsByEmail =
        Boolean(customer.email) &&
        Boolean(user.email) &&
        customer.email!.toLowerCase() === user.email.toLowerCase();

      if (!ownsByUid && !ownsByEmail) {
        res.status(403).json({
          ok: false,
          error: 'No tienes permiso para administrar este perfil de facturación.',
        });
        return;
      }

      const origin = resolveTrustedOrigin(req);
      const returnSlug = tenantId && SLUG_RE.test(tenantId) ? `?negocio=${encodeURIComponent(tenantId)}` : '';
      const portalSession = await stripeClient.billingPortal.sessions.create({
        customer: stripeCustomerId,
        return_url: `${origin}/${returnSlug}`,
      });
      res.json({ ok: true, url: portalSession.url });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'No se pudo abrir el portal de facturación.';
      res.status(500).json({ ok: false, error: message });
    }
  });

  const httpServer = http.createServer(app);

  // 6. Frontend Vite middleware (dev) or static dist (prod)
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const disableHmr = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: disableHmr ? false : { server: httpServer },
        watch: disableHmr ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Canvas Studio SaaS server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();

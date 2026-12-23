import { auth } from '../firebase';
import { StripeStatusResponse } from '../types';
import { PlanId } from '../utils/plans';

async function getBearerHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (user) {
    const token = await user.getIdToken();
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export async function fetchStripeStatus(): Promise<StripeStatusResponse> {
  try {
    const res = await fetch('/api/stripe/status');
    if (!res.ok) return { ok: false, configured: false, mode: 'unconfigured' };
    return (await res.json()) as StripeStatusResponse;
  } catch {
    return { ok: false, configured: false, mode: 'unconfigured' };
  }
}

export async function createStripeCheckoutSession(params: {
  planId: Exclude<PlanId, 'trial'>;
  tenantId: string;
  businessName: string;
}): Promise<{ ok: boolean; configured?: boolean; url?: string; sessionId?: string; error?: string }> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/stripe/create-checkout-session', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  return (await res.json()) as {
    ok: boolean;
    configured?: boolean;
    url?: string;
    sessionId?: string;
    error?: string;
  };
}

export async function verifyStripeCheckoutSession(sessionId: string): Promise<{
  ok: boolean;
  verified?: boolean;
  tenantId?: string;
  planId?: 'pro_monthly' | 'pro_annual';
  status?: 'active';
  stripeCustomerId?: string;
  stripeSubscriptionId?: string;
  currentPeriodEnd?: string;
  error?: string;
}> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/stripe/verify-session', {
    method: 'POST',
    headers,
    body: JSON.stringify({ sessionId }),
  });
  return (await res.json()) as {
    ok: boolean;
    verified?: boolean;
    tenantId?: string;
    planId?: 'pro_monthly' | 'pro_annual';
    status?: 'active';
    stripeCustomerId?: string;
    stripeSubscriptionId?: string;
    currentPeriodEnd?: string;
    error?: string;
  };
}

export async function openStripeBillingPortal(params: {
  stripeCustomerId: string;
  tenantId: string;
}): Promise<{ ok: boolean; url?: string; error?: string }> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/stripe/customer-portal', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  return (await res.json()) as { ok: boolean; url?: string; error?: string };
}

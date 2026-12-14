export type PaymentGateway = 'manual' | 'stripe' | 'midtrans' | 'xendit';

export interface GatewaySessionResult {
  gateway: PaymentGateway;
  paymentRef: string;
  checkoutUrl?: string;
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function hmacSha256Hex(secret: string, payload: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
  return toHex(new Uint8Array(sig));
}

export async function verifyWebhookSignature(
  gateway: PaymentGateway,
  rawBody: string,
  signature: string | null | undefined,
  secret: string | undefined,
): Promise<boolean> {
  if (!secret) return true;
  if (!signature) return false;
  const expected = await hmacSha256Hex(secret, rawBody);
  return signature.toLowerCase().includes(expected.toLowerCase());
}

export async function createGatewaySession(
  gateway: PaymentGateway,
  params: {
    orderId: string;
    orderNumber: string;
    amountCents: number;
    currency: string;
    customerEmail: string;
    successUrl: string;
    cancelUrl: string;
    apiKey?: string;
  },
): Promise<GatewaySessionResult> {
  if (gateway === 'manual' || !params.apiKey) {
    return {
      gateway,
      paymentRef: `sandbox_${params.orderNumber}`,
      checkoutUrl: params.successUrl,
    };
  }

  if (gateway === 'stripe') {
    const form = new URLSearchParams();
    form.set('mode', 'payment');
    form.set('success_url', params.successUrl);
    form.set('cancel_url', params.cancelUrl);
    form.set('customer_email', params.customerEmail);
    form.set('line_items[0][price_data][currency]', params.currency.toLowerCase());
    form.set('line_items[0][price_data][product_data][name]', `Order ${params.orderNumber}`);
    form.set('line_items[0][price_data][unit_amount]', String(params.amountCents));
    form.set('line_items[0][quantity]', '1');
    form.set('metadata[orderId]', params.orderId);

    const res = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.apiKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: form,
    });
    if (!res.ok) throw new Error(`Stripe error: ${await res.text()}`);
    const data = (await res.json()) as { id: string; url?: string };
    return { gateway, paymentRef: data.id, checkoutUrl: data.url };
  }

  return {
    gateway,
    paymentRef: `${gateway}_${params.orderNumber}`,
    checkoutUrl: params.successUrl,
  };
}

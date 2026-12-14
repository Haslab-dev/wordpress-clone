export interface TurnstileResult {
  success: boolean;
  errorCodes?: string[];
}

/**
 * Verifies a Cloudflare Turnstile token against siteverify.
 * If secret is not configured in development, returns success so local dev is unblocked.
 */
export async function verifyTurnstile(
  token: string | undefined,
  secret: string | undefined,
  remoteIp?: string,
): Promise<TurnstileResult> {
  if (!secret) {
    return { success: true };
  }
  if (!token) {
    return { success: false, errorCodes: ['missing-input-response'] };
  }

  const form = new URLSearchParams();
  form.set('secret', secret);
  form.set('response', token);
  if (remoteIp) form.set('remoteip', remoteIp);

  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body: form,
  });

  if (!res.ok) {
    return { success: false, errorCodes: [`http-${res.status}`] };
  }

  const data = (await res.json()) as { success: boolean; 'error-codes'?: string[] };
  return {
    success: Boolean(data.success),
    errorCodes: data['error-codes'],
  };
}

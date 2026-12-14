import type { MailQueueMessage } from '@wpclone/cf';

export type MailProviderName = 'console' | 'resend' | 'postmark' | 'brevo' | 'mailgun';

export interface MailProviderConfig {
  provider: MailProviderName;
  fromEmail: string;
  fromName?: string;
  apiKey?: string;
  domain?: string;
}

export async function sendViaProvider(
  config: MailProviderConfig,
  message: MailQueueMessage,
): Promise<void> {
  const from = config.fromName
    ? `${config.fromName} <${config.fromEmail}>`
    : config.fromEmail;

  if (config.provider === 'console' || !config.apiKey) {
    console.log('[wpclone/mailer] Dev email:', {
      from,
      to: message.to,
      subject: message.subject,
    });
    return;
  }

  if (config.provider === 'resend') {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: message.to,
        subject: message.subject,
        html: message.html,
        text: message.text,
        reply_to: message.replyTo,
      }),
    });
    if (!res.ok) throw new Error(`Resend error (${res.status}): ${await res.text()}`);
    return;
  }

  if (config.provider === 'postmark') {
    const res = await fetch('https://api.postmarkapp.com/email', {
      method: 'POST',
      headers: {
        'X-Postmark-Server-Token': config.apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        From: from,
        To: message.to.join(','),
        Subject: message.subject,
        HtmlBody: message.html,
        TextBody: message.text,
      }),
    });
    if (!res.ok) throw new Error(`Postmark error (${res.status}): ${await res.text()}`);
    return;
  }

  if (config.provider === 'brevo') {
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': config.apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        sender: { email: config.fromEmail, name: config.fromName || 'WPClone' },
        to: message.to.map((email) => ({ email })),
        subject: message.subject,
        htmlContent: message.html,
      }),
    });
    if (!res.ok) throw new Error(`Brevo error (${res.status}): ${await res.text()}`);
    return;
  }

  if (config.provider === 'mailgun') {
    const domain = config.domain ?? '';
    const form = new URLSearchParams();
    form.set('from', from);
    form.set('to', message.to.join(','));
    form.set('subject', message.subject);
    form.set('html', message.html);
    const res = await fetch(`https://api.mailgun.net/v3/${domain}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${btoa(`api:${config.apiKey}`)}`,
      },
      body: form,
    });
    if (!res.ok) throw new Error(`Mailgun error (${res.status}): ${await res.text()}`);
  }
}

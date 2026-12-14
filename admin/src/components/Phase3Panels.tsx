import { useEffect, useState } from 'react';
import { Flame, Mail, Send, ShieldCheck, Trash2 } from 'lucide-react';
import { apiRequest } from '../lib/api';

export function CachePanel() {
  const [status, setStatus] = useState<{ epoch: number; lastPurge: number | null } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = () => {
    apiRequest<{ epoch: number; lastPurge: number | null }>('/api/cache/status')
      .then(setStatus)
      .catch(() => null);
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-normal">LiteSpeed Edge Cache</h1>
      {notice && (
        <div className="rounded border-l-4 border-[#00a32a] bg-white px-4 py-2 text-xs shadow-xs">
          {notice}
        </div>
      )}
      <div className="rounded border border-[#c3c4c7] bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-sm font-semibold">Cloudflare Cache API + KV Epoch</div>
            <p className="mt-1 text-xs text-slate-500">
              Current Epoch: <code>{status?.epoch ?? '—'}</code> · Last Purge:{' '}
              {status?.lastPurge ? new Date(status.lastPurge).toLocaleString() : 'Never'}
            </p>
          </div>
          <button
            type="button"
            onClick={async () => {
              const res = await apiRequest<{ epoch: number }>('/api/cache/purge', {
                method: 'POST',
                body: JSON.stringify({}),
              });
              setNotice(`Edge cache purged (new epoch: ${res.epoch}).`);
              load();
            }}
            className="inline-flex items-center gap-1.5 rounded bg-[#2271b1] px-4 py-2 text-xs font-semibold text-white hover:bg-[#135e96]"
          >
            <Flame className="h-3.5 w-3.5" />
            Purge All Edge Cache
          </button>
        </div>
      </div>
    </div>
  );
}

export function SecurityPanel() {
  const [ipRules, setIpRules] = useState<
    Array<{ id: string; ip: string; ruleType: string; reason: string }>
  >([]);
  const [auditLogs, setAuditLogs] = useState<
    Array<{ id: string; action: string; targetType: string; targetId: string; createdAt: number }>
  >([]);
  const [newIp, setNewIp] = useState('');
  const [newReason, setNewReason] = useState('');
  const [totpSetup, setTotpSetup] = useState<{ secret: string; uri: string } | null>(null);
  const [totpCode, setTotpCode] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  const load = async () => {
    const [rules, logs] = await Promise.all([
      apiRequest<{ items: Array<{ id: string; ip: string; ruleType: string; reason: string }> }>(
        '/api/security/ip-rules',
      ),
      apiRequest<{
        items: Array<{
          id: string;
          action: string;
          targetType: string;
          targetId: string;
          createdAt: number;
        }>;
      }>('/api/security/audit-logs'),
    ]);
    setIpRules(rules.items);
    setAuditLogs(logs.items);
  };

  useEffect(() => {
    void load();
  }, []);

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-normal">Wordfence Security</h1>
      {notice && (
        <div className="rounded border-l-4 border-[#00a32a] bg-white px-4 py-2 text-xs shadow-xs">
          {notice}
        </div>
      )}

      {/* 2FA TOTP */}
      <div className="rounded border border-[#c3c4c7] bg-white p-5 shadow-xs">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <ShieldCheck className="h-4 w-4 text-[#2271b1]" />
            Two-Factor Authentication (TOTP)
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={async () => {
                const res = await apiRequest<{ secret: string; uri: string }>(
                  '/api/security/2fa/setup',
                  { method: 'POST' },
                );
                setTotpSetup(res);
              }}
              className="rounded border border-[#2271b1] px-3 py-1.5 text-xs font-semibold text-[#2271b1] hover:bg-[#f0f6fc]"
            >
              Setup 2FA
            </button>
            <button
              type="button"
              onClick={async () => {
                await apiRequest('/api/security/2fa/disable', { method: 'POST' });
                setTotpSetup(null);
                setNotice('2FA disabled for your account.');
              }}
              className="rounded border border-[#d63638] px-3 py-1.5 text-xs font-semibold text-[#d63638]"
            >
              Disable 2FA
            </button>
          </div>
        </div>

        {totpSetup && (
          <div className="mt-4 space-y-2 rounded bg-slate-50 p-3 text-xs">
            <div>
              Secret: <code className="font-mono font-bold">{totpSetup.secret}</code>
            </div>
            <div className="truncate text-slate-500">URI: {totpSetup.uri}</div>
            <div className="flex gap-2 pt-1">
              <input
                type="text"
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
                placeholder="6-digit code"
                className="rounded border border-[#8c8f94] bg-white px-2.5 py-1 text-xs"
              />
              <button
                type="button"
                onClick={async () => {
                  await apiRequest('/api/security/2fa/enable', {
                    method: 'POST',
                    body: JSON.stringify({ secret: totpSetup.secret, code: totpCode }),
                  });
                  setTotpSetup(null);
                  setTotpCode('');
                  setNotice('2FA TOTP enabled successfully!');
                }}
                className="rounded bg-[#2271b1] px-3 py-1 text-xs font-semibold text-white"
              >
                Verify & Enable
              </button>
            </div>
          </div>
        )}
      </div>

      {/* IP Blocklist */}
      <div className="rounded border border-[#c3c4c7] bg-white p-5 shadow-xs">
        <h2 className="mb-3 text-sm font-semibold">KV IP Firewall Blocklist</h2>
        <div className="mb-3 flex flex-wrap gap-2">
          <input
            type="text"
            value={newIp}
            onChange={(e) => setNewIp(e.target.value)}
            placeholder="IP address (e.g. 203.0.113.5)"
            className="rounded border border-[#8c8f94] px-3 py-1.5 text-xs"
          />
          <input
            type="text"
            value={newReason}
            onChange={(e) => setNewReason(e.target.value)}
            placeholder="Reason"
            className="rounded border border-[#8c8f94] px-3 py-1.5 text-xs"
          />
          <button
            type="button"
            onClick={async () => {
              if (!newIp.trim()) return;
              await apiRequest('/api/security/ip-rules', {
                method: 'POST',
                body: JSON.stringify({ ip: newIp, ruleType: 'block', reason: newReason }),
              });
              setNewIp('');
              setNewReason('');
              void load();
            }}
            className="rounded bg-[#d63638] px-3 py-1.5 text-xs font-semibold text-white"
          >
            Block IP
          </button>
        </div>
        <div className="space-y-1.5 text-xs">
          {ipRules.map((rule) => (
            <div
              key={rule.id}
              className="flex items-center justify-between rounded border border-slate-200 px-3 py-2"
            >
              <span>
                <strong>{rule.ip}</strong> ({rule.ruleType}) — {rule.reason || 'No reason'}
              </span>
              <button
                type="button"
                onClick={async () => {
                  await apiRequest(`/api/security/ip-rules/${rule.id}`, { method: 'DELETE' });
                  void load();
                }}
                className="text-[#d63638]"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Audit Logs */}
      <div className="rounded border border-[#c3c4c7] bg-white p-5 shadow-xs">
        <h2 className="mb-3 text-sm font-semibold">Security Audit Log</h2>
        <div className="max-h-64 overflow-y-auto text-xs">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-1.5">Action</th>
                <th className="py-1.5">Target</th>
                <th className="py-1.5">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {auditLogs.map((log) => (
                <tr key={log.id}>
                  <td className="py-1.5 font-mono font-medium">{log.action}</td>
                  <td className="py-1.5 text-slate-600">
                    {log.targetType} {log.targetId}
                  </td>
                  <td className="py-1.5 text-slate-400">
                    {new Date(log.createdAt).toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function MailerPanel() {
  const [provider, setProvider] = useState('console');
  const [fromEmail, setFromEmail] = useState('noreply@localhost');
  const [fromName, setFromName] = useState('WordPress Clone');
  const [apiKey, setApiKey] = useState('');
  const [testTo, setTestTo] = useState('');
  const [logs, setLogs] = useState<
    Array<{ id: string; toAddressesJson: string; subject: string; provider: string; status: string }>
  >([]);
  const [notice, setNotice] = useState<string | null>(null);

  const load = async () => {
    const [cfg, logRes] = await Promise.all([
      apiRequest<{
        config: { provider: string; fromEmail: string; fromName?: string; apiKey?: string };
      }>('/api/mailer/config'),
      apiRequest<{
        items: Array<{
          id: string;
          toAddressesJson: string;
          subject: string;
          provider: string;
          status: string;
        }>;
      }>('/api/mailer/logs'),
    ]);
    setProvider(cfg.config.provider);
    setFromEmail(cfg.config.fromEmail);
    setFromName(cfg.config.fromName ?? 'WordPress Clone');
    setApiKey(cfg.config.apiKey ?? '');
    setLogs(logRes.items);
  };

  useEffect(() => {
    void load();
  }, []);

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-normal">WP Mail SMTP (Cloudflare Queues)</h1>
      {notice && (
        <div className="rounded border-l-4 border-[#00a32a] bg-white px-4 py-2 text-xs shadow-xs">
          {notice}
        </div>
      )}

      <div className="grid gap-5 md:grid-cols-2">
        <div className="space-y-3 rounded border border-[#c3c4c7] bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Mail className="h-4 w-4 text-[#2271b1]" />
            Mail Provider Settings
          </div>
          <select
            value={provider}
            onChange={(e) => setProvider(e.target.value)}
            className="w-full rounded border border-[#8c8f94] px-3 py-1.5 text-xs"
          >
            <option value="console">Console / Local Dev</option>
            <option value="resend">Resend (HTTP API)</option>
            <option value="postmark">Postmark (HTTP API)</option>
            <option value="brevo">Brevo (HTTP API)</option>
            <option value="mailgun">Mailgun (HTTP API)</option>
          </select>
          <input
            type="email"
            value={fromEmail}
            onChange={(e) => setFromEmail(e.target.value)}
            placeholder="From Email"
            className="w-full rounded border border-[#8c8f94] px-3 py-1.5 text-xs"
          />
          <input
            type="text"
            value={fromName}
            onChange={(e) => setFromName(e.target.value)}
            placeholder="From Name"
            className="w-full rounded border border-[#8c8f94] px-3 py-1.5 text-xs"
          />
          <input
            type="password"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder="Provider API Key"
            className="w-full rounded border border-[#8c8f94] px-3 py-1.5 text-xs"
          />
          <button
            type="button"
            onClick={async () => {
              await apiRequest('/api/mailer/config', {
                method: 'PUT',
                body: JSON.stringify({ provider, fromEmail, fromName, apiKey }),
              });
              setNotice('Mailer settings saved.');
            }}
            className="rounded bg-[#2271b1] px-4 py-1.5 text-xs font-semibold text-white"
          >
            Save Settings
          </button>
        </div>

        <div className="space-y-3 rounded border border-[#c3c4c7] bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Send className="h-4 w-4 text-[#2271b1]" />
            Send Test Email (via Queue)
          </div>
          <input
            type="email"
            value={testTo}
            onChange={(e) => setTestTo(e.target.value)}
            placeholder="recipient@example.com"
            className="w-full rounded border border-[#8c8f94] px-3 py-1.5 text-xs"
          />
          <button
            type="button"
            onClick={async () => {
              if (!testTo.trim()) return;
              const res = await apiRequest<{ status: string }>('/api/mailer/test', {
                method: 'POST',
                body: JSON.stringify({ to: testTo }),
              });
              setNotice(`Test email status: ${res.status}`);
              void load();
            }}
            className="rounded bg-[#2271b1] px-4 py-1.5 text-xs font-semibold text-white"
          >
            Send Test Email
          </button>
        </div>
      </div>

      <div className="rounded border border-[#c3c4c7] bg-white p-5 shadow-xs">
        <h2 className="mb-3 text-sm font-semibold">Email Delivery Logs</h2>
        <div className="space-y-1.5 text-xs">
          {logs.map((log) => (
            <div
              key={log.id}
              className="flex items-center justify-between rounded border border-slate-200 px-3 py-2"
            >
              <span>
                <strong>{log.subject}</strong> → {log.toAddressesJson} ({log.provider})
              </span>
              <span
                className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                  log.status === 'sent'
                    ? 'bg-emerald-50 text-emerald-700'
                    : log.status === 'queued'
                      ? 'bg-amber-50 text-amber-700'
                      : 'bg-rose-50 text-rose-700'
                }`}
              >
                {log.status}
              </span>
            </div>
          ))}
          {logs.length === 0 && <div className="text-slate-500">No emails logged yet.</div>}
        </div>
      </div>
    </div>
  );
}

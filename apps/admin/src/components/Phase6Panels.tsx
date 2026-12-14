import { useEffect, useState } from 'react';
import { Archive, Download, HardDriveUpload, RotateCcw, Trash2, Upload } from 'lucide-react';
import { API_BASE, apiRequest, getToken } from '../lib/api';

interface BackupRow {
  id: string;
  r2Key: string;
  triggerType: string;
  status: string;
  sizeBytes: number;
  tablesCount: number;
  mediaCount: number;
  createdAt: number;
}

export function BackupPanel() {
  const [list, setList] = useState<BackupRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = async () => {
    const res = await apiRequest<{ items: BackupRow[] }>('/api/backup/list');
    setList(res.items);
  };

  useEffect(() => {
    void load();
  }, []);

  const downloadBackup = async (id: string) => {
    const res = await fetch(`${API_BASE}/api/backup/${id}/download`, {
      headers: { Authorization: `Bearer ${getToken() ?? ''}` },
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `backup-${id}.wpc.json.gz`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-normal">UpdraftPlus Backup (R2 + Workflows)</h1>
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setNotice(null);
            try {
              const res = await apiRequest<{ backupId: string; sizeBytes: number }>(
                '/api/backup/trigger',
                { method: 'POST' },
              );
              setNotice(`Backup created (${(res.sizeBytes / 1024).toFixed(1)} KB) in R2.`);
              void load();
            } finally {
              setBusy(false);
            }
          }}
          className="inline-flex items-center gap-1.5 rounded bg-[#2271b1] px-4 py-2 text-xs font-semibold text-white hover:bg-[#135e96] disabled:opacity-50"
        >
          <Archive className="h-3.5 w-3.5" />
          {busy ? 'Backing up...' : 'Backup Now'}
        </button>
      </div>

      {notice && (
        <div className="rounded border-l-4 border-[#00a32a] bg-white px-4 py-2 text-xs shadow-xs">
          {notice}
        </div>
      )}

      <div className="overflow-hidden rounded border border-[#c3c4c7] bg-white shadow-xs">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[#c3c4c7]">
              <th className="px-4 py-2.5">Date</th>
              <th className="px-4 py-2.5">Trigger</th>
              <th className="px-4 py-2.5">Size</th>
              <th className="px-4 py-2.5">Status</th>
              <th className="px-4 py-2.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {list.map((bk) => (
              <tr key={bk.id}>
                <td className="px-4 py-3">{new Date(bk.createdAt).toLocaleString()}</td>
                <td className="px-4 py-3 capitalize">{bk.triggerType}</td>
                <td className="px-4 py-3">{(bk.sizeBytes / 1024).toFixed(1)} KB</td>
                <td className="px-4 py-3">{bk.status}</td>
                <td className="px-4 py-3 text-right">
                  <div className="inline-flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => void downloadBackup(bk.id)}
                      className="inline-flex items-center gap-1 text-[#2271b1] hover:underline"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await apiRequest<{ restoredContents: number }>(
                          `/api/backup/${bk.id}/restore`,
                          { method: 'POST' },
                        );
                        setNotice(`Restored ${res.restoredContents} content items from backup.`);
                      }}
                      className="inline-flex items-center gap-1 text-emerald-700 hover:underline"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Restore
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiRequest(`/api/backup/${bk.id}`, { method: 'DELETE' });
                        void load();
                      }}
                      className="text-[#d63638]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {list.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                  No backups created yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function MigrationPanel() {
  const [sourceDomain, setSourceDomain] = useState('');
  const [targetDomain, setTargetDomain] = useState('');
  const [wxrXml, setWxrXml] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  const exportSite = async () => {
    const res = await fetch(`${API_BASE}/api/migration/export?download=true`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${getToken() ?? ''}` },
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `wpclone-export-${Date.now()}.wpc.json.gz`;
    a.click();
    URL.revokeObjectURL(url);
    setNotice('Full site export downloaded (.wpc.json.gz).');
  };

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-normal">All-in-One WP Migration</h1>
      {notice && (
        <div className="rounded border-l-4 border-[#00a32a] bg-white px-4 py-2 text-xs shadow-xs">
          {notice}
        </div>
      )}

      <div className="grid gap-5 md:grid-cols-2">
        <div className="space-y-3 rounded border border-[#c3c4c7] bg-white p-5 shadow-xs">
          <h2 className="text-sm font-semibold">Export Full Site</h2>
          <p className="text-xs text-slate-500">
            Packages all D1 tables, Page Builder ASTs, menus, forms, products, and R2 manifest into a
            compressed <code>.wpc.json.gz</code> archive.
          </p>
          <button
            type="button"
            onClick={() => void exportSite()}
            className="inline-flex items-center gap-1.5 rounded bg-[#2271b1] px-4 py-2 text-xs font-semibold text-white"
          >
            <Download className="h-3.5 w-3.5" />
            Export Site Archive
          </button>
        </div>

        <div className="space-y-3 rounded border border-[#c3c4c7] bg-white p-5 shadow-xs">
          <h2 className="text-sm font-semibold">Import Archive + Domain Search & Replace</h2>
          <input
            type="text"
            value={sourceDomain}
            onChange={(e) => setSourceDomain(e.target.value)}
            placeholder="Old domain (e.g. https://old-site.com)"
            className="w-full rounded border border-[#8c8f94] px-3 py-1.5 text-xs"
          />
          <input
            type="text"
            value={targetDomain}
            onChange={(e) => setTargetDomain(e.target.value)}
            placeholder="New domain (e.g. https://new-site.com)"
            className="w-full rounded border border-[#8c8f94] px-3 py-1.5 text-xs"
          />
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-[#2271b1] px-3.5 py-2 text-xs font-semibold text-[#2271b1] hover:bg-[#f0f6fc]">
            <Upload className="h-3.5 w-3.5" />
            Import .wpc.json.gz
            <input
              type="file"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const fd = new FormData();
                fd.append('file', file);
                if (sourceDomain) fd.append('sourceDomain', sourceDomain);
                if (targetDomain) fd.append('targetDomain', targetDomain);
                const res = await apiRequest<{ restoredContents: number }>('/api/migration/import', {
                  method: 'POST',
                  body: fd,
                });
                setNotice(`Imported archive (${res.restoredContents} contents restored).`);
              }}
            />
          </label>
        </div>
      </div>

      {/* WordPress WXR XML Importer */}
      <div className="space-y-3 rounded border border-[#c3c4c7] bg-white p-5 shadow-xs">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <HardDriveUpload className="h-4 w-4 text-[#2271b1]" />
          WordPress WXR XML Importer
        </div>
        <textarea
          rows={6}
          value={wxrXml}
          onChange={(e) => setWxrXml(e.target.value)}
          placeholder="Paste WordPress WXR export XML (<rss>...<item>...</item></rss>)..."
          className="w-full rounded border border-[#8c8f94] p-3 font-mono text-xs"
        />
        <button
          type="button"
          onClick={async () => {
            if (!wxrXml.trim()) return;
            const res = await apiRequest<{ importedCount: number }>('/api/migration/wxr-import', {
              method: 'POST',
              body: JSON.stringify({ xml: wxrXml }),
            });
            setWxrXml('');
            setNotice(`Imported ${res.importedCount} WordPress items from WXR XML.`);
          }}
          className="rounded bg-[#2271b1] px-4 py-2 text-xs font-semibold text-white"
        >
          Import WXR XML
        </button>
      </div>
    </div>
  );
}

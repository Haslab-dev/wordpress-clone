import { useEffect, useState } from 'react';
import { Download, Inbox, Plus, Trash2 } from 'lucide-react';
import { API_BASE, apiRequest, getToken } from '../lib/api';

interface FormFieldItem {
  id: string;
  name: string;
  label: string;
  type: 'text' | 'email' | 'textarea' | 'select' | 'radio' | 'checkbox' | 'file' | 'date';
  required?: boolean;
  options?: string[];
}

interface FormRow {
  id: string;
  slug: string;
  title: string;
  notifyEmail: string;
  webhookUrl: string;
  fields: FormFieldItem[];
}

interface SubmissionRow {
  id: string;
  dataJson: string;
  status: string;
  createdAt: number;
}

export function FormsPanel() {
  const [formsList, setFormsList] = useState<FormRow[]>([]);
  const [selectedForm, setSelectedForm] = useState<FormRow | null>(null);
  const [submissions, setSubmissions] = useState<SubmissionRow[]>([]);
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [notifyEmail, setNotifyEmail] = useState('');
  const [webhookUrl, setWebhookUrl] = useState('');
  const [fields, setFields] = useState<FormFieldItem[]>([
    { id: 'f1', name: 'name', label: 'Name', type: 'text', required: true },
    { id: 'f2', name: 'email', label: 'Email', type: 'email', required: true },
    { id: 'f3', name: 'message', label: 'Message', type: 'textarea', required: true },
  ]);
  const [notice, setNotice] = useState<string | null>(null);

  const loadForms = async () => {
    const res = await apiRequest<{ items: FormRow[] }>('/api/forms');
    setFormsList(res.items);
  };

  useEffect(() => {
    void loadForms();
  }, []);

  const loadSubmissions = async (form: FormRow) => {
    setSelectedForm(form);
    const res = await apiRequest<{ items: SubmissionRow[] }>(`/api/forms/${form.id}/submissions`);
    setSubmissions(res.items);
  };

  const downloadCsv = async (form: FormRow) => {
    const res = await fetch(`${API_BASE}/api/forms/${form.id}/submissions.csv`, {
      headers: { Authorization: `Bearer ${getToken() ?? ''}` },
    });
    const text = await res.text();
    const blob = new Blob([text], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${form.slug}-submissions.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-normal">Forms (Contact Form 7 & WPForms)</h1>
      {notice && (
        <div className="rounded border-l-4 border-[#00a32a] bg-white px-4 py-2 text-xs shadow-xs">
          {notice}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Form Builder */}
        <div className="space-y-3 rounded border border-[#c3c4c7] bg-white p-5 shadow-xs">
          <h2 className="text-sm font-semibold">Create New Form</h2>
          <div className="grid gap-2 md:grid-cols-2">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Form Title (e.g. Contact Us)"
              className="rounded border border-[#8c8f94] px-3 py-1.5 text-xs"
            />
            <input
              type="text"
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              placeholder="Slug (e.g. contact)"
              className="rounded border border-[#8c8f94] px-3 py-1.5 text-xs"
            />
            <input
              type="email"
              value={notifyEmail}
              onChange={(e) => setNotifyEmail(e.target.value)}
              placeholder="Notify Email (optional)"
              className="rounded border border-[#8c8f94] px-3 py-1.5 text-xs"
            />
            <input
              type="url"
              value={webhookUrl}
              onChange={(e) => setWebhookUrl(e.target.value)}
              placeholder="Webhook URL (optional)"
              className="rounded border border-[#8c8f94] px-3 py-1.5 text-xs"
            />
          </div>

          <div className="space-y-2 pt-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-600">Fields</span>
              <button
                type="button"
                onClick={() =>
                  setFields([
                    ...fields,
                    {
                      id: `f-${Date.now()}`,
                      name: `field_${fields.length + 1}`,
                      label: `Field ${fields.length + 1}`,
                      type: 'text',
                      required: false,
                    },
                  ])
                }
                className="inline-flex items-center gap-1 rounded border border-[#2271b1] px-2 py-1 text-[11px] font-semibold text-[#2271b1]"
              >
                <Plus className="h-3 w-3" />
                Add Field
              </button>
            </div>

            {fields.map((f, idx) => (
              <div key={f.id} className="grid grid-cols-[1fr_1fr_110px_auto] gap-1.5 text-xs">
                <input
                  type="text"
                  value={f.label}
                  onChange={(e) => {
                    const next = [...fields];
                    next[idx] = { ...f, label: e.target.value };
                    setFields(next);
                  }}
                  placeholder="Label"
                  className="rounded border border-slate-300 px-2 py-1"
                />
                <input
                  type="text"
                  value={f.name}
                  onChange={(e) => {
                    const next = [...fields];
                    next[idx] = { ...f, name: e.target.value };
                    setFields(next);
                  }}
                  placeholder="name"
                  className="rounded border border-slate-300 px-2 py-1 font-mono"
                />
                <select
                  value={f.type}
                  onChange={(e) => {
                    const next = [...fields];
                    next[idx] = { ...f, type: e.target.value as FormFieldItem['type'] };
                    setFields(next);
                  }}
                  className="rounded border border-slate-300 px-1.5 py-1"
                >
                  <option value="text">Text</option>
                  <option value="email">Email</option>
                  <option value="textarea">Textarea</option>
                  <option value="select">Select</option>
                  <option value="radio">Radio</option>
                  <option value="checkbox">Checkbox</option>
                  <option value="file">File (R2)</option>
                  <option value="date">Date</option>
                </select>
                <button
                  type="button"
                  onClick={() => setFields(fields.filter((_, i) => i !== idx))}
                  className="px-1 text-[#d63638]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={async () => {
              if (!title.trim()) return;
              await apiRequest('/api/forms', {
                method: 'POST',
                body: JSON.stringify({ title, slug: slug || undefined, fields, notifyEmail, webhookUrl }),
              });
              setTitle('');
              setSlug('');
              setNotice('Form created! Embed with [form id="..."] or Puck FormEmbed.');
              void loadForms();
            }}
            className="rounded bg-[#2271b1] px-4 py-2 text-xs font-semibold text-white hover:bg-[#135e96]"
          >
            Save Form
          </button>
        </div>

        {/* Forms List */}
        <div className="space-y-3 rounded border border-[#c3c4c7] bg-white p-5 shadow-xs">
          <h2 className="text-sm font-semibold">Existing Forms</h2>
          <div className="space-y-2 text-xs">
            {formsList.map((f) => (
              <div
                key={f.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 p-3"
              >
                <div>
                  <div className="font-semibold text-[#1d2327]">{f.title}</div>
                  <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                    [form id="{f.slug}"]
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void loadSubmissions(f)}
                    className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 hover:bg-slate-50"
                  >
                    <Inbox className="h-3.5 w-3.5" />
                    Entries
                  </button>
                  <button
                    type="button"
                    onClick={() => void downloadCsv(f)}
                    className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 hover:bg-slate-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    CSV
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiRequest(`/api/forms/${f.id}`, { method: 'DELETE' });
                      void loadForms();
                    }}
                    className="text-[#d63638]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
            {formsList.length === 0 && <div className="text-slate-500">No forms created yet.</div>}
          </div>
        </div>
      </div>

      {selectedForm && (
        <div className="rounded border border-[#c3c4c7] bg-white p-5 shadow-xs">
          <h2 className="mb-3 text-sm font-semibold">
            Submissions Inbox — {selectedForm.title} ({submissions.length})
          </h2>
          <div className="space-y-2 text-xs">
            {submissions.map((sub) => (
              <div key={sub.id} className="rounded border border-slate-200 bg-slate-50 p-3">
                <div className="mb-1 text-[11px] text-slate-500">
                  {new Date(sub.createdAt).toLocaleString()} · {sub.status}
                </div>
                <pre className="overflow-x-auto font-mono text-[11px] text-slate-800">
                  {sub.dataJson}
                </pre>
              </div>
            ))}
            {submissions.length === 0 && <div className="text-slate-500">No submissions yet.</div>}
          </div>
        </div>
      )}
    </div>
  );
}

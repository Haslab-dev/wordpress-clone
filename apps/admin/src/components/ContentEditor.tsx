import '@puckeditor/core/puck.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Data } from '@puckeditor/core';
import { PageBuilder } from '@wpclone/builder/editor';
import { WpEditor } from '@wpclone/editor';
import { analyzeSeo } from '@wpclone/seo';
import { ArrowLeft, ExternalLink, Save, Sparkles } from 'lucide-react';
import { API_BASE, apiRequest } from '../lib/api';

interface ContentEditorProps {
  contentId: string | null;
  contentType: 'post' | 'page';
  onBack: () => void;
}

const EMPTY_BUILDER: Data = {
  content: [],
  root: { props: { title: '' } },
};

function normalizeBuilderData(raw: Data): Data {
  return {
    ...raw,
    root: raw.root ?? { props: { title: '' } },
    content: (raw.content ?? []).map((item, idx) => ({
      ...item,
      props: {
        ...(item.props ?? {}),
        id:
          (item.props as { id?: string } | undefined)?.id ||
          `${item.type}-${idx}-${Math.random().toString(36).slice(2, 8)}`,
      },
    })),
  };
}

export function ContentEditor({ contentId, contentType, onBack }: ContentEditorProps) {
  const [activeId, setActiveId] = useState<string | null>(contentId);
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [excerpt, setExcerpt] = useState('');
  const [status, setStatus] = useState<'draft' | 'published' | 'scheduled'>('draft');
  const [editorMode, setEditorMode] = useState<'classic' | 'block' | 'builder'>('block');
  const [bodyHtml, setBodyHtml] = useState('');
  const [bodyJson, setBodyJson] = useState<string | null>(null);
  const [initialBuilderData, setInitialBuilderData] = useState<Data>(EMPTY_BUILDER);
  const builderDataRef = useRef<Data>(EMPTY_BUILDER);
  const [focusKeyword, setFocusKeyword] = useState('');
  const [metaDescription, setMetaDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(!contentId);

  useEffect(() => {
    setActiveId(contentId);
    if (!contentId) {
      builderDataRef.current = EMPTY_BUILDER;
      setInitialBuilderData(EMPTY_BUILDER);
      return;
    }
    apiRequest<{
      item: {
        title: string;
        slug: string;
        excerpt: string;
        status: 'draft' | 'published' | 'scheduled';
        editorMode: 'classic' | 'block' | 'builder';
        bodyHtml: string;
        bodyJson: string | null;
        builderJson: string | null;
      };
      seo: { focusKeyword?: string; metaDescription?: string } | null;
    }>(`/api/contents/${contentId}`)
      .then((res) => {
        setTitle(res.item.title);
        setSlug(res.item.slug);
        setExcerpt(res.item.excerpt ?? '');
        setStatus(res.item.status);
        setEditorMode(res.item.editorMode);
        setBodyHtml(res.item.bodyHtml);
        setBodyJson(res.item.bodyJson);
        if (res.item.builderJson) {
          const normalized = normalizeBuilderData(JSON.parse(res.item.builderJson) as Data);
          builderDataRef.current = normalized;
          setInitialBuilderData(normalized);
        }
        setFocusKeyword(res.seo?.focusKeyword ?? '');
        setMetaDescription(res.seo?.metaDescription ?? '');
        setLoaded(true);
      })
      .catch((err) => {
        setNotice(err instanceof Error ? err.message : 'Failed to load content');
        setLoaded(true);
      });
  }, [contentId]);

  const seoReport = useMemo(
    () =>
      analyzeSeo({
        title,
        metaDescription,
        focusKeyword,
        slug,
        bodyHtml,
      }),
    [title, metaDescription, focusKeyword, slug, bodyHtml],
  );

  const handleSave = async (overrideBuilder?: Data) => {
    setSaving(true);
    setNotice(null);
    try {
      const payload = {
        type: contentType,
        title: title || 'Untitled',
        slug: slug || undefined,
        excerpt,
        status,
        editorMode,
        bodyHtml,
        bodyJson,
        builderJson:
          editorMode === 'builder'
            ? JSON.stringify(overrideBuilder ?? builderDataRef.current)
            : null,
        seo: {
          focusKeyword,
          metaDescription,
        },
      };

      if (activeId) {
        await apiRequest(`/api/contents/${activeId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        const created = await apiRequest<{ item: { id: string; slug: string } }>('/api/contents', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setActiveId(created.item.id);
        setSlug(created.item.slug);
      }
      setNotice('Saved successfully.');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  if (!loaded) {
    return <div className="p-6 text-sm text-slate-500">Loading editor...</div>;
  }

  return (
    <div className="space-y-4">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3 shadow-xs">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            All {contentType}s
          </button>
          {slug && status === 'published' && (
            <a
              href={`/${slug}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs font-medium text-[#2271b1] hover:underline"
            >
              View {contentType}
              <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={editorMode}
            onChange={(e) => setEditorMode(e.target.value as 'classic' | 'block' | 'builder')}
            className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700"
          >
            <option value="block">Block Editor (TipTap)</option>
            <option value="classic">Classic Editor (TipTap)</option>
            <option value="builder">Visual Page Builder (Puck)</option>
          </select>

          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as 'draft' | 'published' | 'scheduled')}
            className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700"
          >
            <option value="draft">Draft</option>
            <option value="published">Published</option>
            <option value="scheduled">Scheduled</option>
          </select>

          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="inline-flex items-center gap-1.5 rounded bg-[#2271b1] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#135e96] disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? 'Saving...' : status === 'published' ? 'Update / Publish' : 'Save Draft'}
          </button>
        </div>
      </div>

      {notice && (
        <div className="rounded border-l-4 border-[#00a32a] bg-white px-4 py-2.5 text-xs font-medium text-slate-800 shadow-xs">
          {notice}
        </div>
      )}

      {editorMode === 'builder' ? (
        <div className="space-y-4">
          <div className="grid gap-3 rounded-lg border border-slate-200 bg-white p-4 shadow-xs md:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Title</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Page title..."
                className="w-full rounded border border-slate-300 px-3 py-1.5 text-sm text-slate-900"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Permalink Slug</label>
              <input
                type="text"
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                placeholder="auto-generated-from-title"
                className="w-full rounded border border-slate-300 px-3 py-1.5 text-sm text-slate-700"
              />
            </div>
          </div>

          <div className="overflow-hidden rounded-lg border border-slate-300 bg-white shadow-xs">
            <PageBuilder
              key={contentId ?? 'new-builder'}
              data={initialBuilderData}
              onChange={(next) => {
                builderDataRef.current = next;
              }}
              onPublish={(next) => {
                builderDataRef.current = next;
                void handleSave(next);
              }}
            />
          </div>
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
          {/* Left: Title + TipTap Editor + Yoast SEO */}
          <div className="space-y-4">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Add title"
              className="w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-xl font-bold text-slate-900 shadow-xs focus:border-[#2271b1] focus:outline-none"
            />

            <div className="overflow-hidden rounded-lg shadow-xs">
              <WpEditor
                mode={editorMode}
                onModeChange={(m) => setEditorMode(m)}
                initialHtml={bodyHtml}
                initialJson={bodyJson}
                onChange={({ html, json }) => {
                  setBodyHtml(html);
                  setBodyJson(json);
                }}
                onRequestMediaUrl={async () => {
                  const url = window.prompt(`Media URL (e.g. ${API_BASE}/api/media/file/...)`);
                  return url || null;
                }}
              />
            </div>

            {/* Yoast SEO Meta & Real-Time Analyzer */}
            <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-xs">
              <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                  <Sparkles className="h-4 w-4 text-[#2271b1]" />
                  Yoast SEO & Readability
                </div>
                <div className="flex gap-2 text-xs">
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-slate-700">
                    SEO: <strong>{seoReport.score}/100</strong>
                  </span>
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-slate-700">
                    Readability: <strong>{seoReport.readabilityScore}/100</strong>
                  </span>
                </div>
              </div>

              <div className="grid gap-3 md:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">
                    Focus keyphrase
                  </label>
                  <input
                    type="text"
                    value={focusKeyword}
                    onChange={(e) => setFocusKeyword(e.target.value)}
                    placeholder="e.g. cloudflare cms"
                    className="w-full rounded border border-slate-300 px-3 py-1.5 text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">
                    Meta description
                  </label>
                  <input
                    type="text"
                    value={metaDescription}
                    onChange={(e) => setMetaDescription(e.target.value)}
                    placeholder="Recommended 120–160 characters..."
                    className="w-full rounded border border-slate-300 px-3 py-1.5 text-xs text-slate-900"
                  />
                </div>
              </div>

              <div className="mt-3 grid gap-2 md:grid-cols-2">
                {[...seoReport.checks, ...seoReport.readabilityChecks].map((chk) => (
                  <div key={chk.id} className="flex items-start gap-2 text-xs text-slate-700">
                    <span
                      className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${
                        chk.status === 'good'
                          ? 'bg-emerald-500'
                          : chk.status === 'ok'
                            ? 'bg-amber-400'
                            : 'bg-rose-500'
                      }`}
                    />
                    <div>
                      <span className="font-medium">{chk.label}:</span>{' '}
                      <span className="text-slate-500">{chk.detail}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Right: WordPress Document Inspector Sidebar */}
          <aside className="space-y-4">
            <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-xs">
              <h3 className="mb-3 border-b border-slate-100 pb-2 text-xs font-semibold uppercase tracking-wider text-slate-600">
                Document Settings
              </h3>
              <div className="space-y-3 text-xs">
                <div>
                  <label className="mb-1 block font-medium text-slate-600">URL Slug</label>
                  <input
                    type="text"
                    value={slug}
                    onChange={(e) => setSlug(e.target.value)}
                    placeholder="auto-generated"
                    className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-slate-800"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-600">Excerpt</label>
                  <textarea
                    rows={4}
                    value={excerpt}
                    onChange={(e) => setExcerpt(e.target.value)}
                    placeholder="Write an optional excerpt..."
                    className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-slate-800"
                  />
                </div>
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}

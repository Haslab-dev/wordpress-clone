import { useEffect, useState } from 'react';
import {
  Archive,
  ArrowLeftRight,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  FileText,
  Flame,
  FolderOpen,
  Globe,
  Image,
  LayoutDashboard,
  LogOut,
  Mail,
  MessageSquare,
  Paintbrush,
  Plug,
  Plus,
  Search,
  Settings,
  Shield,
  ShoppingCart,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { CommercePanel } from './components/CommercePanel';
import { ContentEditor } from './components/ContentEditor';
import { FormsPanel } from './components/FormsPanel';
import { CachePanel, MailerPanel, SecurityPanel } from './components/Phase3Panels';
import { BackupPanel, MigrationPanel } from './components/Phase6Panels';
import { API_BASE, apiRequest, getToken, setToken } from './lib/api';

interface UserInfo {
  id: string;
  email: string;
  username: string;
  displayName: string;
  role: string;
}

interface HealthStatus {
  status: 'ok' | 'degraded';
  checks?: {
    d1?: { ok: boolean; tables?: number };
    r2?: { ok: boolean };
  };
}

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'posts', label: 'Posts', icon: FileText },
  { id: 'media', label: 'Media', icon: Image },
  { id: 'pages', label: 'Pages', icon: FolderOpen },
  { id: 'comments', label: 'Comments', icon: MessageSquare },
  { id: 'forms', label: 'Forms', icon: ClipboardList },
  { id: 'commerce', label: 'WooCommerce', icon: ShoppingCart },
  { id: 'menus', label: 'Appearance', icon: Paintbrush },
  { id: 'plugins', label: 'Plugins', icon: Plug },
  { id: 'users', label: 'Users', icon: Users },
  { id: 'seo', label: 'Yoast SEO', icon: Search },
  { id: 'cache', label: 'Edge Cache', icon: Flame },
  { id: 'security', label: 'Security', icon: Shield },
  { id: 'mailer', label: 'Mail SMTP', icon: Mail },
  { id: 'backup', label: 'Backup', icon: Archive },
  { id: 'migration', label: 'Migration', icon: ArrowLeftRight },
  { id: 'settings', label: 'Settings', icon: Settings },
] as const;

const PARITY_PLUGINS = [
  { name: 'Classic & Block Editor (TipTap)', pkg: '@wpclone/editor', status: 'Active', phase: 'Phase 1' },
  { name: 'Visual Page Builder (Puck)', pkg: '@wpclone/builder', status: 'Active', phase: 'Phase 2' },
  { name: 'Yoast SEO & Redirects', pkg: '@wpclone/seo', status: 'Active', phase: 'Phase 2' },
  { name: 'LiteSpeed Edge Cache', pkg: '@wpclone/cache', status: 'Active', phase: 'Phase 3' },
  { name: 'Wordfence Security', pkg: '@wpclone/security', status: 'Active', phase: 'Phase 3' },
  { name: 'WP Mail SMTP (Queues)', pkg: '@wpclone/mailer', status: 'Active', phase: 'Phase 3' },
  { name: 'Contact Form 7 & WPForms', pkg: '@wpclone/forms', status: 'Active', phase: 'Phase 4' },
  { name: 'WooCommerce', pkg: '@wpclone/commerce', status: 'Active', phase: 'Phase 5' },
  { name: 'UpdraftPlus Backup', pkg: '@wpclone/backup', status: 'Active', phase: 'Phase 6' },
  { name: 'All-in-One WP Migration', pkg: '@wpclone/migration', status: 'Active', phase: 'Phase 6' },
];

const WEB_THEMES = [
  {
    id: 'twentytwentyfive',
    name: 'Twenty Twenty-Five',
    desc: 'Clean white editorial theme with WordPress blue accents.',
    preview: ['#ffffff', '#f8fafc', '#2271b1', '#0f172a'],
  },
  {
    id: 'midnight',
    name: 'Midnight Slate',
    desc: 'Modern dark developer & SaaS theme with indigo highlights.',
    preview: ['#0b0f17', '#0f172a', '#818cf8', '#e2e8f0'],
  },
  {
    id: 'minimal-paper',
    name: 'Minimal Paper',
    desc: 'Warm off-white serif theme for writers and publications.',
    preview: ['#faf8f5', '#f3efe8', '#b45309', '#1c1917'],
  },
  {
    id: 'forest-emerald',
    name: 'Forest Emerald',
    desc: 'Fresh light canvas with deep emerald header and accents.',
    preview: ['#f8fafc', '#064e3b', '#059669', '#0f172a'],
  },
];

export function App() {
  const [activeNav, setActiveNav] = useState<string>('dashboard');
  const [user, setUser] = useState<UserInfo | null>(null);
  const [initialized, setInitialized] = useState<boolean | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  // Auth form
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [siteName, setSiteName] = useState('WordPress Clone');
  const [email, setEmail] = useState('admin@example.com');
  const [username, setUsername] = useState('admin');

  // Dashboard
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [quickTitle, setQuickTitle] = useState('');
  const [quickBody, setQuickBody] = useState('');
  const [quickMsg, setQuickMsg] = useState<string | null>(null);
  const [stats, setStats] = useState({ posts: 0, pages: 0, comments: 0 });

  // Content list & editor
  const [editing, setEditing] = useState<{ id: string | null; type: 'post' | 'page' } | null>(null);
  const [contentsList, setContentsList] = useState<
    Array<{
      id: string;
      title: string;
      slug: string;
      status: string;
      editorMode: string;
      updatedAt: number;
    }>
  >([]);
  const [searchQ, setSearchQ] = useState('');

  // Media
  const [mediaList, setMediaList] = useState<
    Array<{ id: string; filename: string; mimeType: string; url: string; sizeBytes: number }>
  >([]);

  // Comments
  const [commentsList, setCommentsList] = useState<
    Array<{ id: string; authorName: string; authorEmail: string; body: string; status: string }>
  >([]);

  // Redirects
  const [redirectsList, setRedirectsList] = useState<
    Array<{ id: string; sourcePath: string; targetUrl: string; statusCode: number }>
  >([]);
  const [newSource, setNewSource] = useState('');
  const [newTarget, setNewTarget] = useState('');

  // Menus & Theme
  const [menuJson, setMenuJson] = useState('[]');
  const [activeTheme, setActiveTheme] = useState('twentytwentyfive');
  const [themeMsg, setThemeMsg] = useState<string | null>(null);

  // Users & Settings
  const [usersList, setUsersList] = useState<
    Array<{ id: string; username: string; email: string; role: string; status: string }>
  >([]);
  const [siteTitleOpt, setSiteTitleOpt] = useState('WordPress Clone');

  useEffect(() => {
    if (window.location.pathname === '/') {
      window.history.replaceState(null, '', '/admin');
    }

    fetch(`${API_BASE}/api/health`)
      .then((r) => r.json() as Promise<HealthStatus>)
      .then(setHealth)
      .catch(() => null);

    apiRequest<{ initialized: boolean }>('/api/auth/status')
      .then((s) => setInitialized(s.initialized))
      .catch(() => setInitialized(true));

    if (getToken()) {
      apiRequest<UserInfo>('/api/auth/me')
        .then(setUser)
        .catch(() => setToken(null));
    }
  }, []);

  const loadSection = async (section: string) => {
    if (!user) return;
    if (section === 'dashboard') {
      const [p, pg, c] = await Promise.all([
        apiRequest<{ items: unknown[] }>('/api/contents?type=post&limit=100'),
        apiRequest<{ items: unknown[] }>('/api/contents?type=page&limit=100'),
        apiRequest<{ items: unknown[] }>('/api/comments'),
      ]);
      setStats({ posts: p.items.length, pages: pg.items.length, comments: c.items.length });
    } else if (section === 'posts' || section === 'pages') {
      const type = section === 'posts' ? 'post' : 'page';
      const res = await apiRequest<{
        items: Array<{
          id: string;
          title: string;
          slug: string;
          status: string;
          editorMode: string;
          updatedAt: number;
        }>;
      }>(`/api/contents?type=${type}${searchQ ? `&q=${encodeURIComponent(searchQ)}` : ''}`);
      setContentsList(res.items);
    } else if (section === 'media') {
      const res = await apiRequest<{
        items: Array<{
          id: string;
          filename: string;
          mimeType: string;
          url: string;
          sizeBytes: number;
        }>;
      }>('/api/media');
      setMediaList(res.items);
    } else if (section === 'comments') {
      const res = await apiRequest<{
        items: Array<{
          id: string;
          authorName: string;
          authorEmail: string;
          body: string;
          status: string;
        }>;
      }>('/api/comments');
      setCommentsList(res.items);
    } else if (section === 'seo') {
      const res = await apiRequest<{
        items: Array<{ id: string; sourcePath: string; targetUrl: string; statusCode: number }>;
      }>('/api/seo/redirects');
      setRedirectsList(res.items);
    } else if (section === 'menus') {
      const [menuRes, optRes] = await Promise.all([
        apiRequest<{ items: unknown[] }>('/api/menus/primary'),
        apiRequest<{ options: Record<string, unknown> }>('/api/settings/options'),
      ]);
      setMenuJson(JSON.stringify(menuRes.items, null, 2));
      setActiveTheme(String(optRes.options.active_theme ?? 'twentytwentyfive'));
    } else if (section === 'users') {
      const res = await apiRequest<{
        items: Array<{ id: string; username: string; email: string; role: string; status: string }>;
      }>('/api/settings/users');
      setUsersList(res.items);
    } else if (section === 'settings') {
      const res = await apiRequest<{ options: Record<string, unknown> }>('/api/settings/options');
      setSiteTitleOpt(String(res.options.site_title ?? 'WordPress Clone'));
    }
  };

  useEffect(() => {
    void loadSection(activeNav);
  }, [activeNav, user]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    try {
      const res = await apiRequest<{ token: string; user: UserInfo }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier, password }),
      });
      setToken(res.token);
      setUser(res.user);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Login failed');
    }
  };

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    try {
      const res = await apiRequest<{ token: string; user: UserInfo }>('/api/auth/setup', {
        method: 'POST',
        body: JSON.stringify({ siteName, email, username, password }),
      });
      setToken(res.token);
      setUser(res.user);
      setInitialized(true);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Setup failed');
    }
  };

  if (initialized === null) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f0f0f1] text-sm text-slate-600">
        Connecting to WordPress Clone...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#f0f0f1] p-4">
        <div className="mb-5 flex items-center gap-2.5">
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#2271b1] text-xl font-bold text-white shadow-sm">
            W
          </div>
          <span className="text-lg font-semibold text-[#1d2327]">WordPress Clone</span>
        </div>

        <div className="w-full max-w-sm rounded border border-[#c3c4c7] bg-white p-6 shadow-xs">
          <h1 className="text-base font-semibold text-[#1d2327]">
            {initialized ? 'Log In' : 'Famous 5-Second Install'}
          </h1>

          {authError && (
            <div className="mt-3 border-l-4 border-[#d63638] bg-rose-50 p-2.5 text-xs text-[#d63638]">
              {authError}
            </div>
          )}

          {initialized ? (
            <form onSubmit={handleLogin} className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#1d2327]">
                  Username or Email Address
                </label>
                <input
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  className="w-full rounded border border-[#8c8f94] px-3 py-1.5 text-sm focus:border-[#2271b1] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#1d2327]">Password</label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded border border-[#8c8f94] px-3 py-1.5 text-sm focus:border-[#2271b1] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="w-full rounded bg-[#2271b1] py-2 text-sm font-semibold text-white hover:bg-[#135e96]"
              >
                Log In
              </button>
            </form>
          ) : (
            <form onSubmit={handleSetup} className="mt-4 space-y-3">
              <input
                type="text"
                required
                value={siteName}
                onChange={(e) => setSiteName(e.target.value)}
                placeholder="Site Title"
                className="w-full rounded border border-[#8c8f94] px-3 py-1.5 text-sm"
              />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Admin Email"
                className="w-full rounded border border-[#8c8f94] px-3 py-1.5 text-sm"
              />
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Admin Username"
                className="w-full rounded border border-[#8c8f94] px-3 py-1.5 text-sm"
              />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                className="w-full rounded border border-[#8c8f94] px-3 py-1.5 text-sm"
              />
              <button
                type="submit"
                className="w-full rounded bg-[#2271b1] py-2 text-sm font-semibold text-white hover:bg-[#135e96]"
              >
                Install WordPress Clone
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#f0f0f1] text-[#1d2327]">
      {/* WordPress Admin Top Bar */}
      <header className="sticky top-0 z-30 flex h-9 items-center justify-between bg-[#1d2327] px-3 text-xs text-[#f0f0f1]">
        <div className="flex items-center gap-4">
          <a
            href="/"
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1.5 font-semibold text-white hover:text-[#72aee6]"
          >
            <Globe className="h-3.5 w-3.5" />
            <span>{siteTitleOpt}</span>
            <ExternalLink className="h-3 w-3 opacity-70" />
          </a>
          <button
            type="button"
            onClick={() => {
              setActiveNav('posts');
              setEditing({ id: null, type: 'post' });
            }}
            className="flex items-center gap-1 rounded px-2 py-1 hover:bg-[#2c3338] hover:text-[#72aee6]"
          >
            <Plus className="h-3.5 w-3.5" />
            New Post
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveNav('pages');
              setEditing({ id: null, type: 'page' });
            }}
            className="flex items-center gap-1 rounded px-2 py-1 hover:bg-[#2c3338] hover:text-[#72aee6]"
          >
            <Plus className="h-3.5 w-3.5" />
            New Page
          </button>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-[#c3c4c7]">
            Howdy, <strong className="text-white">{user.displayName}</strong>
          </span>
          <button
            type="button"
            onClick={() => {
              setToken(null);
              setUser(null);
            }}
            className="inline-flex items-center gap-1 rounded px-2 py-1 text-[#c3c4c7] hover:bg-[#2c3338] hover:text-white"
          >
            <LogOut className="h-3 w-3" />
            Log Out
          </button>
        </div>
      </header>

      <div className="flex flex-1">
        {/* WordPress Left Sidebar */}
        <aside className="w-48 shrink-0 bg-[#1d2327] py-2 text-[#f0f0f1]">
          <nav className="space-y-0.5">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeNav === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setEditing(null);
                    setActiveNav(item.id);
                  }}
                  className={`flex w-full items-center gap-2.5 border-l-4 px-3 py-2 text-[13px] transition ${
                    isActive
                      ? 'border-[#72aee6] bg-[#2271b1] font-semibold text-white'
                      : 'border-transparent text-[#f0f0f1] hover:bg-[#2c3338] hover:text-[#72aee6]'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Main Admin Canvas */}
        <main className="flex-1 p-5">
          {editing ? (
            <ContentEditor
              contentId={editing.id}
              contentType={editing.type}
              onBack={() => {
                setEditing(null);
                void loadSection(activeNav);
              }}
            />
          ) : activeNav === 'dashboard' ? (
            <div className="space-y-5">
              <h1 className="text-2xl font-normal text-[#1d2327]">Dashboard</h1>

              <div className="grid gap-4 lg:grid-cols-2">
                {/* At a Glance */}
                <div className="rounded border border-[#c3c4c7] bg-white p-4 shadow-xs">
                  <h2 className="mb-3 border-b border-slate-100 pb-2 text-sm font-semibold">
                    At a Glance
                  </h2>
                  <div className="grid grid-cols-2 gap-3 text-sm">
                    <button
                      type="button"
                      onClick={() => setActiveNav('posts')}
                      className="flex items-center gap-2 text-left text-[#2271b1] hover:underline"
                    >
                      <FileText className="h-4 w-4 text-slate-500" />
                      <span>{stats.posts} Posts</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveNav('pages')}
                      className="flex items-center gap-2 text-left text-[#2271b1] hover:underline"
                    >
                      <FolderOpen className="h-4 w-4 text-slate-500" />
                      <span>{stats.pages} Pages</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveNav('comments')}
                      className="flex items-center gap-2 text-left text-[#2271b1] hover:underline"
                    >
                      <MessageSquare className="h-4 w-4 text-slate-500" />
                      <span>{stats.comments} Comments</span>
                    </button>
                    <div className="flex items-center gap-2 text-slate-600">
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                      <span>
                        D1 ({health?.checks?.d1?.tables ?? 0} tables) & R2{' '}
                        {health?.checks?.r2?.ok ? 'OK' : 'Offline'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Quick Draft */}
                <div className="rounded border border-[#c3c4c7] bg-white p-4 shadow-xs">
                  <h2 className="mb-3 border-b border-slate-100 pb-2 text-sm font-semibold">
                    Quick Draft
                  </h2>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!quickTitle.trim()) return;
                      await apiRequest('/api/contents', {
                        method: 'POST',
                        body: JSON.stringify({
                          type: 'post',
                          status: 'draft',
                          title: quickTitle,
                          bodyHtml: `<p>${quickBody}</p>`,
                        }),
                      });
                      setQuickTitle('');
                      setQuickBody('');
                      setQuickMsg('Draft saved!');
                      void loadSection('dashboard');
                    }}
                    className="space-y-2.5"
                  >
                    <input
                      type="text"
                      value={quickTitle}
                      onChange={(e) => setQuickTitle(e.target.value)}
                      placeholder="Title"
                      className="w-full rounded border border-[#8c8f94] px-2.5 py-1.5 text-xs"
                    />
                    <textarea
                      rows={3}
                      value={quickBody}
                      onChange={(e) => setQuickBody(e.target.value)}
                      placeholder="What's on your mind?"
                      className="w-full rounded border border-[#8c8f94] px-2.5 py-1.5 text-xs"
                    />
                    <div className="flex items-center gap-3">
                      <button
                        type="submit"
                        className="rounded bg-[#2271b1] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#135e96]"
                      >
                        Save Draft
                      </button>
                      {quickMsg && <span className="text-xs text-emerald-700">{quickMsg}</span>}
                    </div>
                  </form>
                </div>
              </div>
            </div>
          ) : activeNav === 'posts' || activeNav === 'pages' ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <h1 className="text-2xl font-normal capitalize">{activeNav}</h1>
                  <button
                    type="button"
                    onClick={() =>
                      setEditing({ id: null, type: activeNav === 'posts' ? 'post' : 'page' })
                    }
                    className="rounded border border-[#2271b1] bg-white px-3 py-1 text-xs font-semibold text-[#2271b1] hover:bg-[#f0f6fc]"
                  >
                    Add New
                  </button>
                </div>
                <div className="flex gap-2">
                  <input
                    type="search"
                    value={searchQ}
                    onChange={(e) => setSearchQ(e.target.value)}
                    placeholder="Search (D1 FTS5)..."
                    className="rounded border border-[#8c8f94] bg-white px-2.5 py-1 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => void loadSection(activeNav)}
                    className="rounded border border-[#2271b1] bg-white px-3 py-1 text-xs text-[#2271b1] hover:bg-[#f0f6fc]"
                  >
                    Search {activeNav}
                  </button>
                </div>
              </div>

              <div className="overflow-hidden rounded border border-[#c3c4c7] bg-white shadow-xs">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#c3c4c7] bg-white text-[#1d2327]">
                      <th className="px-4 py-2.5 font-semibold">Title</th>
                      <th className="px-4 py-2.5 font-semibold">Slug</th>
                      <th className="px-4 py-2.5 font-semibold">Editor</th>
                      <th className="px-4 py-2.5 font-semibold">Status</th>
                      <th className="px-4 py-2.5 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {contentsList.map((item) => (
                      <tr key={item.id} className="hover:bg-[#f6f7f7]">
                        <td className="px-4 py-3 font-semibold text-[#2271b1]">
                          <button
                            type="button"
                            onClick={() =>
                              setEditing({
                                id: item.id,
                                type: activeNav === 'posts' ? 'post' : 'page',
                              })
                            }
                            className="hover:underline"
                          >
                            {item.title}
                          </button>
                        </td>
                        <td className="px-4 py-3 text-slate-500">/{item.slug}</td>
                        <td className="px-4 py-3">
                          <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                            {item.editorMode}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                              item.status === 'published'
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-amber-50 text-amber-700'
                            }`}
                          >
                            {item.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-3">
                            {item.status === 'published' && (
                              <a
                                href={`/${item.slug}`}
                                target="_blank"
                                rel="noreferrer"
                                className="text-[#2271b1] hover:underline"
                              >
                                View
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={async () => {
                                await apiRequest(`/api/contents/${item.id}`, { method: 'DELETE' });
                                void loadSection(activeNav);
                              }}
                              className="text-[#b32d2e] hover:underline"
                            >
                              Trash
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {contentsList.length === 0 && (
                      <tr>
                        <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                          No {activeNav} found.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ) : activeNav === 'media' ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h1 className="text-2xl font-normal">Media Library (Cloudflare R2)</h1>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded bg-[#2271b1] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#135e96]">
                  <Upload className="h-3.5 w-3.5" />
                  Add New Media File
                  <input
                    type="file"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const fd = new FormData();
                      fd.append('file', file);
                      await apiRequest('/api/media/upload', { method: 'POST', body: fd });
                      void loadSection('media');
                    }}
                  />
                </label>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-4">
                {mediaList.map((m) => (
                  <div
                    key={m.id}
                    className="rounded border border-[#c3c4c7] bg-white p-3 text-xs shadow-xs"
                  >
                    {m.mimeType.startsWith('image/') && (
                      <img
                        src={`${API_BASE}${m.url}`}
                        alt={m.filename}
                        className="mb-2 h-32 w-full rounded object-cover"
                      />
                    )}
                    <div className="truncate font-semibold text-[#1d2327]">{m.filename}</div>
                    <div className="mt-0.5 text-[11px] text-slate-500">
                      {(m.sizeBytes / 1024).toFixed(1)} KB
                    </div>
                    <div className="mt-2 flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => void navigator.clipboard.writeText(`${API_BASE}${m.url}`)}
                        className="text-[#2271b1] hover:underline"
                      >
                        Copy URL
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiRequest(`/api/media/${m.id}`, { method: 'DELETE' });
                          void loadSection('media');
                        }}
                        className="text-[#b32d2e]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : activeNav === 'plugins' ? (
            <div className="space-y-4">
              <h1 className="text-2xl font-normal">Installed First-Party Plugins</h1>
              <div className="overflow-hidden rounded border border-[#c3c4c7] bg-white shadow-xs">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#c3c4c7] bg-white">
                      <th className="px-4 py-2.5 font-semibold">Plugin</th>
                      <th className="px-4 py-2.5 font-semibold">Package</th>
                      <th className="px-4 py-2.5 font-semibold">Roadmap</th>
                      <th className="px-4 py-2.5 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {PARITY_PLUGINS.map((pl) => (
                      <tr key={pl.pkg} className={pl.status === 'Active' ? 'bg-[#f0f6fc]/50' : ''}>
                        <td className="px-4 py-3 font-semibold text-[#1d2327]">{pl.name}</td>
                        <td className="px-4 py-3 font-mono text-slate-600">{pl.pkg}</td>
                        <td className="px-4 py-3 text-slate-600">{pl.phase}</td>
                        <td className="px-4 py-3">
                          <span
                            className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                              pl.status === 'Active'
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {pl.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : activeNav === 'comments' ? (
            <div className="space-y-4">
              <h1 className="text-2xl font-normal">Comments</h1>
              <div className="space-y-2">
                {commentsList.map((cmt) => (
                  <div
                    key={cmt.id}
                    className="flex items-center justify-between rounded border border-[#c3c4c7] bg-white p-3 text-xs shadow-xs"
                  >
                    <div>
                      <div className="font-semibold">
                        {cmt.authorName} <span className="text-slate-400">({cmt.status})</span>
                      </div>
                      <div className="mt-1 text-slate-600">{cmt.body}</div>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          await apiRequest(`/api/comments/${cmt.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ status: 'approved' }),
                          });
                          void loadSection('comments');
                        }}
                        className="rounded bg-[#00a32a] px-2.5 py-1 text-white"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiRequest(`/api/comments/${cmt.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ status: 'spam' }),
                          });
                          void loadSection('comments');
                        }}
                        className="rounded bg-[#d63638] px-2.5 py-1 text-white"
                      >
                        Spam
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : activeNav === 'menus' ? (
            <div className="space-y-6">
              <div>
                <h1 className="mb-3 text-2xl font-normal">Appearance — Themes</h1>
                {themeMsg && (
                  <div className="mb-3 rounded border-l-4 border-[#00a32a] bg-white px-3 py-2 text-xs text-slate-700 shadow-xs">
                    {themeMsg}
                  </div>
                )}
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {WEB_THEMES.map((t) => {
                    const isSelected = activeTheme === t.id;
                    return (
                      <div
                        key={t.id}
                        className={`rounded border bg-white p-4 shadow-xs transition ${
                          isSelected ? 'border-[#2271b1] ring-2 ring-[#2271b1]/20' : 'border-[#c3c4c7]'
                        }`}
                      >
                        <div className="mb-3 flex h-16 overflow-hidden rounded border border-slate-200">
                          {t.preview.map((c, idx) => (
                            <div key={idx} className="flex-1" style={{ background: c }} />
                          ))}
                        </div>
                        <div className="text-sm font-semibold text-[#1d2327]">{t.name}</div>
                        <p className="mt-1 text-xs text-slate-500">{t.desc}</p>
                        <button
                          type="button"
                          onClick={async () => {
                            setActiveTheme(t.id);
                            setThemeMsg(null);
                            await apiRequest('/api/settings/options', {
                              method: 'PUT',
                              body: JSON.stringify({ options: { active_theme: t.id } }),
                            });
                            setThemeMsg(`Theme "${t.name}" activated on public site!`);
                          }}
                          className={`mt-3 w-full rounded py-1.5 text-xs font-semibold ${
                            isSelected
                              ? 'bg-[#2271b1] text-white'
                              : 'border border-[#2271b1] bg-white text-[#2271b1] hover:bg-[#f0f6fc]'
                          }`}
                        >
                          {isSelected ? 'Active Theme' : 'Activate'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-3">
                <h2 className="text-lg font-semibold">Primary Navigation Menu</h2>
                <textarea
                  rows={8}
                  value={menuJson}
                  onChange={(e) => setMenuJson(e.target.value)}
                  className="w-full rounded border border-[#c3c4c7] bg-white p-3 font-mono text-xs"
                />
                <button
                  type="button"
                  onClick={async () => {
                    await apiRequest('/api/menus/primary', {
                      method: 'PUT',
                      body: JSON.stringify({ items: JSON.parse(menuJson) }),
                    });
                  }}
                  className="rounded bg-[#2271b1] px-4 py-2 text-xs font-semibold text-white hover:bg-[#135e96]"
                >
                  Save Menu (D1 + KV)
                </button>
              </div>
            </div>
          ) : activeNav === 'seo' ? (
            <div className="space-y-4">
              <h1 className="text-2xl font-normal">Yoast SEO — 301 Redirect Manager</h1>
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={newSource}
                  onChange={(e) => setNewSource(e.target.value)}
                  placeholder="/old-path"
                  className="rounded border border-[#8c8f94] bg-white px-3 py-1.5 text-xs"
                />
                <input
                  type="text"
                  value={newTarget}
                  onChange={(e) => setNewTarget(e.target.value)}
                  placeholder="/new-path"
                  className="rounded border border-[#8c8f94] bg-white px-3 py-1.5 text-xs"
                />
                <button
                  type="button"
                  onClick={async () => {
                    await apiRequest('/api/seo/redirects', {
                      method: 'POST',
                      body: JSON.stringify({ sourcePath: newSource, targetUrl: newTarget }),
                    });
                    setNewSource('');
                    setNewTarget('');
                    void loadSection('seo');
                  }}
                  className="rounded bg-[#2271b1] px-3 py-1.5 text-xs font-semibold text-white"
                >
                  Add 301 Redirect
                </button>
              </div>
              <div className="space-y-2">
                {redirectsList.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between rounded border border-[#c3c4c7] bg-white px-3 py-2 text-xs"
                  >
                    <span>
                      <strong>{r.sourcePath}</strong> → {r.targetUrl} ({r.statusCode})
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiRequest(`/api/seo/redirects/${r.id}`, { method: 'DELETE' });
                        void loadSection('seo');
                      }}
                      className="text-[#d63638]"
                    >
                      Delete
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ) : activeNav === 'forms' ? (
            <FormsPanel />
          ) : activeNav === 'commerce' ? (
            <CommercePanel />
          ) : activeNav === 'cache' ? (
            <CachePanel />
          ) : activeNav === 'security' ? (
            <SecurityPanel />
          ) : activeNav === 'mailer' ? (
            <MailerPanel />
          ) : activeNav === 'backup' ? (
            <BackupPanel />
          ) : activeNav === 'migration' ? (
            <MigrationPanel />
          ) : activeNav === 'users' ? (
            <div className="space-y-4">
              <h1 className="text-2xl font-normal">Users</h1>
              <div className="overflow-hidden rounded border border-[#c3c4c7] bg-white shadow-xs">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#c3c4c7]">
                      <th className="px-4 py-2.5 font-semibold">Username</th>
                      <th className="px-4 py-2.5 font-semibold">Email</th>
                      <th className="px-4 py-2.5 font-semibold">Role</th>
                      <th className="px-4 py-2.5 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {usersList.map((u) => (
                      <tr key={u.id}>
                        <td className="px-4 py-2.5 font-semibold">{u.username}</td>
                        <td className="px-4 py-2.5">{u.email}</td>
                        <td className="px-4 py-2.5 capitalize">{u.role}</td>
                        <td className="px-4 py-2.5">{u.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="max-w-md space-y-3 rounded border border-[#c3c4c7] bg-white p-5 shadow-xs">
              <h1 className="text-lg font-semibold">General Settings</h1>
              <label className="block text-xs font-medium text-slate-600">Site Title</label>
              <input
                type="text"
                value={siteTitleOpt}
                onChange={(e) => setSiteTitleOpt(e.target.value)}
                className="w-full rounded border border-[#8c8f94] px-3 py-1.5 text-sm"
              />
              <button
                type="button"
                onClick={async () => {
                  await apiRequest('/api/settings/options', {
                    method: 'PUT',
                    body: JSON.stringify({ options: { site_title: siteTitleOpt } }),
                  });
                }}
                className="rounded bg-[#2271b1] px-4 py-2 text-xs font-semibold text-white"
              >
                Save Changes
              </button>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

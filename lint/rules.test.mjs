// Each rule's before-fix code (from its fix commit) must fail, and its after-fix code must pass.
// Run with `npm run test:guards`.
import { describe, it } from 'node:test';
import { RuleTester } from 'eslint';
import tseslint from 'typescript-eslint';
import { plugin } from './rules.mjs';

RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

const tester = new RuleTester({
  languageOptions: {
    parser: tseslint.parser,
    ecmaVersion: 'latest',
    sourceType: 'module',
    parserOptions: { ecmaFeatures: { jsx: true } },
  },
});
const tsx = (code) => ({ code, filename: 'Page.tsx' });

// 519b3dc: Contact and Fellowship fetched relative to the website host.
// ecef036 / 519b3dc: the church map read an unset Google Maps key.
tester.run('env-from-config', plugin.rules['env-from-config'], {
  invalid: [
    {
      ...tsx("const apiUrl = import.meta.env.VITE_API_URL || '';\nfetch(`${apiUrl}/api/public/fellowship`);"),
      errors: [{ messageId: 'useConfig' }],
    },
    {
      ...tsx('const map = <iframe src={`https://www.google.com/maps/embed/v1/place?key=${import.meta.env.VITE_GOOGLE_MAPS_API_KEY}&q=x`} />;'),
      errors: [{ messageId: 'useConfig' }],
    },
    {
      ...tsx("const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:5000';"),
      errors: [{ messageId: 'useConfig' }],
    },
  ],
  valid: [
    tsx("import { API_BASE_URL } from '../services/config';\nfetch(`${API_BASE_URL}/api/public/fellowship`);"),
    tsx("const map = <iframe src={`https://www.google.com/maps?q=${lat},${lng}&z=15&output=embed`} />;"),
    tsx("if (import.meta.env.DEV) console.log('debug');"),
  ],
});

// 0544c5d: ChurchDetails called the login-only church route, so visitors got "No token provided".
tester.run('public-calls-say-no-auth', plugin.rules['public-calls-say-no-auth'], {
  invalid: [
    { ...tsx('const getChurchById = (id: string) => api.get<Church>(`/churches/${id}`, true);'), errors: [{ messageId: 'passFalse' }] },
    { ...tsx('const getChurch = (id: string) => api.get<Church>(`/churches/public/${id}`);'), errors: [{ messageId: 'passFalse' }] },
    { ...tsx("api.post('/contact/submit', data);"), errors: [{ messageId: 'passFalse' }] },
    { ...tsx("api.delete('/remove/1', includeAuth);"), errors: [{ messageId: 'passFalse' }] },
  ],
  valid: [
    tsx('const getPublicChurchById = (id: string) => api.get<Church>(`/churches/public/${id}`, false);'),
    tsx("api.post<{ message: string }, ContactFormData>('/contact/submit', data, false);"),
    tsx("api.put('/update/1', { name: 'x' }, false);"),
    tsx("searchParams.get('type');"),
  ],
});

// 197e6be, 643cdfd: the app shell showed Coming Soon / a spinner to everyone not signed in.
tester.run('no-auth-gate-in-app-shell', plugin.rules['no-auth-gate-in-app-shell'], {
  invalid: [
    {
      ...tsx(`function AppContent() {
  const { isAuthenticated, loading, logout } = useAuth();
  if (loading) {
    return <div><Loader2 /><p>Loading...</p></div>;
  }
  if (!isAuthenticated) {
    return (
      <Routes>
        <Route path="/preview/:token" element={<Preview />} />
        <Route path="*" element={<ComingSoon />} />
      </Routes>
    );
  }
  return <Routes><Route path="/" element={<Home />} /></Routes>;
}`),
      errors: [{ messageId: 'noGate' }, { messageId: 'noGate' }],
    },
    {
      ...tsx('function AppContent() {\n  const auth = useAuth();\n  if (!auth.user) return <ComingSoon />;\n  return <Home />;\n}'),
      errors: [{ messageId: 'noGate' }],
    },
  ],
  valid: [
    tsx(`function AppContent() {
  const { isAuthenticated, logout } = useAuth();
  return (
    <div>
      <Header onLogout={logout} isAuthenticated={isAuthenticated} />
      <Routes><Route path="/" element={<Home />} /></Routes>
    </div>
  );
}`),
    tsx('function AppContent() {\n  const { logout } = useAuth();\n  const items = [1].map((n) => { if (n) return n; return 0; });\n  if (items.length === 0) return null;\n  return <Header onLogout={logout} />;\n}'),
  ],
});

// claude/fix-live-bugs: the conference map posted to /api/... on the website host, which has no API.
tester.run('api-calls-use-base-url', plugin.rules['api-calls-use-base-url'], {
  invalid: [
    {
      ...tsx("await fetch('/api/contact/conference-interest', { method: 'POST', body: JSON.stringify({ conference: code }) });"),
      errors: [{ messageId: 'useBaseUrl' }],
    },
    { ...tsx('fetch(`/api/public/fellowship?page=${page}`);'), errors: [{ messageId: 'useBaseUrl' }] },
    { ...tsx('window.fetch(`/api${path}`);'), errors: [{ messageId: 'useBaseUrl' }] },
  ],
  valid: [
    tsx("import { API_BASE_URL } from '../services/config';\nfetch(`${API_BASE_URL}/api/public/fellowship`);"),
    tsx("api.post<{ message: string }, ContactFormData>('/contact/submit', data, false);"),
    tsx("fetch('/images/logo.svg');"),
    tsx('fetch(url, config);'),
    tsx("fetch('/apidocs.json');"),
  ],
});

// claude/address-comma: fellowship cards showed ", NSW" for churches with no town.
tester.run("no-jsx-comma-join", plugin.rules["no-jsx-comma-join"], {
  invalid: [
    { ...tsx("const A = ({ c }) => <p>{c.city}, {c.state}</p>;"), errors: [{ messageId: "useJoinPlace" }] },
    { ...tsx("const A = ({ t }) => <option>{t.name}, {t.state} ({t.conference})</option>;"), errors: [{ messageId: "useJoinPlace" }] },
    { ...tsx("const A = ({ c }) => <>\n  {c.city},\n  {c.state}\n</>;"), errors: [{ messageId: "useJoinPlace" }] },
  ],
  valid: [
    tsx("const A = ({ c }) => <p>{joinPlace(c.city, c.state)}</p>;"),
    tsx("const A = ({ c }) => <p>{c.name} ({c.state})</p>;"),
    tsx("const A = ({ c }) => <p>Hello, {c.name}</p>;"),
    tsx("const A = ({ c }) => <p>{c.name}, welcome</p>;"),
  ],
});

// fix/auth-logout: with "remember me" unticked the sign-in token still went to localStorage.
tester.run('token-storage-follows-remember-me', plugin.rules['token-storage-follows-remember-me'], {
  invalid: [
    {
      ...tsx('class AuthService {\n  static setToken(token: string): void {\n    localStorage.setItem(this.TOKEN_KEY, token);\n  }\n}'),
      errors: [{ messageId: 'followRememberMe' }],
    },
    { ...tsx("localStorage.setItem('acs_token', data.token);"), errors: [{ messageId: 'followRememberMe' }] },
    { ...tsx('window.sessionStorage.setItem(TOKEN_KEY, token);'), errors: [{ messageId: 'followRememberMe' }] },
  ],
  valid: [
    tsx('(remember ? localStorage : sessionStorage).setItem(this.TOKEN_KEY, token);'),
    tsx("AuthService.setToken(data.token, credentials.rememberMe === true);"),
    tsx("localStorage.setItem('userPermissions', JSON.stringify(permissions));"),
    tsx("localStorage.getItem('acs_token');"),
  ],
});

tester.run('site-page-edits-via-auth', plugin.rules['site-page-edits-via-auth'], {
  invalid: [
    {
      ...tsx("const EDIT_PERMISSION = 'page_content.manage';\nconst canEdit = isAuthenticated && hasPermission(EDIT_PERMISSION);"),
      errors: [{ messageId: 'useCanChangeSitePages' }],
    },
    { ...tsx("if (hasPermission('page_content.manage')) showEditor();"), errors: [{ messageId: 'useCanChangeSitePages' }] },
    { ...tsx('const can = hasPermission(`page_content.manage`);'), errors: [{ messageId: 'useCanChangeSitePages' }] },
  ],
  valid: [
    tsx('const { isAuthenticated, canChangeSitePages } = useAuth();\nconst canEdit = isAuthenticated && canChangeSitePages;'),
    tsx("hasPermission('page_content.read');"),
  ],
});

// fix/owasp-links: a service website stored as "javascript:..." became a link that ran it.
tester.run('links-use-safe-url', plugin.rules['links-use-safe-url'], {
  invalid: [
    {
      ...tsx('const A = ({ website }) => <a href={website} target="_blank" rel="noopener noreferrer">{website}</a>;'),
      errors: [{ messageId: 'useSafeUrl' }],
    },
    {
      ...tsx("const A = ({ c }) => <a href={c.website.startsWith('http') ? c.website : `https://${c.website}`}>Website</a>;"),
      errors: [{ messageId: 'useSafeUrl' }],
    },
    { ...tsx('const A = ({ mapSrc }) => <iframe src={mapSrc} title="Map" />;'), errors: [{ messageId: 'useSafeUrl' }] },
    { ...tsx('const A = ({ base }) => <a href={`${base}/services`}>Services</a>;'), errors: [{ messageId: 'useSafeUrl' }] },
    { ...tsx("const A = ({ url }) => <a href={url || '#'}>Open</a>;"), errors: [{ messageId: 'useSafeUrl' }] },
    { ...tsx('const A = ({ url }) => <Button href={url}>Open</Button>;'), errors: [{ messageId: 'useSafeUrl' }] },
  ],
  valid: [
    tsx('const A = ({ website }) => <a href={safeUrl(website)} target="_blank">{website}</a>;'),
    tsx('const A = ({ mapSrc }) => <iframe src={safeUrl(mapSrc)} title="Map" />;'),
    tsx('const A = ({ phone, email }) => <><a href={`tel:${phone}`}>{phone}</a><a href={`mailto:${email}`}>{email}</a></>;'),
    tsx('const A = ({ q, t }) => <><a href={`https://www.google.com/maps/search/?api=1&query=${q}`}>Map</a><a href={`/services?type=${t}`}>More</a></>;'),
    tsx('const A = () => <a href="/contact">Contact</a>;'),
    tsx("const A = ({ url }) => <a href={url && safeUrl(url)}>Open</a>;"),
    tsx("const A = ({ url }) => <a href={safeUrl(url) ?? '#'}>Open</a>;"),
    tsx('const A = ({ imageUrl }) => <img src={imageUrl} alt="" />;'),
  ],
});

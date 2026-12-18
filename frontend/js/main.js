/* WebClient Hunter AI — client application. */
'use strict';

const DEFAULT_API_BASE = window.WCHA_RUNTIME_CONFIG?.apiBase || '';
const SESSION_KEY = 'wcha-session';
const DEMO_KEY = 'wcha-demo-mode';
const DEMO_LEADS_KEY = 'wcha-demo-leads';
const API_URL_KEY = 'wcha-api-url';
const PROFILE_KEY = 'wcha-profile';
const PREFS_KEY = 'wcha-prefs';
const COMPACT_KEY = 'wcha-compact-sidebar';
const ANIM_KEY = 'wcha-animations';
const LAST_AREA_KEY = 'wcha-last-area';

const $ = id => document.getElementById(id);
const text = (node, value = '') => { if (node) node.textContent = String(value); };
const busyLabels = new WeakMap();
function setBusy(button, busy, label = 'Working…') {
  if (!button) return;
  if (busy) {
    if (!busyLabels.has(button)) busyLabels.set(button, button.innerHTML);
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    button.classList.add('is-loading');
    button.innerHTML = `<span class="spinner" aria-hidden="true"></span><span>${label}</span>`;
    return;
  }
  button.disabled = false;
  button.removeAttribute('aria-busy');
  button.classList.remove('is-loading');
  if (busyLabels.has(button)) button.innerHTML = busyLabels.get(button);
}
const scoreClass = score => Number(score) >= 70 ? 'good' : Number(score) >= 40 ? 'avg' : 'poor';
const scoreColor = score => Number(score) >= 70 ? '#10B981' : Number(score) >= 40 ? '#F59E0B' : '#EF4444';
const statusClass = { new: 'badge-blue', contacted: 'badge-yellow', interested: 'badge-blue', proposal: 'badge-yellow', won: 'badge-green', lost: 'badge-gray' };

function getPrefs() {
  try {
    return {
      rememberArea: true,
      includeSecurity: true,
      confirmDelete: true,
      ...(JSON.parse(localStorage.getItem(PREFS_KEY) || '{}')),
    };
  } catch {
    return { rememberArea: true, includeSecurity: true, confirmDelete: true };
  }
}

function apiBase(value = localStorage.getItem(API_URL_KEY) || DEFAULT_API_BASE) {
  try {
    const url = new URL(value.trim());
    const local = ['localhost', '127.0.0.1'].includes(url.hostname);
    if (!['http:', 'https:'].includes(url.protocol) || (!local && url.protocol !== 'https:')) throw new Error('invalid');
    return url.origin;
  } catch { return DEFAULT_API_BASE; }
}

const Toast = {
  wrap: null,
  ensure() {
    if (this.wrap) return;
    this.wrap = document.querySelector('.toast-container') || document.body.appendChild(Object.assign(document.createElement('div'), { className: 'toast-container' }));
    this.wrap.setAttribute('aria-live', 'polite');
  },
  show(type, title, message = '') {
    this.ensure();
    const toast = document.createElement('div'); toast.className = `toast ${type}`; toast.setAttribute('role', 'alert');
    const icon = document.createElement('span'); icon.className = 'toast-icon'; icon.setAttribute('aria-hidden', 'true'); icon.textContent = ({ success: '✓', error: '×', info: 'i', warning: '!' })[type] || 'i';
    const body = document.createElement('div'); body.className = 'toast-body';
    const heading = document.createElement('div'); heading.className = 'toast-title'; heading.textContent = title; body.appendChild(heading);
    if (message) { const detail = document.createElement('div'); detail.className = 'toast-msg'; detail.textContent = message; body.appendChild(detail); }
    const close = document.createElement('button'); close.type = 'button'; close.className = 'toast-close'; close.textContent = '×'; close.setAttribute('aria-label', 'Dismiss notification'); close.onclick = () => toast.remove();
    toast.append(icon, body, close); this.wrap.appendChild(toast); window.setTimeout(() => toast.remove(), 4500);
  },
  success(title, message) { this.show('success', title, message); }, error(title, message) { this.show('error', title, message); },
  info(title, message) { this.show('info', title, message); }, warning(title, message) { this.show('warning', title, message); },
};
window.Toast = Toast;

const Theme = {
  init() {
    this.apply(localStorage.getItem('wcha-theme') || 'light');
    this.applyCompact(localStorage.getItem(COMPACT_KEY) === 'true');
    this.applyAnimations(localStorage.getItem(ANIM_KEY) !== 'false');
  },
  apply(theme) { const next = theme === 'dark' ? 'dark' : 'light'; document.documentElement.dataset.theme = next; localStorage.setItem('wcha-theme', next); },
  toggle() { this.apply(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'); },
  applyCompact(enabled) { document.documentElement.classList.toggle('compact-sidebar', Boolean(enabled)); localStorage.setItem(COMPACT_KEY, String(Boolean(enabled))); },
  applyAnimations(enabled) { document.documentElement.classList.toggle('no-animations', !enabled); localStorage.setItem(ANIM_KEY, String(Boolean(enabled))); },
};

const Auth = {
  session() { try { return JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null'); } catch { return null; } },
  token() { return this.session()?.token || null; }, user() { return this.session()?.user || null; }, loggedIn() { return Boolean(this.token()); },
  set(session) { sessionStorage.setItem(SESSION_KEY, JSON.stringify(session)); }, clear() { sessionStorage.removeItem(SESSION_KEY); },
  demo() { return sessionStorage.getItem(DEMO_KEY) === 'true'; }, enableDemo() { sessionStorage.setItem(DEMO_KEY, 'true'); }, clearDemo() { sessionStorage.removeItem(DEMO_KEY); },
};

const API = {
  async request(method, path, body, { timeoutMs = 30000 } = {}) {
    const base = apiBase();
    if (!base) return { ok: false, status: 0, data: null, error: 'The backend is not configured. Set the public API URL in Settings or runtime-config.js.' };
    const headers = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (Auth.token()) headers.Authorization = `Bearer ${Auth.token()}`;
    const controller = new AbortController();
    let timedOut = false;
    const timeoutId = window.setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);
    try {
      const response = await fetch(`${base}/api${path}`, { method, headers, signal: controller.signal, body: body === undefined ? undefined : JSON.stringify(body) });
      const isJson = (response.headers.get('content-type') || '').includes('application/json');
      const payload = response.status === 204 ? null : (isJson ? await response.json() : null);
      if (response.status === 401 && path !== '/auth/login') { Auth.clear(); Auth.clearDemo(); if (routeName() !== 'login') location.assign(loginTarget()); }
      return { ok: response.ok, status: response.status, data: payload, error: payload?.error || (response.ok ? '' : `Request failed (${response.status})`) };
    } catch {
      return { ok: false, status: 0, data: null, error: timedOut ? 'The request timed out while waiting for the server. Please retry in a few seconds.' : 'The backend could not be reached.' };
    } finally { window.clearTimeout(timeoutId); }
  },
  get(path, options) { return this.request('GET', path, undefined, options); }, post(path, data, options) { return this.request('POST', path, data, options); },
  patch(path, data, options) { return this.request('PATCH', path, data, options); }, delete(path, options) { return this.request('DELETE', path, undefined, options); },
};

const DEMO_LEADS = [
  { id: 'a1202e9f-6a5c-4d1f-8a0e-000000000001', name: "Murphy's Plumbing & Heating", niche: 'Plumbing', location: 'Chicago, IL', url: 'https://murphysplumbing.example', seo_score: 32, speed_score: 28, mobile_score: 45, status: 'new', notes: 'No SSL, slow load time', created_at: '2026-01-10T12:00:00.000Z' },
  { id: 'a1202e9f-6a5c-4d1f-8a0e-000000000002', name: 'Bella Vista Italian Restaurant', niche: 'Restaurant', location: 'Austin, TX', url: 'https://bellavista.example', seo_score: 41, speed_score: 55, mobile_score: 38, status: 'contacted', notes: 'Menu not mobile-friendly', created_at: '2026-01-11T12:00:00.000Z' },
  { id: 'a1202e9f-6a5c-4d1f-8a0e-000000000003', name: 'Greenleaf Landscaping Co.', niche: 'Landscaping', location: 'Denver, CO', url: 'https://greenleaf.example', seo_score: 22, speed_score: 35, mobile_score: 30, status: 'interested', notes: 'No contact form', created_at: '2026-01-12T12:00:00.000Z' },
];
const DEMO_DISCOVERY_CATALOG = {
  restaurant: [{ id: 'osm-demo-rest-1', name: 'Willow & Stone Kitchen', url: 'https://willowandstone.example', niche: 'Restaurant', source: 'OpenStreetMap demo data' }, { id: 'osm-demo-rest-2', name: 'Harbor Spice Bistro', url: 'https://harborspice.example', niche: 'Restaurant', source: 'OpenStreetMap demo data' }],
  cafe: [{ id: 'osm-demo-cafe-1', name: 'Copper Kettle Roasters', url: 'https://copperkettle.example', niche: 'Café', source: 'OpenStreetMap demo data' }],
  dentist: [{ id: 'osm-demo-dent-1', name: 'Brightside Dental Studio', url: 'https://brightsidedental.example', niche: 'Dentist', source: 'OpenStreetMap demo data' }],
  plumber: [{ id: 'osm-demo-plumb-1', name: 'Northline Plumbing Co.', url: 'https://northlineplumbing.example', niche: 'Plumber', source: 'OpenStreetMap demo data' }],
  electrician: [{ id: 'osm-demo-elec-1', name: 'Gridline Electrical Services', url: 'https://gridlineelectric.example', niche: 'Electrician', source: 'OpenStreetMap demo data' }],
  fitness: [{ id: 'osm-demo-fit-1', name: 'Ironbark Strength Club', url: 'https://ironbarkclub.example', niche: 'Gym / fitness', source: 'OpenStreetMap demo data' }],
  beauty_salon: [{ id: 'osm-demo-salon-1', name: 'Linden & Co. Studio', url: 'https://lindenco.example', niche: 'Beauty salon', source: 'OpenStreetMap demo data' }],
  hairdresser: [{ id: 'osm-demo-hair-1', name: 'Crown Cut Barber & Salon', url: 'https://crowncut.example', niche: 'Hairdresser', source: 'OpenStreetMap demo data' }],
  law_firm: [{ id: 'osm-demo-law-1', name: 'Alder & Associates LLP', url: 'https://alderlegal.example', niche: 'Law firm', source: 'OpenStreetMap demo data' }],
  real_estate: [{ id: 'osm-demo-re-1', name: 'Keystone Property Group', url: 'https://keystonehomes.example', niche: 'Real-estate agency', source: 'OpenStreetMap demo data' }],
  car_repair: [{ id: 'osm-demo-car-1', name: 'Apex Auto & Diagnostics', url: 'https://apexauto.example', niche: 'Car repair', source: 'OpenStreetMap demo data' }],
  hotel: [{ id: 'osm-demo-hotel-1', name: 'The Elmwood Inn', url: 'https://elmwoodinn.example', niche: 'Hotel', source: 'OpenStreetMap demo data' }],
};
const scoreValue = value => (value === null || value === undefined || value === '' ? null : Number(value));
const normaliseLead = lead => ({ ...lead, seoScore: scoreValue(lead.seo_score ?? lead.seoScore), speedScore: scoreValue(lead.speed_score ?? lead.speedScore), mobileScore: scoreValue(lead.mobile_score ?? lead.mobileScore), status: lead.status || 'new' });

function loadDemoLeads() {
  try {
    const saved = sessionStorage.getItem(DEMO_LEADS_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) return parsed.map(normaliseLead);
    }
  } catch {}
  return DEMO_LEADS.map(normaliseLead);
}
let demoLeads = loadDemoLeads();
function saveDemoLeads() {
  try { sessionStorage.setItem(DEMO_LEADS_KEY, JSON.stringify(demoLeads)); } catch {}
}

function demoApi(method, suffix = '', body) {
  const [route, query = ''] = suffix.split('?');
  if (method === 'GET' && route === '/search') {
    const params = new URLSearchParams(query); const niche = (params.get('niche') || '').toLowerCase(); const location = (params.get('location') || '').toLowerCase();
    const data = demoLeads.filter(lead => (!niche || (lead.niche || '').toLowerCase().includes(niche)) && (!location || (lead.location || '').toLowerCase().includes(location)));
    return { ok: true, status: 200, data: { data, total: data.length, demo: true }, error: '' };
  }
  if (method === 'GET' && (!route || route === '/')) return { ok: true, status: 200, data: { data: demoLeads, total: demoLeads.length, demo: true }, error: '' };
  const id = route.replace(/^\//, ''); const index = demoLeads.findIndex(lead => lead.id === id);
  if (method === 'GET') return index === -1 ? { ok: false, status: 404, data: null, error: 'Lead not found.' } : { ok: true, status: 200, data: { data: demoLeads[index], demo: true }, error: '' };
  if (method === 'POST' && route === '/import') {
    const created = [], skipped = [], known = new Set(demoLeads.map(lead => normaliseUrlKey(lead.url)));
    for (const entry of body?.leads || []) {
      const url = normaliseWebsite(entry.url); const key = normaliseUrlKey(url);
      if (known.has(key)) { skipped.push({ name: entry.name, url, reason: 'already in CRM' }); continue; }
      const lead = normaliseLead({ ...entry, url, id: crypto.randomUUID(), status: entry.status || 'new', notes: entry.notes || 'Imported from a free lead source.', seo_score: entry.seo_score ?? null, speed_score: entry.speed_score ?? null, mobile_score: entry.mobile_score ?? null, created_at: new Date().toISOString() });
      demoLeads.unshift(lead); known.add(key); created.push(lead);
    }
    saveDemoLeads();
    return { ok: true, status: created.length ? 201 : 200, data: { data: { created, skipped, createdCount: created.length, skippedCount: skipped.length }, demo: true }, error: '' };
  }
  if (method === 'POST' && (!route || route === '/')) {
    const lead = normaliseLead({ ...body, id: crypto.randomUUID(), created_at: new Date().toISOString() });
    demoLeads.unshift(lead); saveDemoLeads();
    return { ok: true, status: 201, data: { data: lead, demo: true }, error: '' };
  }
  if (index === -1) return { ok: false, status: 404, data: null, error: 'Lead not found.' };
  if (method === 'PATCH') {
    demoLeads[index] = normaliseLead({ ...demoLeads[index], ...body });
    saveDemoLeads();
    return { ok: true, status: 200, data: { data: demoLeads[index], demo: true }, error: '' };
  }
  if (method === 'DELETE') {
    demoLeads.splice(index, 1); saveDemoLeads();
    return { ok: true, status: 204, data: null, error: '' };
  }
  return { ok: false, status: 405, data: null, error: 'Unsupported demo operation.' };
}

async function leadApi(method, suffix = '', body) {
  if (Auth.demo()) return demoApi(method, suffix, body);
  return API.request(method, `/leads${suffix}`, body);
}
async function getLeads(suffix = '') {
  const result = await leadApi('GET', suffix);
  if (result.ok) return (result.data?.data || []).map(normaliseLead);
  throw new Error(result.error);
}

const PROTECTED_ROUTE_NAMES = new Set(['dashboard', 'search', 'reports', 'crm', 'settings']);
function routeName(pathname = location.pathname) {
  const segments = pathname.split('/').filter(Boolean);
  return (segments.at(-1) || 'index').replace(/\.html$/i, '').toLowerCase();
}
function protectedPage() { return PROTECTED_ROUTE_NAMES.has(routeName()); }
function pageTarget(cleanPath, htmlFile) { return location.pathname.toLowerCase().endsWith('.html') ? htmlFile : cleanPath; }
function loginTarget() { return pageTarget('/login', 'login.html'); }
function dashboardTarget() { return pageTarget('/dashboard', 'dashboard.html'); }
function ensureAccess() {
  if (!protectedPage()) return true;
  const query = new URLSearchParams(location.search);
  const hash = new URLSearchParams(location.hash.replace(/^#/, ''));
  if (query.get('demo') === '1' || hash.get('demo') === '1') Auth.enableDemo();
  if (!Auth.loggedIn() && !Auth.demo()) { location.replace(loginTarget()); return false; }
  return true;
}
function tag(name, className, content) { const node = document.createElement(name); if (className) node.className = className; if (content !== undefined) node.textContent = content; return node; }
function action(label, className, handler) { const node = tag('button', className, label); node.type = 'button'; node.addEventListener('click', handler); return node; }
function empty(title, detail) { const node = tag('div', 'empty-state'); node.append(tag('h3', '', title), tag('p', '', detail)); return node; }
function date(value) { return new Date(value || Date.now()).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); }

function warmApiInBackground() {
  const base = apiBase();
  const wakeNote = $('api-wake-note');
  if (!base) return;
  if (wakeNote) text(wakeNote, 'Connecting to workspace API…');
  fetch(`${base}/health`, { method: 'GET', cache: 'no-store' })
    .then(res => res.json())
    .then(data => {
      if (wakeNote && data?.status === 'ok') text(wakeNote, `API ready (v${data.version || '2.1.0'})`);
    })
    .catch(() => {
      if (wakeNote) text(wakeNote, 'API server is asleep or unreachable—demo mode works offline.');
    });
}

function initShell() {
  Theme.init();
  document.querySelectorAll('.dark-toggle').forEach(node => node.addEventListener('click', () => Theme.toggle()));
  const toggle = document.querySelector('.sidebar-toggle'), sidebar = document.querySelector('.sidebar'), overlay = document.querySelector('.sidebar-overlay');
  const close = () => { sidebar?.classList.remove('open'); overlay?.classList.remove('show'); document.body.style.overflow = ''; };
  toggle?.addEventListener('click', () => { sidebar?.classList.add('open'); overlay?.classList.add('show'); document.body.style.overflow = 'hidden'; }); overlay?.addEventListener('click', close);
  const hamburger = $('hamburger'), mobile = $('mobile-nav'); hamburger?.addEventListener('click', () => hamburger.setAttribute('aria-expanded', String(mobile?.classList.toggle('open'))));
  const user = Auth.user(); const name = Auth.demo() ? 'Demo workspace' : (user?.name || user?.email || 'Account');
  text(document.querySelector('.sidebar-user-name'), name);
  text(document.querySelector('.sidebar-user-plan'), Auth.demo() ? 'Sample mode' : (user?.company || 'Private workspace'));
  text(document.querySelector('.avatar'), name.slice(0, 2).toUpperCase());
  $('logout-btn')?.addEventListener('click', async () => { if (Auth.loggedIn()) await API.post('/auth/logout', {}); Auth.clear(); Auth.clearDemo(); location.assign(loginTarget()); });
  if (routeName() === 'index' || routeName() === 'login') warmApiInBackground();
}

function oauthCallbackUrl() { return new URL('/auth/callback', location.origin).toString(); }

async function startOAuth(provider, button) {
  const base = apiBase();
  if (!base) return Toast.error('Provider sign-in is unavailable', 'Configure the public API URL before using Google or GitHub sign-in.');
  setBusy(button, true, `Connecting to ${provider === 'google' ? 'Google' : 'GitHub'}…`);
  try {
    const url = new URL(`${base}/api/auth/oauth/${encodeURIComponent(provider)}`);
    url.searchParams.set('redirectTo', oauthCallbackUrl());
    const response = await fetch(url, { headers: { Accept: 'application/json' } });
    const payload = (response.headers.get('content-type') || '').includes('application/json') ? await response.json() : null;
    if (!response.ok || !payload?.url) return Toast.error('Provider sign-in is unavailable', payload?.error || 'Check that this provider is enabled in Supabase.');
    location.assign(payload.url);
  } catch {
    Toast.error('Provider sign-in could not start', 'Check your internet connection and public API URL.');
  } finally {
    setBusy(button, false);
  }
}

function initOAuthCallback() {
  if (routeName() !== 'callback') return;
  const title = $('oauth-callback-title'), message = $('oauth-callback-message'), actions = $('oauth-callback-actions');
  const complete = (heading, detail) => { text(title, heading); text(message, detail); actions?.removeAttribute('hidden'); };
  const params = new URLSearchParams(location.hash.replace(/^#/, ''));
  const providerError = params.get('error_description') || params.get('error');
  const accessToken = params.get('access_token');
  if (providerError) return complete('Sign-in was not completed', providerError);
  if (!accessToken) return complete('Sign-in link is invalid', 'No provider session was returned. Start sign-in again from the login page.');

  (async () => {
    const result = await API.post('/auth/session', { accessToken });
    if (!result.ok || !result.data?.token || !result.data?.user) {
      return complete('Sign-in could not be verified', result.error || 'Start sign-in again from the login page.');
    }
    Auth.clearDemo();
    Auth.set({ token: result.data.token, user: result.data.user });
    history.replaceState({}, document.title, location.pathname);
    text(title, 'Sign-in complete');
    text(message, 'Taking you to your dashboard…');
    setTimeout(() => location.replace('/dashboard'), 180);
  })().catch(() => complete('Sign-in could not be verified', 'Start sign-in again from the login page.'));
}

function activateAuthTab(panelId) {
  document.querySelectorAll('.auth-tab').forEach(node => node.classList.toggle('active', node.dataset.panel === panelId));
  document.querySelectorAll('.auth-panel').forEach(node => node.classList.toggle('active', node.id === panelId));
}

function initLogin() {
  const form = $('login-form'); if (!form) return;
  if (Auth.loggedIn() || Auth.demo()) return location.assign(dashboardTarget());
  if (new URLSearchParams(location.search).get('tab') === 'signup') activateAuthTab('signup-form');
  document.querySelectorAll('.auth-tab').forEach(tab => tab.addEventListener('click', () => activateAuthTab(tab.dataset.panel)));
  document.querySelectorAll('[data-oauth-provider]').forEach(button => button.addEventListener('click', () => startOAuth(button.dataset.oauthProvider, button)));
  form.addEventListener('submit', async event => {
    event.preventDefault(); const email = $('login-email')?.value.trim(), password = $('login-password')?.value || '';
    if (!email || !password) return Toast.warning('Enter your email and password.');
    const submit = form.querySelector('button[type="submit"]'); setBusy(submit, true, 'Signing in…');
    try {
      const result = await API.post('/auth/login', { email, password });
      if (!result.ok || !result.data?.token) return Toast.error('Sign-in failed', result.error);
      Auth.clearDemo();
      Auth.set({ token: result.data.token, user: result.data.user }); Toast.success('Signed in.'); setTimeout(() => location.assign(dashboardTarget()), 250);
    } finally { setBusy(submit, false); }
  });
  $('signup-form')?.addEventListener('submit', async event => {
    event.preventDefault(); const name = $('signup-name')?.value.trim(), email = $('signup-email')?.value.trim(), password = $('signup-password')?.value || '';
    if (!name || !email || !password) return Toast.warning('Complete every required field.'); if (password.length < 12) return Toast.warning('Use at least 12 password characters.');
    const submit = $('signup-form')?.querySelector('button[type="submit"]'); setBusy(submit, true, 'Creating account…');
    try {
      const result = await API.post('/auth/signup', { name, email, password });
      if (!result.ok) return Toast.error('Account creation failed', result.error);
      if (result.data?.autoSignedIn && result.data?.token) {
        Auth.clearDemo();
        Auth.set({ token: result.data.token, user: result.data.user });
        Toast.success('Account created', 'Signing you into your workspace…');
        return setTimeout(() => location.assign(dashboardTarget()), 250);
      }
      Toast.success('Account created', result.data?.message || 'Check your email before signing in.');
      activateAuthTab('login-form');
      if ($('login-email')) $('login-email').value = email;
    } finally { setBusy(submit, false); }
  });
}

async function initDashboard() {
  if (!$('stat-leads')) return;
  const isDemo = Auth.demo();
  if (isDemo) {
    $('demo-disclosure')?.removeAttribute('hidden');
    text($('dashboard-greeting'), 'Explore the sample workspace');
    text($('dashboard-summary'), 'This page contains fictional interface data only. Sign in to create a private workspace with your own records.');
    text($('stat-leads-label'), 'Sample leads'); text($('stat-contacted-label'), 'Sample statuses'); text($('stat-audits-label'), 'Sample audit records'); text($('stat-revenue-label'), 'Sample only');
    ['stat-leads-change', 'stat-contacted-change', 'stat-audits-change'].forEach(id => text($(id), 'Not production activity'));
    text($('stat-revenue-change'), 'No revenue estimate'); text($('recent-leads-title'), 'Sample leads — demo only');
  }
  try {
    const leads = await getLeads();
    const auditedCount = leads.filter(lead => Number.isFinite(lead.seoScore)).length;
    text($('stat-leads'), leads.length);
    text($('stat-contacted'), leads.filter(lead => ['contacted', 'interested'].includes(lead.status)).length);
    text($('stat-audits'), auditedCount);
    text($('stat-revenue'), isDemo ? '—' : String(leads.filter(lead => lead.status === 'won').length));
    const table = $('recent-leads-list'); if (!table) return; table.replaceChildren();
    if (!leads.length) { const row = document.createElement('tr'), cell = document.createElement('td'); cell.colSpan = 5; cell.appendChild(empty('No leads yet', 'Run an audit or discover businesses to begin building your pipeline.')); row.appendChild(cell); return table.appendChild(row); }
    leads.slice(0, 6).forEach(lead => {
      const row = document.createElement('tr');
      const business = document.createElement('td');
      const link = tag('a', '', lead.name);
      link.href = `reports.html?id=${encodeURIComponent(lead.id)}`;
      link.style.fontWeight = '700';
      business.append(link, tag('div', '', lead.url));
      business.lastChild.style.cssText = 'font-size:.72rem;color:var(--gray-400)';
      row.appendChild(business);
      [lead.niche || '—', lead.location || '—'].forEach(value => row.appendChild(tag('td', '', value)));
      const status = tag('td'); status.appendChild(tag('span', `badge ${statusClass[lead.status] || 'badge-gray'}`, lead.status)); row.appendChild(status);
      row.appendChild(tag('td', '', date(lead.created_at)));
      table.appendChild(row);
    });
  } catch (error) { Toast.error('Could not load dashboard', error.message); }
}

function normaliseWebsite(value) {
  const textValue = String(value || '').trim();
  const candidate = /^[a-z][a-z0-9+.-]*:/i.test(textValue) ? textValue : `https://${textValue}`;
  const parsed = new URL(candidate);
  if (!['http:', 'https:'].includes(parsed.protocol) || !parsed.hostname || parsed.username || parsed.password) throw new Error('Use a valid public HTTP or HTTPS website URL.');
  return parsed.toString();
}
function normaliseUrlKey(value) {
  const parsed = new URL(normaliseWebsite(value)); parsed.hash = ''; parsed.search = '';
  if (parsed.pathname.length > 1) parsed.pathname = parsed.pathname.replace(/\/+$/, '');
  return `${parsed.protocol}//${parsed.host}${parsed.pathname === '/' ? '' : parsed.pathname}`.toLowerCase();
}
function splitLeadRow(line, delimiter) {
  const cells = []; let cell = ''; let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (character === '"') { if (quoted && line[index + 1] === '"') { cell += '"'; index += 1; } else quoted = !quoted; }
    else if (character === delimiter && !quoted) { cells.push(cell.trim()); cell = ''; }
    else cell += character;
  }
  cells.push(cell.trim()); return cells;
}
function parseLeadRows(raw, defaults) {
  const lines = String(raw || '').split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  if (!lines.length) return [];
  const delimiter = lines[0].includes('\t') ? '\t' : lines[0].includes('|') ? '|' : ',';
  const rows = lines.map(line => splitLeadRow(line, delimiter));
  const header = rows[0].map(value => value.toLowerCase().replace(/[\s_-]/g, ''));
  const hasHeader = header.includes('name') && (header.includes('url') || header.includes('website'));
  const columns = hasHeader ? header : ['name', 'url', 'niche', 'location', 'notes'];
  return rows.slice(hasHeader ? 1 : 0).map(cells => {
    const source = Object.fromEntries(columns.map((column, index) => [column, cells[index] || '']));
    return { name: source.name || source.business || source.businessname || '', url: source.url || source.website || source.websiteurl || '', niche: source.niche || defaults.niche, location: source.location || source.city || defaults.location, notes: source.notes || '' };
  });
}

function demoDiscoverySearch(category, location) {
  const items = DEMO_DISCOVERY_CATALOG[category] || DEMO_DISCOVERY_CATALOG.restaurant;
  return {
    ok: true,
    status: 200,
    data: {
      data: {
        source: 'openstreetmap',
        demo: true,
        attribution: '© OpenStreetMap contributors',
        attributionUrl: 'https://www.openstreetmap.org/copyright',
        category: { id: category, label: items[0]?.niche || category },
        location: { query: location, displayName: location },
        prospects: items.map(item => ({ ...item, location })),
      },
    },
    error: '',
  };
}

function demoDiscoveryEnrich(url) {
  const host = new URL(normaliseWebsite(url)).hostname.replace(/^www\./i, '');
  return {
    ok: true,
    status: 200,
    data: {
      data: {
        url,
        emails: [`hello@${host}`],
        report: {
          url,
          scores: { seo: 44, speed: 39, mobile: 56, security: 45, overall: 46 },
          issues: [
            { severity: 'high', title: 'Missing Meta Description', desc: 'Sample finding in demo mode.' },
            { severity: 'medium', title: 'No Structured Data Detected', desc: 'Run a signed-in audit for live page checks.' },
          ],
          auditedAt: new Date().toISOString(),
        },
        demo: true,
      },
    },
    error: '',
  };
}

const SearchPage = {
  leads: [],
  async init() {
    if (!$('leads-container')) return;
    if (getPrefs().rememberArea && $('discovery-location') && !$('discovery-location').value) {
      $('discovery-location').value = localStorage.getItem(LAST_AREA_KEY) || '';
    }
    $('saved-filter-form')?.addEventListener('submit', event => { event.preventDefault(); this.search(); });
    $('discovery-form')?.addEventListener('submit', event => { event.preventDefault(); this.discover(); });
    $('sort-select')?.addEventListener('change', () => this.render(this.sort(this.leads)));
    $('lead-import-form')?.addEventListener('submit', event => { event.preventDefault(); this.importLeads(); });
    $('lead-csv-file')?.addEventListener('change', async event => {
      const file = event.target.files?.[0]; if (!file) return;
      if (file.size > 250000) return Toast.warning('Choose a smaller file', 'Import up to 50 leads at a time.');
      $('lead-paste').value = await file.text();
      text($('import-status'), `Loaded ${file.name}. Review the rows, then import.`);
    });
    $('download-csv-template')?.addEventListener('click', () => this.downloadTemplate());
    await this.search();
  },
  async discover() {
    const category = $('discovery-category')?.value || ''; const location = $('discovery-location')?.value.trim() || ''; const source = $('discovery-source')?.value || 'openstreetmap';
    if (!category || !location) return Toast.warning('Choose a category and city or area.');
    if (getPrefs().rememberArea) localStorage.setItem(LAST_AREA_KEY, location);
    const button = $('discovery-search-btn'); const results = $('discovery-results'); const params = new URLSearchParams({ category, location, source });
    setBusy(button, true, 'Searching real businesses…'); results?.setAttribute('aria-busy', 'true');
    try {
      const result = Auth.demo()
        ? demoDiscoverySearch(category, location)
        : await API.get(`/discovery/search?${params}`, { timeoutMs: 15000 });
      if (!result.ok) {
        this.renderDiscoveryProblem('Business search could not finish', result.error || 'Try again in a moment or use a more specific city or area.', { category, location, source });
        return Toast.error('Business search could not run', result.error);
      }
      this.renderDiscovery(result.data?.data || {});
    } finally { setBusy(button, false); results?.removeAttribute('aria-busy'); }
  },
  renderDiscoveryProblem(title, message, query) {
    const section = $('discovery-results-section'), container = $('discovery-results'); if (!container) return;
    section?.removeAttribute('hidden'); text($('discovery-results-count'), 'No new candidates were loaded. Your category and location are still ready to retry.'); text($('discovery-attribution'), '');
    container.replaceChildren();
    const state = tag('div', 'empty-state'); state.append(tag('h3', '', title), tag('p', '', message));
    const retry = action('Retry search', 'btn btn-primary btn-sm', () => {
      if ($('discovery-category')) $('discovery-category').value = query.category;
      if ($('discovery-location')) $('discovery-location').value = query.location;
      if ($('discovery-source')) $('discovery-source').value = query.source;
      this.discover();
    });
    state.append(retry); container.appendChild(state);
  },
  renderDiscovery(payload) {
    const section = $('discovery-results-section'), container = $('discovery-results'); if (!container) return;
    section?.removeAttribute('hidden'); text($('discovery-results-count'), `${(payload.prospects || []).length} website-ready business${(payload.prospects || []).length === 1 ? '' : 'es'} in ${payload.location?.displayName || payload.location?.query || 'your selected area'}`);
    const attribution = $('discovery-attribution'); if (attribution) { attribution.replaceChildren(); const label = document.createTextNode('Source: '); const link = document.createElement('a'); link.href = payload.attributionUrl || 'https://www.openstreetmap.org/copyright'; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.textContent = payload.attribution || '© OpenStreetMap contributors'; attribution.append(label, link); }
    container.replaceChildren(); const prospects = Array.isArray(payload.prospects) ? payload.prospects : [];
    if (!prospects.length) return container.appendChild(empty('No website-ready businesses found', 'Try a nearby city, a broader area, or a different category. The free source only returns mapped businesses with a public website.'));
    prospects.forEach(prospect => {
      const card = tag('article', 'glass-card discovery-card fade-in'); const top = tag('div', 'lead-card-top'), info = tag('div'); info.append(tag('div', 'lead-name', prospect.name), tag('div', 'lead-meta', `${prospect.niche || 'Business'} · ${prospect.location || 'Selected area'}`)); top.append(info, tag('span', 'badge badge-blue', payload.demo ? 'Demo result' : 'Real result'));
      const website = tag('a', 'lead-url', prospect.url); website.href = prospect.url; website.target = '_blank'; website.rel = 'noopener noreferrer'; card.append(top, website);
      const note = tag('div', 'discovery-note', 'Public website mapped in the source. Run source-labelled checks and review the homepage before deciding whether outreach is appropriate.'); const details = tag('div', 'discovery-details'); card.append(note, details);
      const actions = tag('div', 'lead-actions'); const auditLink = tag('a', 'btn btn-primary btn-sm', 'Open website checks');
      const updateAuditLink = () => {
        const q = new URLSearchParams({ url: prospect.url, name: prospect.name, niche: prospect.niche || '', location: prospect.location || '' });
        if (prospect.emails?.[0]) q.set('email', prospect.emails[0]);
        auditLink.href = `reports.html?${q}`;
      };
      updateAuditLink();
      const enrich = action('Check website & public contact', 'btn btn-secondary btn-sm', () => this.enrichDiscoveryLead(prospect, enrich, details, updateAuditLink));
      const save = action('Save to CRM', 'btn btn-secondary btn-sm', () => this.saveDiscoveryLead(prospect, save)); actions.append(enrich, auditLink, save);
      if (prospect.sourceUrl) { const source = tag('a', 'btn btn-ghost btn-sm', 'Source'); source.href = prospect.sourceUrl; source.target = '_blank'; source.rel = 'noopener noreferrer'; actions.append(source); }
      card.append(actions); container.appendChild(card);
    });
  },
  async enrichDiscoveryLead(prospect, button, details, onUpdated) {
    setBusy(button, true, 'Checking website…');
    try {
      const result = Auth.demo() ? demoDiscoveryEnrich(prospect.url) : await API.post('/discovery/enrich', { url: prospect.url });
      if (!result.ok) return Toast.error('Website check could not run', result.error);
      const data = result.data?.data || {}; prospect.emails = Array.isArray(data.emails) ? data.emails : []; prospect.report = data.report || null; details.replaceChildren();
      if (typeof onUpdated === 'function') onUpdated();
      const report = prospect.report; const contact = tag('div', 'contact-result'); contact.append(tag('strong', '', prospect.emails.length ? 'Public business contact found' : 'No generic public email found on homepage'));
      if (prospect.emails.length) { const emails = tag('div', 'contact-emails'); prospect.emails.forEach(email => { const link = tag('a', '', email); link.href = `mailto:${email}`; emails.appendChild(link); }); contact.appendChild(emails); }
      const rating = tag('div', 'rating-result'); if (report?.scores) { rating.append(tag('span', `badge ${report.scores.overall < 40 ? 'badge-red' : report.scores.overall < 60 ? 'badge-yellow' : 'badge-green'}`, `${report.scores.overall}/100 heuristic check`)); const scoreText = tag('span', '', `SEO ${report.scores.seo} · Response ${report.scores.speed} · Mobile markup ${report.scores.mobile}`); rating.appendChild(scoreText); }
      details.append(contact, rating);
      if (Array.isArray(report?.issues) && report.issues.length) { const findings = tag('div', 'rating-findings'); findings.append(tag('strong', '', 'Top audit findings')); const list = tag('ul'); report.issues.slice(0, 2).forEach(issue => list.appendChild(tag('li', '', issue.title))); findings.appendChild(list); details.appendChild(findings); }
      button.disabled = true; button.textContent = 'Checks loaded'; Toast.success('Website checks loaded', prospect.emails.length ? 'A generic public email was observed on the fetched homepage.' : 'No generic public email was observed on the fetched homepage.');
    } finally { if (!button.disabled) setBusy(button, false); }
  },
  async saveDiscoveryLead(prospect, button) {
    setBusy(button, true, 'Saving…');
    try {
      const publicEmailNote = Array.isArray(prospect.emails) && prospect.emails.length ? ` Public generic website contact: ${prospect.emails.join(', ')}.` : '';
      const scores = prospect.report?.scores;
      const result = await leadApi('POST', '/import', { leads: [{ name: prospect.name, url: prospect.url, niche: prospect.niche || 'Uncategorised', location: prospect.location || '', notes: `Found through OpenStreetMap search.${publicEmailNote}` }] });
      if (!result.ok) return Toast.error('Could not save prospect', result.error);
      const summary = result.data?.data || {}; const created = Number(summary.createdCount || 0) > 0;
      if (created && scores && summary.created?.[0]?.id && Auth.demo()) {
        await leadApi('PATCH', `/${summary.created[0].id}`, { seo_score: scores.seo, speed_score: scores.speed, mobile_score: scores.mobile });
      }
      Toast.success(created ? 'Prospect saved to CRM' : 'Already in your CRM', created ? `${prospect.name} is ready for a website audit.` : `${prospect.name}'s website was already saved.`);
      button.disabled = true; button.textContent = created ? 'Saved to CRM' : 'Already saved'; await this.search();
    } finally { if (!button.disabled) setBusy(button, false); }
  },
  sort(leads) {
    const order = $('sort-select')?.value || 'recent'; const score = (lead, key) => lead[key] === null ? 101 : lead[key];
    return [...leads].sort((a, b) => order === 'worst-seo' ? score(a, 'seoScore') - score(b, 'seoScore') : order === 'worst-speed' ? score(a, 'speedScore') - score(b, 'speedScore') : order === 'worst-mobile' ? score(a, 'mobileScore') - score(b, 'mobileScore') : new Date(b.created_at || 0) - new Date(a.created_at || 0));
  },
  async search() {
    const params = new URLSearchParams(); const niche = $('niche-input')?.value.trim(), location = $('location-input')?.value.trim(); const button = $('search-btn'); const container = $('leads-container');
    if (niche) params.set('niche', niche); if (location) params.set('location', location);
    setBusy(button, true, 'Filtering…'); container?.setAttribute('aria-busy', 'true');
    try {
      const result = await leadApi('GET', `/search${params.size ? `?${params}` : ''}`);
      if (!result.ok) return Toast.error('Could not load your CRM', result.error);
      this.leads = (result.data?.data || []).map(normaliseLead); this.render(this.sort(this.leads));
    } finally { setBusy(button, false); container?.removeAttribute('aria-busy'); }
  },
  async importLeads() {
    const status = $('import-status'); const defaults = { niche: $('import-niche')?.value.trim() || '', location: $('import-location')?.value.trim() || '' };
    const rows = parseLeadRows($('lead-paste')?.value, defaults);
    if (!rows.length) return Toast.warning('Add businesses first', 'Paste prospect rows or load a CSV file.');
    const valid = [], invalid = [], seen = new Set();
    rows.forEach((row, index) => {
      try {
        const name = String(row.name || '').trim(); if (!name || name.length > 200) throw new Error('business name is missing or too long');
        const url = normaliseWebsite(row.url); const key = normaliseUrlKey(url); if (seen.has(key)) throw new Error('duplicate website in this import');
        seen.add(key); valid.push({ name, url, niche: String(row.niche || 'Uncategorised').trim() || 'Uncategorised', location: String(row.location || '').trim(), notes: String(row.notes || '').trim() });
      } catch (error) { invalid.push(`Row ${index + 1}: ${error.message}`); }
    });
    if (!valid.length) return Toast.error('Nothing was imported', invalid.slice(0, 2).join(' · ') || 'Every row needs a business name and valid website.');
    const button = $('import-leads-btn'); setBusy(button, true, 'Importing…'); text(status, 'Checking duplicates and saving prospects…');
    try {
      const result = await leadApi('POST', '/import', { leads: valid.slice(0, 50) });
      if (!result.ok) return Toast.error('Import failed', result.error);
      const summary = result.data?.data || {}; const messages = [`${summary.createdCount || 0} saved`];
      if (summary.skippedCount) messages.push(`${summary.skippedCount} already existed`); if (invalid.length) messages.push(`${invalid.length} invalid row${invalid.length === 1 ? '' : 's'} ignored`);
      text(status, messages.join(' · ')); $('lead-paste').value = ''; $('lead-csv-file').value = ''; Toast.success('Prospects imported', messages.join(' · ')); await this.search();
    } finally { setBusy(button, false); }
  },
  downloadTemplate() {
    const csv = 'name,url,niche,location,notes\nExample Business,https://example.com,Restaurant,Greater Noida,Found in local directory\n';
    const link = document.createElement('a'); link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); link.download = 'webclient-hunter-leads-template.csv'; link.click(); URL.revokeObjectURL(link.href);
  },
  render(leads) {
    const container = $('leads-container'); if (!container) return; text($('results-count'), `${leads.length} saved prospect${leads.length === 1 ? '' : 's'}`); container.replaceChildren();
    if (!leads.length) return container.appendChild(empty('Your prospect list is empty', 'Paste a few businesses or upload a CSV above, then run website audits to find the best opportunities.'));
    leads.forEach(lead => {
      const card = tag('article', 'glass-card lead-card fade-in'); const top = tag('div', 'lead-card-top'), info = tag('div');
      info.append(tag('div', 'lead-name', lead.name), tag('div', 'lead-meta', `${lead.niche || 'Uncategorised'} · ${lead.location || 'No location'}`));
      const audited = [lead.seoScore, lead.speedScore, lead.mobileScore].every(value => Number.isFinite(value));
      top.append(info, tag('span', `badge ${audited ? (Math.round((lead.seoScore + lead.speedScore + lead.mobileScore) / 3) < 40 ? 'badge-red' : Math.round((lead.seoScore + lead.speedScore + lead.mobileScore) / 3) < 60 ? 'badge-yellow' : 'badge-green') : 'badge-gray'}`, audited ? `${Math.round((lead.seoScore + lead.speedScore + lead.mobileScore) / 3)}/100` : 'Not audited'));
      card.append(top, tag('div', 'lead-url', lead.url));
      if (!audited) card.append(tag('div', 'unaudited', 'This prospect is ready for a website audit. Audit first, then use the findings to qualify outreach.'));
      else { const scoresWrap = tag('div', 'lead-scores'); [['SEO', lead.seoScore], ['Speed', lead.speedScore], ['Mobile', lead.mobileScore]].forEach(([label, value]) => { const pill = tag('span', 'score-pill'); pill.append(tag('span', `score-dot ${scoreClass(value)}`), document.createTextNode(`${label} ${value}`)); scoresWrap.appendChild(pill); }); card.append(scoresWrap, tag('div', 'audit-summary', 'Audit complete — prioritize the lowest scores for outreach.')); }
      const actions = tag('div', 'lead-actions'); const audit = tag('a', 'btn btn-primary btn-sm', audited ? 'Re-run audit' : 'Run website audit'); audit.href = `reports.html?id=${encodeURIComponent(lead.id)}`; const crm = tag('a', 'btn btn-secondary btn-sm', 'Open CRM'); crm.href = 'crm.html'; actions.append(audit, crm); card.append(actions); container.appendChild(card);
    });
  },
};
window.quickSearch = (niche, location = '') => { if ($('niche-input')) $('niche-input').value = niche; if ($('location-input')) $('location-input').value = location; SearchPage.search(); };

let report = null, selectedLead = null, prefillContext = {};
function scores(seo, speed, mobile) {
  const values = { seo, speed, mobile };
  [['score-seo', seo], ['score-speed', speed], ['score-mobile', mobile]].forEach(([id, value]) => {
    const node = $(id); if (!node) return;
    const valid = Number.isFinite(value);
    node.textContent = valid ? value : '—';
    const circle = node.closest('.score-circle');
    if (circle) circle.className = `score-circle ${valid ? scoreClass(value) : 'avg'}`;
  });
  [['seo-label', seo], ['speed-label', speed], ['mobile-label', mobile]].forEach(([id, value]) => text($(id), Number.isFinite(value) ? `${value}/100` : '—'));
  document.querySelectorAll('.progress-fill[data-key]').forEach(node => { const value = values[node.dataset.key]; node.style.width = Number.isFinite(value) ? `${value}%` : '0%'; if (Number.isFinite(value)) { node.dataset.score = value; node.style.background = scoreColor(value); } });
}
function renderIssues(issues) {
  const list = $('dynamic-issues'); if (!list) return; list.replaceChildren();
  const visibleIssues = getPrefs().includeSecurity ? issues : issues.filter(i => !/ssl|hsts|security header/i.test(i.title || ''));
  if (!visibleIssues.length) return list.appendChild(empty('No issues detected', 'The audit returned no findings.'));
  visibleIssues.forEach(issue => {
    const item = tag('div', 'issue-item'), content = tag('div');
    content.append(tag('div', 'issue-title', issue.title), tag('div', 'issue-desc', issue.desc), tag('span', `badge ${issue.severity === 'high' ? 'badge-red' : issue.severity === 'medium' ? 'badge-yellow' : 'badge-gray'}`, issue.severity));
    item.append(tag('div', 'issue-icon', issue.severity === 'high' ? '!' : 'i'), content);
    list.appendChild(item);
  });
}
function demoReport(url) {
  let clean = url;
  try { clean = normaliseWebsite(url); } catch {}
  return {
    url: clean,
    responseTimeMs: 420,
    scores: { seo: 42, speed: 38, mobile: 54, security: 45 },
    issues: [
      { severity: 'high', title: 'Demo finding: slow response', desc: 'This sample result is shown only in explicit demo mode.' },
      { severity: 'medium', title: 'Demo finding: missing structured data', desc: 'Run a real signed-in audit for live website results.' },
    ],
  };
}
function setPageSpeedScore(id, value) { const node = $(id); if (!node) return; node.textContent = Number.isFinite(value) ? value : '—'; const circle = node.closest('.score-circle'); if (circle && Number.isFinite(value)) circle.className = `score-circle ${scoreClass(value)}`; }
function renderPageSpeedReport(pageSpeed) {
  $('pagespeed-panel')?.removeAttribute('hidden');
  setPageSpeedScore('pagespeed-performance', pageSpeed.categories?.performance);
  setPageSpeedScore('pagespeed-accessibility', pageSpeed.categories?.accessibility);
  setPageSpeedScore('pagespeed-seo', pageSpeed.categories?.seo);
  text($('pagespeed-status'), `${pageSpeed.source || 'Google PageSpeed Insights'} · ${pageSpeed.strategy || 'mobile'} lab report · ${new Date(pageSpeed.analyzedAt || Date.now()).toLocaleString()}`);
  const link = $('pagespeed-source-link'); if (link) { link.href = pageSpeed.sourceUrl || '#'; link.hidden = !pageSpeed.sourceUrl; }
  const metrics = pageSpeed.metrics || {}; const metricText = [['FCP', metrics.firstContentfulPaint], ['LCP', metrics.largestContentfulPaint], ['TBT', metrics.totalBlockingTime], ['CLS', metrics.cumulativeLayoutShift]].filter(([, value]) => value).map(([label, value]) => `${label}: ${value}`).join(' · ');
  text($('pagespeed-metrics'), [metricText, pageSpeed.limitation].filter(Boolean).join(' — '));
}

function updateAuditHeaderChips(nextReport) {
  const chips = $('audit-extra-chips');
  if (!chips || !nextReport?.scores) return;
  chips.removeAttribute('hidden');
  const secScore = Number.isFinite(nextReport.scores.security) ? `${nextReport.scores.security}/100` : '—';
  const timing = Number.isFinite(nextReport.responseTimeMs) ? `${nextReport.responseTimeMs} ms HTML fetch` : 'Sample timing';
  text($('score-security-chip'), `Security headers: ${secScore}`);
  text($('response-time-chip'), `Response timing: ${timing}`);
}

function syncSaveAuditLeadButton() {
  const btn = $('save-audit-lead-btn');
  if (!btn) return;
  if (selectedLead) {
    btn.textContent = 'Saved in CRM';
    btn.disabled = true;
  } else {
    btn.textContent = 'Save to CRM';
    btn.disabled = false;
  }
}

async function initReports() {
  if (!$('report-section')) return;
  text($('audit-date'), 'No report yet');
  const params = new URLSearchParams(location.search);
  const id = params.get('id');
  const prefilledUrl = params.get('url');
  const prefilledName = params.get('name');
  prefillContext = {
    name: prefilledName || '',
    niche: params.get('niche') || '',
    location: params.get('location') || '',
    email: params.get('email') || '',
  };

  if (id) {
    const result = await leadApi('GET', `/${encodeURIComponent(id)}`);
    if (result.ok && result.data?.data) {
      selectedLead = normaliseLead(result.data.data);
      $('audit-url-input').value = selectedLead.url;
      document.querySelectorAll('.audit-business-name').forEach(node => text(node, selectedLead.name));
      document.querySelectorAll('.audit-url').forEach(node => text(node, selectedLead.url));
      scores(selectedLead.seoScore, selectedLead.speedScore, selectedLead.mobileScore);
    }
  } else if (prefilledUrl) {
    try {
      const safeUrl = normaliseWebsite(prefilledUrl);
      $('audit-url-input').value = safeUrl;
      document.querySelectorAll('.audit-business-name').forEach(node => text(node, prefilledName || safeUrl));
      document.querySelectorAll('.audit-url').forEach(node => text(node, safeUrl));
    } catch {
      Toast.warning('The selected discovery website was invalid. Enter a valid website URL to audit.');
    }
  }
  syncSaveAuditLeadButton();

  $('audit-form')?.addEventListener('submit', async event => {
    event.preventDefault();
    const url = $('audit-url-input')?.value.trim();
    if (!url) return Toast.warning('Enter a website URL.');
    const button = $('run-audit-btn');
    setBusy(button, true, 'Checking…');
    try {
      if (Auth.demo()) {
        report = demoReport(url);
        if (selectedLead) {
          await leadApi('PATCH', `/${selectedLead.id}`, { seo_score: report.scores.seo, speed_score: report.scores.speed, mobile_score: report.scores.mobile });
        }
      } else {
        const result = await API.post('/audit', { url, ...(selectedLead ? { leadId: selectedLead.id } : {}) });
        if (!result.ok) return Toast.error('Heuristic checks could not run', result.error);
        report = result.data?.data;
      }
      document.querySelectorAll('.audit-business-name').forEach(node => text(node, selectedLead?.name || prefillContext.name || report.url));
      document.querySelectorAll('.audit-url').forEach(node => text(node, report.url));
      text($('audit-source-label'), Auth.demo() ? 'Explicit demo: sample heuristic checks' : 'Heuristic website checks');
      text($('audit-date'), `Checked ${new Date(report.auditedAt || Date.now()).toLocaleString()}`);
      scores(report.scores.seo, report.scores.speed, report.scores.mobile);
      updateAuditHeaderChips(report);
      renderIssues(report.issues || []);
      Toast.success('Heuristic checks complete.');
    } finally { setBusy(button, false); }
  });

  $('run-pagespeed-btn')?.addEventListener('click', async () => {
    const url = $('audit-url-input')?.value.trim();
    if (!url) return Toast.warning('Enter a website URL first.');
    if (Auth.demo()) return Toast.info('PageSpeed is available after signing in', 'The sample preview does not call external data services.');
    const button = $('run-pagespeed-btn');
    setBusy(button, true, 'Requesting PageSpeed…');
    try {
      const result = await API.post('/audit/pagespeed', { url, ...(selectedLead ? { leadId: selectedLead.id } : {}) });
      if (!result.ok) return Toast.error('PageSpeed report could not run', result.error);
      renderPageSpeedReport(result.data?.data || {});
      Toast.success('PageSpeed report loaded.');
    } finally { setBusy(button, false); }
  });

  $('save-audit-lead-btn')?.addEventListener('click', async () => {
    if (selectedLead) return;
    const rawUrl = report?.url || $('audit-url-input')?.value.trim();
    if (!rawUrl) return Toast.warning('Enter or audit a website URL first.');
    let cleanUrl;
    try { cleanUrl = normaliseWebsite(rawUrl); } catch (err) { return Toast.error('Invalid website URL', err.message); }
    const button = $('save-audit-lead-btn');
    setBusy(button, true, 'Saving…');
    try {
      const host = new URL(cleanUrl).hostname.replace(/^www\./i, '');
      const payload = {
        name: prefillContext.name || host,
        url: cleanUrl,
        niche: prefillContext.niche || 'Website Audit',
        location: prefillContext.location || '',
        notes: prefillContext.email ? `Public email: ${prefillContext.email}` : 'Added from Website Checks.',
        ...(report?.scores ? {
          seo_score: report.scores.seo,
          speed_score: report.scores.speed,
          mobile_score: report.scores.mobile,
        } : {}),
      };
      const result = await leadApi('POST', '/', payload);
      if (!result.ok || !result.data?.data) return Toast.error('Could not save lead', result.error);
      selectedLead = normaliseLead(result.data.data);
      Toast.success('Saved to CRM', `${selectedLead.name} was added to your CRM pipeline.`);
    } finally {
      setBusy(button, false);
      syncSaveAuditLeadButton();
    }
  });
}

function demoOutreachTemplate({ businessName, url, issues, scores: s, senderName, senderCompany, tone }) {
  const domain = new URL(normaliseWebsite(url)).hostname.replace(/^www\./i, '');
  const issue = issues?.[0]?.title?.toLowerCase() || 'a couple of on-page SEO and speed items';
  const sign = senderCompany ? `${senderName}\n${senderCompany}` : senderName;
  if (tone === 'direct') {
    return `Subject: ${domain} — 1 fix worth checking\n\nHi ${businessName} team,\n\nI reviewed ${domain} and noticed ${issue}. Cleaning this up helps visitors and search crawlers parse the site reliably.\n\nWant me to send over the quick 1-page checklist?\n\nBest,\n${sign}`;
  }
  if (tone === 'technical') {
    return `Subject: Quick technical review of ${domain}\n\nHi ${businessName} team,\n\nOn ${domain} (SEO ${s.seo}/100, Response ${s.speed}/100, Mobile ${s.mobile}/100), I observed ${issue}.\n\nHappy to share the exact markup and header notes if helpful.\n\nBest,\n${sign}`;
  }
  return `Subject: Quick website note for ${businessName}\n\nHi ${businessName} team,\n\nI reviewed ${domain} today and noticed ${issue}. Fixing it is straightforward without changing your brand.\n\nWould a concise written breakdown be useful?\n\nBest,\n${sign}`;
}

window.loadDemoReport = () => {
  if (!Auth.demo()) return Toast.info('Open the explicit demo to view a sample report.');
  report = demoReport($('audit-url-input')?.value.trim() || 'https://example.com');
  scores(report.scores.seo, report.scores.speed, report.scores.mobile);
  updateAuditHeaderChips(report);
  renderIssues(report.issues);
  Toast.success('Demo report loaded.');
};

window.generateOutreach = async () => {
  const modal = $('outreach-modal'), output = $('outreach-text');
  if (!report) return Toast.warning('Run heuristic checks first so outreach uses verified website findings.');
  if (!modal || !output) return;
  modal.classList.add('open');
  const tone = $('outreach-tone')?.value || 'consultative';
  const providerLabel = $('outreach-provider-label');
  const mailLink = $('mailto-outreach-link');
  const setOutreachText = value => { if ('value' in output) output.value = value; else output.textContent = value; };
  setOutreachText('Drafting outreach…');

  const user = Auth.user();
  const profile = (() => { try { return JSON.parse(localStorage.getItem(PROFILE_KEY) || '{}'); } catch { return {}; } })();
  const businessName = selectedLead?.name || prefillContext.name || new URL(report.url).hostname.replace(/^www\./i, '');
  const senderName = profile.name || user?.name || user?.email || 'Your Name';
  const senderCompany = profile.company || user?.company || '';

  let draft = '';
  if (Auth.demo()) {
    draft = demoOutreachTemplate({ businessName, url: report.url, issues: report.issues, scores: report.scores, senderName, senderCompany, tone });
    if (providerLabel) text(providerLabel, 'Demo composer · grounded in sample audit findings.');
  } else {
    const result = await API.post('/outreach/generate', {
      businessName,
      url: report.url,
      senderName,
      senderCompany,
      tone,
      scores: { seo: report.scores.seo, speed: report.scores.speed, mobile: report.scores.mobile },
      issues: report.issues || [],
      ...(selectedLead ? { leadId: selectedLead.id } : {}),
    });
    if (!result.ok) {
      setOutreachText('');
      return Toast.error('Could not generate outreach', result.error);
    }
    draft = result.data?.data?.email || '';
    const provider = result.data?.data?.provider || 'audit-composer';
    if (providerLabel) text(providerLabel, `Generated via ${provider} · review every detail before sending.`);
  }

  setOutreachText(draft);
  if (mailLink) {
    const subjectMatch = draft.match(/^Subject:\s*(.+)$/mi);
    const subject = subjectMatch?.[1]?.trim() || `Website notes for ${businessName}`;
    const body = draft.replace(/^Subject:\s*.+\r?\n+/mi, '');
    const emailTo = prefillContext.email || '';
    mailLink.href = `mailto:${encodeURIComponent(emailTo)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    mailLink.hidden = false;
  }
};

window.copyOutreach = () => {
  const output = $('outreach-text');
  const value = ('value' in (output || {}) ? output.value : output?.textContent || '').trim();
  if (!value) return Toast.warning('There is no email to copy.');
  navigator.clipboard.writeText(value).then(() => Toast.success('Draft copied.')).catch(() => Toast.error('Copy failed', 'Select the text and copy it manually.'));
};

function escapeCsvCell(value) {
  let str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) str = `'${str}`;
  return `"${str.replace(/"/g, '""')}"`;
}

const CRM = {
  filter: 'all', editId: null,
  async init() {
    if (!$('crm-table-body')) return;
    $('modal-save-btn')?.addEventListener('click', () => this.save());
    $('modal-cancel-btn')?.addEventListener('click', () => this.close());
    $('modal-cancel-btn2')?.addEventListener('click', () => this.close());
    $('add-lead-btn')?.addEventListener('click', () => this.openCreate());
    $('export-crm-btn')?.addEventListener('click', () => this.exportCsv());
    $('crm-search-input')?.addEventListener('input', event => document.querySelectorAll('#crm-table-body tr').forEach(row => { row.hidden = !row.textContent.toLowerCase().includes(event.target.value.toLowerCase()); }));
    document.querySelectorAll('.filter-btn').forEach(node => node.addEventListener('click', async () => { this.filter = node.dataset.filter || 'all'; document.querySelectorAll('.filter-btn').forEach(item => item.classList.remove('active')); node.classList.add('active'); await this.render(); }));
    await this.render(); await this.updateStats();
  },
  async list() { return getLeads(); },
  async updateStats() { try { const leads = await this.list(); text($('crm-stat-total'), leads.length); text($('crm-stat-contacted'), leads.filter(lead => lead.status === 'contacted').length); text($('crm-stat-proposal'), leads.filter(lead => lead.status === 'proposal').length); text($('crm-stat-won'), leads.filter(lead => lead.status === 'won').length); } catch {} },
  async exportCsv() {
    try {
      const leads = await this.list();
      if (!leads.length) return Toast.warning('Nothing to export', 'Add or import leads before exporting.');
      const header = ['Name', 'URL', 'Niche', 'Location', 'Status', 'SEO Score', 'Speed Score', 'Mobile Score', 'Notes', 'Added'];
      const rows = leads.map(lead => [
        lead.name, lead.url, lead.niche, lead.location, lead.status,
        lead.seoScore ?? '', lead.speedScore ?? '', lead.mobileScore ?? '',
        lead.notes, lead.created_at || '',
      ].map(escapeCsvCell).join(','));
      const csv = [header.join(','), ...rows].join('\n');
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      link.download = `webclient-hunter-crm-${new Date().toISOString().slice(0, 10)}.csv`;
      link.click();
      URL.revokeObjectURL(link.href);
      Toast.success('CRM exported', `${leads.length} lead${leads.length === 1 ? '' : 's'} exported to CSV.`);
    } catch (error) { Toast.error('Export failed', error.message); }
  },
  async render() { const body = $('crm-table-body'); if (!body) return; body.replaceChildren(); try { let leads = await this.list(); if (this.filter !== 'all') leads = leads.filter(lead => lead.status === this.filter); if (!leads.length) { const row = document.createElement('tr'), cell = document.createElement('td'); cell.colSpan = 7; cell.appendChild(empty('No leads', 'Run an audit or import prospects to start your pipeline.')); row.appendChild(cell); return body.appendChild(row); } leads.forEach(lead => body.appendChild(this.row(lead))); } catch (error) { const row = document.createElement('tr'), cell = document.createElement('td'); cell.colSpan = 7; cell.appendChild(empty('Could not load leads', error.message)); row.appendChild(cell); body.appendChild(row); } },
  row(lead) {
    const row = document.createElement('tr'), business = tag('td');
    business.append(tag('div', '', lead.name), tag('div', '', lead.url));
    business.firstChild.style.cssText = 'font-weight:600;color:var(--gray-900)';
    business.lastChild.style.cssText = 'font-size:.72rem;color:var(--gray-400)';
    row.appendChild(business);
    row.append(tag('td', '', lead.niche || '—'), tag('td', '', lead.location || '—'));
    const status = document.createElement('select'); status.className = 'form-select';
    ['new', 'contacted', 'interested', 'proposal', 'won', 'lost'].forEach(value => { const option = tag('option', '', value[0].toUpperCase() + value.slice(1)); option.value = value; option.selected = value === lead.status; status.appendChild(option); });
    status.addEventListener('change', () => this.change(lead.id, { status: status.value }));
    const statusCell = tag('td'); statusCell.appendChild(status); row.appendChild(statusCell);
    const note = tag('td', '', lead.notes || '—'); note.title = lead.notes || ''; row.appendChild(note);
    const score = tag('td');
    if (Number.isFinite(lead.seoScore)) {
      score.appendChild(tag('span', `badge ${lead.seoScore < 40 ? 'badge-red' : lead.seoScore < 60 ? 'badge-yellow' : 'badge-green'}`, `${lead.seoScore}/100`));
    } else {
      score.appendChild(tag('span', 'badge badge-gray', 'Not audited'));
    }
    row.appendChild(score);
    const actions = tag('td'), wrap = tag('div', 'action-btns');
    const edit = action('Edit', 'btn btn-sm btn-secondary', () => this.open(lead));
    const audit = tag('a', 'btn btn-sm btn-secondary', 'Audit'); audit.href = `reports.html?id=${encodeURIComponent(lead.id)}`;
    const remove = action('Delete', 'btn btn-sm btn-danger', () => this.remove(lead.id));
    wrap.append(edit, audit, remove); actions.appendChild(wrap); row.appendChild(actions);
    return row;
  },
  async change(id, patch) { const result = await leadApi('PATCH', `/${id}`, patch); if (!result.ok) return Toast.error('Could not update lead', result.error); await this.updateStats(); Toast.success('Lead updated.'); },
  openCreate() {
    this.editId = null;
    text($('edit-modal-title'), 'Add New Lead');
    $('edit-url-group')?.removeAttribute('hidden');
    $('edit-name').value = '';
    $('edit-url').value = '';
    $('edit-niche').value = '';
    $('edit-location').value = '';
    $('edit-status').value = 'new';
    $('edit-notes').value = '';
    $('edit-modal')?.classList.add('open');
  },
  open(lead) {
    this.editId = lead.id;
    text($('edit-modal-title'), 'Edit Lead');
    $('edit-url-group')?.setAttribute('hidden', '');
    $('edit-name').value = lead.name;
    $('edit-niche').value = lead.niche || '';
    $('edit-location').value = lead.location || '';
    $('edit-status').value = lead.status;
    $('edit-notes').value = lead.notes || '';
    $('edit-modal')?.classList.add('open');
  },
  close() { $('edit-modal')?.classList.remove('open'); this.editId = null; },
  async save() {
    const name = $('edit-name')?.value.trim();
    if (!name) return Toast.warning('A lead name is required.');
    const niche = $('edit-niche')?.value.trim() || 'Uncategorised';
    const location = $('edit-location')?.value.trim() || '';
    const status = $('edit-status')?.value || 'new';
    const notes = $('edit-notes')?.value.trim() || '';
    if (!this.editId) {
      let cleanUrl;
      try { cleanUrl = normaliseWebsite($('edit-url')?.value); } catch (err) { return Toast.warning('Valid URL required', err.message); }
      const result = await leadApi('POST', '/', { name, url: cleanUrl, niche, location, status, notes });
      if (!result.ok) return Toast.error('Could not create lead', result.error);
      this.close(); await this.render(); await this.updateStats();
      return Toast.success('Lead created.');
    }
    const result = await leadApi('PATCH', `/${this.editId}`, { name, niche, location, status, notes });
    if (!result.ok) return Toast.error('Could not save lead', result.error);
    this.close(); await this.render(); await this.updateStats(); Toast.success('Lead saved.');
  },
  async remove(id) {
    if (getPrefs().confirmDelete && !confirm('Delete this lead permanently?')) return;
    const result = await leadApi('DELETE', `/${id}`);
    if (!result.ok) return Toast.error('Could not delete lead', result.error);
    await this.render(); await this.updateStats(); Toast.success('Lead deleted.');
  },
};
window.CRM = CRM;

function initSettings() {
  if (!$('settings-content')) return;
  const activatePanel = panelId => {
    document.querySelectorAll('.settings-nav-item').forEach(item => item.classList.toggle('active', item.dataset.panel === panelId));
    document.querySelectorAll('.settings-panel').forEach(panel => panel.classList.toggle('active', panel.id === panelId));
  };
  document.querySelectorAll('.settings-nav-item[data-panel]').forEach(item => item.addEventListener('click', () => activatePanel(item.dataset.panel)));
  document.querySelectorAll('[data-open-panel]').forEach(link => link.addEventListener('click', event => { event.preventDefault(); activatePanel(link.dataset.openPanel); }));

  let profile = {}; try { profile = JSON.parse(localStorage.getItem(PROFILE_KEY) || '{}'); } catch {}
  const user = Auth.user() || {};
  ['name', 'email', 'company', 'website'].forEach(field => { if ($(`s-${field}`)) $(`s-${field}`).value = profile[field] || user[field] || ''; });
  const headingName = Auth.demo() ? 'Demo workspace' : (profile.name || user.name || user.email || 'Your workspace');
  text($('settings-profile-heading'), headingName);
  text($('settings-avatar'), headingName.slice(0, 2).toUpperCase());

  $('save-profile-btn')?.addEventListener('click', async () => {
    const next = {}; ['name', 'email', 'company', 'website'].forEach(field => { next[field] = $(`s-${field}`)?.value.trim() || ''; });
    if (!next.name) return Toast.warning('A profile name is required.');
    if (Auth.demo()) { localStorage.setItem(PROFILE_KEY, JSON.stringify(next)); return Toast.success('Demo profile saved locally.'); }
    const result = await API.patch('/auth/profile', { name: next.name, company: next.company, website: next.website });
    if (!result.ok) return Toast.error('Could not save profile', result.error);
    const session = Auth.session(); if (session) { session.user = { ...session.user, ...result.data.data }; Auth.set(session); }
    localStorage.setItem(PROFILE_KEY, JSON.stringify(next)); Toast.success('Profile saved.');
  });

  $('update-password-btn')?.addEventListener('click', async () => {
    if (Auth.demo()) return Toast.info('Demo mode', 'Sign in with a real account to manage passwords.');
    const newPassword = $('s-new-pw')?.value || '';
    const confirmPassword = $('s-confirm-pw')?.value || '';
    if (newPassword.length < 12) return Toast.warning('Password too short', 'Use at least 12 characters.');
    if (newPassword !== confirmPassword) return Toast.warning('Passwords do not match.');
    const button = $('update-password-btn'); setBusy(button, true, 'Updating…');
    try {
      const result = await API.post('/auth/password', { newPassword });
      if (!result.ok) return Toast.error('Could not update password', result.error);
      $('s-new-pw').value = ''; $('s-confirm-pw').value = '';
      Toast.success('Password updated.');
    } finally { setBusy(button, false); }
  });

  $('save-api-btn')?.addEventListener('click', () => { const entered = $('backend-url')?.value.trim() || ''; const next = apiBase(entered); if (entered && next === DEFAULT_API_BASE && entered.replace(/\/$/, '') !== DEFAULT_API_BASE) return Toast.error('Invalid backend URL', 'Use HTTPS, or HTTP only for localhost.'); localStorage.setItem(API_URL_KEY, next); Toast.success('Backend URL saved', 'Reload to use the new backend.'); });
  $('test-api-btn')?.addEventListener('click', async () => { const base = apiBase(); if (!base) return Toast.error('Backend not configured', 'Set the HTTPS API URL before testing the connection.'); try { const response = await fetch(`${base}/health`); const data = await response.json(); if (response.ok && data.status === 'ok') Toast.success('Backend connected', `Version ${data.version}`); else Toast.error('Backend unavailable.'); } catch { Toast.error('Backend unavailable', 'Check the configured URL.'); } });

  if ($('backend-url')) $('backend-url').value = apiBase();
  const dark = $('dark-mode-toggle'); if (dark) { dark.checked = document.documentElement.dataset.theme === 'dark'; dark.addEventListener('change', event => Theme.apply(event.target.checked ? 'dark' : 'light')); }
  const compact = $('compact-sidebar-toggle'); if (compact) { compact.checked = document.documentElement.classList.contains('compact-sidebar'); compact.addEventListener('change', event => Theme.applyCompact(event.target.checked)); }
  const anim = $('animations-toggle'); if (anim) { anim.checked = !document.documentElement.classList.contains('no-animations'); anim.addEventListener('change', event => Theme.applyAnimations(event.target.checked)); }

  const prefs = getPrefs();
  if ($('pref-remember-area')) $('pref-remember-area').checked = prefs.rememberArea;
  if ($('pref-include-security')) $('pref-include-security').checked = prefs.includeSecurity;
  if ($('pref-confirm-delete')) $('pref-confirm-delete').checked = prefs.confirmDelete;
  $('save-notifications-btn')?.addEventListener('click', () => {
    const nextPrefs = {
      rememberArea: Boolean($('pref-remember-area')?.checked),
      includeSecurity: Boolean($('pref-include-security')?.checked),
      confirmDelete: Boolean($('pref-confirm-delete')?.checked),
    };
    localStorage.setItem(PREFS_KEY, JSON.stringify(nextPrefs));
    Toast.success('Preferences saved.');
  });

  getLeads().then(leads => {
    text($('workspace-leads-count'), leads.length);
    text($('workspace-audited-count'), leads.filter(lead => Number.isFinite(lead.seoScore)).length);
  }).catch(() => undefined);

  $('export-workspace-btn')?.addEventListener('click', async () => {
    try {
      const leads = await getLeads();
      const snapshot = { exportedAt: new Date().toISOString(), demo: Auth.demo(), leads };
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' }));
      link.download = `webclient-hunter-backup-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      URL.revokeObjectURL(link.href);
      Toast.success('Workspace exported.');
    } catch (error) { Toast.error('Export failed', error.message); }
  });

  $('clear-leads-btn')?.addEventListener('click', async () => {
    if (!confirm('Delete every lead in this workspace? This cannot be undone.')) return;
    try {
      const leads = await getLeads();
      const results = await Promise.all(leads.map(lead => leadApi('DELETE', `/${lead.id}`)));
      const failed = results.find(result => !result.ok);
      if (failed) return Toast.error('Could not clear all leads', failed.error);
      text($('workspace-leads-count'), 0);
      text($('workspace-audited-count'), 0);
      Toast.success('All leads cleared.');
    } catch (error) { Toast.error('Could not clear all leads', error.message); }
  });

  $('reset-local-btn')?.addEventListener('click', () => {
    localStorage.removeItem(API_URL_KEY);
    localStorage.removeItem(PROFILE_KEY);
    localStorage.removeItem(PREFS_KEY);
    localStorage.removeItem(COMPACT_KEY);
    localStorage.removeItem(ANIM_KEY);
    localStorage.removeItem(LAST_AREA_KEY);
    sessionStorage.removeItem(DEMO_LEADS_KEY);
    demoLeads = DEMO_LEADS.map(normaliseLead);
    Theme.init();
    Toast.success('Local preferences and demo data reset.');
  });
}

document.addEventListener('DOMContentLoaded', () => { Theme.init(); initOAuthCallback(); initLogin(); if (!ensureAccess()) return; initShell(); initDashboard(); SearchPage.init(); initReports(); CRM.init(); initSettings(); });

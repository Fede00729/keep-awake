(() => {
  'use strict';

  // Mantiene Teams en "Disponible" con la API oficial de presencia de Microsoft Graph.
  // La web abre su propia sesión de presencia (setPresence) y la renueva cada 2 minutos.
  // Microsoft agrega las sesiones con la precedencia DoNotDisturb > Busy > Available > Away,
  // así que gana a la sesión "Away" que Teams pone por inactividad, pero no a reuniones ni a No molestar.
  // Login: OAuth 2.0 authorization code + PKCE directo contra Entra (app tipo SPA, sin backend).

  const cfg = window.KEEP_AWAKE_CONFIG || {};
  const CLIENT_ID = cfg.clientId || '';
  const AUTH = `https://login.microsoftonline.com/${cfg.tenant || 'organizations'}/oauth2/v2.0`;
  const GRAPH = 'https://graph.microsoft.com/v1.0';
  const SCOPES = 'https://graph.microsoft.com/Presence.ReadWrite offline_access openid profile';
  const REDIRECT_URI = location.origin + location.pathname;
  const HEARTBEAT_MS = 2 * 60 * 1000;
  const EXPIRATION = 'PT10M';

  const LABELS = {
    Available: 'Disponible', AvailableIdle: 'Disponible', Away: 'Ausente', BeRightBack: 'Vuelvo enseguida',
    Busy: 'Ocupado', BusyIdle: 'Ocupado', DoNotDisturb: 'No molestar', Offline: 'Desconectado',
    PresenceUnknown: 'Desconocido',
  };

  const $ = (id) => document.getElementById(id);
  const ui = {
    setup: $('ms-setup'), signedOut: $('ms-signed-out'), signedIn: $('ms-signed-in'),
    login: $('ms-login'), logout: $('ms-logout'), account: $('ms-account'),
    state: $('ms-state'), error: $('ms-error'), line: $('teams-line'),
  };

  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sin storage */ } },
    del(k) { try { localStorage.removeItem(k); } catch { /* sin storage */ } },
  };

  let auth = store.get('ka.auth'); // { refreshToken, oid, name } + accessToken/expiresAt en memoria
  let enabled = false;
  let timer = 0;
  let presence = null;   // último availability leído
  let lastOk = 0;

  // ---------- OAuth (PKCE) ----------

  const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const randomString = (n) => b64url(crypto.getRandomValues(new Uint8Array(n)));
  const parseJwt = (t) => JSON.parse(new TextDecoder().decode(
    Uint8Array.from(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))));

  async function login() {
    const verifier = randomString(48);
    const state = randomString(16);
    try { sessionStorage.setItem('ka.pkce', JSON.stringify({ verifier, state })); } catch { /* sin storage */ }
    const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
    const params = new URLSearchParams({
      client_id: CLIENT_ID, response_type: 'code', response_mode: 'query', redirect_uri: REDIRECT_URI,
      scope: SCOPES, state, code_challenge: challenge, code_challenge_method: 'S256', prompt: 'select_account',
    });
    location.assign(`${AUTH}/authorize?${params}`);
  }

  async function handleRedirect() {
    const q = new URLSearchParams(location.search);
    if (!q.has('code') && !q.has('error')) return;
    history.replaceState(null, '', REDIRECT_URI);
    let pkce = null;
    try { pkce = JSON.parse(sessionStorage.getItem('ka.pkce')); sessionStorage.removeItem('ka.pkce'); } catch { /* sin storage */ }

    if (q.has('error')) throw new Error(explainAuthError(q.get('error'), q.get('error_description')));
    if (!pkce || pkce.state !== q.get('state')) throw new Error('La respuesta de Microsoft no coincide con este inicio de sesión. Probá conectar de nuevo.');
    await tokenRequest({ grant_type: 'authorization_code', code: q.get('code'), code_verifier: pkce.verifier, redirect_uri: REDIRECT_URI });
  }

  async function tokenRequest(params) {
    const res = await fetch(`${AUTH}/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: CLIENT_ID, scope: SCOPES, ...params }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(explainAuthError(data.error, data.error_description));
      err.auth = true;
      throw err;
    }
    const claims = data.id_token ? parseJwt(data.id_token) : {};
    auth = {
      refreshToken: data.refresh_token || auth?.refreshToken,
      oid: claims.oid || auth?.oid,
      name: claims.preferred_username || claims.name || auth?.name,
      accessToken: data.access_token,
      expiresAt: Date.now() + data.expires_in * 1000,
    };
    store.set('ka.auth', { refreshToken: auth.refreshToken, oid: auth.oid, name: auth.name });
  }

  async function getToken() {
    if (auth?.accessToken && Date.now() < auth.expiresAt - 60000) return auth.accessToken;
    if (!auth?.refreshToken) throw Object.assign(new Error('Sesión de Microsoft vencida. Volvé a conectar.'), { auth: true });
    await tokenRequest({ grant_type: 'refresh_token', refresh_token: auth.refreshToken });
    return auth.accessToken;
  }

  function explainAuthError(code, description = '') {
    const d = description || '';
    if (/AADSTS(65001|90094|90095)/.test(d) || code === 'consent_required') {
      return 'Tu organización exige que un administrador apruebe esta app. Pedíselo a IT o usá el helper local de abajo.';
    }
    if (/AADSTS700016/.test(d)) return 'La app de Microsoft configurada no existe o no está disponible para tu organización (revisá clientId y que sea multi-tenant).';
    if (/AADSTS50194/.test(d)) return 'La app es de una sola organización: poné su tenant ID en config.js.';
    if (/AADSTS50020|AADSTS9002331|AADSTS50011/.test(d)) return `Microsoft rechazó el inicio de sesión: ${d.split(/\r?\n/)[0]}`;
    if (code === 'access_denied') return 'Cancelaste el permiso o tu organización no lo permite.';
    if (code === 'invalid_grant') return 'Tu sesión de Microsoft venció. Volvé a conectar.';
    return d.split(/\r?\n/)[0] || code || 'Error desconocido al iniciar sesión.';
  }

  // ---------- Graph ----------

  const who = () => (auth?.oid ? `/users/${auth.oid}` : '/me');

  async function graph(method, path, body) {
    const res = await fetch(GRAPH + path, {
      method,
      headers: { Authorization: `Bearer ${await getToken()}`, 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    const text = await res.text();
    if (!res.ok) {
      let msg = '';
      try { msg = JSON.parse(text).error?.message; } catch { /* no JSON */ }
      throw Object.assign(new Error(msg || `HTTP ${res.status}`), { status: res.status });
    }
    return text ? JSON.parse(text) : null;
  }

  async function beat() {
    try {
      await graph('POST', `${who()}/presence/setPresence`, {
        sessionId: CLIENT_ID, availability: 'Available', activity: 'Available', expirationDuration: EXPIRATION,
      });
      presence = (await graph('GET', '/me/presence'))?.availability || null;
      lastOk = Date.now();
      hide(ui.error);
    } catch (err) {
      if (err.auth) signOut();
      show(ui.error, err.status === 403
        ? `Microsoft rechazó el cambio de presencia (403): ${err.message}`
        : err.message);
    }
    render();
  }

  function clearSession({ keepalive = false } = {}) {
    if (!auth?.accessToken || Date.now() > auth.expiresAt) return;
    fetch(`${GRAPH}${who()}/presence/clearPresence`, {
      method: 'POST',
      keepalive,
      headers: { Authorization: `Bearer ${auth.accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: CLIENT_ID }),
    }).catch(() => {});
  }

  // ---------- Ciclo ----------

  function sync() {
    const run = enabled && !!auth;
    if (run && !timer) {
      timer = setInterval(beat, HEARTBEAT_MS);
      beat();
    } else if (!run && timer) {
      clearInterval(timer);
      timer = 0;
      clearSession();
      presence = null;
      lastOk = 0;
    }
    render();
  }

  function signOut() {
    if (timer) { clearInterval(timer); timer = 0; }
    clearSession();
    auth = null;
    presence = null;
    lastOk = 0;
    store.del('ka.auth');
    render();
  }

  // ---------- UI ----------

  function render() {
    ui.setup.hidden = !!CLIENT_ID;
    ui.signedOut.hidden = !CLIENT_ID || !!auth;
    ui.signedIn.hidden = !CLIENT_ID || !auth;
    if (auth) ui.account.textContent = auth.name || 'tu cuenta';

    let state = '';
    let line = '';
    if (auth && !enabled) state = 'Listo. Se activa cuando tocás Activar.';
    if (auth && enabled && !lastOk) {
      state = line = ui.error.hidden ? 'Teams: fijando Disponible…' : 'Teams: no se pudo fijar Disponible ✕';
    }
    if (auth && enabled && lastOk) {
      const label = LABELS[presence] || presence || '—';
      const at = new Date(lastOk).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const note = presence === 'Available' || presence === 'AvailableIdle' ? ' ✓'
        : /Busy|DoNotDisturb/.test(presence || '') ? ' (una reunión o No molestar tienen prioridad, es lo esperado)' : '';
      state = `Teams te muestra: ${label}${note}. Renovado a las ${at}; se renueva cada 2 min.`;
      line = `Teams: ${label}${note.startsWith(' ✓') ? ' ✓' : ''}`;
    }
    ui.state.textContent = state;
    ui.line.textContent = line;
    ui.line.hidden = !line;
  }

  function show(el, text) { el.textContent = text; el.hidden = false; }
  function hide(el) { el.hidden = true; }

  ui.login.addEventListener('click', () => login().catch((err) => show(ui.error, err.message)));
  ui.logout.addEventListener('click', signOut);
  document.addEventListener('keepawake:change', (e) => { enabled = e.detail.enabled; sync(); });
  addEventListener('pagehide', () => { if (timer) clearSession({ keepalive: true }); });

  render();
  if (CLIENT_ID) {
    handleRedirect()
      .catch((err) => show(ui.error, err.message))
      .finally(render);
  }
})();

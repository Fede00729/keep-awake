(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const ui = {
    toggle: $('toggle'), label: $('toggle-label'), pill: $('pill'), pillText: $('pill-text'),
    elapsed: $('elapsed'), method: $('method'), warning: $('warning'), error: $('error'),
    theme: $('theme'), cmd: $('cmd'), copy: $('copy'),
  };

  // ?fallback fuerza el video aunque haya Wake Lock (sirve para probar el fallback).
  const forceFallback = new URLSearchParams(location.search).has('fallback');
  const hasWakeLock = 'wakeLock' in navigator && !forceFallback;
  const baseTitle = document.title;

  let enabled = false;   // lo que quiere el usuario
  let sentinel = null;   // WakeLockSentinel vigente
  let video = null;      // <video> del fallback
  let method = null;     // 'wakelock' | 'video' | null
  let startedAt = 0;
  let hiddenAt = 0;
  let timer = 0;

  // ---------- Lock ----------

  async function acquire() {
    if (!enabled || document.visibilityState !== 'visible') return;
    hideBanner(ui.error);
    if (hasWakeLock) {
      if (sentinel && !sentinel.released) return;
      try {
        const s = await navigator.wakeLock.request('screen');
        if (!enabled) { s.release(); return; }
        sentinel = s;
        sentinel.addEventListener('release', onRelease);
        method = 'wakelock';
      } catch (err) {
        showBanner(ui.error, `El navegador rechazó el Wake Lock (${err.name}). Uso el video de respaldo.`);
        await startVideo();
      }
    } else {
      await startVideo();
    }
    render();
  }

  async function startVideo() {
    if (!video) {
      video = document.createElement('video');
      video.className = 'nosleep-video';
      video.muted = true;
      video.loop = true;
      video.playsInline = true;
      video.setAttribute('muted', '');
      video.setAttribute('playsinline', '');
      video.setAttribute('aria-hidden', 'true');
      video.src = 'assets/blank.mp4';
      document.body.appendChild(video);
    }
    try {
      await video.play();
      method = 'video';
    } catch (err) {
      method = null;
      showBanner(ui.error, `No pude reproducir el video de respaldo (${err.name}). Este navegador no permite mantener la pantalla encendida.`);
    }
  }

  function releaseAll() {
    if (sentinel) {
      sentinel.removeEventListener('release', onRelease);
      sentinel.release().catch(() => {});
      sentinel = null;
    }
    if (video) video.pause();
    method = null;
  }

  function onRelease() {
    sentinel = null;
    method = null;
    render();
    // Si el sistema lo soltó con la pestaña visible (p. ej. ahorro de batería), reintento una vez.
    if (enabled && document.visibilityState === 'visible') setTimeout(acquire, 1000);
  }

  // ---------- Eventos ----------

  async function toggle() {
    if (enabled) {
      enabled = false;
      releaseAll();
      clearInterval(timer);
      hideBanner(ui.warning);
      hideBanner(ui.error);
      render();
      announce();
      return;
    }
    enabled = true;
    startedAt = Date.now();
    timer = setInterval(render, 1000);
    render();
    announce();
    await acquire();
  }

  // teams.js escucha esto para prender o apagar la presencia en Teams.
  function announce() {
    document.dispatchEvent(new CustomEvent('keepawake:change', { detail: { enabled } }));
  }

  function onVisibility() {
    if (!enabled) return;
    if (document.visibilityState === 'hidden') {
      hiddenAt = Date.now();
      // El Wake Lock lo suelta el navegador (llega 'release'); el video lo pauso yo.
      if (method === 'video') { video.pause(); method = null; }
      render();
      return;
    }
    if (hiddenAt) {
      showBanner(ui.warning, `La pestaña estuvo oculta ${fmtShort(Date.now() - hiddenAt)}. Mientras tanto el navegador soltó el lock y la Mac pudo dormirse. Ya lo volví a pedir.`);
      hiddenAt = 0;
    }
    acquire();
  }

  // ---------- UI ----------

  function render() {
    const state = !enabled ? 'off' : method ? 'on' : 'paused';
    const hidden = document.visibilityState === 'hidden';

    ui.toggle.setAttribute('aria-pressed', String(enabled));
    ui.label.textContent = enabled ? 'Desactivar' : 'Activar';
    ui.pill.className = `pill ${state}`;
    ui.pillText.textContent = {
      off: 'Inactivo',
      on: 'Activo',
      paused: hidden ? 'Pausado: pestaña oculta' : 'Pidiendo lock…',
    }[state];

    ui.method.textContent = {
      off: 'La Mac se comporta normal.',
      on: method === 'wakelock'
        ? 'Screen Wake Lock API: la pantalla y la Mac se mantienen despiertas.'
        : 'Respaldo: video mudo en loop (navegador sin Wake Lock).',
      paused: hidden
        ? 'El navegador suelta el lock cuando la pestaña no está visible.'
        : 'Esperando al navegador…',
    }[state];

    ui.elapsed.textContent = enabled ? fmtClock(Date.now() - startedAt) : '00:00:00';
    document.title = state === 'on' ? `● ${baseTitle}` : state === 'paused' ? `⏸ Pausado · ${baseTitle}` : baseTitle;
    document.documentElement.dataset.state = state;
  }

  function showBanner(el, text) { el.textContent = text; el.hidden = false; }
  function hideBanner(el) { el.hidden = true; }

  function fmtClock(ms) {
    const s = Math.floor(ms / 1000);
    return [s / 3600, (s % 3600) / 60, s % 60].map((n) => String(Math.floor(n)).padStart(2, '0')).join(':');
  }

  function fmtShort(ms) {
    const s = Math.round(ms / 1000);
    if (s < 60) return `${s} s`;
    const m = Math.floor(s / 60);
    return m < 60 ? `${m} min ${s % 60} s` : `${Math.floor(m / 60)} h ${m % 60} min`;
  }

  // ---------- Tema ----------

  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { /* sin storage */ } },
  };

  const savedTheme = store.get('theme');
  if (savedTheme) document.documentElement.dataset.theme = savedTheme;

  ui.theme.addEventListener('click', () => {
    const current = document.documentElement.dataset.theme
      || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    const next = current === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    store.set('theme', next);
  });

  // ---------- Comando del helper ----------

  ui.cmd.textContent = `curl -fsSL ${new URL('teams-green.sh', location.href).href} | bash`;
  ui.copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(ui.cmd.textContent);
    } catch {
      const range = document.createRange();
      range.selectNodeContents(ui.cmd);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
      document.execCommand('copy');
    }
    ui.copy.textContent = 'Copiado ✓';
    setTimeout(() => { ui.copy.textContent = 'Copiar'; }, 1500);
  });

  ui.toggle.addEventListener('click', toggle);
  document.addEventListener('visibilitychange', onVisibility);
  render();
})();

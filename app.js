/* Mein Fahrplan · 40C3
 * Statische Seite ohne Build-Schritt. Daten kommen live von der Fahrplan-API
 * (CORS offen) oder aus data/schedule.js. Deine Auswahl liegt im localStorage.
 */
(() => {
  'use strict';

  // ---------------------------------------------------------------- Konstanten
  const API_URL = 'https://api.events.ccc.de/congress/2026/schedule.json';
  // Enthält auch Events ohne offiziellen Raum – die fehlen in schedule.json.
  const ICAL_URL = 'https://api.events.ccc.de/congress/2026/ical/events/';
  const EXTRA_KEY = 'fahrplan40c3:extra';
  const EXTRA_MS = 30 * 60 * 1000;   // iCal höchstens so oft laden (ca. 1 MB)
  const LOOSE = '*';                 // Kalenderspalte „Ohne festen Raum“
  const OFFICIAL_URL = 'https://fahrplan.events.ccc.de/congress/2026/fahrplan/';
  const REPO_URL = 'https://github.com/itaintarco/kongress-kompass';
  // ?demo=1: erfundene Gruppe aus data/demo.js zum Ausprobieren. Eigene Schlüssel im
  // localStorage, kein Kontakt zu Relays – der echte Plan bleibt unberührt.
  const DEMO = new URLSearchParams(location.search).get('demo') === '1';
  const KEY_PREFIX = DEMO ? 'fahrplan40c3:demo:' : 'fahrplan40c3:';
  const STORE_KEY = KEY_PREFIX + 'v1';
  const CACHE_KEY = 'fahrplan40c3:schedule';
  let resetting = false;   // während „Gerät zurücksetzen“: nichts mehr speichern
  const TZ = 'Europe/Berlin';
  const WALK_SPARE = 3;         // Minuten Luft beim Raumwechsel, sonst „knapp!“
  const SLICE = 5;              // Minuten pro Rasterzeile im Kalender
  const MIN = 60000;
  const VENUE = window.VENUE;   // Hallen, Orte, Wege (data/venue.js)
  const VIEWS = ['live', 'kalender', 'liste', 'mein', 'gruppe', 'vortragende', 'karte', 'statistik', 'anleitung'];

  // ---------------------------------------------------------------- Helfer
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  // ---------------------------------------------------------------- Sprache
  // Deutsch oder Englisch. Standard: wie der Browser (Deutsch → de, sonst en).
  // Gewählt wird im Menü; ein Wechsel lädt die Seite neu (alle Texte neu).
  const LANG = (() => {
    let l = '';
    try { l = ((JSON.parse(localStorage.getItem(STORE_KEY)) || {}).settings || {}).lang || ''; } catch (e) { l = ''; }
    if (l === 'de' || l === 'en') return l;
    return /^de\b/i.test(navigator.language || '') ? 'de' : 'en';
  })();
  const EN = LANG === 'en';
  const L = (de, en) => (EN ? en : de);
  const LOC = EN ? 'en-GB' : 'de-DE';
  document.documentElement.lang = LANG;
  const LANGS = [
    { id: 'auto', short: 'Auto', label: L('Wie der Browser', 'Like the browser') },
    { id: 'de', short: 'Deutsch', label: 'Deutsch' },
    { id: 'en', short: 'English', label: 'English' },
  ];

  const fTime = new Intl.DateTimeFormat(LOC, { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const fDayLong = new Intl.DateTimeFormat(LOC, { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' });
  const fDayShort = new Intl.DateTimeFormat(LOC, { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'numeric' });
  const fWeekdayShort = new Intl.DateTimeFormat(LOC, { timeZone: TZ, weekday: 'short' });
  const fStamp = new Intl.DateTimeFormat(LOC, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  const fStampSec = new Intl.DateTimeFormat(LOC, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const hm = (ms) => fTime.format(ms);

  function durLabel(min) {
    const h = Math.floor(min / 60), m = Math.round(min % 60);
    if (!h) return `${m}m`;
    return m ? `${h}h ${m}m` : `${h}h`;
  }
  function relLabel(ms) {
    const min = Math.round(ms / MIN);
    if (min <= 0) return L('jetzt', 'now');
    if (min < 60) return `in ${min} min`;
    const h = Math.floor(min / 60), m = min % 60;
    const d = Math.round(h / 24);
    if (h >= 24) return L(`in ${d} Tag${d > 1 ? 'en' : ''}`, `in ${d} day${d > 1 ? 's' : ''}`);
    return m ? `in ${h} h ${m} min` : `in ${h} h`;
  }
  const langLabel = (l) => (l || '').split(',').map((s) => s.trim().toUpperCase()).filter(Boolean).join(' / ');

  // Testzeit: ?now=2026-12-27T14:00 (Berliner Zeit) in der Adresszeile
  const NOW_OVERRIDE = (() => {
    const v = new URLSearchParams(location.search).get('now');
    if (!v) return null;
    const t = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(v) ? v : v + '+01:00');
    return Number.isNaN(t) ? null : t - Date.now();
  })();
  const now = () => Date.now() + (NOW_OVERRIDE || 0);
  // Als Home-Bildschirm-App gestartet? (iOS: eigener Speicher, getrennt von Safari)
  const STANDALONE = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches
    || new URLSearchParams(location.search).get('standalone') === '1';

  function md(text) {
    if (!text) return '';
    let h = esc(String(text).trim().replace(/\r/g, ''));
    h = h.replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
    h = h.replace(/(^|[^"'>=])(https?:\/\/[^\s<]+[^\s<.,;:!?)])/g, '$1<a href="$2" target="_blank" rel="noopener">$2</a>');
    h = h.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
    h = h.replace(/^#{1,6}\s*(.+)$/gm, '<strong>$1</strong>');
    return h.split(/\n{2,}/).map((p) => {
      const lines = p.split('\n');
      if (lines.every((l) => /^\s*[-*•]\s+/.test(l))) {
        return '<ul>' + lines.map((l) => `<li>${l.replace(/^\s*[-*•]\s+/, '')}</li>`).join('') + '</ul>';
      }
      return `<p>${lines.join('<br>')}</p>`;
    }).join('');
  }

  // ---------------------------------------------------------------- Speicher
  // Die Auswahl (Talks, Komme/Gehe, Notizen) steht in der URL (#…&t=…), damit
  // der Link selbst dein Fahrplan ist und geteilt werden kann. Nur Darstellung
  // und Raumfilter liegen lokal im Browser (localStorage).
  function loadStore() {
    let s = {};
    try { s = JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch (e) { s = {}; }
    return {
      sel: {},
      settings: Object.assign({ theme: 'system', onlyMine: false, hiddenRooms: [], view: 'kalender' }, s.settings || {}),
      meta: s.meta || {},
      lastP: typeof s.lastP === 'string' ? s.lastP : '',
    };
  }
  let store = loadStore();
  // Standard ist immer „wie das System“, solange niemand selbst gewählt hat
  if (!store.settings.themeChosen) store.settings.theme = 'system';
  function save() {
    if (resetting) return;
    store.lastP = encodeSel(store.sel);
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({ settings: store.settings, meta: store.meta, lastP: store.lastP }));
    } catch (e) { /* privater Modus o. Ä. – die URL reicht */ }
    syncUrl();
    scheduleAutoSave();
  }

  // ---- Kompakte Kodierung für die URL (#…&p=…) -------------------------
  // Binär: Anzahl, dann pro Talk (nach ID sortiert) der Abstand zur vorigen
  // Talk-ID, Flags, optional komme/gehe (Minuten ab Beginn) und Notiz (UTF-8).
  // Flags: 1 = komme/gehe, 2 = Notiz, 4 = festgelegt, 8 = übersprungen (ältere Versionen übergehen das).
  // Events ohne festen Raum und wiederholte Events haben keine (eindeutige) Zahlen-ID. Sie folgen in einem zweiten
  // Abschnitt: Anzahl, dann je 6 Byte vom Anfang der GUID, sonst wie oben.
  // Ältere App-Versionen lesen nur den ersten Abschnitt und ignorieren den Rest.
  // Alle Zahlen als Varint (1 Byte bis 127). Danach deflate über den im Browser
  // eingebauten CompressionStream, falls das kürzer ist. Ergebnis: Base64url.
  //   p=1…  unkomprimiert   p=2…  deflate
  // Alte Links mit t=CODE~komme~gehe~notiz,… werden weiterhin gelesen.
  const b64url = (bytes) => {
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  };
  const unb64url = (str) => {
    const bin = atob(str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4));
    return Uint8Array.from(bin, (c) => c.charCodeAt(0));
  };
  async function pipeBytes(bytes, stream) {
    const res = new Response(new Blob([bytes]).stream().pipeThrough(stream));
    return new Uint8Array(await res.arrayBuffer());
  }
  const canDeflate = typeof CompressionStream === 'function' && typeof DecompressionStream === 'function';

  function selKeyToId(key) {
    const e = data && data.byCode[key];
    if (e && Number.isFinite(e.id)) return e.id;
    const m = /^id(\d+)$/.exec(key);
    return m ? +m[1] : null;
  }
  // Events ohne Zahlen-ID: Schlüssel „u“ + die ersten 12 Hex-Zeichen der GUID
  const shortOf = (guid) => String(guid || '').replace(/-/g, '').slice(0, 12).toLowerCase();
  const looseHex = (key) => (/^u([0-9a-f]{12})$/.exec(key) || [])[1] || null;
  function packSel(sel) {
    const out = [];
    const v = (n) => { n = Math.max(0, Math.floor(n) || 0); while (n > 127) { out.push((n & 127) | 128); n = Math.floor(n / 128); } out.push(n); };
    const enc = new TextEncoder();
    const entries = Object.entries(sel)
      .map(([k, s]) => ({ id: selKeyToId(k), s, e: data && data.byCode[k] }))
      .filter((x) => x.id !== null)
      .sort((x, y) => x.id - y.id);
    const body = (s, e) => {
      const a = s.a || 0;
      const l = s.l === null || s.l === undefined ? null : s.l;
      const partial = a > 0 || (l !== null && (!e || l < e.dur));
      const note = (s.note || '').trim();
      const nb = note ? enc.encode(note) : null;
      v((partial ? 1 : 0) | (nb ? 2 : 0) | (s.pick ? 4 : 0) | (s.skip ? 8 : 0));
      if (partial) { v(a); v(l === null ? (e ? e.dur : 0) : l); }
      if (nb) { v(nb.length); for (const b of nb) out.push(b); }
    };
    v(entries.length);
    let prev = 0;
    for (const { id, s, e } of entries) { v(id - prev); prev = id; body(s, e); }
    const loose = Object.keys(sel).filter((k) => selKeyToId(k) === null && looseHex(k)).sort();
    if (loose.length) {
      v(loose.length);
      for (const k of loose) {
        const hex = looseHex(k);
        for (let i = 0; i < 12; i += 2) out.push(parseInt(hex.slice(i, i + 2), 16));
        body(sel[k], data && data.byCode[k]);
      }
    }
    return Uint8Array.from(out);
  }
  function unpackSel(bytes) {
    let i = 0;
    const v = () => { let n = 0, m = 1, b; do { if (i >= bytes.length) throw new Error('kurz'); b = bytes[i++]; n += (b & 127) * m; m *= 128; } while (b & 128); return n; };
    const dec = new TextDecoder();
    const sel = {};
    const body = () => {
      const f = v();
      let a = 0, l = null, note = '';
      if (f & 1) { a = v(); l = v(); }
      if (f & 2) { const len = v(); note = dec.decode(bytes.subarray(i, i + len)); i += len; }
      return Object.assign({ a, l, note }, f & 4 && { pick: true }, f & 8 && { skip: true });
    };
    const count = v();
    let id = 0;
    for (let c = 0; c < count; c++) {
      id += v();
      const e = data && data.byId[id];
      sel[e ? e.code : 'id' + id] = body();
    }
    if (i < bytes.length) {
      const nLoose = v();
      for (let c = 0; c < nLoose; c++) {
        if (i + 6 > bytes.length) throw new Error('kurz');
        const hex = Array.from(bytes.subarray(i, i + 6), (b) => b.toString(16).padStart(2, '0')).join('');
        i += 6;
        const e = data && data.byShort[hex];   // hat inzwischen vielleicht einen Raum
        sel[e ? e.code : 'u' + hex] = body();
      }
    }
    return sel;
  }
  // Eindeutiger Schlüssel einer Auswahl (für Vergleiche)
  const selKey = (sel) => b64url(packSel(sel));

  // Sofort verfügbar: unkomprimiert. Die deflate-Fassung wird im Hintergrund
  // berechnet und ersetzt die Adresse, sobald sie fertig und kürzer ist.
  const packCache = { key: null, value: null };
  function encodeSel(sel) {
    if (!Object.keys(sel).length) return '';
    const raw = packSel(sel);
    const key = b64url(raw);
    if (packCache.key === key && packCache.value) return packCache.value;
    if (packCache.key !== key) {
      packCache.key = key; packCache.value = null;
      if (canDeflate && raw.length > 24) {
        pipeBytes(raw, new CompressionStream('deflate-raw')).then((z) => {
          if (packCache.key !== key) return;
          packCache.value = z.length < raw.length ? '2' + b64url(z) : '1' + key;
          syncUrl();
          try { if (resetting) return; store.lastP = packCache.value; localStorage.setItem(STORE_KEY, JSON.stringify({ settings: store.settings, meta: store.meta, lastP: store.lastP })); } catch (e) { /* egal */ }
          refreshLinks();
        }).catch(() => { packCache.value = '1' + key; });
      } else {
        packCache.value = '1' + key;
      }
    }
    return '1' + key;
  }
  async function decodeP(p) {
    if (!p) return {};
    const kind = p[0], body = p.slice(1);
    let bytes = unb64url(body);
    if (kind === '2') {
      if (!canDeflate) throw new Error(L('Dieser Browser kann den Link nicht entpacken', 'This browser cannot unpack the link'));
      bytes = await pipeBytes(bytes, new DecompressionStream('deflate-raw'));
    } else if (kind !== '1') throw new Error(L('Unbekanntes Linkformat', 'Unknown link format'));
    return unpackSel(bytes);
  }
  // Alte, lesbare Form t=CODE~komme~gehe~notiz,…
  function decodeLegacy(raw) {
    const sel = {};
    String(raw || '').split(',').filter(Boolean).forEach((part) => {
      const [code, a, l, note] = part.split('~');
      if (!/^[A-Za-z0-9_-]+$/.test(code || '')) return;
      let n = '';
      try { n = note ? decodeURIComponent(note) : ''; } catch (e) { n = ''; }
      sel[code] = { a: a ? parseInt(a, 10) || 0 : 0, l: l ? parseInt(l, 10) : null, note: n };
    });
    return sel;
  }
  // Auswahl aus einer Adresse lesen (null = keine Angabe in der Adresse)
  async function selFromQuery(q) {
    const p = rawParam(q, 'p');
    if (p) return decodeP(p);
    const t = rawParam(q, 't');
    if (t !== null) return decodeLegacy(t);
    return null;
  }
  // Links in Navigation nachziehen, wenn sich der kodierte Wert geändert hat
  function refreshLinks() {
    document.querySelectorAll('a[href^="#/"]').forEach((a) => {
      const href = a.getAttribute('href');
      const [path, q = ''] = href.slice(2).split('?');
      const params = q.split('&').filter((x) => x && !/^(p|t)=/.test(x));
      const p = encodeSel(store.sel);
      if (p) params.push('p=' + p);
      a.setAttribute('href', '#/' + path + (params.length ? '?' + params.join('&') : ''));
    });
  }
  const rawParam = (q, key) => { const m = q.match(new RegExp('(?:^|&)' + key + '=([^&]*)')); return m ? m[1] : null; };
  function syncUrl() {
    const h = hashFor(route);
    if (location.hash !== h || !(history.state && history.state.app)) history.replaceState({ app: 1 }, '', h);
  }

  // ---------------------------------------------------------------- Theme
  const THEMES = [
    { id: 'system', label: L('Wie das System', 'Like the system'), short: 'System', icon: 'monitor' },
    { id: 'light', label: L('Hell', 'Light'), short: L('Hell', 'Light'), icon: 'sun' },
    { id: 'dark', label: L('Dunkel', 'Dark'), short: L('Dunkel', 'Dark'), icon: 'moon' },
    { id: 'auto', label: L('Auto (abends dunkel)', 'Auto (dark in the evening)'), short: 'Auto', icon: 'clock' },
  ];
  function isDark() {
    const t = store.settings.theme;
    if (t === 'dark') return true;
    if (t === 'light') return false;
    if (t === 'system') return matchMedia('(prefers-color-scheme: dark)').matches;
    const h = new Date().getHours();
    return h >= 19 || h < 7;
  }
  // iOS-Web-App liest die Leistenfarbe nur beim Laden (auf dem iPhone getestet:
  // weder geändertes noch neues theme-color-Tag wirkt danach). Wechselt hell/dunkel
  // während die App läuft, darum einmal neu laden – alles ist in localStorage.
  let loadedDark = null;   // hell/dunkel, mit dem die Seite geladen wurde
  let barReload = false;
  function applyTheme() {
    const dark = isDark();
    document.documentElement.classList.toggle('dark', dark);
    paintBar();
    if (loadedDark === null) { loadedDark = dark; return; }   // beim Start nie neu laden (keine Schleife)
    if (STANDALONE && dark !== loadedDark && !barReload) {
      barReload = true;
      save();
      setTimeout(() => location.reload(), 120);
    }
  }
  // Farbe der Statusleiste. In der iPhone-Web-App malt iOS die Leiste selbst nach
  // <meta name="theme-color"> – aber nur beim Laden (siehe applyTheme).
  // Darum: Farbe nur bei echtem Themenwechsel ändern, nie für Menü/Dialoge, und die
  // vorhandenen Tags per setAttribute ändern statt sie neu einzufügen.
  // In Safari/Brave (Tab) liegt oben #status-strip in Seitenfarbe über allen Overlays.
  function paintBar() {
    const sys = store.settings.theme === 'system';
    const dark = document.documentElement.classList.contains('dark');
    const want = sys ? ['#ffffff', '#0a0e1a'] : [dark ? '#0a0e1a' : '#ffffff', dark ? '#0a0e1a' : '#ffffff'];
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
      const media = m.getAttribute('media') || '';
      const c = /dark/.test(media) ? want[1] : /light/.test(media) ? want[0] : (dark ? '#0a0e1a' : '#ffffff');
      if (m.getAttribute('content') !== c) m.setAttribute('content', c);
    });
  }
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);

  // ---------------------------------------------------------------- Icons
  const ICONS = {
    calendar: '<rect x="3" y="4.5" width="18" height="16" rx="2"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="3.5" cy="6" r="1"/><circle cx="3.5" cy="12" r="1"/><circle cx="3.5" cy="18" r="1"/>',
    star: '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8-4.3-4.1 5.9-.9z"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><path d="M16 4.8a3.5 3.5 0 010 6.4M18 14.3c2.1.7 3.5 2.6 3.5 5.7"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon: '<path d="M20 14.5A8 8 0 019.5 4 8 8 0 1020 14.5z"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    monitor: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
    chevron: '<path d="M6 9l6 6 6-6"/>',
    download: '<path d="M12 4v11M7 10l5 5 5-5M4 19h16"/>',
    upload: '<path d="M12 16V5M7 10l5-5 5 5M4 19h16"/>',
    share: '<circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.2 10.8l7.6-3.6M8.2 13.2l7.6 3.6"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
    refresh: '<path d="M20 11a8 8 0 00-14.6-4.5L4 8M4 4v4h4M4 13a8 8 0 0014.6 4.5L20 16M20 20v-4h-4"/>',
    chart: '<path d="M4 20h16M7 16v-5M12 16V5M17 16V9"/>',
    map: '<path d="M9 4L3 6.5v13L9 17l6 3 6-2.5v-13L15 7zM9 4v13M15 7v13"/>',
    pin: '<path d="M12 21s-7-6.2-7-11.5A7 7 0 0112 2.5a7 7 0 017 7C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
    alert: '<path d="M12 3l9.5 17h-19z"/><path d="M12 10v4.5M12 17.5v.5"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    door: '<path d="M14 3H6v18h8M14 3l5 2v14l-5 2zM11 12h.01"/>',
    external: '<path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
    filter: '<path d="M4 5h16l-6 8v6l-4-2v-4z"/>',
    coffee: '<path d="M4 9h13v5a5 5 0 01-5 5H9a5 5 0 01-5-5zM17 10h1.5a2.5 2.5 0 010 5H17M8 3v3M12 3v3"/>',
    eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 114 2c-.9.6-1.5 1.1-1.5 2.2M12 17h.01"/>',
    phone: '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v3"/>',
  };
  // Gefüllte Zeichen: GitHub-Logo und ein Strahlenstern für „made with Claude“
  const GITHUB_SVG = (cls) => `<svg class="${cls} shrink-0" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0016 8c0-4.42-3.58-8-8-8z"/></svg>`;
  const SPARK_SVG = (cls) => `<svg class="${cls} shrink-0" viewBox="0 0 24 24" fill="none" stroke="#d97757" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M12 2.5v6.5M12 15v6.5M2.5 12H9M15 12h6.5M5.3 5.3l4.6 4.6M14.1 14.1l4.6 4.6M18.7 5.3l-4.6 4.6M9.9 14.1l-4.6 4.6"/></svg>`;
  const icon = (name, cls = 'size-5') =>
    `<svg class="${cls} shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;

  // ---------------------------------------------------------------- Daten
  let data = null;
  let lastRaw = null;        // zuletzt benutzte schedule.json
  let extra = loadExtra();   // Events, die nur im iCal-Export stehen
  function loadExtra() {
    try { const x = JSON.parse(localStorage.getItem(EXTRA_KEY)); return Array.isArray(x) ? x : []; } catch (e) { return []; }
  }

  // iCal-Export lesen: nur die Felder, die wir brauchen
  function parseIcal(text) {
    const unesc = (v) => v.replace(/\\([nN,;\\])/g, (_, c) => (c === 'n' || c === 'N' ? '\n' : c)).trim();
    const time = (v) => { const m = /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/.exec(v || ''); return m ? Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : NaN; };
    const out = [];
    for (const block of text.replace(/\r?\n[ \t]/g, '').split(/^BEGIN:VEVENT\r?$/m).slice(1)) {
      const f = {};
      for (const line of block.split(/\r?\n/)) {
        const m = /^([A-Z-]+)(?:;[^:]*)?:(.*)$/.exec(line);
        if (m && !(m[1] in f)) f[m[1]] = m[2];
      }
      const start = time(f.DTSTART), end = time(f.DTEND);
      if (!/^[0-9a-f-]{36}$/i.test(f.UID || '') || !Number.isFinite(start)) continue;
      out.push({
        guid: f.UID.toLowerCase(), title: unesc(f.SUMMARY || ''), start, end: end > start ? end : start,
        place: unesc(f.LOCATION || ''), url: /^https:\/\//.test(f.URL || '') ? f.URL : '',
        track: (f.CATEGORIES || '').split(',').map(unesc).filter((c) => c && c !== 'official')[0] || '',
        description: unesc(f.DESCRIPTION || '').replace(/^Full details: \S+\s*(Description:\s*)?/, ''),
      });
    }
    return out;
  }
  // Lädt die Events nach, die in schedule.json fehlen. true = es hat sich etwas geändert.
  // Klappt das nicht, bleibt der letzte Stand.
  async function refreshExtra(raw) {
    try {
      const res = await fetch(ICAL_URL, { cache: 'no-cache', signal: AbortSignal.timeout(15000) });
      if (!res.ok) return false;
      const all = parseIcal(await res.text());
      if (!all.length) return false;
      const known = new Set((raw.schedule.conference.days || []).flatMap((d) => Object.values(d.rooms || {}).flat().map((e) => e.guid)));
      const next = all.filter((e) => !known.has(e.guid));
      store.meta.extraAt = Date.now();
      const changed = JSON.stringify(next) !== JSON.stringify(extra);
      extra = next;
      if (changed && !resetting) try { localStorage.setItem(EXTRA_KEY, JSON.stringify(extra)); } catch (e) { /* Speicher voll – egal */ }
      return changed;
    } catch (e) { return false; }
  }

  function normalize(raw) {
    lastRaw = raw;
    const c = raw.schedule.conference;
    const trackColor = {};
    (c.tracks || []).forEach((t) => { trackColor[t.name] = t.color; });
    const rooms = (c.rooms || []).map((r) => ({
      name: r.name, slug: r.slug, type: r.type, capacity: r.capacity,
      hall: ((EN ? r.description_en || r.description_de : r.description_de || r.description_en) || '').trim(),
    }));
    const roomByName = {};
    rooms.forEach((r) => { roomByName[r.name] = r; });
    const days = [];
    const events = [];
    for (const d of c.days || []) {
      days.push({
        index: d.index, date: d.date,
        start: Date.parse(d.day_start), end: Date.parse(d.day_end),
        label: fDayLong.format(Date.parse(d.date + 'T12:00:00Z')),
        short: fDayShort.format(Date.parse(d.date + 'T12:00:00Z')),
        weekday: fWeekdayShort.format(Date.parse(d.date + 'T12:00:00Z')).replace('.', ''),
      });
      for (const [roomName, evs] of Object.entries(d.rooms || {})) {
        if (!roomByName[roomName]) {
          const r = { name: roomName, slug: roomName, hall: '' };
          rooms.push(r); roomByName[roomName] = r;
        }
        for (const e of evs) {
          const start = Date.parse(e.date);
          const [dh, dm] = String(e.duration || '0:0').split(':').map(Number);
          const dur = (dh || 0) * 60 + (dm || 0);
          const end = e.end ? Date.parse(e.end) : start + dur * MIN;
          events.push({
            guid: e.guid, code: e.code || String(e.id), id: e.id,
            title: e.title || L('Ohne Titel', 'Untitled'), subtitle: e.subtitle || '',
            start, end, dur: Math.round((end - start) / MIN),
            room: roomName, col: roomName, loose: false, open: false, day: d.index,
            track: e.track || '', color: trackColor[e.track] || '#94a3b8',
            type: e.type || '', language: e.language || '',
            abstract: e.abstract || '', description: e.description || '',
            persons: (e.persons || []).map((p) => ({
              guid: p.guid || p.code || p.public_name || p.name,
              name: p.public_name || p.name || '',
              avatar: p.avatar || '', biography: p.biography || '', url: p.url || '',
            })),
            url: e.url || '', origin: e.origin_url || '', links: e.links || [],
            doNotRecord: !!e.do_not_record,
          });
        }
      }
    }
    // Events ohne festen Raum: eigene Spalte (col), als Ort der Freitext aus dem Hub
    const inFeed = new Set(events.map((e) => e.guid));
    const loose = days.length ? extra.filter((x) => !inFeed.has(x.guid)) : [];
    if (loose.length) {
      const r = { name: LOOSE, label: L('Ohne festen Raum', 'No fixed room'), slug: LOOSE, hall: '' };
      rooms.push(r); roomByName[LOOSE] = r;
    }
    for (const x of loose) {
      const open = !x.place || /^(t\.?\s?b\.?\s?[adc]\.?|\?+|-+)$/i.test(x.place);
      const day = days.find((d) => x.start < d.end) || days[days.length - 1];
      events.push({
        guid: x.guid, code: 'u' + shortOf(x.guid), id: null,
        title: x.title || L('Ohne Titel', 'Untitled'), subtitle: '',
        start: x.start, end: x.end, dur: Math.round((x.end - x.start) / MIN),
        room: open ? L('Ort noch offen', 'Location TBD') : x.place, col: LOOSE, loose: true, open, day: day.index,
        track: x.track, color: trackColor[x.track] || '#94a3b8',
        type: '', language: '', abstract: '', description: x.description, persons: [],
        url: x.url, origin: '', links: [], doNotRecord: false,
      });
    }
    const roomIndex = (n) => rooms.findIndex((r) => r.name === n);
    events.sort((a, b) => a.start - b.start || roomIndex(a.col) - roomIndex(b.col));
    // Wiederholte Events teilen sich Code und ID. Jeder Termin bekommt darum einen
    // eigenen Schlüssel aus der GUID, wie Events ohne Raum. Alte Links und Pläne
    // kennen nur Code oder ID: Die führen wie bisher zum letzten Termin.
    const byGuid = {}, byCode = {};
    const byId = {}, byShort = {}, byOldCode = {};
    const perCode = {};
    events.forEach((e) => { perCode[e.code] = (perCode[e.code] || 0) + 1; });
    events.forEach((e) => {
      if (perCode[e.code] < 2) return;
      byOldCode[e.code] = e;
      if (Number.isFinite(e.id)) byId[e.id] = e;
      e.code = 'u' + shortOf(e.guid); e.id = null;
    });
    events.forEach((e) => { byGuid[e.guid] = e; byShort[shortOf(e.guid)] = e; byCode[e.code] = e; if (Number.isFinite(e.id)) byId[e.id] = e; });

    const spk = new Map();
    events.forEach((e) => e.persons.forEach((p) => {
      if (!spk.has(p.guid)) spk.set(p.guid, Object.assign({}, p, { events: [] }));
      spk.get(p.guid).events.push(e);
    }));
    const speakers = [...spk.values()].sort((a, b) => a.name.localeCompare(b.name, LANG, { sensitivity: 'base' }));

    return {
      title: c.title, acronym: c.acronym, version: raw.schedule.version,
      rooms, roomByName, tracks: c.tracks || [], days, events, byGuid, byCode, byId, byShort, byOldCode, speakers,
    };
  }

  // Bekommt oder verliert ein Event seinen Raum, ändert sich sein Schlüssel.
  // Hier ziehen Auswahl, Zeiten und Notizen auf den neuen Schlüssel um.
  function remapSel(sel, old) {
    let changed = false;
    for (const c of Object.keys(sel)) {
      if (data.byCode[c]) continue;
      const id = /^id(\d+)$/.exec(c);
      const was = old && old.byCode[c];
      const e = data.byOldCode[c] || (id && data.byId[id[1]]) || (looseHex(c) && data.byShort[looseHex(c)]) || (was && data.byGuid[was.guid]);
      if (!e) continue;
      if (!sel[e.code]) sel[e.code] = sel[c];
      delete sel[c];
      changed = true;
    }
    return changed;
  }
  function setData(raw) {
    const old = data;
    data = normalize(raw);
    const moved = remapSel(store.sel, old);
    Object.values(members).forEach((m) => remapSel(m.sel, old));
    if (!data.days.some((d) => d.index === route.day)) route.day = defaultDay();
    withDur();
    if (moved) save();
    render();
  }

  async function refresh(manual) {
    if (!navigator.onLine && !manual) return;
    try {
      const res = await fetch(API_URL, { cache: 'no-cache' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const json = await res.json();
      if (!json.schedule || !json.schedule.conference) throw new Error('Unbekanntes Format');
      try { if (!resetting) localStorage.setItem(CACHE_KEY, JSON.stringify(json)); } catch (e) { /* Speicher voll – egal */ }
      store.meta.fetchedAt = Date.now();
      const newVersion = !data || data.version !== json.schedule.version;
      const due = manual || newVersion || Date.now() - (store.meta.extraAt || 0) > EXTRA_MS;
      const newExtra = due ? await refreshExtra(json) : false;
      save();
      if (newVersion || newExtra) {
        const hadData = !!data;
        setData(json);
        if (hadData) toast(L('Fahrplan aktualisiert', 'Schedule updated'));
      } else {
        renderSidebar();
        if (manual) toast(L('Fahrplan ist aktuell', 'Schedule is up to date'));
      }
    } catch (err) {
      if (manual) toast(L('Kein Netz – du siehst den zuletzt geladenen Fahrplan', 'No connection – showing the last loaded schedule'), 'warn');
      if (!data) $('#view').innerHTML = `<div class="p-8 text-center">${L('Der Fahrplan konnte nicht geladen werden.', 'The schedule could not be loaded.')}</div>`;
    }
  }

  // ---------------------------------------------------------------- Auswahl
  const isSel = (g) => { const e = data && data.byGuid[g]; return !!(e && store.sel[e.code]); };
  function win(e) { return winOf(e, store.sel[e.code]); }
  // Zeitfenster (komme/gehe) für eine beliebige Auswahl – auch die anderer Personen
  function winOf(e, s) {
    s = s || {};
    const a = clamp(Number.isFinite(s.a) ? s.a : 0, 0, e.dur);
    const l = clamp(Number.isFinite(s.l) ? s.l : e.dur, a, e.dur);
    return { from: e.start + a * MIN, to: e.start + l * MIN, a, l, partial: a > 0 || l < e.dur };
  }
  function myEvents() {
    return Object.keys(store.sel).map((c) => data.byCode[c]).filter(Boolean)
      .sort((x, y) => win(x).from - win(y).from);
  }
  const missing = () => Object.keys(store.sel).filter((c) => !data.byCode[c]);
  // Überschneidungen sind erlaubt: Man merkt sich mehrere Talks und legt sich
  // später fest. Zustand je gewähltem Talk:
  //   plain  nichts Festes oder Offenes zur selben Zeit
  //   open   überschneidet sich, noch nicht entschieden
  //   pick   festgelegt
  //   alt    überschneidet sich mit einem festgelegten Talk
  //   skip   ausgelassen: bleibt gemerkt, zählt aber nirgends mit
  // Sind zwei festgelegte gleichzeitig (z. B. nach dem Zusammenführen), gelten beide als offen.
  const stateCache = new WeakMap();   // nur für die Pläne anderer, die ändern sich nicht laufend
  function statesOf(sel) {
    const hit = sel !== store.sel && stateCache.get(sel);
    if (hit && hit.data === data) return hit.map;
    const list = Object.keys(sel).filter((c) => !sel[c].skip).map((c) => data.byCode[c]).filter(Boolean)
      .map((e) => ({ e, w: winOf(e, sel[e.code]), flag: !!sel[e.code].pick, conf: [] }))
      .sort((x, y) => x.w.from - y.w.from);
    list.forEach((x, i) => {
      for (let j = i + 1; j < list.length && list[j].w.from < x.w.to; j++) {
        const y = list[j];
        if (x.w.from < y.w.to) { x.conf.push(y); y.conf.push(x); }
      }
    });
    list.forEach((x) => { x.pick = x.flag && x.conf.length > 0 && !x.conf.some((y) => y.flag); });
    list.forEach((x) => { x.alt = !x.pick && x.conf.some((y) => y.pick); });
    const map = {};
    Object.keys(sel).forEach((c) => { const e = sel[c].skip && data.byCode[c]; if (e) map[e.guid] = { st: 'skip', conf: [] }; });
    list.forEach((x) => {
      const st = x.pick ? 'pick' : x.alt ? 'alt' : x.conf.some((y) => !y.alt) ? 'open' : 'plain';
      map[x.e.guid] = { st, conf: x.conf.map((y) => y.e) };
    });
    if (sel !== store.sel) stateCache.set(sel, { data, map });
    return map;
  }
  const myStates = () => statesOf(store.sel);
  const isMaybe = (x) => !!x && (x.st === 'open' || x.st === 'alt');
  const withoutSkipped = (sel) => Object.fromEntries(Object.entries(sel).filter(([, s]) => !s.skip));
  // Ohne Alternativen und Ausgelassenes: das, wo ich hingehe oder vielleicht hingehe
  function goingEvents() {
    const states = myStates();
    return myEvents().filter((e) => states[e.guid].st !== 'alt' && states[e.guid].st !== 'skip');
  }
  // Talks eines Tages zu Blöcken: offene Talks, die zusammenhängen, bilden einen
  // Block; Alternativen hängen an ihrem festgelegten Talk.
  function planUnits(items, states, sel = store.sel) {
    const units = [], win = (e) => winOf(e, sel[e.code]);
    items.filter((e) => states[e.guid].st !== 'alt').forEach((e) => {
      const w = win(e), open = states[e.guid].st === 'open';
      const last = units[units.length - 1];
      if (open && last && last.open && w.from < last.to) { last.items.push(e); last.to = Math.max(last.to, w.to); }
      else units.push({ open, items: [e], alts: [], from: w.from, to: w.to });
    });
    items.filter((e) => states[e.guid].st === 'alt').forEach((e) => {
      const u = units.find((x) => !x.open && states[x.items[0].guid].st === 'pick' && states[e.guid].conf.includes(x.items[0]));
      if (u) u.alts.push(e);
      else units.push({ open: false, items: [e], alts: [], from: win(e).from, to: win(e).to });   // festgelegter Talk steht an einem anderen Tag
    });
    return units.sort((a, b) => a.from - b.from);
  }
  function setPick(e, on) {
    const s = e && store.sel[e.code];
    if (!s) return;
    if (on) {
      myStates()[e.guid].conf.forEach((o) => { delete store.sel[o.code].pick; });
      s.pick = true;
      delete s.skip;
      toast(L(`Festgelegt: ${e.title}`, `Picked: ${e.title}`));
    } else {
      delete s.pick;
      toast(L('Wieder offen', 'Open again'));
    }
    save();
    render();
  }
  function setSkip(list, on) {
    list.forEach((e) => {
      const s = e && store.sel[e.code];
      if (!s) return;
      if (on) { s.skip = true; delete s.pick; } else delete s.skip;
    });
    toast(on ? L('Übersprungen', 'Skipped') : L('Wieder dabei', 'Back in your schedule'));
    save();
    render();
  }
  // Zeitänderungen lassen sich in der URL nicht merken – bleibt aus.
  const changedInfo = () => null;
  function snapshot(e, extra) {
    return Object.assign({ a: 0, l: e.dur, note: '', dur: e.dur }, extra || {});
  }
  // Für encodeSel: Dauer kennen, damit "ganzer Talk" kurz bleibt
  function withDur() {
    Object.entries(store.sel).forEach(([c, s]) => { const e = data && data.byCode[c]; if (e) s.dur = e.dur; });
  }
  function toggleSel(e) {
    if (!e) return;
    if (store.sel[e.code]) {
      delete store.sel[e.code];
      toast(L(`Entfernt: ${e.title}`, `Removed: ${e.title}`));
    } else {
      store.sel[e.code] = snapshot(e);
      const { st, conf } = myStates()[e.guid];
      toast(st === 'alt' ? L(`Als Alternative gemerkt: ${e.title}`, `Saved as an alternative: ${e.title}`)
        : st === 'open' ? L(`Gemerkt: ${e.title} – eine von ${conf.length + 1} Optionen`, `Saved: ${e.title} – one of ${conf.length + 1} options`)
          : L(`Hinzugefügt: ${e.title}`, `Added: ${e.title}`));
    }
    save();
    render();
  }

  // ---------------------------------------------------------------- Routing
  let route = { view: store.settings.view || 'kalender', day: 1, e: null };
  let modalPushed = false;

  function defaultDay() {
    if (!data) return 1;
    const t = now();
    const d = data.days.find((x) => t >= x.start && t < x.end);
    return d ? d.index : data.days[0]?.index || 1;
  }
  // Liest Ansicht, Tag und offenen Talk. Die Auswahl liest selFromQuery (async).
  function parseHash() {
    const h = location.hash.replace(/^#\/?/, '');
    const [p, q = ''] = h.split('?');
    const params = new URLSearchParams(q);
    const view = VIEWS.includes(p) ? p : (store.settings.view || 'kalender');
    const day = parseInt(params.get('day'), 10);
    route = { view, day: Number.isFinite(day) ? day : (route.day || defaultDay()), e: params.get('e'), o: params.get('o'), von: params.get('von') };
  }
  function hashFor(r) {
    const parts = [];
    if (r.view === 'kalender') parts.push('day=' + r.day);
    if (r.view === 'karte' && r.o) parts.push('o=' + encodeURIComponent(r.o));
    if (r.view === 'karte' && r.von) parts.push('von=' + encodeURIComponent(r.von));
    if (r.e) parts.push('e=' + encodeURIComponent(r.e));
    const p = encodeSel(store.sel);
    if (p) parts.push('p=' + p);
    if (groupInUrl && hasGroup()) parts.push('g=' + gs.list[0].skHex);
    return '#/' + r.view + (parts.length ? '?' + parts.join('&') : '');
  }
  const shareUrl = (view = 'mein') => location.origin + location.pathname + hashFor({ view, day: route.day, e: null });
  function go(patch) {
    const next = Object.assign({}, route, patch);
    if (next.view !== route.view) { next.e = null; store.settings.view = next.view; save(); }
    location.hash = hashFor(next);
  }
  function openDetail(guid) {
    modalPushed = true;
    location.hash = hashFor(Object.assign({}, route, { e: guid }));
  }
  function closeDetail() {
    if (modalPushed) { modalPushed = false; history.back(); }
    else location.hash = hashFor(Object.assign({}, route, { e: null }));
  }
  // Einträge, die wir selbst angelegt haben, tragen history.state.app. Bei
  // Zurück/Vorwärts haben sie eine ältere Auswahl → die aktuelle bleibt.
  // Ein eingefügter fremder Link hat keinen state → nachfragen.
  window.addEventListener('hashchange', async () => {
    const prevView = route.view, prevDay = route.day;
    const q = location.hash.split('?')[1] || '';
    const ownEntry = history.state && history.state.app;
    const dev = deviceFromHash();
    const devJoined = dev ? await adoptDevice(dev) : false;
    const gk = groupFromHash();
    const joined = gk ? joinGroup(gk.sk, gk.label) : null;
    if (joined) await setMembers();
    let other = null;
    if (!ownEntry && data && !dev) {
      try { other = await selFromQuery(q); } catch (e) { other = null; toast(L('Der Link ist beschädigt', 'The link is damaged'), 'error'); }
    }
    if (other && selKey(other) !== selKey(store.sel)) {
      const n = Object.keys(other).length;
      const choice = Object.keys(store.sel).length && n
        ? await askChoice(L('Anderen Fahrplan öffnen?', 'Open another schedule?'), L(`Der Link enthält ${n} Talks. Deine aktuelle Auswahl ersetzen oder beide zusammenführen?`, `The link contains ${n} talks. Replace your current selection or merge both?`),
          [{ id: 'replace', label: L('Ersetzen', 'Replace'), primary: true }, { id: 'merge', label: L('Zusammenführen', 'Merge') }, { id: null, label: L('Behalten', 'Keep mine') }])
        : 'replace';
      if (choice === 'replace') store.sel = other;
      else if (choice === 'merge') store.sel = Object.assign({}, store.sel, other);
    }
    parseHash();
    if (!route.e) modalPushed = false;
    withDur(); save();
    const scroll = route.view !== prevView || route.day !== prevDay;
    render({ scroll });
    if (devJoined) runGroup('join', afterDevice);
    else if (joined) runGroup('join', () => afterJoin(joined));
  });

  // ---------------------------------------------------------------- UI-Bausteine
  const btn = 'inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors disabled:opacity-50';
  const btnGhost = `${btn} text-slate-700 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-ink-800`;
  const sideItem = 'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm font-medium text-slate-600 transition-colors hover:bg-slate-200/60 hover:text-slate-900 disabled:opacity-50 dark:text-slate-400 dark:hover:bg-ink-850 dark:hover:text-slate-100';
  const btnSoft = `${btn} border border-slate-200 bg-white text-slate-800 hover:bg-slate-50 dark:border-ink-700 dark:bg-ink-850 dark:text-slate-100 dark:hover:bg-ink-800`;
  const btnPrimary = `${btn} bg-orange-500 text-white hover:bg-orange-600 shadow-sm`;
  const inputCls = 'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-orange-500 focus:outline-none dark:border-ink-700 dark:bg-ink-850 dark:text-slate-100';

  function toggleButton(e, size = 'sm') {
    const on = isSel(e.guid);
    const s = size === 'lg' ? 'size-10' : 'size-7';
    return `<button type="button" data-toggle="${esc(e.guid)}" aria-pressed="${on}"
      title="${on ? L('Aus meinem Fahrplan entfernen', 'Remove from my schedule') : L('Zu meinem Fahrplan hinzufügen', 'Add to my schedule')}"
      class="${s} no-print grid shrink-0 place-items-center rounded-full border transition-colors ${on
        ? 'border-orange-500 bg-orange-500 text-white hover:bg-orange-600'
        : 'border-slate-300 bg-white/80 text-slate-500 hover:border-orange-500 hover:text-orange-500 dark:border-ink-700 dark:bg-ink-900/80 dark:text-slate-400'}">
      ${icon(on ? 'check' : 'plus', size === 'lg' ? 'size-5' : 'size-4')}</button>`;
  }
  // Schildchen am Talk: offen, festgelegt oder Alternative
  function stateLabel(st, cls = 'text-[11px]') {
    const [ic, text, color] = {
      open: ['help', L('Option', 'Option'), 'text-orange-700 dark:text-orange-400'],
      pick: ['check', L('Festgelegt', 'Picked'), 'text-emerald-700 dark:text-emerald-400'],
      alt: ['list', L('Alternative', 'Alternative'), 'text-slate-500 dark:text-slate-400'],
      skip: ['x', L('Übersprungen', 'Skipped'), 'text-slate-500 dark:text-slate-400'],
    }[st] || [];
    return ic ? `<span class="inline-flex items-center gap-1 ${cls} font-semibold ${color}">${icon(ic, 'size-3')}${text}</span>` : '';
  }
  function pickButton(e, st) {
    if (st === 'skip') return `<button type="button" data-action="unskip" data-guid="${esc(e.guid)}" class="${btnSoft} no-print shrink-0 px-2.5 py-1 text-xs whitespace-nowrap">${icon('refresh', 'size-3.5')}${L('Doch hingehen', 'Go after all')}</button>`;
    if (st !== 'open' && st !== 'alt' && st !== 'pick') return '';
    const on = st === 'pick';
    return `<button type="button" data-action="${on ? 'unpick' : 'pick'}" data-guid="${esc(e.guid)}" class="${btnSoft} no-print shrink-0 px-2.5 py-1 text-xs whitespace-nowrap">${icon(on ? 'refresh' : 'check', 'size-3.5')}${on
      ? L('Wieder offen lassen', 'Undo pick') : st === 'alt' ? L('Zu diesem wechseln', 'Switch to this one') : L('Diesen nehmen', 'Pick this one')}</button>`;
  }
  const trackPill = (e) => e.track
    ? `<span class="inline-flex items-center gap-1.5 text-xs font-medium" style="color:color-mix(in oklab, ${e.color} 75%, currentColor)"><span class="size-2 shrink-0 rounded-full" style="background:${e.color}"></span>${esc(e.track)}</span>`
    : '';
  const speakersLine = (e) => e.persons.map((p) => esc(p.name)).join(', ');
  // Wo ein Raum liegt: aus der Karte, sonst die Beschreibung aus dem Fahrplan
  const floorName = (n) => n === 0 ? L('EG', 'ground floor') : L(`${n}. OG`, `${n}${['th', 'st', 'nd', 'rd'][n] || 'th'} floor`);
  const placeName = (p) => Array.isArray(p.name) ? L(...p.name) : p.name;
  const placeWhere = (p) => [p.hall, floorName(p.floor), p.area && L(`Konferenz ${p.area}`, `Conference ${p.area}`),
    p.side && (p.side === 'N' ? L('Seitenschiff Nord', 'north side') : L('Seitenschiff Süd', 'south side'))].filter(Boolean).join(', ');
  function roomWhere(name) {
    const p = VENUE.find(name);
    return p ? placeWhere(p) : data.roomByName[name]?.hall || '';
  }
  function roomLabel(name) {
    const where = roomWhere(name);
    return where ? `${esc(name)} <span class="opacity-60">· ${esc(where)}</span>` : esc(name);
  }
  // Wie roomLabel, führt aber zur Karte, wenn der Ort dort steht
  function roomLink(name) {
    const p = VENUE.find(name);
    return p ? `<a href="${hashFor({ view: 'karte', o: p.id })}" data-action="to-map" title="${L('Auf der Karte zeigen', 'Show on the map')}" class="underline decoration-slate-400/60 underline-offset-2 hover:decoration-current">${roomLabel(name)}</a>` : roomLabel(name);
  }
  const walkText = (min) => L(`ca. ${min} min Weg`, `approx. ${min} min walk`);

  // ---------------------------------------------------------------- Seitenleiste / Navigation
  let sideAdvOpen = false;
  // „Erweitert“ im Menü aufgeklappt (bleibt beim Neuzeichnen)
  document.addEventListener('toggle', (ev) => { if (ev.target.matches && ev.target.matches('details[data-side-adv]')) sideAdvOpen = ev.target.open; }, true);
  // „Annas Fahrplan“, bei s/ß/x/z am Ende „Max’ Fahrplan“; englisch „Anna’s schedule“
  const planOf = (name) => EN ? `${name}’s schedule` : `${name}${/[sßxz]$/i.test(name) ? '’' : 's'} Fahrplan`;
  function renderSidebar() {
    const count = data ? myEvents().length : 0;
    const navItem = (view, label, ic, badge) => {
      const active = route.view === view;
      return `<a href="${hashFor({ view, day: route.day })}" data-action="close-menu"
        class="flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${active
          ? 'bg-slate-200 text-slate-900 dark:bg-ink-800 dark:text-white'
          : 'text-slate-600 hover:bg-slate-200/60 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-ink-850 dark:hover:text-slate-100'}">
        ${icon(ic, 'size-[18px]')}<span class="flex-1">${label}</span>
        ${badge ? `<span class="rounded-full bg-orange-500 px-2 py-0.5 text-xs font-semibold text-white">${badge}</span>` : ''}</a>`;
    };
    const themeBtns = THEMES.map((t) => {
      const on = store.settings.theme === t.id;
      return `<button type="button" data-action="theme" data-theme="${t.id}" title="${t.label}"
        class="flex flex-1 flex-col items-center gap-1 rounded-md px-1 py-1.5 text-[11px] transition-colors ${on
          ? 'bg-white text-slate-900 shadow-sm dark:bg-ink-700 dark:text-white'
          : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'}">${icon(t.icon, 'size-4')}${t.short}</button>`;
    }).join('');
    const fetched = store.meta.fetchedAt ? fStamp.format(store.meta.fetchedAt) : '–';
    const curLang = store.settings.lang === 'de' || store.settings.lang === 'en' ? store.settings.lang : 'auto';
    const langBtns = LANGS.map((x) => `<button type="button" data-action="lang" data-lang="${x.id}" title="${x.label}"
        class="flex-1 rounded-md px-1 py-1 text-[11px] transition-colors ${curLang === x.id
          ? 'bg-white text-slate-900 shadow-sm dark:bg-ink-700 dark:text-white'
          : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'}">${x.short}</button>`).join('');

    const keepScroll = $('#sidebar [data-side-scroll]')?.scrollTop || 0;   // Position beim Neuzeichnen halten
    $('#sidebar').innerHTML = `
      <div class="flex h-14 items-center gap-3 px-4 lg:h-16">
        <div class="grid size-9 place-items-center rounded-lg bg-orange-500 font-mono text-sm font-bold text-white shadow-sm">${esc((data?.acronym || '40c3').toUpperCase().slice(0, 4))}</div>
        <div class="min-w-0 leading-tight">
          <div class="truncate font-semibold">${hasGroup() && myName() ? esc(planOf(myName())) : L('Mein Fahrplan', 'My schedule')}</div>
          <div class="truncate text-xs text-slate-500 dark:text-slate-400">${esc(data?.title || 'Chaos Communication Congress')}</div>
        </div>
        <button type="button" data-action="close-menu" class="ml-auto rounded-lg p-1.5 text-slate-500 hover:bg-slate-200 lg:hidden dark:hover:bg-ink-800" aria-label="${L('Menü schließen', 'Close menu')}">${icon('x')}</button>
      </div>
      <div data-side-scroll class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3" style="padding-bottom:calc(1rem + env(safe-area-inset-bottom))">
        <nav class="space-y-0.5">
          ${navItem('live', L('Live-Fahrplan', 'Live Schedule'), 'clock')}
          ${navItem('kalender', L('Programm-Kalender', 'Programme calendar'), 'calendar')}
          ${navItem('liste', L('Programm-Liste', 'Programme list'), 'list')}
          ${navItem('mein', L('Mein Fahrplan', 'My schedule'), 'star', count || '')}
          ${navItem('gruppe', L('Gesamtplan', 'Group plan'), 'users', hasGroup() ? Object.keys(members).length + 1 : '')}
          ${navItem('vortragende', L('Vortragende', 'Speakers'), 'mic')}
          ${navItem('karte', L('Karte', 'Map'), 'map')}
          ${navItem('statistik', L('Statistik', 'Statistics'), 'chart')}
          ${navItem('anleitung', L('Anleitung', 'Guide'), 'help')}
        </nav>
        <div class="mt-5 px-3 text-xs font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">${L('Meine Daten', 'My data')}</div>
        <div class="mt-1 space-y-0.5">
          <button type="button" data-action="share" class="${sideItem}">${icon('share', 'size-[18px]')}${L('Link teilen', 'Share link')}</button>
          <button type="button" data-action="paste-link" class="${sideItem}">${icon('download', 'size-[18px]')}${L('Link einfügen', 'Paste link')}</button>
          <details data-side-adv class="group/adv" ${sideAdvOpen ? 'open' : ''}>
            <summary class="${sideItem} cursor-pointer list-none [&::-webkit-details-marker]:hidden">${icon('gear', 'size-[18px]')}<span class="flex-1">${L('Erweitert', 'Advanced')}</span><span class="text-slate-400 transition-transform group-open/adv:rotate-180">${icon('chevron', 'size-4')}</span></summary>
            <div class="ml-[1.4rem] mt-0.5 space-y-0.5 border-l border-slate-200 pl-2 dark:border-ink-800">
              <button type="button" data-action="export" class="${sideItem}">${icon('download', 'size-[18px]')}${L('Export als JSON', 'Export as JSON')}</button>
              <button type="button" data-action="import" class="${sideItem}">${icon('upload', 'size-[18px]')}${L('Import aus JSON', 'Import from JSON')}</button>
              <button type="button" data-action="ics" class="${sideItem}">${icon('calendar', 'size-[18px]')}${L('In Kalender (.ics)', 'To calendar (.ics)')}</button>
              <button type="button" data-action="reset-device" class="${sideItem} !text-red-600 dark:!text-red-400">${icon('refresh', 'size-[18px]')}${L('Gerät zurücksetzen', 'Reset device')}</button>
            </div>
          </details>
        </div>

        ${sideGroups()}

        <div class="mt-5 space-y-3 border-t border-slate-200 pt-4 dark:border-ink-800">
        <div>
          <div class="mb-1.5 px-3 text-xs text-slate-500 dark:text-slate-400">${L('Darstellung', 'Appearance')}</div>
          <div class="flex gap-1 rounded-lg bg-slate-200/70 p-1 dark:bg-ink-850">${themeBtns}</div>
        </div>
        <div>
          <div class="mb-1.5 px-3 text-xs text-slate-500 dark:text-slate-400">Sprache · Language</div>
          <div class="flex gap-1 rounded-lg bg-slate-200/70 p-1 dark:bg-ink-850">${langBtns}</div>
        </div>
        <div class="flex items-center gap-2 pl-3 pr-1 text-xs text-slate-500 dark:text-slate-400">
          <span class="min-w-0 flex-1 truncate" title="${esc(data?.version || '')}">${navigator.onLine ? '' : '<span class="mr-1 rounded bg-amber-500 px-1.5 py-0.5 font-semibold text-white">Offline</span>'}${L('Stand', 'Updated')}: ${fetched}</span>
          <button type="button" data-action="refresh" class="rounded p-1 hover:bg-slate-200 dark:hover:bg-ink-800" title="${L('Fahrplan neu laden', 'Reload schedule')}">${icon('refresh', 'size-4')}</button>
          <a href="${OFFICIAL_URL}" target="_blank" rel="noopener" class="rounded p-1 hover:bg-slate-200 dark:hover:bg-ink-800" title="${L('Offizieller Fahrplan', 'Official schedule')}">${icon('external', 'size-4')}</a>
          <a href="${REPO_URL}" target="_blank" rel="noopener" class="rounded p-1 hover:bg-slate-200 dark:hover:bg-ink-800" title="${L('Quellcode auf GitHub', 'Source code on GitHub')}" aria-label="GitHub">${GITHUB_SVG('size-4')}</a>
        </div>
          <p class="px-3 text-[11px] leading-snug text-slate-400 dark:text-slate-500">${L('Inoffizielle Planungshilfe.', 'Unofficial planning aid.')}</p>
          <p class="flex items-center gap-1 px-3 text-[11px] text-slate-400 dark:text-slate-500">Made with <span class="text-red-500" aria-label="love">♥</span> and <span role="img" aria-label="Claude" title="Claude">${SPARK_SVG('size-3.5')}</span></p>
        </div>
      </div>`;
    if (keepScroll) $('#sidebar [data-side-scroll]').scrollTop = keepScroll;
  }

  function renderTopbar() {
    const titles = { live: L('Live-Fahrplan', 'Live Schedule'), kalender: L('Kalender', 'Calendar'), liste: L('Programm', 'Programme'), mein: L('Mein Fahrplan', 'My schedule'), gruppe: L('Gesamtplan', 'Group plan'), vortragende: L('Vortragende', 'Speakers'), karte: L('Karte', 'Map'), statistik: L('Statistik', 'Statistics'), anleitung: L('Anleitung', 'Guide') };
    $('#topbar').innerHTML = `
      <button type="button" data-action="open-menu" class="rounded-lg p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-ink-800" aria-label="${L('Menü', 'Menu')}">${icon('menu')}</button>
      <div class="min-w-0 flex-1">
        <div class="truncate font-semibold leading-tight">${titles[route.view]}</div>
        <div class="truncate text-xs text-slate-500 dark:text-slate-400">${esc(data?.acronym?.toUpperCase() || '')} · ${data ? myEvents().length : 0} ${L('Talks gewählt', 'talks selected')}${navigator.onLine ? '' : ' · <span class="font-semibold text-amber-600 dark:text-amber-400">offline</span>'}${sharing() ? ` · <span data-save-badge>${saveBadge()}</span>` : ''}</div>
      </div>`;
  }

  function renderBottomNav() {
    const count = data ? myEvents().length : 0;
    const item = (view, label, ic, badge) => {
      const active = route.view === view;
      return `<a href="${hashFor({ view, day: route.day })}" class="relative flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium ${active ? 'text-orange-500' : 'text-slate-500 dark:text-slate-400'}">
        ${icon(ic, 'size-[22px]')}${label}
        ${badge ? `<span class="absolute top-1 left-1/2 ml-2 rounded-full bg-orange-500 px-1.5 text-[10px] font-semibold leading-4 text-white">${badge}</span>` : ''}</a>`;
    };
    $('#bottomnav').innerHTML = item('live', L('Live-Fahrplan', 'Live Schedule'), 'clock') + item('kalender', L('Kalender', 'Calendar'), 'calendar') + item('liste', L('Liste', 'List'), 'list')
      + item('mein', L('Mein Plan', 'My plan'), 'star', count || '') + item('gruppe', L('Gruppe', 'Group'), 'users', hasGroup() ? Object.keys(members).length + 1 : '');
  }

  // ---------------------------------------------------------------- Jetzt / Als Nächstes
  function nowStatus() {
    const t = now();
    const states = myStates();
    const list = goingEvents();
    const current = list.filter((e) => { const w = win(e); return t >= w.from && t < w.to; });
    const first = list.find((e) => win(e).from > t);
    // Noch nicht entschieden: alle Optionen zeigen, die sich mit der ersten überschneiden
    const next = first ? list.filter((e) => e === first || (states[first.guid].st === 'open' && states[first.guid].conf.includes(e) && win(e).from > t)) : [];
    return { t, current, next };
  }
  const NEXT_MAX = 3;   // so viele Optionen höchstens als Karte
  function renderNowCard(compact) {
    if (!data) return '';
    const { t, current, next } = nowStatus();
    const confStart = data.days[0]?.start, confEnd = data.days[data.days.length - 1]?.end;
    if (!current.length && !next.length) {
      if (compact) return '';
      if (t > confEnd) return '';
      return Object.keys(store.sel).length ? '' : '';
    }
    const box = (label, e, sub, accent) => `
      <button type="button" data-open="${esc(e.guid)}" class="flex min-w-0 flex-1 items-stretch gap-3 rounded-xl border border-slate-200 bg-white p-3 text-left shadow-sm transition-shadow hover:shadow-md dark:border-ink-800 dark:bg-ink-900">
        <span class="w-1.5 shrink-0 rounded-full" style="background:${e.color}"></span>
        <span class="min-w-0 flex-1">
          <span class="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide ${accent}">${label}</span>
          <span class="mt-0.5 block truncate font-semibold">${esc(e.title)}</span>
          <span class="mt-0.5 block truncate text-sm text-slate-600 dark:text-slate-400">${sub}</span>
        </span>
      </button>`;
    const parts = [];
    current.forEach((e) => {
      const w = win(e);
      parts.push(box('<span class="relative flex size-2"><span class="absolute inline-flex size-full animate-ping rounded-full bg-red-500 opacity-75"></span><span class="relative inline-flex size-2 rounded-full bg-red-500"></span></span>' + L('Jetzt', 'Now'), e,
        L(`${roomLabel(e.room)} · gehen um ${hm(w.to)} (noch ${Math.max(1, Math.round((w.to - t) / MIN))} min)`, `${roomLabel(e.room)} · leave at ${hm(w.to)} (${Math.max(1, Math.round((w.to - t) / MIN))} min left)`), 'text-red-500'));
    });
    next.slice(0, NEXT_MAX).forEach((e, i) => {
      const w = win(e);
      const label = L('Als Nächstes', 'Up next') + (next.length > 1 ? ` · ${L(`Option ${i + 1} von ${next.length}`, `option ${i + 1} of ${next.length}`)}` : '');
      parts.push(box(label, e, `${hm(w.from)} ${relLabel(w.from - t)} · ${roomLabel(e.room)}`, 'text-orange-500'));
    });
    if (t < confStart && compact) return '';
    return `<div class="flex flex-col gap-2 sm:flex-row">${parts.join('')}</div>`;
  }

  // ---------------------------------------------------------------- Live-Fahrplan
  // Für unterwegs: nur der laufende und der nächste Zeitblock, von mir oder jemandem aus der Gruppe.
  // Congress-Tag von 6 bis 6 Uhr: day_start/day_end lassen am ersten und letzten Tag Talks außen vor
  function congressDay(t) {
    return data?.days.find((d) => { const from = Date.parse(d.date + 'T06:00:00+01:00'); return t >= from && t < from + 24 * 60 * MIN; })?.index;
  }

  // Blöcke für jetzt und als Nächstes, mit allen Optionen, die noch nicht vorbei sind
  function liveSlots(sel, t) {
    const states = statesOf(sel);
    const w = (e) => winOf(e, sel[e.code]);
    const list = Object.keys(sel).map((c) => data.byCode[c]).filter(Boolean).sort((a, b) => w(a).from - w(b).from);
    const left = (es) => es.filter((e) => w(e).to > t);
    const slots = planUnits(list.filter((e) => states[e.guid].st !== 'skip'), states, sel)
      .map((u) => ({ items: left(u.items), alts: left(u.alts).sort((a, b) => w(a).from - w(b).from) }))
      .filter((u) => u.items.length || u.alts.length);
    // Festgelegter Talk vorbei, Alternative läuft noch: nur zeigen, wenn sonst nichts läuft
    const running = (u) => (u.items.length ? u.items : u.alts).some((e) => w(e).from <= t);
    let current = slots.filter(running);
    if (current.some((u) => u.items.length)) current = current.filter((u) => u.items.length);
    const next = slots.find((u) => u.items.length && !running(u)) || null;
    const until = next ? w(next.items[0]).from : Infinity;
    const skipped = left(list.filter((e) => states[e.guid].st === 'skip')).filter((e) => w(e).from <= until);
    return { states, w, list, current, next, skipped };
  }

  const FROM_MAX = 60;   // so viele Minuten nach einem Talk gilt sein Raum noch als Standort
  let livePk = '';       // wessen Plan zu sehen ist ('' = meiner)
  function renderLive() {
    const t = now();
    if (livePk && !members[livePk]) livePk = '';
    const other = livePk ? members[livePk] : null;
    const { states, w, list, current, next, skipped } = liveSlots(other ? other.sel : store.sel, t);
    const today = congressDay(t);
    const muted = 'text-sm text-slate-600 dark:text-slate-400';

    // Wo ich vermutlich bin: im laufenden Talk, sonst im zuletzt besuchten.
    // Bei mehreren Optionen ist das unklar → keine Aussage über den Weg.
    let here = null;
    if (!other) {
      const going = goingEvents();
      const cur = going.filter((e) => w(e).from <= t && w(e).to > t);
      const last = going.filter((e) => w(e).to <= t && t - w(e).to <= FROM_MAX * MIN).sort((a, b) => w(b).to - w(a).to)[0];
      here = cur.length ? (cur.length === 1 ? cur[0] : null) : last && states[last.guid].st !== 'open' ? last : null;
    }
    // Wann muss ich los? Nur, wenn beide Orte bekannt sind.
    const wayRow = (e, big) => {
      if (!here || here === e || e.day !== here.day || here.open || e.open || w(e).from <= t) return '';
      const row = (ic, html, warn) => `<p class="flex items-start gap-2 rounded-lg text-sm ${big ? 'mt-3 px-3 py-2' : 'mt-1.5 px-2 py-1'} ${warn ? 'bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-200' : 'bg-slate-100 dark:bg-ink-850'}">${icon(ic, 'size-4 mt-0.5 shrink-0')}<span>${html}</span></p>`;
      if (here.room === e.room) return row('check', L('Im selben Raum', 'In the same room'));
      const a = VENUE.find(here.room), b = VENUE.find(e.room), way = VENUE.route(a, b);
      if (!way || !way.min) return '';
      const leave = w(e).from - way.min * MIN;
      const tight = w(e).from - w(here).to < (way.min + WALK_SPARE) * MIN;   // wie im ganzen Plan
      const late = leave <= t;
      return row('arrow', `<strong>${late ? L('Jetzt losgehen', 'Go now') : L(`Spätestens ${hm(leave)} los`, `Leave by ${hm(leave)}`)}</strong>${tight ? L(' – knapp!', ' – tight!') : ''} ·
        <a href="${hashFor({ view: 'karte', o: b.id, von: a.id })}" data-action="to-map" class="underline underline-offset-2">${walkText(way.min)}</a>${big ? ` ${L('ab', 'from')} ${esc(here.room)}` : ''}`, late || tight);
    };

    const card = (e, big) => {
      const x = w(e), st = states[e.guid].st, alt = st === 'alt', live = x.from <= t;
      const note = !other && store.sel[e.code]?.note;
      const day = e.day === today ? '' : `${esc(data.days.find((d) => d.index === e.day)?.[big ? 'label' : 'weekday'] || '')} · `;
      const done = live ? clamp(Math.round((t - x.from) / (x.to - x.from) * 100), 0, 100) : 0;
      const min = Math.max(1, Math.round((x.to - t) / MIN));
      return `
      <li><div role="button" tabindex="0" data-open="${esc(e.guid)}" class="flex cursor-pointer items-stretch gap-3 rounded-xl border bg-white dark:bg-ink-900 ${big ? 'p-4' : 'px-3 py-2'} ${alt ? 'border-dashed border-slate-300 dark:border-ink-700' : 'border-slate-200 shadow-xs dark:border-ink-800'}">
        <div class="w-1 shrink-0 rounded-full" style="background:${e.color}"></div>
        <div class="min-w-0 flex-1">
          <h3 class="text-pretty ${big ? 'line-clamp-3 text-xl leading-snug font-bold' : `line-clamp-2 leading-tight ${alt ? 'font-medium' : 'font-bold'}`}">${esc(e.title)}</h3>
          ${st === 'pick' || (other && st !== 'plain') ? `<div class="mt-0.5">${stateLabel(st, 'text-xs')}</div>` : ''}
          <p class="flex items-start gap-1.5 leading-snug font-semibold ${big ? 'mt-2 text-lg' : 'mt-1 text-sm'}">${icon('pin', big ? 'size-5 mt-0.5 shrink-0' : 'size-4 mt-0.5 shrink-0')}<span class="min-w-0 break-words">${roomLink(e.room)}</span></p>
          <div class="mt-1 flex items-center justify-between gap-2">
            <p class="text-sm text-slate-600 tabular-nums dark:text-slate-400">${day}${hm(x.from)}–${hm(x.to)} · <span class="font-semibold whitespace-nowrap ${live ? 'text-red-600 dark:text-red-400' : 'text-orange-700 dark:text-orange-400'}">${live ? L(`noch ${min} min`, `${min} min left`) : relLabel(x.from - t)}</span></p>
            ${other ? toggleButton(e) : pickButton(e, st)}
          </div>
          ${live && !alt ? `<div class="overflow-hidden rounded-full bg-slate-200 dark:bg-ink-700 ${big ? 'mt-3 h-1.5' : 'mt-1.5 h-1'}" aria-hidden="true"><div class="h-full rounded-full bg-red-500" style="width:${done}%"></div></div>` : ''}
          ${alt ? '' : wayRow(e, big)}
          ${note ? `<p class="mt-2 line-clamp-3 rounded-lg bg-slate-50 px-2 py-1 text-sm whitespace-pre-line dark:bg-ink-850">${esc(note)}</p>` : ''}
          ${!other && memberChips(e) ? `<div class="mt-1.5">${memberChips(e, big ? 'lg' : 'sm')}</div>` : ''}
        </div>
      </div></li>`;
    };
    // Große Karten nur, wenn es nichts zu entscheiden gibt; sonst kompakt, damit möglichst alles auf den Bildschirm passt
    const roomy = [...current, next].every((u) => !u || u.items.length + u.alts.length === 1) && current.length < 2;
    const slot = (u, isNow) => {
      const all = [...u.items, ...u.alts], n = all.length;
      const skip = other ? '' : `<button type="button" data-action="skip" data-guids="${all.map((e) => esc(e.guid)).join(',')}" class="${btnGhost} -my-1 px-2.5 py-1.5 text-xs">${icon('x', 'size-3.5')}${n > 1 ? L('Alle überspringen', 'Skip all') : L('Überspringen', 'Skip')}</button>`;
      return `
      <section>
        <div class="mb-1.5 flex items-center justify-between gap-2 px-1">
          <h2 class="flex items-center gap-2 text-sm font-semibold ${isNow ? 'text-red-600 dark:text-red-400' : 'text-orange-700 dark:text-orange-400'}">${isNow ? '<span class="size-2 rounded-full bg-red-500"></span>' : ''}${isNow ? L('Jetzt', 'Now') : L('Als Nächstes', 'Up next')}${n > 1 ? ` · ${n} ${L('Optionen', 'options')}` : ''}</h2>${skip}
        </div>
        <ul class="space-y-1.5">${all.map((e) => card(e, roomy)).join('')}</ul>
      </section>`;
    };

    // Umschalten zwischen mir und allen aus meinen Gruppen
    const people = Object.entries(members).sort(([, a], [, b]) => a.name.localeCompare(b.name, LANG));
    const chip = (pk, name, title) => {
      const on = livePk === pk, color = pk ? memberColor(pk) : '#f97316';
      return `<button type="button" data-action="live-person" data-pk="${esc(pk)}" aria-pressed="${on}" title="${esc(title)}"
        class="inline-flex max-w-full items-center gap-1.5 rounded-full border-2 py-1 pr-3 pl-1 text-sm font-medium ${on ? 'bg-slate-100 dark:bg-ink-800' : 'border-transparent text-slate-600 dark:text-slate-400'}" style="${on ? `border-color:${color}` : ''}">
        <span class="grid size-6 shrink-0 place-items-center rounded-full text-[10px] font-semibold text-white" style="background:${color}">${esc(initials(name))}</span><span class="truncate">${esc(pk ? title : L('Ich', 'Me'))}</span></button>`;
    };
    const chips = people.length ? `<div class="no-print flex flex-wrap gap-1" role="group" aria-label="${L('Wessen Plan?', 'Whose schedule?')}">
      ${chip('', myName() || L('Ich', 'Me'), L('Mein Plan', 'My plan'))}${people.map(([pk, m]) => chip(pk, m.name, gs.list.length > 1 && gById(m.gid) ? `${m.name} · ${gLabel(gById(m.gid))}` : m.name)).join('')}</div>` : '';

    let free = '';
    if (!current.length && next && today) {
      const first = next.items[0];
      free = first.day === today ? L(`Frei bis ${hm(w(first).from)}`, `Free until ${hm(w(first).from)}`) : L('Heute keine weiteren Talks', 'No more talks today');
    }
    const nothing = `
      <div class="rounded-2xl border border-dashed border-slate-300 p-6 text-center dark:border-ink-700">
        <h2 class="text-lg font-semibold">${list.length ? L('Keine weiteren Talks geplant', 'No more talks planned') : L('Noch keine Talks gewählt', 'No talks selected yet')}</h2>
      </div>`;
    const skippedRows = skipped.length ? `
      <section>
        <h2 class="mb-1 px-1 text-xs font-semibold text-slate-500 dark:text-slate-400">${L('Übersprungen', 'Skipped')}</h2>
        <ul class="space-y-1">${skipped.map((e) => `<li class="flex items-center gap-2 px-1 text-sm"><button type="button" data-open="${esc(e.guid)}" class="min-w-0 flex-1 truncate text-left text-slate-600 dark:text-slate-400"><span class="tabular-nums">${hm(w(e).from)}</span> ${esc(e.title)}</button>${pickButton(e, 'skip')}</li>`).join('')}</ul>
      </section>` : '';
    $('#view').innerHTML = `
      <div class="mx-auto max-w-xl space-y-3 px-3 py-3 sm:px-5 lg:py-6">
        <h1 class="sr-only">${L('Live-Fahrplan', 'Live Schedule')}</h1>
        ${chips}${appWelcome()}
        ${free ? `<p class="flex items-center gap-2 px-1 ${muted}">${icon('coffee', 'size-4 shrink-0')}${free}</p>` : ''}
        ${current.map((u) => slot(u, true)).join('')}${next ? slot(next, false) : ''}
        ${current.length || next ? '' : nothing}
        ${skippedRows}
        <a href="${hashFor({ view: 'kalender', day: today || defaultDay() })}" class="${btnGhost} w-full">${icon('calendar', 'size-4')}${L('Was läuft sonst?', 'What else is on?')}</a>
      </div>`;
  }

  // ---------------------------------------------------------------- Kalender
  let calRoomsOpen = false;   // Raum-Knöpfe über dem Kalender aufgeklappt
  function renderCalendar(opts) {
    const day = data.days.find((d) => d.index === route.day) || data.days[0];
    route.day = day.index;
    const dayEvents = data.events.filter((e) => e.day === day.index);
    const usedRooms = data.rooms.filter((r) => dayEvents.some((e) => e.col === r.name));
    const hidden = store.settings.hiddenRooms || [];
    let rooms = usedRooms.filter((r) => !hidden.includes(r.name));
    if (!rooms.length) rooms = usedRooms;
    const nHidden = usedRooms.length - rooms.length;
    const roomCol = {};
    rooms.forEach((r, i) => { roomCol[r.name] = i + 2; });
    const visible = dayEvents.filter((e) => roomCol[e.col]);
    const states = myStates();
    const onlyMine = store.settings.onlyMine;

    const half = 30 * MIN;
    // Mehrtägige Events ohne Raum am Tagesende abschneiden
    const endOf = (e) => (e.loose ? Math.min(e.end, Math.max(day.end, e.start + half)) : e.end);
    const t0 = Math.floor(Math.min(...visible.map((e) => e.start)) / half) * half;
    const t1 = Math.ceil(Math.max(...visible.map(endOf)) / half) * half;
    const slices = Math.max(1, Math.round((t1 - t0) / (SLICE * MIN)));
    const rowOf = (ms) => 2 + Math.round((ms - t0) / (SLICE * MIN));

    const rowEnd = (e) => Math.max(rowOf(endOf(e)), rowOf(e.start) + 1);
    // „Ohne festen Raum“: Gleichzeitiges nebeneinander, dafür so viele Spuren wie nötig
    const lane = {}, laneEnd = [];
    visible.filter((e) => e.loose).forEach((e) => {   // schon nach Beginn sortiert
      let i = laneEnd.findIndex((r) => r <= rowOf(e.start));
      if (i < 0) i = laneEnd.length;
      laneEnd[i] = rowEnd(e);
      lane[e.guid] = i;
    });
    const nLanes = Math.max(1, laneEnd.length);
    const nCols = rooms.length + (roomCol[LOOSE] ? nLanes - 1 : 0);

    const dayTabs = data.days.map((d) => {
      const on = d.index === day.index;
      return `<a href="${hashFor({ view: 'kalender', day: d.index })}" class="shrink-0 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${on
        ? 'border-orange-500 bg-orange-500 text-white'
        : 'border-slate-200 text-slate-600 hover:border-slate-300 dark:border-ink-700 dark:text-slate-300 dark:hover:border-ink-700 dark:hover:bg-ink-850'}">
        <span class="sm:hidden">${esc(d.weekday)} ${d.index}</span><span class="hidden sm:inline">${L('Tag', 'Day')} ${d.index} · ${esc(d.short)}</span></a>`;
    }).join('');
    const roomChips = usedRooms.map((r) => {
      const off = hidden.includes(r.name);
      return `<button type="button" data-action="room" data-room="${esc(r.name)}" class="shrink-0 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${off
        ? 'border-dashed border-slate-300 text-slate-400 dark:border-ink-700 dark:text-slate-500'
        : 'border-slate-300 bg-slate-100 text-slate-700 dark:border-ink-700 dark:bg-ink-850 dark:text-slate-200'}">${esc(r.label || r.name)}</button>`;
    }).join('');

    const cells = [];
    // Kopfzeile mit Räumen
    cells.push(`<div class="sticky top-0 left-0 z-40 border-b border-slate-200 bg-white dark:border-ink-800 dark:bg-ink-950" style="grid-row:1;grid-column:1"></div>`);
    rooms.forEach((r) => {
      cells.push(`<div class="sticky top-0 z-30 flex flex-col items-center justify-center border-b border-slate-200 bg-white/95 px-1 text-center backdrop-blur dark:border-ink-800 dark:bg-ink-950/95" style="grid-row:1;grid-column:${roomCol[r.name]}${r.name === LOOSE ? ` / span ${nLanes}` : ''}">
        <span class="w-full truncate text-sm font-semibold">${esc(r.label || r.name)}</span>
        ${r.hall ? `<span class="w-full truncate text-[11px] text-slate-500 dark:text-slate-400">${esc(r.hall)}</span>` : ''}</div>`);
    });
    // Zeitleiste und Linien
    for (let t = t0; t < t1; t += half) {
      const r = rowOf(t);
      const full = Math.round((t - t0) / MIN) % 60 === 0 || hm(t).endsWith(':00');
      cells.push(`<div class="pointer-events-none border-t ${full ? 'border-slate-200 dark:border-ink-800' : 'border-dashed border-slate-100 dark:border-ink-900'}" style="grid-row:${r};grid-column:2 / -1"></div>`);
      cells.push(`<div class="sticky left-0 z-20 border-r border-slate-200 bg-white pt-1 pr-1.5 text-right text-xs tabular-nums ${full ? 'font-semibold text-slate-700 dark:text-slate-300' : 'text-slate-400 dark:text-slate-500'} dark:border-ink-800 dark:bg-ink-950" style="grid-row:${r} / span 6;grid-column:1">${hm(t)}</div>`);
    }
    // Veranstaltungen
    visible.forEach((e) => {
      const sel = isSel(e.guid);
      const st = sel ? states[e.guid].st : '';
      const w = sel ? win(e) : null;
      const fade = onlyMine && !sel;
      cells.push(`
      <div role="button" tabindex="0" data-open="${esc(e.guid)}"
        class="group @container relative z-10 m-px flex min-w-0 overflow-hidden rounded-md border text-left shadow-xs transition-[box-shadow,opacity] hover:z-20 hover:shadow-md cursor-pointer
          ${st === 'open' ? 'border-2 border-dashed border-orange-500 bg-white dark:bg-ink-900'
            : st === 'alt' || st === 'skip' ? 'border-dashed border-orange-400 bg-white opacity-60 hover:opacity-100 dark:bg-ink-900'
              : sel ? 'border-orange-500 ring-1 ring-orange-500 bg-orange-50 dark:bg-orange-500/10' : 'border-slate-200 bg-white dark:border-ink-800 dark:bg-ink-900'}
          ${fade ? 'opacity-30 hover:opacity-100' : ''}"
        style="grid-row:${rowOf(e.start)} / ${rowEnd(e)};grid-column:${roomCol[e.col] + (lane[e.guid] || 0)}">
        <div class="hidden w-[4.25rem] shrink-0 flex-col gap-0.5 px-2 py-2 text-sm leading-tight tabular-nums text-slate-900 @[17rem]:flex" style="background:${e.color}">
          <span class="font-semibold">${hm(e.start)}</span><span class="opacity-80">${durLabel(e.dur)}</span>
        </div>
        <div class="w-1 shrink-0 @[17rem]:hidden" style="background:${e.color}"></div>
        <div class="flex min-w-0 flex-1 flex-col gap-0.5 px-2 py-1.5 @[17rem]:px-2.5 @[17rem]:py-2">
          <div>
            <div class="float-right ml-1.5">${toggleButton(e)}</div>
            <div class="text-[11px] font-semibold tabular-nums text-slate-500 @[17rem]:hidden dark:text-slate-400">${hm(e.start)} · ${durLabel(e.dur)}</div>
            <h3 class="cal-title text-[13px] leading-snug font-semibold break-words @[17rem]:text-sm"${/^(de|en)$/.test(e.language) ? ` lang="${e.language}"` : ''}>${esc(e.title)}</h3>
          </div>
          ${e.loose ? `<p class="line-clamp-2 text-xs leading-snug text-slate-600 dark:text-slate-400">${icon('pin', 'size-3 inline')} ${esc(e.room)}</p>` : ''}
          ${e.persons.length ? `<p class="line-clamp-2 text-xs leading-snug text-slate-600 dark:text-slate-400">${speakersLine(e)}</p>` : ''}
          <div class="mt-auto flex flex-wrap items-center gap-x-2 gap-y-0.5 pt-0.5">
            ${trackPill(e)}
            ${w && w.partial ? `<span class="text-[11px] font-medium text-orange-600 dark:text-orange-400">${icon('door', 'size-3 inline')} ${hm(w.from)}–${hm(w.to)}</span>` : ''}
            ${stateLabel(st)}
            ${memberChips(e)}
          </div>
        </div>
      </div>`);
    });
    // Jetzt-Linie
    const t = now();
    if (t >= t0 && t <= t1) {
      cells.push(`<div id="now-line" class="pointer-events-none relative z-30 border-t-2 border-red-500" style="grid-row:${rowOf(t)};grid-column:1 / -1">
        <span class="absolute -top-2.5 left-1 rounded bg-red-500 px-1 text-[10px] font-semibold leading-4 text-white">${hm(t)}</span></div>`);
    }

    const mineToday = myEvents().filter((e) => e.day === day.index).length;
    const nowCard = renderNowCard(true);
    $('#view').innerHTML = `
      <div class="cal-wrap" style="width:max(100%, calc(3.25rem + ${nCols} * var(--cal-col)))">
      <div class="cal-head z-40 border-b border-slate-200 bg-white px-3 pt-3 pb-3 sm:px-5 sm:pt-5 dark:border-ink-800 dark:bg-ink-950" style="width:${$('#main').clientWidth}px">
        <div class="flex flex-wrap items-end gap-x-3 gap-y-1">
          <h1 class="text-xl font-bold sm:text-2xl">${esc(day.label)}</h1>
          <span class="pb-0.5 text-sm text-slate-500 dark:text-slate-400">${L(`Tag ${day.index} · ${visible.length} Veranstaltungen · ${mineToday} gewählt`, `Day ${day.index} · ${visible.length} events · ${mineToday} selected`)}</span>
        </div>
        ${nowCard ? `<div class="mt-3">${nowCard}</div>` : ''}
        <div class="no-scrollbar -mx-3 mt-3 flex gap-2 overflow-x-auto px-3 sm:mx-0 sm:px-0">${dayTabs}</div>
        <div class="mt-3 flex flex-wrap items-center gap-2">
          <label class="inline-flex cursor-pointer items-center gap-2 rounded-full border border-slate-200 px-3 py-1 text-xs font-medium dark:border-ink-700">
            <input type="checkbox" data-action="only-mine" ${onlyMine ? 'checked' : ''} class="size-3.5 accent-orange-500"> ${L('Nur meine hervorheben', 'Highlight mine only')}
          </label>
          <button type="button" data-action="cal-rooms" aria-expanded="${calRoomsOpen}" aria-controls="cal-rooms" class="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${nHidden
            ? 'border-orange-500 text-orange-600 dark:text-orange-400' : 'border-slate-200 dark:border-ink-700'}">
            ${icon('filter', 'size-3.5')}${L('Räume', 'Rooms')} · ${nHidden ? L(`${rooms.length} von ${usedRooms.length}`, `${rooms.length} of ${usedRooms.length}`) : usedRooms.length}
            <span class="transition-transform ${calRoomsOpen ? 'rotate-180' : ''}">${icon('chevron', 'size-3.5')}</span>
          </button>
          ${nHidden ? `<button type="button" data-action="cal-rooms-all" class="text-xs font-medium text-orange-600 underline underline-offset-2 dark:text-orange-400">${L('Alle zeigen', 'Show all')}</button>` : ''}
          <div id="cal-rooms" class="${calRoomsOpen ? 'flex' : 'hidden'} w-full flex-wrap items-center gap-1.5">${roomChips}</div>
        </div>
      </div>
      <div class="cal-grid pb-24 lg:pb-8" style="grid-template-columns:3.25rem repeat(${nCols}, minmax(var(--cal-col), 1fr));grid-template-rows:3rem repeat(${slices}, minmax(0.45rem, auto));min-width:calc(3.25rem + ${nCols} * var(--cal-col))">
        ${cells.join('')}
      </div>
      </div>`;

    if (opts && opts.scroll) {
      requestAnimationFrame(() => {
        const main = $('#main');
        const line = $('#now-line');
        if (line) main.scrollTop = Math.max(0, line.offsetTop - 160);
        else main.scrollTop = 0;
      });
    }
  }

  // Kalender mit gedrückter Maustaste verschieben (für Mäuse ohne seitliches
  // Scrollrad). Touch und Stift scrollen von selbst. Gezogen wird nur
  // zwischen den Talks: Auf den Talks selbst lässt sich Text markieren.
  (() => {
    const main = $('#main');
    const DRAG_PX = 5;
    let pan = null;
    const end = () => {
      if (pan && pan.on) document.body.classList.remove('cal-pan');
      pan = null;
    };
    main.addEventListener('pointerdown', (ev) => {
      if (ev.pointerType !== 'mouse' || ev.button !== 0 || !ev.target.closest('.cal-grid') || ev.target.closest('[data-open]')) return;
      pan = { x: ev.clientX, y: ev.clientY, left: main.scrollLeft, top: main.scrollTop, on: false };
    });
    window.addEventListener('pointermove', (ev) => {
      if (!pan) return;
      if (!(ev.buttons & 1)) { end(); return; }   // außerhalb des Fensters losgelassen
      const dx = ev.clientX - pan.x, dy = ev.clientY - pan.y;
      if (!pan.on) {
        if (Math.hypot(dx, dy) < DRAG_PX) return;
        pan.on = true;
        document.body.classList.add('cal-pan');
      }
      main.scrollLeft = pan.left - dx;
      main.scrollTop = pan.top - dy;
    });
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    window.addEventListener('blur', end);
  })();

  // Text auf einem Talk mit der Maus markiert? Dann soll das Loslassen ihn nicht öffnen.
  (() => {
    let down = null;
    window.addEventListener('pointerdown', (ev) => { down = ev.pointerType === 'mouse' ? { x: ev.clientX, y: ev.clientY } : null; }, true);
    window.addEventListener('click', (ev) => {
      const moved = down && Math.hypot(ev.clientX - down.x, ev.clientY - down.y) >= 5;
      down = null;
      if (moved && ev.target.closest('#view') && String(getSelection()).trim()) { ev.preventDefault(); ev.stopPropagation(); }
    }, true);
  })();

  // ---------------------------------------------------------------- Liste
  const listState = { q: '', day: '', track: '', room: '', lang: '', mine: false, open: false };
  function renderList() {
    const sel = (key, label, all, options) => `
      <label class="flex min-w-0 flex-col gap-1">
        <span class="text-xs font-medium text-slate-500 dark:text-slate-400">${label}</span>
        <select data-filter="${key}" class="${inputCls} min-w-0 ${listState[key] ? '!border-orange-500 font-medium' : ''}">
          <option value="">${all}</option>
          ${options.map(([v, l]) => `<option value="${esc(v)}" ${listState[key] === String(v) ? 'selected' : ''}>${esc(l)}</option>`).join('')}
        </select>
      </label>`;
    const langs = [...new Set(data.events.flatMap((e) => e.language.split(',').map((s) => s.trim()).filter(Boolean)))].sort();
    const nMore = ['track', 'room', 'lang'].filter((k) => listState[k]).length;
    const anyFilter = nMore || listState.day || listState.mine || listState.q;
    const pill = (on, attrs, label) => `<button type="button" ${attrs} class="shrink-0 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${on
      ? 'border-orange-500 bg-orange-500 text-white'
      : 'border-slate-200 text-slate-700 hover:border-slate-300 dark:border-ink-700 dark:text-slate-300'}">${label}</button>`;
    const dayPills = [pill(!listState.day, 'data-action="list-day" data-day=""', L('Alle Tage', 'All days'))]
      .concat(data.days.map((d) => pill(listState.day === String(d.index), `data-action="list-day" data-day="${d.index}"`,
        `<span class="sm:hidden">${esc(d.weekday)} ${d.index}</span><span class="hidden sm:inline">${L('Tag', 'Day')} ${d.index} · ${esc(d.short)}</span>`)))
      .join('');
    $('#view').innerHTML = `
      <div class="sticky top-0 z-30 border-b border-slate-200 bg-white/95 px-3 py-3 backdrop-blur sm:px-5 dark:border-ink-800 dark:bg-ink-950/95">
        <h1 class="mb-3 hidden text-2xl font-bold lg:block">${L('Programm-Liste', 'Programme list')}</h1>
        <div class="flex gap-2">
          <div class="relative min-w-0 flex-1">
            <span class="pointer-events-none absolute inset-y-0 left-3 grid place-items-center text-slate-400">${icon('search', 'size-4')}</span>
            <input type="search" data-filter="q" value="${esc(listState.q)}" placeholder="${L('Titel, Person, Thema …', 'Title, person, topic …')}" class="${inputCls} pl-9">
          </div>
          <button type="button" data-action="list-filters" aria-expanded="${listState.open}" class="${btnSoft} relative shrink-0 sm:hidden ${listState.open || nMore ? '!border-orange-500 text-orange-600 dark:text-orange-400' : ''}">
            ${icon('filter', 'size-4')}Filter${nMore ? `<span class="grid size-5 place-items-center rounded-full bg-orange-500 text-[11px] font-bold text-white">${nMore}</span>` : ''}
          </button>
        </div>
        <div class="mt-2 flex flex-wrap gap-1.5">
          ${dayPills}
          ${pill(listState.mine, 'data-action="list-mine"', `${icon('star', 'size-3.5 inline -mt-0.5')} ${L('Nur meine', 'Mine only')}`)}
        </div>
        <div class="${listState.open ? 'grid' : 'hidden'} mt-3 grid-cols-2 gap-2 sm:mt-2 sm:grid sm:grid-cols-3">
          <div class="col-span-2 sm:col-span-1">${sel('track', 'Track', L('Alle Tracks', 'All tracks'), data.tracks.map((t) => [t.name, t.name]))}</div>
          ${sel('room', L('Raum', 'Room'), L('Alle Räume', 'All rooms'), data.rooms.filter((r) => data.events.some((e) => e.col === r.name)).map((r) => [r.name, r.label || r.name]))}
          ${sel('lang', L('Sprache', 'Language'), L('Alle', 'All'), langs.map((l) => [l, l.toUpperCase()]))}
        </div>
        ${anyFilter ? `<button type="button" data-action="list-reset" class="mt-2 text-xs font-medium text-orange-600 underline underline-offset-2 dark:text-orange-400">${L('Alle Filter zurücksetzen', 'Reset all filters')}</button>` : ''}
      </div>
      <div id="list-results" class="pb-24 lg:pb-8"></div>`;
    renderListResults();
  }
  function renderListResults() {
    const q = listState.q.trim().toLowerCase();
    const terms = q ? q.split(/\s+/) : [];
    const res = data.events.filter((e) => {
      if (listState.day && String(e.day) !== listState.day) return false;
      if (listState.track && e.track !== listState.track) return false;
      if (listState.room && e.col !== listState.room) return false;
      if (listState.lang && !e.language.split(',').map((s) => s.trim()).includes(listState.lang)) return false;
      if (listState.mine && !isSel(e.guid)) return false;
      if (terms.length) {
        const hay = `${e.title} ${e.subtitle} ${speakersLine(e)} ${e.track} ${e.room} ${e.type} ${e.abstract}`.toLowerCase();
        if (!terms.every((t) => hay.includes(t))) return false;
      }
      return true;
    });
    const states = myStates();
    const groups = data.days.map((d) => ({ d, list: res.filter((e) => e.day === d.index) })).filter((g) => g.list.length);
    const host = $('#list-results');
    if (!host) return;
    host.innerHTML = `
      <div class="px-3 pt-3 text-sm text-slate-500 sm:px-5 dark:text-slate-400">${L(`${res.length} von ${data.events.length} Veranstaltungen`, `${res.length} of ${data.events.length} events`)}</div>
      ${groups.map(({ d, list }) => `
        <section>
          <h2 class="sticky top-0 z-10 mt-2 bg-slate-50 px-3 py-1.5 text-sm font-semibold sm:px-5 dark:bg-ink-900">${esc(d.label)} <span class="font-normal text-slate-500">· ${L('Tag', 'Day')} ${d.index}</span></h2>
          <div class="divide-y divide-slate-100 dark:divide-ink-850">
            ${list.map((e) => listRow(e, states)).join('')}
          </div>
        </section>`).join('')}
      ${res.length ? '' : `<div class="p-10 text-center text-slate-500">${L('Nichts gefunden.', 'Nothing found.')}</div>`}`;
  }
  function listRow(e, states) {
    const sel = isSel(e.guid);
    const past = e.end < now();
    return `
      <div role="button" tabindex="0" data-open="${esc(e.guid)}"
        class="flex cursor-pointer items-start gap-3 px-3 py-3 transition-colors hover:bg-slate-50 sm:px-5 dark:hover:bg-ink-900 ${sel ? 'bg-orange-50/70 dark:bg-orange-500/5' : ''} ${past ? 'opacity-60' : ''}">
        <div class="w-12 shrink-0 pt-0.5 text-sm tabular-nums leading-tight">
          <div class="font-semibold">${hm(e.start)}</div>
          <div class="text-xs text-slate-500 dark:text-slate-400">${durLabel(e.dur)}</div>
        </div>
        <div class="w-1 shrink-0 self-stretch rounded-full" style="background:${e.color}"></div>
        <div class="min-w-0 flex-1">
          <h3 class="font-semibold leading-snug text-pretty">${esc(e.title)}</h3>
          ${e.subtitle ? `<p class="text-sm text-slate-600 dark:text-slate-400">${esc(e.subtitle)}</p>` : ''}
          ${e.persons.length ? `<p class="mt-0.5 text-sm text-slate-600 dark:text-slate-400">${speakersLine(e)}</p>` : ''}
          <div class="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
            <span class="inline-flex items-center gap-1">${icon('pin', 'size-3.5')}${esc(e.room)}</span>
            ${trackPill(e)}
            ${e.language ? `<span>${langLabel(e.language)}</span>` : ''}
            ${e.type && e.type !== 'Talk' ? `<span class="rounded bg-slate-100 px-1.5 py-0.5 dark:bg-ink-800">${esc(e.type)}</span>` : ''}
            ${sel ? stateLabel(states[e.guid].st, 'text-xs') : ''}
            ${memberChips(e)}
          </div>
        </div>
        ${toggleButton(e)}
      </div>`;
  }

  // ---------------------------------------------------------------- Mein Fahrplan
  // Home-Bildschirm-App, noch leer: zeigen, wie der Plan aus Safari herüberkommt
  function appWelcome() {
    if (!STANDALONE || Object.keys(store.sel).length || hasGroup()) return '';
    return `
      <div class="mt-4 rounded-xl border border-orange-200 bg-orange-50 p-4 text-sm dark:border-orange-500/30 dark:bg-orange-500/10">
        <div class="flex items-start gap-3">
          <span class="grid size-8 shrink-0 place-items-center rounded-full bg-orange-500 text-white">${icon('phone', 'size-4')}</span>
          <div class="min-w-0 flex-1">
            <p class="font-semibold">${L('Plan aus Safari übernehmen', 'Bring your plan over from Safari')}</p>
            <p class="mt-1 text-slate-700 dark:text-slate-300">${L('Die App hat einen eigenen Speicher, getrennt von Safari. So holst du deinen Plan herüber:', 'The app has its own storage, separate from Safari. To bring your plan over:')}</p>
            <ol class="mt-1 list-decimal space-y-0.5 pl-5 text-slate-700 dark:text-slate-300">${L(`
              <li>In Safari die Seite öffnen und <b>Link teilen</b> antippen.</li>
              <li><b>„Für mich – aufs Handy“</b> (mit Gruppe) oder <b>„Fahrplan zeigen“</b> wählen und den Link kopieren.</li>
              <li>Hierher zurück und <b>Link einfügen</b> antippen.</li>`, `
              <li>Open the page in Safari and tap <b>Share link</b>.</li>
              <li>Choose <b>“For me – to my phone”</b> (with a group) or <b>“Show schedule”</b> and copy the link.</li>
              <li>Come back here and tap <b>Paste link</b>.</li>`)}
            </ol>
            <button type="button" data-action="paste-link" class="${btnPrimary} mt-3 py-1.5">${icon('download', 'size-4')}${L('Link einfügen', 'Paste link')}</button>
          </div>
        </div>
      </div>`;
  }
  // Kompletter Reset NUR dieses Geräts: alle lokalen Daten weg, nichts wird gesendet.
  // Andere Geräte und die Gruppe auf den Relays bleiben unberührt.
  async function resetDevice() {
    const n = Object.keys(store.sel).length;
    lastDialogValue = '';
    const c = await askChoice(L('Gerät zurücksetzen?', 'Reset this device?'), `${L(
      `<p>Löscht <b>auf diesem Gerät</b>:</p>
       <ul class="mt-1 list-disc space-y-0.5 pl-5">
         <li>deine Auswahl${n ? ` (${n} Talk${n === 1 ? '' : 's'})` : ''} mit Zeiten und Notizen</li>
         ${hasGroup() ? `<li>${gs.list.length === 1 ? 'die Gruppe' : `alle ${gs.list.length} Gruppen`}, deinen Namen „${esc(myName())}“ und deine Schlüssel</li>` : ''}
         <li>Einstellungen und den gespeicherten Fahrplan</li>
       </ul>
       <p class="mt-2"><b>Nicht betroffen:</b> deine anderen Geräte${hasGroup() ? ' und die Gruppen – dein zuletzt geteilter Plan bleibt dort sichtbar' : ''}. ${hasGroup() ? 'Ohne Geräte-Link kannst du hier nicht mehr als dieselbe Person beitreten.' : ''}</p>
       <p class="mt-2 text-xs text-slate-500 dark:text-slate-400">Tipp: Vorher „Als JSON speichern“.</p>`,
      `<p>Deletes <b>on this device</b>:</p>
       <ul class="mt-1 list-disc space-y-0.5 pl-5">
         <li>your selection${n ? ` (${n} talk${n === 1 ? '' : 's'})` : ''} with times and notes</li>
         ${hasGroup() ? `<li>${gs.list.length === 1 ? 'the group' : `all ${gs.list.length} groups`}, your name “${esc(myName())}” and your keys</li>` : ''}
         <li>settings and the stored schedule</li>
       </ul>
       <p class="mt-2"><b>Not affected:</b> your other devices${hasGroup() ? ' and the groups – your last shared plan stays visible there' : ''}. ${hasGroup() ? 'Without a device link you cannot rejoin here as the same person.' : ''}</p>
       <p class="mt-2 text-xs text-slate-500 dark:text-slate-400">Tip: “Save as JSON” first.</p>`)}
       <label class="mt-3 block text-xs font-medium text-slate-600 dark:text-slate-300">${L('Zum Bestätigen <b>reset</b> eingeben', 'Type <b>reset</b> to confirm')}
         <input data-dlg-input class="${inputCls} mt-1" placeholder="reset" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false">
       </label>`,
      [{ id: 'reset', label: L('Gerät zurücksetzen', 'Reset device'), danger: true }, { id: null, label: L('Abbrechen', 'Cancel') }]);
    if (c !== 'reset') return;
    if ((lastDialogValue || '').trim().toLowerCase() !== 'reset') { toast(L('Nicht zurückgesetzt – bitte genau „reset“ eingeben', 'Not reset – please type exactly “reset”'), 'warn'); return; }
    clearTimeout(autoTimer);
    resetting = true;
    try {
      Object.keys(localStorage).filter((k) => k.startsWith(DEMO ? KEY_PREFIX : 'fahrplan40c3')).forEach((k) => localStorage.removeItem(k));
      Object.keys(sessionStorage).filter((k) => k.startsWith(DEMO ? KEY_PREFIX : 'fahrplan40c3')).forEach((k) => sessionStorage.removeItem(k));
    } catch (e) { /* weiter */ }
    // Offline-Speicher nur mit Netz leeren – sonst ginge die Seite offline gar nicht mehr
    if (navigator.onLine && window.caches) {
      try { await Promise.all((await caches.keys()).filter((k) => k.startsWith('fahrplan-')).map((k) => caches.delete(k))); } catch (e) { /* egal */ }
    }
    location.replace(location.pathname + location.search + '#/kalender');
    setTimeout(() => location.reload(), 50);
  }

  // Einmaliger Hinweis beim ersten Start als Web-App (eigener Speicher, Gruppe fehlt)
  const APP_INTRO_KEY = 'fahrplan40c3:appIntro';
  async function appFirstRun() {
    if (!STANDALONE || hasGroup()) return;
    try { if (localStorage.getItem(APP_INTRO_KEY)) return; localStorage.setItem(APP_INTRO_KEY, '1'); } catch (e) { return; }
    if ($('#dialog-root').innerHTML) return;
    const n = Object.keys(store.sel).length;
    const c = await askChoice(L('Willkommen in der App', 'Welcome to the app'), L(
      `${n ? `<p>Deine <b>${n} Talk${n === 1 ? '' : 's'}</b> sind übernommen.</p>` : ''}
       <p class="${n ? 'mt-2' : ''}">Die App hat einen <b>eigenen Speicher</b>, getrennt vom Browser. Eine <b>Gruppe</b> und dein Name kommen deshalb nicht automatisch mit.</p>
       <p class="mt-2">So holst du sie herüber: Im Browser <b>Link teilen → „Für mich – aufs Handy“</b> wählen, Link kopieren, hier <b>Link einfügen</b>.</p>
       <p class="mt-2 text-xs text-slate-500 dark:text-slate-400">Später jederzeit im Menü unter „Link einfügen“.</p>`,
      `${n ? `<p>Your <b>${n} talk${n === 1 ? '' : 's'}</b> came along.</p>` : ''}
       <p class="${n ? 'mt-2' : ''}">The app has its <b>own storage</b>, separate from the browser. So a <b>group</b> and your name do not come along automatically.</p>
       <p class="mt-2">To bring them over: in the browser choose <b>Share link → “For me – to my phone”</b>, copy the link, then tap <b>Paste link</b> here.</p>
       <p class="mt-2 text-xs text-slate-500 dark:text-slate-400">You can do this later from the menu under “Paste link”.</p>`),
      [{ id: 'paste', label: L('Link einfügen', 'Paste link'), primary: true }, { id: null, label: n ? L('Nein danke, passt so', 'No thanks, all good') : L('Nein danke', 'No thanks') }]);
    if (c === 'paste') pasteLink();
  }
  // Einen kopierten Link dieser Seite übernehmen (Plan-, Geräte- oder Einladungslink)
  // joinOnly: nur Einladungs- oder Geräte-Links (mit Gruppenschlüssel g=)
  // Kein Zugriff auf die Zwischenablage: immer direkt das Eingabefeld zeigen
  async function pasteLink(joinOnly = false) {
    const parse = (t) => {
      const m = String(t || '').trim().match(/#\/?[a-z]+\?[^\s]*/);
      const q = m ? m[0].split('?')[1] || '' : '';
      return m && (joinOnly ? /(^|&)gs?=/ : /(^|[?&])(p|t|gs?)=/).test(q) ? m[0] : null;
    };
    lastDialogValue = '';
    const ok = await askChoice(joinOnly ? L('Gruppe beitreten', 'Join group') : L('Link einfügen', 'Paste link'),
        `${joinOnly
          ? L('Füge den <b>Einladungslink</b> deiner Gruppe ein. Bist du schon in der Gruppe und willst nur dieses Gerät verbinden, nimm deinen Link „Für mich – aufs Handy“.', 'Paste your group’s <b>invite link</b>. If you are already in the group and only want to connect this device, use your “For me – to my phone” link.')
          : L('Füge hier einen Link dieser Seite ein: „Für mich – aufs Handy“, einen Fahrplan-Link oder eine Einladung.', 'Paste a link from this site here: “For me – to my phone”, a schedule link or an invite.')}
         <input data-dlg-input class="${inputCls} mt-3 font-mono text-xs" placeholder="https://…#/mein?…" autocomplete="off" autocapitalize="off" spellcheck="false">`,
        [{ id: 'ok', label: L('Übernehmen', 'Apply'), primary: true }, { id: null, label: L('Abbrechen', 'Cancel') }]);
    if (!ok) return;
    const frag = parse(lastDialogValue);
    if (!frag) { toast(joinOnly ? L('Das ist kein Einladungslink – bitte den ganzen Link kopieren', 'That is not an invite link – please copy the whole link') : L('Das ist kein Link dieser Seite – bitte den ganzen Link kopieren', 'That is not a link from this site – please copy the whole link'), 'warn'); return; }
    history.replaceState(null, '', location.pathname + location.search + '#/mein');   // kein eigener Eintrag → wird als fremder Link behandelt
    location.hash = frag;
  }

  function renderMine() {
    const list = myEvents();
    const miss = missing();
    const states = myStates();
    const t = now();
    // Zeit im Saal: ohne Alternativen, gleichzeitige Optionen nur einmal
    let totalMin = 0, seen = -Infinity;
    goingEvents().forEach((e) => { const w = win(e); totalMin += Math.max(0, w.to - Math.max(w.from, seen)) / MIN; seen = Math.max(seen, w.to); });
    const skipped = list.filter((e) => states[e.guid].st === 'skip');
    const dayUnits = data.days.map((d) => planUnits(list.filter((e) => e.day === d.index && !skipped.includes(e)), states));
    const nOpen = dayUnits.flat().filter((u) => u.open).length;

    const stat = (value, label, cls = '') => `
      <div class="rounded-xl border border-slate-200 bg-white p-3 dark:border-ink-800 dark:bg-ink-900">
        <div class="whitespace-nowrap text-xl font-bold tabular-nums sm:text-2xl ${cls}">${value}</div>
        <div class="text-xs text-slate-500 dark:text-slate-400">${label}</div>
      </div>`;

    const daySections = data.days.map((d, di) => {
      const items = list.filter((e) => e.day === d.index);
      if (!items.length) return '';
      const units = dayUnits[di];
      const rows = [];
      units.forEach((u, i) => {
        const prevU = units[i - 1];
        const gap = prevU ? Math.round((u.from - prevU.to) / MIN) : -1;
        const free = () => gap >= 60 ? L(`${durLabel(gap)} frei`, `${durLabel(gap)} free`) : L(`${gap} min Pause`, `${gap} min break`);
        if (gap >= 0 && (u.open || prevU.open)) {
          // Der Weg hängt davon ab, welche Option es wird
          if (gap > 0) rows.push(gapRow(gap >= 45 ? 'coffee' : 'arrow', L('mindestens ', 'at least ') + free(), 'text-slate-500 dark:text-slate-400'));
        } else if (gap >= 0) {
          const prev = prevU.items[0], e = u.items[0];
          const open = prev.open || e.open;   // Ort unbekannt → keine Aussage über den Weg
          const roomChange = open || prev.room !== e.room;
          const where = roomWhere(e.room);
          const hall = where ? ` (${esc(where)})` : '';
          const pA = open ? null : VENUE.find(prev.room), pB = open ? null : VENUE.find(e.room);
          const way = roomChange ? VENUE.route(pA, pB) : null;   // null: Lage unbekannt
          const wayLink = way && way.min ? ` · <a href="${hashFor({ view: 'karte', o: pB.id, von: pA.id })}" class="underline underline-offset-2">${walkText(way.min)}</a>` : '';
          const move = open ? L('Ort noch offen', 'Location TBD') : `${L('Raumwechsel', 'Room change')} ${esc(prev.room)} → <strong>${esc(e.room)}</strong>${hall}${wayLink}`;
          if (gap > 0 || roomChange) {
            const txt = [];
            if (gap > 0) txt.push(free());
            if (roomChange) txt.push(move);
            // Lage bekannt: Weg plus etwas Luft. Sonst pauschal unter 10 Minuten.
            const tight = roomChange && !open && gap < (way ? way.min + WALK_SPARE : 10);
            rows.push(gapRow(gap >= 45 ? 'coffee' : 'arrow', txt.join(' · ') + (tight ? L(' – knapp!', ' – tight!') : ''), tight ? 'text-amber-600 dark:text-amber-400' : 'text-slate-500 dark:text-slate-400'));
          } else {
            rows.push(gapRow('arrow', L('Direkt im selben Raum weiter', 'Straight on in the same room'), 'text-slate-500 dark:text-slate-400'));
          }
        }
        rows.push(u.open ? openSlot(u, states, t) : agendaItem(u.items[0], win(u.items[0]), states[u.items[0].guid].st, t) + altList(u, t));
      });
      const out = skipped.filter((e) => e.day === d.index);
      if (out.length) rows.push(`<li class="pt-2 text-xs font-semibold text-slate-500 dark:text-slate-400">${L('Übersprungen', 'Skipped')}</li>`, ...out.map((e) => agendaItem(e, win(e), 'skip', t)));
      const span = units.length ? ` · ${hm(units[0].from)}–${hm(Math.max(...units.map((u) => u.to)))}` : '';
      return `
        <section class="mt-6">
          <div class="mb-2 flex items-baseline gap-2">
            <h2 class="text-lg font-bold">${esc(d.label)}</h2>
            <span class="text-sm text-slate-500 dark:text-slate-400">${L('Tag', 'Day')} ${d.index} · ${items.length} Talk${items.length > 1 ? 's' : ''}${span}</span>
          </div>
          <ol class="relative space-y-1.5">${rows.join('')}</ol>
        </section>`;
    }).join('');

    const empty = `
      <div class="mt-8 rounded-2xl border border-dashed border-slate-300 p-8 text-center dark:border-ink-700">
        <div class="mx-auto grid size-12 place-items-center rounded-full bg-orange-100 text-orange-500 dark:bg-orange-500/15">${icon('star', 'size-6')}</div>
        <h2 class="mt-3 text-lg font-semibold">${L('Noch keine Talks gewählt', 'No talks selected yet')}</h2>
        <p class="mx-auto mt-1 max-w-md text-sm text-slate-500 dark:text-slate-400">${L(`Tippe im Kalender oder in der Liste auf ${icon('plus', 'size-4 inline')}, um Talks in deinen Fahrplan zu übernehmen. Oder importiere einen gespeicherten Fahrplan.`, `Tap ${icon('plus', 'size-4 inline')} in the calendar or the list to add talks to your schedule. Or import a saved schedule.`)}</p>
        <div class="mt-4 flex flex-wrap justify-center gap-2">
          <a href="${hashFor({ view: 'kalender', day: route.day })}" class="${btnPrimary}">${icon('calendar', 'size-4')}${L('Zum Kalender', 'To the calendar')}</a>
          <button type="button" data-action="import" class="${btnSoft}">${icon('upload', 'size-4')}${L('JSON importieren', 'Import JSON')}</button>
        </div>
      </div>`;

    const missBox = miss.length ? `
      <div class="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-500/40 dark:bg-amber-500/10">
        <div class="flex items-start gap-2">${icon('alert', 'size-4 mt-0.5 text-amber-600')}
          <div class="flex-1"><strong>${L(`${miss.length} gewählte${miss.length > 1 ? '' : 'r'} Talk${miss.length > 1 ? 's sind' : ' ist'} nicht mehr im Fahrplan:`, `${miss.length} selected talk${miss.length > 1 ? 's are' : ' is'} no longer in the schedule:`)}</strong>
            <ul class="mt-1 list-disc pl-5">${miss.map((c) => `<li>Code <code>${esc(c)}</code>${store.sel[c].note ? ` <span class="opacity-70">(${esc(store.sel[c].note)})</span>` : ''}</li>`).join('')}</ul>
          </div>
          <button type="button" data-action="drop-missing" class="${btnSoft} py-1">${L('Entfernen', 'Remove')}</button>
        </div>
      </div>` : '';

    const changed = list.filter((e) => changedInfo(e));
    const changedBox = changed.length ? `
      <div class="mt-4 rounded-xl border border-sky-300 bg-sky-50 p-3 text-sm dark:border-sky-500/40 dark:bg-sky-500/10">
        <div class="flex items-start gap-2">${icon('refresh', 'size-4 mt-0.5 text-sky-600')}
          <div class="flex-1"><strong>${L('Im Fahrplan geändert:', 'Changed in the schedule:')}</strong>
            <ul class="mt-1 list-disc pl-5">${changed.map((e) => `<li><button type="button" data-open="${esc(e.guid)}" class="underline underline-offset-2">${esc(e.title)}</button> – ${esc(changedInfo(e))}</li>`).join('')}</ul>
          </div>
          <button type="button" data-action="ack-changes" class="${btnSoft} py-1">${L('Verstanden', 'Got it')}</button>
        </div>
      </div>` : '';

    $('#view').innerHTML = `
      <div class="mx-auto max-w-3xl px-3 py-4 pb-24 sm:px-5 lg:py-6 lg:pb-10">
        <div class="flex flex-wrap items-center gap-2">
          <h1 class="mr-auto text-2xl font-bold">${L('Mein Fahrplan', 'My schedule')}</h1>
          <details class="no-print relative sm:hidden" data-menu>
            <summary class="${btnSoft} list-none p-2 [&::-webkit-details-marker]:hidden" aria-label="${L('Einstellungen: Export, Import, Teilen', 'Settings: export, import, share')}">${icon('gear', 'size-5')}</summary>
            <div class="absolute right-0 z-40 mt-2 w-64 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-xl dark:border-ink-700 dark:bg-ink-900">
              ${[
                ['share', 'share', L('Link teilen', 'Share link'), ''],
                ['ics', 'calendar', L('Kalenderdatei (.ics)', 'Calendar file (.ics)'), L('Für Handy-Kalender oder Outlook', 'For phone calendar or Outlook')],
                ['export', 'download', L('Als JSON speichern', 'Save as JSON'), L('Sicherung deines Plans', 'Backup of your plan')],
                ['import', 'upload', L('JSON laden', 'Load JSON'), ''],
              ].map(([a, ic, l, sub]) => `<button type="button" data-action="${a}" class="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm hover:bg-slate-50 dark:hover:bg-ink-850">${icon(ic, 'size-4 shrink-0 text-slate-500')}<span><span class="block font-medium">${l}</span>${sub ? `<span class="block text-xs text-slate-500 dark:text-slate-400">${sub}</span>` : ''}</span></button>`).join('')}
              <div class="my-1 border-t border-slate-100 dark:border-ink-800"></div>
              ${list.length || miss.length ? `<button type="button" data-action="clear" class="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10">${icon('trash', 'size-4 shrink-0')}<span><span class="block">${L('Alle Talks entfernen', 'Remove all talks')}</span><span class="block text-xs font-normal opacity-75">${L('Gruppe und Einstellungen bleiben', 'Group and settings stay')}</span></span></button>` : ''}
              <button type="button" data-action="reset-device" class="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10">${icon('refresh', 'size-4 shrink-0')}<span><span class="block">${L('Gerät zurücksetzen', 'Reset device')}</span><span class="block text-xs font-normal opacity-75">${L('Alles auf diesem Gerät löschen', 'Delete everything on this device')}</span></span></button>
            </div>
          </details>
          <div class="no-print hidden flex-wrap gap-1.5 sm:flex">
            <button type="button" data-action="export" class="${btnSoft} py-1.5" title="${L('Als JSON speichern', 'Save as JSON')}">${icon('download', 'size-4')}<span>Export</span></button>
            <button type="button" data-action="import" class="${btnSoft} py-1.5" title="${L('JSON laden', 'Load JSON')}">${icon('upload', 'size-4')}<span>Import</span></button>
            <button type="button" data-action="ics" class="${btnSoft} py-1.5" title="${L('Kalenderdatei für Handy/Outlook', 'Calendar file for phone/Outlook')}">${icon('calendar', 'size-4')}<span>.ics</span></button>
            <button type="button" data-action="share" class="${btnSoft} py-1.5" title="${L('Link mit deiner Auswahl', 'Link with your selection')}">${icon('share', 'size-4')}<span class="hidden sm:inline">${L('Teilen', 'Share')}</span></button>
            ${list.length || miss.length ? `<button type="button" data-action="clear" class="${btnGhost} py-1.5 text-red-600 dark:text-red-400" title="${L('Alles entfernen', 'Remove all')}">${icon('trash', 'size-4')}</button>` : ''}
          </div>
        </div>
        ${list.length ? `<div class="mt-4 grid grid-cols-3 gap-2">
          ${stat(list.length, 'Talks')}
          ${stat(durLabel(Math.round(totalMin)), L('im Saal', 'in the hall'))}
          ${stat(nOpen, nOpen === 1 ? L('Zeit noch offen', 'slot open') : L('Zeiten noch offen', 'slots open'), nOpen ? 'text-orange-600 dark:text-orange-400' : '')}
        </div>
        <a href="${hashFor({ view: 'statistik' })}" class="no-print mt-2 inline-flex items-center gap-1.5 text-sm font-medium text-orange-600 underline underline-offset-2 dark:text-orange-400">${icon('chart', 'size-4')}${L('Mehr Statistik', 'More statistics')}</a>` : ''}
        ${list.length ? `<div class="mt-3">${renderNowCard(false)}</div>` : ''}
        ${appWelcome()}
        ${renderGroupCard(true)}
        ${changedBox}${missBox}
        ${list.length ? daySections : empty}
      </div>`;
  }
  function gapRow(ic, html, cls) {
    return `<li class="flex items-start gap-2 py-1 pr-2 pl-[4.5rem] text-xs leading-snug ${cls}">${icon(ic, 'size-3.5 mt-px shrink-0')}<span>${html}</span></li>`;
  }
  // Block mit mehreren Talks zur selben Zeit, noch nicht entschieden
  function openSlot(u, states, t) {
    const n = u.items.length;
    let hint = L('Alles gemerkt. Leg dich fest, wann du willst.', 'All saved. Pick one whenever you like.');
    if (n === 1) hint = `${L('Gleichzeitig mit', 'At the same time as')}: ${states[u.items[0].guid].conf.map((c) => esc(c.title)).join(', ')}`;
    if (n === 2) {
      const [a, b] = u.items.map(win);
      if (b.from > a.from && b.to > a.to) {
        hint += ' ' + L(`Oder beide sehen: den ersten um <strong>${hm(b.from)}</strong> verlassen (${Math.round((a.to - b.from) / MIN)} min früher).`, `Or see both: leave the first at <strong>${hm(b.from)}</strong> (${Math.round((a.to - b.from) / MIN)} min early).`);
      }
    }
    return `
      <li class="rounded-2xl border-2 border-dashed border-orange-300 p-2 dark:border-orange-500/40" data-slot>
        <div class="px-1 pb-2">
          <div class="text-sm font-semibold tabular-nums">${hm(u.from)}–${hm(u.to)} · ${n} ${n === 1 ? L('Option', 'option') : L('Optionen', 'options')}</div>
          <p class="text-xs text-slate-500 dark:text-slate-400">${hint}</p>
        </div>
        <ol class="space-y-1.5">${u.items.map((e) => agendaItem(e, win(e), 'open', t)).join('')}</ol>
      </li>`;
  }
  // Alternativen unter dem festgelegten Talk, zugeklappt
  const altOpen = new Set();   // guid des festgelegten Talks
  function altList(u, t) {
    const n = u.alts.length;
    if (!n) return '';
    const guid = u.items[0].guid, open = altOpen.has(guid);
    return `
      <li class="pl-4">
        <button type="button" data-action="alts" data-guid="${esc(guid)}" aria-expanded="${open}" class="no-print inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-ink-850">
          <span class="transition-transform ${open ? 'rotate-180' : ''}">${icon('chevron', 'size-3.5')}</span>${n} ${n === 1 ? L('Alternative', 'alternative') : L('Alternativen', 'alternatives')}</button>
        ${open ? `<ol class="mt-1 space-y-1.5">${u.alts.map((e) => agendaItem(e, win(e), 'alt', t)).join('')}</ol>` : ''}
      </li>`;
  }
  function agendaItem(e, w, st, t) {
    const state = t >= w.to ? 'past' : t >= w.from ? 'now' : 'future';
    const note = store.sel[e.code]?.note;
    const ch = changedInfo(e);
    return `
      <li class="${state === 'past' ? 'opacity-55' : ''}">
        <div role="button" tabindex="0" data-open="${esc(e.guid)}"
          class="flex cursor-pointer items-stretch gap-3 rounded-xl border bg-white p-3 shadow-xs transition-shadow hover:shadow-md dark:bg-ink-900
          ${state === 'now' && st !== 'alt' && st !== 'skip' ? 'border-red-500 ring-1 ring-red-500' : st === 'alt' || st === 'skip' ? 'border-dashed border-slate-300 dark:border-ink-700' : 'border-slate-200 dark:border-ink-800'}">
          <div class="w-14 shrink-0 text-sm tabular-nums leading-tight">
            <div class="text-[10px] font-semibold uppercase tracking-wide text-emerald-600 dark:text-emerald-400">${L('komme', 'arrive')}</div>
            <div class="font-bold">${hm(w.from)}</div>
            <div class="mt-1.5 text-[10px] font-semibold uppercase tracking-wide text-rose-600 dark:text-rose-400">${L('gehe', 'leave')}</div>
            <div class="font-bold">${hm(w.to)}</div>
          </div>
          <div class="w-1 shrink-0 rounded-full" style="background:${e.color}"></div>
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              ${state === 'now' ? `<span class="rounded bg-red-500 px-1.5 text-[11px] font-bold text-white">${L('JETZT', 'NOW')}</span>` : ''}
              <span class="inline-flex items-center gap-1 text-sm font-semibold text-slate-700 dark:text-slate-200">${icon('pin', 'size-3.5')}${roomLink(e.room)}</span>
            </div>
            <h3 class="mt-0.5 font-semibold leading-snug text-pretty">${esc(e.title)}</h3>
            ${e.persons.length ? `<p class="text-sm text-slate-600 dark:text-slate-400">${speakersLine(e)}</p>` : ''}
            <div class="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
              <span>Talk ${hm(e.start)}–${hm(e.end)}</span>
              ${w.partial ? `<span class="font-medium text-orange-600 dark:text-orange-400">${L(`nur ${durLabel(Math.round((w.to - w.from) / MIN))} von ${durLabel(e.dur)}`, `only ${durLabel(Math.round((w.to - w.from) / MIN))} of ${durLabel(e.dur)}`)}</span>` : ''}
              ${trackPill(e)}
              ${st === 'open' ? '' : stateLabel(st, 'text-xs')}
              ${ch ? `<span class="font-semibold text-sky-600 dark:text-sky-400">${L('geändert', 'changed')}: ${esc(ch)}</span>` : ''}
              ${memberChips(e)}
            </div>
            ${note ? `<p class="mt-1.5 rounded-lg bg-slate-50 px-2 py-1 text-sm whitespace-pre-line dark:bg-ink-850">${esc(note)}</p>` : ''}
            ${st === 'open' || st === 'alt' || st === 'skip' ? `<div class="mt-2">${pickButton(e, st)}</div>` : ''}
          </div>
          ${toggleButton(e)}
        </div>
      </li>`;
  }

  // ---------------------------------------------------------------- Karte
  // Gezeichnet aus data/venue.js. route.o = gewählter Ort, route.von = Start eines Wegs.
  const MAP_KINDS = {
    stage: { label: L('Vortragssäle', 'Lecture halls'), fill: 'fill-orange-600', bg: 'bg-orange-600', area: 'fill-orange-500/45 stroke-orange-600' },
    sos: { label: 'Self-organized Sessions', fill: 'fill-violet-700', bg: 'bg-violet-700', area: 'fill-violet-500/45 stroke-violet-700' },
    assembly: { label: L('Assembly-Flächen', 'Assembly areas'), fill: 'fill-green-700', bg: 'bg-green-700', area: 'fill-green-500/45 stroke-green-700' },
    entrance: { label: L('Eingänge', 'Entrances'), fill: 'fill-blue-700', bg: 'bg-blue-700', area: 'fill-blue-500/55 stroke-blue-700' },
  };
  const MAP_BOX = { x: 405, y: -5, w: 860, h: 1030 };
  const MAP_ZOOM = 5;
  let mapBox = Object.assign({}, MAP_BOX);   // sichtbarer Ausschnitt, bleibt beim Neuzeichnen
  let mapBusy = false;                       // gerade am Verschieben oder Zoomen

  function setMapBox(b) {
    const w = clamp(b.w, MAP_BOX.w / MAP_ZOOM, MAP_BOX.w), h = w * MAP_BOX.h / MAP_BOX.w;
    mapBox = {
      w, h,
      x: clamp(b.x, MAP_BOX.x, MAP_BOX.x + MAP_BOX.w - w),
      y: clamp(b.y, MAP_BOX.y, MAP_BOX.y + MAP_BOX.h - h),
    };
    const svg = $('#venue-map');
    if (!svg) return;
    svg.setAttribute('viewBox', `${mapBox.x} ${mapBox.y} ${mapBox.w} ${mapBox.h}`);
    // Ganz herausgezoomt scrollt ein Finger die Seite, sonst verschiebt er die Karte
    svg.style.touchAction = w < MAP_BOX.w ? 'none' : 'pan-y';
  }
  // Um einen Punkt der Karte zoomen, der dabei an seiner Stelle bleibt
  function zoomMap(factor, cx = mapBox.x + mapBox.w / 2, cy = mapBox.y + mapBox.h / 2) {
    const w = clamp(mapBox.w / factor, MAP_BOX.w / MAP_ZOOM, MAP_BOX.w);
    const k = w / mapBox.w;
    setMapBox({ w, x: cx - (cx - mapBox.x) * k, y: cy - (cy - mapBox.y) * k });
  }

  function mapSvg(sel, from, way) {
    const place = (p) => {
      if (!p.at) return '';
      const k = MAP_KINDS[p.kind], on = p === sel || p === from;
      const [bx, by] = p.badge || [p.x, p.y];
      const wide = p.sign.length > 2, r = p.kind === 'stage' ? 17 : 13;
      const w = wide ? 19 : r;
      return `<g role="button" tabindex="0" data-action="map-place" data-place="${p.id}" aria-label="${esc(placeName(p))}, ${esc(placeWhere(p))}" aria-pressed="${on}" class="group/p cursor-pointer outline-none">
        <title>${esc(placeName(p))}</title>
        ${p.shape ? `<polygon points="${p.shape}" stroke-width="${on ? 4 : 2}" stroke-linejoin="round" class="${k.area}"/>` : ''}
        ${p.badge ? `<path d="M${p.x} ${p.y}L${bx} ${by}" stroke-width="2" class="${k.area}"/><circle cx="${p.x}" cy="${p.y}" r="4" stroke-width="2" class="fill-white ${k.area.split(' ')[1]}"/>` : ''}
        ${on ? `<rect x="${bx - w - 7}" y="${by - r - 7}" width="${2 * w + 14}" height="${2 * r + 14}" rx="${r + 7}" stroke-width="4" class="fill-none stroke-slate-900 dark:stroke-white"/>` : ''}
        <rect x="${bx - w}" y="${by - r}" width="${2 * w}" height="${2 * r}" rx="${p.kind === 'sos' ? 5 : r}" stroke-width="2.5" ${p.approx ? 'stroke-dasharray="4 3"' : ''} class="${k.fill} stroke-white group-focus-visible/p:stroke-slate-900 dark:group-focus-visible/p:stroke-yellow-300"/>
        <text x="${bx}" y="${by}" dy=".36em" text-anchor="middle" font-size="${p.kind === 'stage' ? 19 : wide ? 13 : 15}" font-weight="700" class="fill-white">${p.sign}</text>
      </g>`;
    };
    const order = ['entrance', 'stage', 'assembly', 'sos'].flatMap((k) => VENUE.places.filter((p) => p.kind === k));
    const sorted = [...order.filter((p) => p !== sel && p !== from), ...order.filter((p) => p === sel || p === from)];
    const note = (x, y, text, anchor = 'start') => `<text x="${x}" y="${y}" text-anchor="${anchor}" font-size="17" font-weight="600" class="fill-slate-600 dark:fill-slate-300">${text}</text>`;
    return `<svg id="venue-map" viewBox="${mapBox.x} ${mapBox.y} ${mapBox.w} ${mapBox.h}" role="group" aria-label="${L('Karte des Geländes', 'Venue map')}" class="block w-full select-none" style="aspect-ratio:${MAP_BOX.w}/${MAP_BOX.h}">
      <g class="fill-slate-200 dark:fill-ink-800">${VENUE.links.map((p) => `<polygon points="${p}"/>`).join('')}</g>
      <polygon points="428,440 670,490 656,552 415,494" class="fill-slate-200 dark:fill-ink-800"/>
      ${note(543, 502, L('P · Parkhaus Mitte', 'P · Car park'), 'middle')}
      ${VENUE.halls.map((h) => `
        <g class="${h.muted ? 'opacity-50' : ''}">
          <polygon points="${h.pts}" transform="translate(0 11)" class="fill-slate-400 dark:fill-ink-950"/>
          <polygon points="${h.pts}" stroke-width="1.5" stroke-linejoin="round" class="fill-slate-300 stroke-slate-400 dark:fill-ink-700 dark:stroke-slate-600"/>
        </g>`).join('')}
      <g transform="translate(858 150)" class="stroke-slate-400 dark:stroke-slate-500" fill="none" stroke-width="4" stroke-linecap="round"><path d="M0 28V-48"/><path d="M-13-12H13M-9-20H9" stroke-width="7"/></g>
      ${note(880, 156, L('Fernsehturm', 'TV tower'))}
      <g transform="translate(1195 70)"><path d="M0-42L10 0L0 42L-10 0Z" class="fill-slate-300 dark:fill-ink-700"/><path d="M0-42L10 0H-10Z" class="fill-orange-500"/><text y="-48" text-anchor="middle" font-size="17" font-weight="700" class="fill-slate-600 dark:fill-slate-300">N</text></g>
      ${note(1240, 200, `${L('Bahnhof Dammtor', 'Dammtor station')} · CCH ↗`, 'end')}
      ${note(804, 242, placeName(VENUE.byId['eingang-mitte']))}
      ${note(1255, 855, placeName(VENUE.byId['eingang-ost']), 'end')}
      <g class="pointer-events-none">
        ${way && way.points.length ? `<polyline points="${way.points.join(' ')}" fill="none" stroke-width="9" stroke-linejoin="round" stroke-linecap="round" class="stroke-white dark:stroke-ink-950"/>
        <polyline points="${way.points.join(' ')}" fill="none" stroke-width="5" stroke-dasharray="1 10" stroke-linejoin="round" stroke-linecap="round" class="stroke-slate-900 dark:stroke-white"/>` : ''}
      </g>
      ${sorted.map(place).join('')}
      <g class="pointer-events-none">
        ${VENUE.halls.filter((h) => h.label).map((h) => `<text x="${h.label[0]}" y="${h.label[1]}" dy=".36em" text-anchor="middle" font-size="21" font-weight="800" stroke-width="4" paint-order="stroke" class="fill-slate-700 stroke-white/70 dark:fill-slate-100 dark:stroke-ink-950/70">${h.id}</text>`).join('')}
      </g>
    </svg>`;
  }

  function mapPanel(sel, from, way) {
    const swatch = (p) => `<span class="inline-grid h-6 min-w-6 shrink-0 place-items-center px-1 text-xs font-bold text-white ${MAP_KINDS[p.kind].bg} ${p.kind === 'sos' ? 'rounded' : 'rounded-full'}">${p.sign || '–'}</span>`;
    const card = 'rounded-xl border border-slate-200 bg-white p-4 dark:border-ink-800 dark:bg-ink-900';
    const muted = 'text-sm text-slate-600 dark:text-slate-400';
    let detail = '';
    if (from && !sel) {
      detail = `<div class="${card} flex items-center gap-3" role="status">
        <div class="min-w-0 flex-1"><div class="font-semibold">${L(`Weg ab ${esc(placeName(from))}`, `Route from ${esc(placeName(from))}`)}</div>
        <p class="${muted}">${L('Tippe jetzt das Ziel an.', 'Now tap the destination.')}</p></div>
        <button type="button" data-action="map-clear" class="${btnSoft}">${L('Abbrechen', 'Cancel')}</button></div>`;
    } else if (sel) {
      const t = now();
      const here = data.events.filter((e) => !e.open && e.end > t && VENUE.find(e.room) === sel);
      const today = here.slice(0, 5);
      detail = `<div class="${card}">
        <div class="flex items-start gap-3">
          ${swatch(sel)}
          <div class="min-w-0 flex-1">
            <h2 class="text-lg leading-tight font-bold">${esc(placeName(sel))}</h2>
            <p class="${muted}">${esc([placeWhere(sel), sel.seats ? L(`${sel.seats} Plätze`, `${sel.seats} seats`) : ''].filter(Boolean).join(' · '))}</p>
            ${sel.info ? `<p class="mt-1 text-sm">${esc(L(...sel.info))}</p>` : ''}
            ${sel.at ? (sel.approx ? `<p class="mt-1 text-xs text-slate-500 dark:text-slate-400">${L('Lage in der Halle nur ungefähr.', 'Position within the hall is approximate.')}</p>` : '')
              : `<p class="mt-1 text-xs text-slate-500 dark:text-slate-400">${L('Die genaue Lage ist nicht bekannt.', 'The exact position is not known.')}</p>`}
          </div>
          <button type="button" data-action="map-clear" class="-mt-1 -mr-2 rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-ink-800" aria-label="${L('Auswahl aufheben', 'Clear selection')}">${icon('x', 'size-4')}</button>
        </div>
        ${way ? `<p class="mt-3 flex items-center gap-2 rounded-lg bg-slate-100 px-3 py-2 text-sm dark:bg-ink-850">${icon('arrow', 'size-4')}<span>${L('Ab', 'From')} <strong>${esc(placeName(from))}</strong>: ${walkText(way.min)}</span></p>` : ''}
        ${sel.at ? `<button type="button" data-action="map-from" class="${btnSoft} mt-3">${icon('arrow', 'size-4')}${L('Weg von hier', 'Route from here')}</button>` : ''}
        ${today.length ? `<div class="mt-4 space-y-1">${today.map((e) => `
          <button type="button" data-open="${esc(e.guid)}" class="-mx-2 flex w-[calc(100%+1rem)] items-stretch gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-slate-100 dark:hover:bg-ink-850">
            <span class="w-1 shrink-0 rounded-full" style="background:${e.color}"></span>
            <span class="min-w-0 flex-1"><span class="block truncate font-medium">${esc(e.title)}</span>
            <span class="block text-xs text-slate-500 tabular-nums dark:text-slate-400">${e.start <= t ? `<strong class="text-red-600 dark:text-red-400">${L('jetzt', 'now')}</strong> · ` : ''}${esc(data.days.find((d) => d.index === e.day)?.weekday || '')} ${hm(e.start)}–${hm(e.end)}</span></span>
            ${isSel(e.guid) ? `<span class="self-center text-orange-500">${icon('check', 'size-4')}</span>` : ''}
          </button>`).join('')}</div>` : ''}
        ${here.length > today.length ? `<p class="mt-2 text-xs text-slate-500 dark:text-slate-400">${L(`und ${here.length - today.length} weitere`, `and ${here.length - today.length} more`)}</p>` : ''}
      </div>`;
    }
    return `${detail}
      <div class="${card} space-y-4">${Object.entries(MAP_KINDS).map(([kind, k]) => `
        <section>
          <h2 class="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">${k.label}</h2>
          <div class="mt-1">${VENUE.places.filter((p) => p.kind === kind).map((p) => `
            <button type="button" data-action="map-place" data-place="${p.id}" aria-pressed="${p === sel}" class="-mx-2 flex w-[calc(100%+1rem)] items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-slate-100 dark:hover:bg-ink-850 ${p === sel ? 'bg-slate-100 dark:bg-ink-850' : ''}">
              <span class="flex w-9 shrink-0 justify-center">${swatch(p)}</span>
              <span class="min-w-0 flex-1"><span class="font-medium">${esc(placeName(p))}</span>
              <span class="block text-xs text-slate-500 dark:text-slate-400">${esc(placeWhere(p))}</span></span>
            </button>`).join('')}</div>
        </section>`).join('')}
      </div>`;
  }

  function renderMap() {
    const sel = VENUE.byId[route.o] || null, from = VENUE.byId[route.von] || null;
    const way = sel && from && sel !== from ? VENUE.route(from, sel) : null;
    const zoomBtn = (action, sign, label) => `<button type="button" data-action="${action}" aria-label="${label}" title="${label}" class="grid size-10 place-items-center rounded-lg border border-slate-200 bg-white text-xl font-semibold shadow-sm hover:bg-slate-50 dark:border-ink-700 dark:bg-ink-850 dark:hover:bg-ink-800">${sign}</button>`;
    $('#view').innerHTML = `
      <div class="mx-auto max-w-6xl px-3 py-4 pb-24 sm:px-5 lg:py-6 lg:pb-10">
        <h1 class="mb-4 hidden text-2xl font-bold lg:block">${L('Karte', 'Map')}</h1>
        <div class="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div class="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-50 lg:sticky lg:top-4 dark:border-ink-800 dark:bg-ink-900">
            <div class="mx-auto lg:max-w-[calc((100dvh-8rem)*.835)]">${mapSvg(sel, from, way)}</div>
            <div class="absolute bottom-3 left-3 flex flex-col gap-1.5">
              ${zoomBtn('map-in', '+', L('Vergrößern', 'Zoom in'))}${zoomBtn('map-out', '−', L('Verkleinern', 'Zoom out'))}
            </div>
          </div>
          <div class="space-y-4">${mapPanel(sel, from, way)}
            <p class="text-xs text-slate-500 dark:text-slate-400">${L(`Vereinfachte, inoffizielle Karte nach Raumplan v${VENUE.version}, nicht maßstabsgetreu. Wegzeiten sind geschätzt, Räume können sich ändern.`, `Simplified, unofficial map based on room plan v${VENUE.version}, not to scale. Walking times are estimates, rooms may change.`)}</p>
          </div>
        </div>
      </div>`;
    setMapBox(mapBox);
    bindMap($('#venue-map'));
  }

  // Verschieben mit Maus oder Finger, Zoomen mit zwei Fingern oder Strg/⌘ + Mausrad
  function bindMap(svg) {
    const pts = new Map();
    let moved = false, startX = 0, startY = 0;
    mapBusy = false;
    const toMap = (x, y) => {
      const r = svg.getBoundingClientRect();
      return [mapBox.x + (x - r.left) / r.width * mapBox.w, mapBox.y + (y - r.top) / r.height * mapBox.h];
    };
    svg.addEventListener('pointerdown', (ev) => {
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      if (!pts.size) { moved = false; startX = ev.clientX; startY = ev.clientY; }
      pts.set(ev.pointerId, [ev.clientX, ev.clientY]);
      mapBusy = true;
    });
    svg.addEventListener('pointermove', (ev) => {
      const old = pts.get(ev.pointerId);
      if (!old) return;
      if (!moved) {
        if (pts.size < 2 && Math.hypot(ev.clientX - startX, ev.clientY - startY) < 6) return;
        moved = true;
      }
      // Erst beim Ziehen festhalten, sonst käme der Klick nicht beim Ort an
      if (!svg.hasPointerCapture(ev.pointerId)) svg.setPointerCapture(ev.pointerId);
      const cur = [ev.clientX, ev.clientY];
      const scale = mapBox.w / svg.getBoundingClientRect().width;
      if (pts.size === 1) {
        setMapBox({ w: mapBox.w, x: mapBox.x - (cur[0] - old[0]) * scale, y: mapBox.y - (cur[1] - old[1]) * scale });
      } else {
        const other = [...pts.entries()].find(([id]) => id !== ev.pointerId)[1];
        const before = Math.hypot(old[0] - other[0], old[1] - other[1]);
        const after = Math.hypot(cur[0] - other[0], cur[1] - other[1]);
        if (before > 0 && after > 0) zoomMap(after / before, ...toMap((cur[0] + other[0]) / 2, (cur[1] + other[1]) / 2));
      }
      pts.set(ev.pointerId, cur);
    });
    const up = (ev) => { pts.delete(ev.pointerId); mapBusy = pts.size > 0; };
    ['pointerup', 'pointercancel', 'pointerleave'].forEach((n) => svg.addEventListener(n, (ev) => {
      if (n === 'pointerleave' && svg.hasPointerCapture(ev.pointerId)) return;
      up(ev);
    }));
    // Loslassen nach dem Ziehen wählt keinen Ort aus
    svg.addEventListener('click', (ev) => { if (moved) { ev.preventDefault(); ev.stopPropagation(); moved = false; } }, true);
    svg.addEventListener('wheel', (ev) => {
      if (!ev.ctrlKey && !ev.metaKey) return;   // normales Rad scrollt die Seite
      ev.preventDefault();
      zoomMap(Math.exp(-clamp(ev.deltaY, -50, 50) * 0.01), ...toMap(ev.clientX, ev.clientY));
    }, { passive: false });
  }

  // ---------------------------------------------------------------- Statistik
  let statPast = false;   // nur bis jetzt zählen statt des ganzen Plans
  const STAT_ROOMS = 10;  // längere Raumlisten: Rest zusammenfassen
  const STAT_BREAK = 15;  // ab so vielen Minuten Lücke gilt es als Pause

  // Nur das kuratierte Programm hat Kategorien (Tracks). Alles andere nach Art
  // zusammenfassen; die Bezeichnungen im Fahrplan sind uneinheitlich („Workshop 50 Minutes“).
  const STAT_TYPES = [
    [/podcast/i, 'Podcasts'],
    [/workshop/i, 'Workshops'],
    [/meet-?up|treffen/i, L('Treffen', 'Meetups')],
    [/performance|theater|concert|konzert|\bdj\b/i, L('Musik und Auftritte', 'Music and performances')],
    [/talk|vortrag/i, L('Weitere Talks', 'Other talks')],
  ];
  const statCategory = (e) => e.track || (STAT_TYPES.find(([re]) => re.test(e.type)) || [])[1] || L('Sonstiges / selbst organisiert', 'Other / self-organized');

  // Zahlen zu einer Auswahl. until = Zeitpunkt, nach dem nichts mehr zählt.
  function planStats(until = Infinity) {
    const states = myStates();
    const items = goingEvents().map((e) => { const w = win(e); return { e, from: w.from, to: Math.min(w.to, until) }; })
      .filter((x) => x.to > x.from);
    const mins = (x) => (x.to - x.from) / MIN;
    const sum = (key) => {
      const m = new Map();
      items.forEach((x) => {
        const k = key(x.e);
        const r = m.get(k) || { key: k, min: 0, n: 0 };
        r.min += mins(x); r.n++;
        m.set(k, r);
      });
      return [...m.values()].sort((a, b) => b.min - a.min || b.n - a.n);
    };
    const total = items.reduce((s, x) => s + mins(x), 0);
    // Überschneidungen und längste Strecke: Zeiten zu Blöcken zusammenlegen
    let real = 0, end = -Infinity, run = null, longest = null;
    items.forEach((x) => {
      real += Math.max(0, x.to - Math.max(x.from, end)) / MIN;
      if (run && x.from - end < STAT_BREAK * MIN) run.to = Math.max(run.to, x.to);
      else run = { from: x.from, to: x.to };
      if (!longest || run.to - run.from > longest.to - longest.from) longest = Object.assign({}, run);
      end = Math.max(end, x.to);
    });
    // Wege zwischen aufeinanderfolgenden Talks eines Tages
    const walk = { min: 0, n: 0, unknown: 0 };
    items.forEach((x, i) => {
      const p = items[i - 1];
      if (!p || states[p.e.guid].st === 'open' || states[x.e.guid].st === 'open') return;   // Weg steht noch nicht fest
      if (p.e.day !== x.e.day || (p.e.room === x.e.room && !x.e.open)) return;
      const way = p.e.open || x.e.open ? null : VENUE.route(VENUE.find(p.e.room), VENUE.find(x.e.room));
      if (!way) walk.unknown++;
      else if (way.min) { walk.min += way.min; walk.n++; }
    });
    // Gemeinsam heißt: gleicher Talk und zur selben Zeit im Saal
    const buddies = Object.entries(members).map(([pk, m]) => {
      const r = { pk, name: m.name, gid: m.gid, n: 0, min: 0 };
      items.forEach((x) => {
        if (!m.sel[x.e.code] || statesOf(m.sel)[x.e.guid]?.st === 'alt') return;
        const w = winOf(x.e, m.sel[x.e.code]);
        const both = (Math.min(w.to, x.to) - Math.max(w.from, x.from)) / MIN;
        if (both > 0) { r.n++; r.min += both; }
      });
      return r;
    }).sort((a, b) => b.n - a.n || b.min - a.min || a.name.localeCompare(b.name, LANG));
    return {
      n: items.length, total, overlap: total - real, longest, walk, buddies,
      tracks: sum(statCategory), rooms: sum((e) => e.open ? '' : e.room), days: sum((e) => e.day), langs: sum((e) => langLabel(e.language)),
    };
  }

  function renderStats() {
    const t = now();
    const started = t > (data.days[0]?.start ?? Infinity);
    const s = planStats(statPast && started ? t : Infinity);
    const muted = 'text-slate-500 dark:text-slate-400';
    const card = 'rounded-xl border border-slate-200 bg-white p-4 dark:border-ink-800 dark:bg-ink-900';
    const nTalks = (n) => n === 1 ? '1 Talk' : `${n} Talks`;
    const minText = (m) => `${Math.round(m).toLocaleString(LANG)} min`;
    const share = (m) => `${Math.round(m / s.total * 100)} %`;
    const tile = (label, value, sub) => `
      <div class="${card} !p-3">
        <div class="text-xs ${muted}">${label}</div>
        <div class="mt-0.5 text-xl font-bold sm:text-2xl">${value}</div>
        <div class="mt-0.5 text-xs ${muted}">${sub}</div>
      </div>`;
    // Balkenliste: eine Farbe, jeder Wert steht dabei. max = Länge des vollen Balkens
    const bars = (rows, max) => `<ul class="mt-3 space-y-2.5">${rows.map((r) => `
      <li>
        <div class="flex items-baseline gap-3 text-sm">
          <span class="min-w-0 flex-1 truncate font-medium">${r.label}</span>
          <span class="shrink-0 font-semibold tabular-nums">${r.value}</span>
        </div>
        <div class="mt-1 h-2" aria-hidden="true">${r.v > 0 ? `<div class="h-full min-w-1 rounded-r bg-orange-500" style="width:${(r.v / max * 100).toFixed(1)}%"></div>` : ''}</div>
        <div class="mt-1 text-xs ${muted}">${r.sub}</div>
      </li>`).join('')}</ul>`;
    const block = (title, hint, body) => `
      <section class="${card} min-w-0">
        <h2 class="font-semibold">${title}</h2>
        ${hint ? `<p class="text-xs ${muted}">${hint}</p>` : ''}
        ${body}
      </section>`;
    const minBars = (rows, label) => bars(rows.map((r) => ({
      label: label(r), v: r.min, value: minText(r.min), sub: `${nTalks(r.n)} · ${share(r.min)}`,
    })), Math.max(...rows.map((r) => r.min)));

    let body;
    if (!s.n) {
      body = `<div class="${card} mt-4 text-center">
        <p class="font-semibold">${statPast && started ? L('Bis jetzt hattest du noch keinen Talk', 'You have not had a talk yet') : L('Noch keine Talks gewählt', 'No talks selected yet')}</p>
        <p class="mt-1 text-sm ${muted}">${L('Sobald Talks in deinem Fahrplan stehen, siehst du hier, womit du deine Zeit verbringst.', 'Once your schedule has talks, you will see here how you spend your time.')}</p>
        <a href="${hashFor({ view: 'kalender', day: route.day })}" class="${btnPrimary} mt-3">${icon('calendar', 'size-4')}${L('Zum Kalender', 'To the calendar')}</a>
      </div>`;
    } else {
      const rooms = s.rooms.length > STAT_ROOMS ? s.rooms.slice(0, STAT_ROOMS - 1) : s.rooms;
      const rest = s.rooms.slice(rooms.length);
      const restRow = rest.length ? [rest.reduce((a, r) => ({ rest: rest.length, min: a.min + r.min, n: a.n + r.n }), { min: 0, n: 0 })] : [];
      const days = data.days.map((d) => s.days.find((r) => r.key === d.index) || { key: d.index, min: 0, n: 0 });
      const w = s.walk;
      const buddyTop = Math.max(1, ...s.buddies.map((b) => b.n));
      const buddyBody = !hasGroup()
        ? `<p class="mt-2 text-sm">${L('In einer Gruppe siehst du hier, mit wem du die meisten Talks teilst.', 'In a group you will see here who you share the most talks with.')}</p>
           <button type="button" data-action="group-create" class="${btnSoft} mt-3">${icon('users', 'size-4')}${L('Gruppe erstellen', 'Create group')}</button>`
        : !s.buddies.length
          ? `<p class="mt-2 text-sm">${L('In deiner Gruppe ist noch niemand außer dir.', 'Nobody else has joined your group yet.')}</p>
             <button type="button" data-action="group-invite" class="${btnSoft} mt-3">${icon('share', 'size-4')}${L('Einladen', 'Invite')}</button>`
          : bars(s.buddies.map((b) => ({
            label: `<span class="mr-1.5 inline-grid size-5 place-items-center rounded-full align-middle text-[10px] font-semibold text-white" style="background:${memberColor(b.pk)}" aria-hidden="true">${esc(initials(b.name))}</span>${esc(b.name)}`,
            v: b.n, value: nTalks(b.n),
            sub: [b.n ? L(`${minText(b.min)} zusammen`, `${minText(b.min)} together`) : L('noch nichts gemeinsam', 'nothing in common yet'), gs.list.length > 1 && gById(b.gid) ? esc(gLabel(gById(b.gid))) : ''].filter(Boolean).join(' · '),
          })), buddyTop);
      body = `
        <div class="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-4">
          ${tile(L('Zeit in Talks', 'Time in talks'), durLabel(Math.round(s.total)), minText(s.total) + (s.overlap >= 1 ? L(`, davon ${minText(s.overlap)} doppelt belegt`, `, ${minText(s.overlap)} of it double-booked`) : ''))}
          ${tile('Talks', s.n, L(`im Schnitt ${minText(s.total / s.n)}`, `${minText(s.total / s.n)} on average`))}
          ${tile(L('Zu Fuß unterwegs', 'Walking'), w.n || !w.unknown ? `${w.n ? L('ca. ', 'approx. ') : ''}${durLabel(w.min)}` : '–', L(`${w.n} ${w.n === 1 ? 'Weg' : 'Wege'} zwischen Räumen`, `${w.n} ${w.n === 1 ? 'walk' : 'walks'} between rooms`) + (w.unknown ? L(`, ${w.unknown} unbekannt`, `, ${w.unknown} unknown`) : ''))}
          ${tile(L('Längste Strecke am Stück', 'Longest stretch'), durLabel(Math.round((s.longest.to - s.longest.from) / MIN)), L(`ohne ${STAT_BREAK} min Pause, ${esc(data.days.find((d) => s.longest.from < d.end)?.weekday || '')} ab ${hm(s.longest.from)}`, `without a ${STAT_BREAK} min break, ${esc(data.days.find((d) => s.longest.from < d.end)?.weekday || '')} from ${hm(s.longest.from)}`))}
        </div>
        <div class="mt-4 grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-2">
          <div class="space-y-4">
            ${block(L('Minuten pro Kategorie', 'Minutes per category'), L('Events außerhalb des Hauptprogramms nach Art', 'Events outside the main programme by type'), minBars(s.tracks, (r) => esc(r.key)))}
            ${block(L('Minuten pro Tag', 'Minutes per day'), '', bars(days.map((r) => ({ label: esc(data.days.find((d) => d.index === r.key).label), v: r.min, value: minText(r.min), sub: nTalks(r.n) })), Math.max(...days.map((r) => r.min))))}
          </div>
          <div class="space-y-4">
            ${block(L('Talk-Buddies', 'Talk buddies'), hasGroup() && s.buddies.length ? L('Wer mit dir zur selben Zeit im selben Talk sitzt', 'Who is in the same talk as you at the same time') : '', buddyBody)}
            ${block(L('Minuten pro Raum', 'Minutes per room'), '', minBars([...rooms, ...restRow], (r) => r.rest ? L(`${r.rest} weitere Räume`, `${r.rest} more rooms`) : r.key ? roomLink(r.key) : L('Ort noch offen', 'Location TBD')))}
            ${s.langs.length > 1 ? block(L('Minuten pro Sprache', 'Minutes per language'), '', minBars(s.langs, (r) => esc(r.key || L('Ohne Angabe', 'Not specified')))) : ''}
          </div>
        </div>
        <p class="mt-4 text-xs ${muted}">${L('Gezählt wird nach deinen Komme- und Gehe-Zeiten. Hast du dich festgelegt, zählen die Alternativen nicht mit. Solange eine Zeit offen ist, zählt jede Option für sich, aber ohne Wege. Wegzeiten sind geschätzt.', 'Counted using your arrive and leave times. Once you pick a talk, its alternatives do not count. While a slot is open, every option counts in full, but without walks. Walking times are estimates.')}</p>`;
    }
    const chip = (past, label) => `<button type="button" data-action="stat-range" data-past="${past ? 1 : ''}" aria-pressed="${statPast === past}" class="rounded-full border px-3 py-1 text-sm font-medium transition-colors ${statPast === past
      ? 'border-orange-500 bg-orange-500 text-white' : 'border-slate-200 hover:bg-slate-100 dark:border-ink-700 dark:hover:bg-ink-800'}">${label}</button>`;
    $('#view').innerHTML = `
      <div class="mx-auto max-w-5xl px-3 py-4 pb-24 sm:px-5 lg:py-6 lg:pb-10">
        <div class="flex flex-wrap items-center gap-2">
          <h1 class="mr-auto text-2xl font-bold">${L('Statistik', 'Statistics')}</h1>
          ${started ? chip(false, L('Ganzer Plan', 'Whole plan')) + chip(true, L('Bis jetzt', 'So far')) : ''}
        </div>
        ${body}
      </div>`;
  }

  // ---------------------------------------------------------------- Vortragende
  let speakerQuery = '';
  function renderSpeakers() {
    $('#view').innerHTML = `
      <div class="sticky top-0 z-30 border-b border-slate-200 bg-white/95 px-3 py-3 backdrop-blur sm:px-5 dark:border-ink-800 dark:bg-ink-950/95">
        <h1 class="mb-3 hidden text-2xl font-bold lg:block">${L('Vortragende', 'Speakers')}</h1>
        <div class="relative">
          <span class="pointer-events-none absolute inset-y-0 left-3 grid place-items-center text-slate-400">${icon('search', 'size-4')}</span>
          <input type="search" data-speaker-q value="${esc(speakerQuery)}" placeholder="${L('Name suchen …', 'Search name …')}" class="${inputCls} pl-9">
        </div>
      </div>
      <div id="speaker-results" class="grid grid-cols-1 gap-3 p-3 pb-24 sm:grid-cols-2 sm:p-5 xl:grid-cols-3 lg:pb-8"></div>`;
    renderSpeakerResults();
  }
  function renderSpeakerResults() {
    const q = speakerQuery.trim().toLowerCase();
    const res = data.speakers.filter((p) => !q || p.name.toLowerCase().includes(q) || p.events.some((e) => e.title.toLowerCase().includes(q)));
    const host = $('#speaker-results');
    if (!host) return;
    host.innerHTML = res.map((p) => `
      <div class="min-w-0 break-words rounded-xl border border-slate-200 bg-white p-3 dark:border-ink-800 dark:bg-ink-900">
        <div class="flex items-center gap-3">
          ${avatar(p, 'size-11')}
          <div class="min-w-0">
            <div class="truncate font-semibold">${esc(p.name)}</div>
            <div class="text-xs text-slate-500 dark:text-slate-400">${L(`${p.events.length} Veranstaltung${p.events.length > 1 ? 'en' : ''}`, `${p.events.length} event${p.events.length > 1 ? 's' : ''}`)}</div>
          </div>
        </div>
        ${p.biography ? `<p class="mt-2 line-clamp-3 text-sm text-slate-600 dark:text-slate-400">${esc(p.biography)}</p>` : ''}
        <div class="mt-2 space-y-1">
          ${p.events.map((e) => `
            <div class="flex items-center gap-2">
              <button type="button" data-open="${esc(e.guid)}" class="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-slate-100 dark:hover:bg-ink-850">
                <span class="w-1 self-stretch rounded-full" style="background:${e.color}"></span>
                <span class="min-w-0 flex-1"><span class="block truncate font-medium">${esc(e.title)}</span>
                <span class="block text-xs text-slate-500 dark:text-slate-400">${esc(data.days.find((d) => d.index === e.day)?.weekday || '')} ${hm(e.start)} · ${esc(e.room)}</span></span>
              </button>
              ${toggleButton(e)}
            </div>`).join('')}
        </div>
      </div>`).join('') || `<div class="col-span-full p-10 text-center text-slate-500">${L('Niemand gefunden.', 'Nobody found.')}</div>`;
  }
  function avatar(p, size) {
    const initials = p.name.split(/\s+/).map((s) => s[0]).join('').slice(0, 2).toUpperCase();
    return p.avatar
      ? `<img src="${esc(p.avatar)}" alt="" loading="lazy" referrerpolicy="no-referrer" class="${size} shrink-0 rounded-full bg-slate-200 object-cover dark:bg-ink-800" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'${size} shrink-0 grid place-items-center rounded-full bg-slate-200 text-sm font-semibold dark:bg-ink-800',textContent:'${esc(initials)}'}))">`
      : `<span class="${size} grid shrink-0 place-items-center rounded-full bg-slate-200 text-sm font-semibold dark:bg-ink-800">${esc(initials)}</span>`;
  }

  // ---------------------------------------------------------------- Detailansicht
  function renderModal() {
    const root = $('#modal-root');
    const e = route.e && data ? (data.byGuid[route.e] || data.byCode[route.e]) : null;
    if (!e) { root.innerHTML = ''; document.body.style.overflow = ''; return; }
    const sel = isSel(e.guid);
    const w = win(e);
    const states = sel ? myStates() : {};
    const { st = '', conf = [] } = states[e.guid] || {};
    const day = data.days.find((d) => d.index === e.day);
    const s = store.sel[e.code] || {};
    const ch = changedInfo(e);
    const others = data.events.filter((o) => o.guid !== e.guid && o.start < e.end && e.start < o.end);

    root.innerHTML = `
      <div class="below-top fixed inset-0 z-[80] flex items-end justify-center sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label="${esc(e.title)}">
        <div class="absolute inset-0 bg-slate-900/50 backdrop-blur-[2px]" data-action="close-detail"></div>
        <div class="sheet-max relative flex w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl dark:bg-ink-900">
          <div class="h-1.5 shrink-0" style="background:${e.color}"></div>
          <div class="flex items-start gap-3 border-b border-slate-200 px-4 py-3 sm:px-6 dark:border-ink-800">
            <div class="min-w-0 flex-1">
              <div class="text-sm text-slate-500 dark:text-slate-400">${esc(day?.label || '')} · <span class="font-semibold text-slate-800 tabular-nums dark:text-slate-200">${hm(e.start)}–${hm(e.end)}</span> · ${durLabel(e.dur)}</div>
              <h2 class="mt-0.5 text-xl leading-snug font-bold text-pretty">${esc(e.title)}</h2>
              ${e.subtitle ? `<p class="mt-0.5 text-slate-600 dark:text-slate-400">${esc(e.subtitle)}</p>` : ''}
            </div>
            <button type="button" data-action="close-detail" class="-mr-2 rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-ink-800" aria-label="${L('Schließen', 'Close')}">${icon('x')}</button>
          </div>
          <div class="sheet-body min-h-0 flex-1 overflow-y-auto overscroll-contain break-words px-4 py-4 sm:px-6">
            <div class="flex flex-wrap gap-x-4 gap-y-1.5 text-sm">
              <span class="inline-flex items-center gap-1.5 font-medium">${icon('pin', 'size-4')}${roomLink(e.room)}</span>
              ${trackPill(e)}
              ${e.language ? `<span class="text-slate-600 dark:text-slate-400">${L('Sprache', 'Language')}: ${langLabel(e.language)}</span>` : ''}
              ${e.type ? `<span class="text-slate-600 dark:text-slate-400">${esc(e.type)}</span>` : ''}
              ${e.doNotRecord ? `<span class="text-slate-600 dark:text-slate-400">${L('keine Aufzeichnung', 'not recorded')}</span>` : ''}
            </div>

            <div class="mt-4 rounded-xl border p-3 ${sel ? 'border-orange-300 bg-orange-50 dark:border-orange-500/40 dark:bg-orange-500/10' : 'border-slate-200 bg-slate-50 dark:border-ink-800 dark:bg-ink-850'}">
              <div class="flex items-center gap-3">
                ${toggleButton(e, 'lg')}
                <div class="min-w-0 flex-1">
                  <div class="font-semibold">${sel ? { open: L('Gemerkt – noch offen', 'Saved – still open'), pick: L('Festgelegt', 'Picked'), alt: L('Als Alternative gemerkt', 'Saved as an alternative'), skip: L('Übersprungen', 'Skipped') }[st] || L('In meinem Fahrplan', 'In my schedule') : L('Nicht in meinem Fahrplan', 'Not in my schedule')}</div>
                  <div class="text-sm text-slate-600 dark:text-slate-400">${st === 'alt' ? L('Du hast dich für einen anderen Talk entschieden.', 'You picked another talk.') : st === 'skip' ? L('Bleibt gemerkt, zählt aber nicht mit.', 'Still saved, but not counted.') : sel ? L(`Ich komme ${hm(w.from)} und gehe ${hm(w.to)}`, `I arrive ${hm(w.from)} and leave ${hm(w.to)}`) : L('Tippe auf +, um den Talk zu übernehmen.', 'Tap + to add this talk.')}</div>
                </div>
              </div>
              ${sel ? `
              <div class="mt-3 grid grid-cols-2 gap-2">
                <label class="text-xs font-medium text-slate-600 dark:text-slate-400">${L('Ich komme um', 'I arrive at')}
                  <input type="time" data-field="arrive" value="${hm(w.from)}" class="${inputCls} mt-1 tabular-nums">
                </label>
                <label class="text-xs font-medium text-slate-600 dark:text-slate-400">${L('Ich gehe um', 'I leave at')}
                  <input type="time" data-field="leave" value="${hm(w.to)}" class="${inputCls} mt-1 tabular-nums">
                </label>
              </div>
              ${w.partial ? `<button type="button" data-action="reset-window" class="mt-2 text-xs font-medium text-orange-600 underline underline-offset-2 dark:text-orange-400">${L(`Ganzen Talk (${hm(e.start)}–${hm(e.end)}) ansehen`, `Watch the whole talk (${hm(e.start)}–${hm(e.end)})`)}</button>` : ''}
              <label class="mt-3 block text-xs font-medium text-slate-600 dark:text-slate-400">${L('Notiz', 'Note')}
                <textarea data-field="note" rows="2" placeholder="${L('z. B. früh da sein, Fragen, mit wem …', 'e.g. be early, questions, with whom …')}" class="${inputCls} mt-1">${esc(s.note || '')}</textarea>
              </label>
              ${conf.length ? `<div class="mt-3 border-t border-orange-200 pt-3 text-sm dark:border-orange-500/30">
                <div class="font-medium">${L('Zur selben Zeit gemerkt', 'Also saved for this time')}:</div>
                <ul class="mt-1 space-y-1">${conf.map((c) => `<li><button type="button" data-open="${esc(c.guid)}" class="text-left font-semibold underline underline-offset-2">${esc(c.title)}</button> <span class="text-slate-600 dark:text-slate-400">(${hm(win(c).from)}–${hm(win(c).to)}, ${esc(c.room)})</span> ${states[c.guid].st === 'pick' ? stateLabel('pick', 'text-xs') : ''}</li>`).join('')}</ul>
                <div class="mt-2">${pickButton(e, st)}</div></div>` : ''}
              ${st === 'skip' ? `<div class="mt-3">${pickButton(e, st)}</div>` : ''}
              ${ch ? `<div class="mt-3 flex items-center gap-2 text-sm text-sky-700 dark:text-sky-300">${icon('refresh', 'size-4')}<span class="flex-1">${L('Geändert seit dem Hinzufügen', 'Changed since you added it')}: ${esc(ch)}</span><button type="button" data-action="ack-one" class="underline">OK</button></div>` : ''}
              ` : ''}
            </div>

            ${hasGroup() && othersFor(e).length ? `
            <div class="mt-4">
              <h3 class="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">${gs.list.length > 1 ? L('Aus deinen Gruppen dabei', 'From your groups') : L('Aus deiner Gruppe dabei', 'From your group')}</h3>
              <div class="mt-2 flex flex-wrap gap-2">${othersFor(e).map((o) => `<span class="inline-flex items-center gap-1.5 text-sm"><span class="grid size-6 place-items-center rounded-full text-[10px] font-semibold text-white" style="background:${memberColor(o.pk)}">${esc(initials(o.name))}</span>${esc(o.name)} <span class="text-xs tabular-nums text-slate-500">${hm(o.w.from)}–${hm(o.w.to)}${o.maybe ? ` · ${L('vielleicht', 'maybe')}` : ''}</span></span>`).join('')}</div>
            </div>` : ''}

            ${e.persons.length ? `
            <div class="mt-5">
              <h3 class="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">${L('Vortragende', 'Speakers')}</h3>
              <div class="mt-2 space-y-3">${e.persons.map((p) => `
                <div class="flex gap-3">
                  ${avatar(p, 'size-10')}
                  <div class="min-w-0 flex-1">
                    <div class="font-semibold">${esc(p.name)}</div>
                    ${p.biography ? `<p class="line-clamp-4 text-sm text-slate-600 dark:text-slate-400">${esc(p.biography)}</p>` : ''}
                  </div>
                </div>`).join('')}</div>
            </div>` : ''}

            ${e.abstract ? `<div class="prose-lite mt-5 font-medium leading-relaxed">${md(e.abstract)}</div>` : ''}
            ${e.description ? `<div class="prose-lite mt-3 text-[15px] leading-relaxed text-slate-700 dark:text-slate-300">${md(e.description)}</div>` : ''}

            ${others.length ? `
            <div class="mt-5">
              <h3 class="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">${L('Gleichzeitig läuft', 'At the same time')}</h3>
              <div class="mt-2 space-y-1">${others.map((o) => `
                <div class="flex items-center gap-2">
                  <button type="button" data-open="${esc(o.guid)}" class="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-slate-100 dark:hover:bg-ink-850">
                    <span class="w-1 self-stretch rounded-full" style="background:${o.color}"></span>
                    <span class="min-w-0 flex-1"><span class="block truncate font-medium">${esc(o.title)}</span>
                    <span class="block text-xs text-slate-500 dark:text-slate-400">${hm(o.start)}–${hm(o.end)} · ${esc(o.room)}</span></span>
                  </button>
                  ${toggleButton(o)}
                </div>`).join('')}</div>
            </div>` : ''}

            <div class="mt-5 flex flex-wrap gap-2 pb-2">
              ${e.url ? `<a href="${esc(e.url)}" target="_blank" rel="noopener" class="${btnSoft}">${icon('external', 'size-4')}${L('Im Congress-Hub', 'In the Congress Hub')}</a>` : ''}
              ${e.origin ? `<a href="${esc(e.origin)}" target="_blank" rel="noopener" class="${btnSoft}">${icon('external', 'size-4')}${L('Einreichung', 'Submission')}</a>` : ''}
              ${(e.links || []).map((l) => `<a href="${esc(l.url)}" target="_blank" rel="noopener" class="${btnSoft} max-w-full">${icon('external', 'size-4 shrink-0')}<span class="truncate">${esc(l.title || 'Link')}</span></a>`).join('')}
            </div>
          </div>
        </div>
      </div>`;
    document.body.style.overflow = 'hidden';
  }

  // Uhrzeit aus einem <input type="time"> auf den Talk beziehen (auch über Mitternacht)
  function timeToMs(e, value) {
    const [h, m] = value.split(':').map(Number);
    if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
    const [sh, sm] = hm(e.start).split(':').map(Number);
    let diff = (h * 60 + m) - (sh * 60 + sm);
    if (diff < -720) diff += 1440;
    if (diff > 720) diff -= 1440;
    return e.start + diff * MIN;
  }

  // ---------------------------------------------------------------- Import / Export
  function exportObject() {
    const talks = Object.entries(store.sel).map(([code, s]) => {
      const e = data.byCode[code];
      const w = e ? win(e) : null;
      return {
        code, guid: e?.guid || null, title: e?.title || null, room: e?.room || null,
        start: e ? new Date(e.start).toISOString() : null,
        end: e ? new Date(e.end).toISOString() : null,
        arrive: w ? hm(w.from) : null, leave: w ? hm(w.to) : null,
        arriveOffset: w ? w.a : (s.a || 0), leaveOffset: w ? w.l : (s.l ?? null),
        note: s.note || '', picked: !!s.pick, skipped: !!s.skip,
      };
    }).sort((a, b) => String(a.start).localeCompare(String(b.start)));
    return {
      app: 'mein-fahrplan', format: 1,
      conference: data.acronym, scheduleVersion: data.version,
      exportedAt: new Date().toISOString(),
      talks,
      link: shareUrl(),
      settings: { hiddenRooms: store.settings.hiddenRooms, onlyMine: store.settings.onlyMine },
    };
  }
  function download(name, content, type) {
    const blob = new Blob([content], { type });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  function doExport() {
    const stamp = new Date().toISOString().slice(0, 10);
    download(`mein-fahrplan-${data.acronym}-${stamp}.json`, JSON.stringify(exportObject(), null, 2), 'application/json');
    toast(L('Fahrplan als JSON exportiert', 'Schedule exported as JSON'));
  }

  function parseImport(obj) {
    let items = [];
    if (Array.isArray(obj)) items = obj;
    else if (obj && Array.isArray(obj.talks)) items = obj.talks;
    else if (obj && obj.sel && typeof obj.sel === 'object') items = Object.entries(obj.sel).map(([guid, v]) => Object.assign({ guid }, v));
    const out = {};
    let unknown = 0;
    for (const it of items) {
      const ref = typeof it === 'string' ? { guid: it, code: it } : (it || {});
      const e = data.byGuid[ref.guid] || data.byCode[ref.code] || data.byOldCode[ref.code] || data.byGuid[ref.id] || data.byCode[ref.id];
      if (!e) {
        const code = typeof ref.code === 'string' && /^[A-Za-z0-9_-]+$/.test(ref.code) ? ref.code : null;
        if (code) out[code] = { a: 0, l: null, note: typeof ref.note === 'string' ? ref.note : '' };
        unknown++;
        continue;
      }
      let a = Number.isFinite(ref.arriveOffset) ? ref.arriveOffset : Number.isFinite(ref.a) ? ref.a : null;
      let l = Number.isFinite(ref.leaveOffset) ? ref.leaveOffset : Number.isFinite(ref.l) ? ref.l : null;
      if (a === null && typeof ref.arrive === 'string') { const ms = timeToMs(e, ref.arrive); if (ms !== null) a = (ms - e.start) / MIN; }
      if (l === null && typeof ref.leave === 'string') { const ms = timeToMs(e, ref.leave); if (ms !== null) l = (ms - e.start) / MIN; }
      a = clamp(Math.round(a || 0), 0, e.dur);
      l = clamp(Math.round(l === null ? e.dur : l), a, e.dur);
      out[e.code] = snapshot(e, { a, l, note: typeof ref.note === 'string' ? ref.note : '' });
      if (ref.picked === true || ref.pick === true) out[e.code].pick = true;
      if (ref.skipped === true || ref.skip === true) out[e.code].skip = true;
    }
    return { sel: out, count: Object.keys(out).length, unknown, settings: obj && obj.settings };
  }
  async function applyImport(result, sourceLabel) {
    if (!result.count) { toast(L('Keine passenden Talks in der Datei gefunden', 'No matching talks found in the file'), 'error'); return; }
    const existing = Object.keys(store.sel).length;
    let mode = 'replace';
    if (existing) {
      mode = await askChoice(`${result.count} Talks ${sourceLabel}`,
        L(`Du hast schon ${existing} Talks gewählt. Sollen die importierten Talks dazukommen oder deine Auswahl ersetzen?`, `You already have ${existing} talks selected. Add the imported talks or replace your selection?`),
        [{ id: 'merge', label: L('Zusammenführen', 'Merge'), primary: true }, { id: 'replace', label: L('Ersetzen', 'Replace') }, { id: null, label: L('Abbrechen', 'Cancel') }]);
      if (!mode) return;
    }
    store.sel = mode === 'merge' ? Object.assign({}, store.sel, result.sel) : result.sel;
    if (result.settings && Array.isArray(result.settings.hiddenRooms) && mode === 'replace') store.settings.hiddenRooms = result.settings.hiddenRooms;
    save();
    toast(L(`${result.count} Talks importiert${result.unknown ? ` (${result.unknown} unbekannt)` : ''}`, `${result.count} talks imported${result.unknown ? ` (${result.unknown} unknown)` : ''}`));
    go({ view: 'mein' });
    render();
  }
  function doImport() { const inp = $('#import-file'); inp.value = ''; inp.click(); }
  $('#import-file').addEventListener('change', async (ev) => {
    const file = ev.target.files && ev.target.files[0];
    if (!file) return;
    try {
      const obj = JSON.parse(await file.text());
      await applyImport(parseImport(obj), L('in der Datei', 'in the file'));
    } catch (err) {
      toast(L('Die Datei ist kein gültiges JSON', 'The file is not valid JSON'), 'error');
    }
  });

  // Teilen: die Adresse IST der Fahrplan (#/mein?t=CODE~komme~gehe~notiz,…)
  async function doShare() {
    if (sharing()) {
      const c = await askChoice(L('Link teilen', 'Share link'), L('Wofür ist der Link?', 'What is the link for?'),
        [{ id: 'device', label: L('Für mich – aufs Handy', 'For me – to my phone'), primary: true },
         { id: 'plan', label: L('Fahrplan zeigen (nur lesen)', 'Show schedule (read only)') },
         { id: 'invite', label: L('In eine Gruppe einladen', 'Invite to a group') },
         { id: null, label: L('Abbrechen', 'Cancel') }]);
      if (c === 'device') return showDevice();
      if (c === 'invite') return showInvite(await pickGroup(L('Einladen', 'Invite')));
      if (c !== 'plan') return;
    }
    if (!Object.keys(store.sel).length) { toast(L('Wähle zuerst ein paar Talks aus', 'Select some talks first'), 'warn'); return; }
    const url = shareUrl('mein');
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      try { await navigator.share({ title: L('Mein 40C3-Fahrplan', 'My 40C3 schedule'), url }); return; } catch (e) { /* abgebrochen */ }
    }
    try { await navigator.clipboard.writeText(url); toast(L('Link kopiert – enthält deine Talks, Zeiten und Notizen', 'Link copied – contains your talks, times and notes')); }
    catch (e) { await askChoice(L('Link zum Teilen', 'Link to share'), `<input readonly value="${esc(url)}" class="${inputCls}" onclick="this.select()">`, [{ id: 1, label: L('Fertig', 'Done'), primary: true }]); }
  }


  // ---------------------------------------------------------------- Gruppen (Nostr, Logik in group.js)
  // Man kann in mehreren Gruppen sein. In jede Gruppe geht NUR der eigene Plan
  // (Name + eigene Auswahl), nie etwas, das man aus einer Gruppe gelesen hat.
  // Pro Gruppe gibt es einen eigenen persönlichen Schlüssel: Wer in Gruppe A ist,
  // kann nicht erkennen, dass man auch in Gruppe B ist.
  // Der Gruppenschlüssel aus dem Einladungslink (#/mein?g=<hex>&gn=<Name>) wird
  // in localStorage gemerkt und aus der Adresse entfernt.
  const GROUPS_KEY = KEY_PREFIX + 'groups';
  const OLD_GROUP_KEY = KEY_PREFIX + 'group';   // bis Version 57: genau eine Gruppe
  const groupUi = { busy: '', error: '', saving: false };
  const MEMBER_COLORS = ['#8b5cf6', '#0ea5e9', '#10b981', '#f43f5e', '#f59e0b', '#6366f1', '#14b8a6', '#ec4899'];
  let groupInUrl = false; // nur wenn localStorage nicht geht
  // gs.me   = eigener Plan über alle Gruppen: name (Standard-Name), base (Zeitstempel
  //           des neuesten bekannten eigenen Events), baseP (dessen Plan), syncedKey
  // gs.list = [{ id, skHex, label, meSk, mePk, name, sharedKey, needsShare,
  //             lastLoad, lastSave, loadError, saveError, members: {pk: {name, p, created_at}} }]
  const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, '0')).join('');
  let gs = loadGroups();
  let members = {}; // pk -> { name, created_at, sel, gid } (entpackt, ohne mich, aus allen Gruppen)
  function loadGroups() {
    const me = { name: '', base: 0, baseP: null, syncedKey: null };
    const ok = (g) => g && /^[0-9a-f]{64}$/.test(g.skHex);
    try {
      const s = JSON.parse(localStorage.getItem(GROUPS_KEY));
      if (s && Array.isArray(s.list)) return { me: Object.assign(me, s.me), list: s.list.filter(ok) };
      // Umzug aus Version ≤ 57 (eine Gruppe)
      const old = JSON.parse(localStorage.getItem(OLD_GROUP_KEY));
      if (ok(old)) {
        const moved = {
          me: { name: old.name || '', base: old.base || 0, baseP: old.baseP ?? null, syncedKey: old.syncedKey ?? null },
          list: [{ id: newId(), skHex: old.skHex, label: '', meSk: old.meSk, mePk: old.mePk, name: old.name || '',
            sharedKey: old.syncedKey ?? null, lastLoad: old.lastLoad, lastSave: old.lastSave, members: old.members || {} }],
        };
        localStorage.setItem(GROUPS_KEY, JSON.stringify(moved));
        localStorage.removeItem(OLD_GROUP_KEY);
        return moved;
      }
    } catch (e) { /* leer */ }
    return { me, list: [] };
  }
  function saveGroups() {
    if (resetting) return;
    try {
      localStorage.setItem(GROUPS_KEY, JSON.stringify(gs));
      localStorage.removeItem(OLD_GROUP_KEY);
      groupInUrl = false;
    } catch (e) { groupInUrl = gs.list.length > 0; }
  }
  const hasGroup = () => gs.list.length > 0;
  const gById = (id) => gs.list.find((g) => g.id === id) || null;
  const gLabel = (g) => g.label || (gs.list.length > 1 ? L(`Gruppe ${gs.list.indexOf(g) + 1}`, `Group ${gs.list.indexOf(g) + 1}`) : L('Gruppe', 'Group'));
  // Teilt dieses Gerät gerade seinen Plan in mindestens eine Gruppe?
  function sharing() { try { return gs.list.some((g) => g.name && g.meSk); } catch (e) { return false; } }
  const myName = () => gs.me.name || (gs.list.find((g) => g.name) || {}).name || '';

  const inviteUrl = (g) => location.origin + location.pathname + '#/mein?g=' + g.skHex + (g.label ? '&gn=' + encodeURIComponent(g.label) : '');
  // Geräte-Link: ALLE Gruppen mit MEINEM jeweiligen privaten Schlüssel + Name.
  // Damit ist man auf dem zweiten Gerät dieselbe Person in denselben Gruppen.
  // Der Link trägt außerdem den aktuellen Plan dieses Geräts (Master-Version)
  // und seinen Zeitpunkt (t): Neuere Stände aus den Gruppen gewinnen später trotzdem.
  const deviceUrl = () => location.origin + location.pathname
    + '#/mein?gs=' + gs.list.filter((g) => g.meSk).map((g) => [g.skHex, g.meSk, encodeURIComponent(g.label || ''), encodeURIComponent(g.name || '')].join(':')).join(',')
    + `&n=${encodeURIComponent(myName())}&p=${encodeSel(store.sel)}&t=${Math.floor(Date.now() / 1000)}`;
  function deviceFromHash() {
    const q = location.hash.split('?')[1] || '';
    const hex = /^[0-9a-fA-F]{64}$/;
    const dec = (s) => { try { return decodeURIComponent(s || '').trim().slice(0, 40); } catch (e) { return ''; } };
    let list = [];
    const multi = rawParam(q, 'gs');
    if (multi) {
      list = multi.split(',').map((x) => x.split(':')).filter(([g, me]) => hex.test(g || '') && hex.test(me || ''))
        .map(([g, me, label, name]) => ({ g: g.toLowerCase(), me: me.toLowerCase(), label: dec(label), name: dec(name) }));
    } else {   // Geräte-Link bis Version 57: eine Gruppe
      const g = rawParam(q, 'g'), me = rawParam(q, 'ich');
      if (g && me && hex.test(g) && hex.test(me)) list = [{ g: g.toLowerCase(), me: me.toLowerCase(), label: '', name: '' }];
    }
    if (!list.length) return null;
    const name = dec(rawParam(q, 'n'));
    list.forEach((x) => { if (!x.name) x.name = name; });
    const t = parseInt(rawParam(q, 't'), 10);
    return { list, name, p: rawParam(q, 'p'), t: Number.isFinite(t) ? t : 0 };
  }
  function groupFromHash() {
    if (deviceFromHash()) return null;
    const q = location.hash.split('?')[1] || '';
    const g = rawParam(q, 'g');
    if (!g || !/^[0-9a-fA-F]{64}$/.test(g)) return null;
    let label = '';
    try { label = decodeURIComponent(rawParam(q, 'gn') || '').trim().slice(0, 40); } catch (e) { label = ''; }
    return { sk: g.toLowerCase(), label };
  }
  // Muss diese Gruppe meinen Plan (neu) bekommen?
  const gDirty = (g) => !!(g.name && g.meSk) && (!!g.needsShare || selKey(store.sel) !== (g.sharedKey ?? selKey({})));
  const groupDirty = () => gs.list.some(gDirty);
  // Lokale Änderungen, die noch in keiner Gruppe stehen (für den Abgleich mit dem anderen Gerät)
  const ownDirty = () => selKey(store.sel) !== (gs.me.syncedKey ?? selKey({}));
  const memberColor = (pk) => MEMBER_COLORS[(parseInt(String(pk).slice(0, 6), 16) || 0) % MEMBER_COLORS.length];
  const initials = (name) => String(name || '?').trim().split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase() || '?';
  function groupLib() {
    if (DEMO) return Promise.reject(new Error(L('Demo: Gruppen werden hier nicht abgeglichen', 'Demo: groups are not synced here')));
    if (window.FahrplanGroup) return Promise.resolve(window.FahrplanGroup);
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(L('Gruppenfunktion konnte nicht geladen werden', 'Group feature could not be loaded'))), 8000);
      window.addEventListener('fahrplan-group-ready', () => { clearTimeout(t); resolve(window.FahrplanGroup); }, { once: true });
    });
  }
  // Während man tippt, nicht alles neu zeichnen (Fokus bliebe sonst nicht erhalten)
  function rerender() {
    const busy = document.activeElement && document.activeElement.matches('input, textarea, select');
    if (busy) { renderSidebar(); return; }
    render();
  }
  async function runGroup(kind, fn, quiet) {
    if (groupUi.busy) return;
    groupUi.busy = kind; groupUi.error = ''; rerender();
    try { await fn(); } catch (e) {
      groupUi.error = (e && e.message) || String(e);
      if (!quiet) toast(groupUi.error, 'error');
    } finally { groupUi.busy = ''; rerender(); }
  }

  // Beim ersten Aufruf mit ?demo=1 Gruppe und Plan anlegen; danach gilt, was man geändert hat
  async function seedDemo(sel) {
    if (hasGroup()) return sel;
    await new Promise((resolve, reject) => {
      const el = document.createElement('script');
      el.src = 'data/demo.js?v=' + encodeURIComponent(window.APP_VERSION || '0');
      el.onload = resolve; el.onerror = reject;
      document.head.appendChild(el);
    });
    const D = window.DEMO;
    const toSel = (p) => Object.fromEntries(p.talks.map((x) => /^(\w+)([!-]?)$/.exec(x)).filter((m) => data.byCode[m[1]])
      .map(([, c, f]) => [c, snapshot(data.byCode[c], Object.assign({ note: (p.notes || {})[c] || '' }, f === '!' && { pick: true }, f === '-' && { skip: true }))]));
    const at = Math.floor(Date.now() / 1000);
    gs.me.name = D.me.name;
    gs.list = [{ id: 'demo', skHex: '0'.repeat(64), label: D.label, name: D.me.name, lastLoad: { answered: 1, total: 1, at: Date.now(), count: D.members.length },
      members: Object.fromEntries(D.members.map((m, i) => [String(i + 1).padStart(6, '0').padEnd(64, '0'), { name: m.name, p: '1' + selKey(toSel(m)), created_at: at }])) }];
    saveGroups();
    return sel || toSel(D.me);
  }

  // Mitglieder aller Gruppen aus dem Cache entpacken (ohne mich selbst)
  async function setMembers() {
    const next = {};
    for (const g of gs.list) {
      for (const [pk, m] of Object.entries(g.members || {})) {
        if (pk === g.mePk) continue;
        let sel = {};
        try { sel = m.p ? await decodeP(m.p) : {}; } catch (e) { sel = {}; }
        next[pk] = { name: m.name || L('Unbekannt', 'Unknown'), created_at: m.created_at, sel: withoutSkipped(sel), gid: g.id };
      }
    }
    members = next;
  }
  // Wer aus den Gruppen (außer mir) hat diesen Talk gewählt?
  function othersFor(e) {
    return Object.entries(members).filter(([, m]) => m.sel[e.code])
      .map(([pk, m]) => ({ pk, name: m.name, w: winOf(e, m.sel[e.code]), maybe: isMaybe(statesOf(m.sel)[e.guid]) }))
      .sort((a, b) => a.name.localeCompare(b.name, LANG));
  }
  function memberChips(e, size = 'sm') {
    if (!hasGroup()) return '';
    const list = othersFor(e);
    if (!list.length) return '';
    const cls = size === 'lg' ? 'h-6 px-2 text-xs' : 'h-4 min-w-4 px-1 text-[10px]';
    return `<span class="inline-flex flex-wrap gap-0.5">${list.map((o) => `<span class="${cls} inline-flex items-center justify-center rounded-full font-semibold leading-none ${o.maybe ? 'border border-dashed text-slate-700 dark:text-slate-200' : 'text-white'}" style="${o.maybe ? 'border-color' : 'background'}:${memberColor(o.pk)}" title="${esc(o.name)}${o.maybe ? ` (${L('vielleicht', 'maybe')})` : ''}: ${hm(o.w.from)}–${hm(o.w.to)}">${esc(size === 'lg' ? o.name : initials(o.name))}${o.maybe ? '?' : ''}</span>`).join('')}</span>`;
  }

  // Name abfragen (Dialog mit Eingabefeld)
  async function askName(title, text, initial, ph) {
    const c = await askChoice(title, `${esc(text)}
      <input data-dlg-input maxlength="40" value="${esc(initial || '')}" placeholder="${esc(ph || L('z. B. Alex', 'e.g. Alex'))}" class="${inputCls} mt-3" autocomplete="${ph ? 'off' : 'nickname'}">`,
      [{ id: 'ok', label: L('Weiter', 'Continue'), primary: true }, { id: null, label: L('Abbrechen', 'Cancel') }]);
    const name = (lastDialogValue || '').trim().slice(0, 40);
    return c === 'ok' && name ? name : null;
  }
  // Eigener Schlüssel und Name in dieser Gruppe. Ein schon bekannter Name wird
  // ohne Nachfrage übernommen (ein Name für alle Gruppen).
  async function ensureIdentity(g) {
    if (!g.meSk) {
      const G = await groupLib();
      const me = await G.newKey();
      g.meSk = me.skHex; g.mePk = me.pkHex;
    }
    if (!g.name) g.name = myName();
    if (!g.name) {
      const name = await askName(L('Wie heißt du?', 'What is your name?'), L('Die anderen sehen diesen Namen im Gesamtplan der Gruppe.', 'The others see this name in the group plan.'), '');
      if (!name) { saveGroups(); return false; }
      g.name = name;
    }
    if (!gs.me.name) gs.me.name = g.name;
    saveGroups();
    return true;
  }
  // Einladungslink: Gruppe dazunehmen (die anderen Gruppen bleiben)
  function joinGroup(sk, label) {
    if (gs.list.some((g) => g.skHex === sk)) {
      save();
      toast(L('Du bist schon in dieser Gruppe', 'You are already in this group'));
      return null;
    }
    const g = { id: newId(), skHex: sk, label: label || '', sharedKey: null, members: {} };
    gs.list.push(g);
    saveGroups(); save();
    return g;
  }
  // Geräte-Link geöffnet: Dieses Gerät wird zu „mir“ in allen Gruppen des Links.
  // Der Plan aus dem Link ist die Master-Version: Nach Bestätigung ersetzt er
  // den Plan auf diesem Gerät vollständig (kein Zusammenführen mit Altem).
  async function adoptDevice(dev) {
    if (dev.list.every((x) => gs.list.some((g) => g.skHex === x.g && g.meSk === x.me))) { save(); return false; }  // schon verbunden
    let master = null;
    try { master = dev.p ? await decodeP(dev.p) : null; } catch (e) { master = null; }
    const here = Object.keys(store.sel).length;
    const there = master ? Object.keys(master).length : null;
    const ts = (k) => `${k} talk${k === 1 ? '' : 's'}`;
    const nG = dev.list.length;
    const before = hasGroup() ? L(`Dieses Gerät ist bisher ${myName() ? `als „${esc(myName())}“ ` : ''}in ${gs.list.length === 1 ? 'einer Gruppe' : `${gs.list.length} Gruppen`} angemeldet. `, `This device is currently signed in ${myName() ? `as “${esc(myName())}” ` : ''}to ${gs.list.length === 1 ? 'a group' : `${gs.list.length} groups`}. `) : '';
    const what = master
      ? L(`Der Plan auf diesem Gerät${here ? ` (${here} Talk${here === 1 ? '' : 's'})` : ''} wird durch die Master-Version vom anderen Gerät (${there} Talk${there === 1 ? '' : 's'}) <b>ersetzt</b>.`,
        `The plan on this device${here ? ` (${ts(here)})` : ''} is <b>replaced</b> by the master version from the other device (${ts(there)}).`)
      : L('Der Plan auf diesem Gerät wird durch deinen geteilten Plan <b>ersetzt</b>.', 'The plan on this device is <b>replaced</b> by your shared plan.');
    const c = await askChoice(L('Dieses Gerät verbinden?', 'Connect this device?'),
      L(`${before}Du bist hier dann <b>${esc(dev.name || 'du')}</b> in ${nG === 1 ? 'deiner Gruppe' : `deinen ${nG} Gruppen`} und bearbeitest denselben Plan wie auf deinem anderen Gerät. ${what}`,
        `${before}Here you will then be <b>${esc(dev.name || 'you')}</b> in your ${nG === 1 ? 'group' : `${nG} groups`} and edit the same plan as on your other device. ${what}`),
      [{ id: 'yes', label: L('Ersetzen und verbinden', 'Replace and connect'), primary: true }, { id: null, label: L('Abbrechen', 'Cancel') }]);
    if (!c) { save(); toast(L('Nicht verbunden – dein Plan hier bleibt unverändert', 'Not connected – your plan here stays unchanged')); return false; }
    if (master) { store.sel = master; withDur(); }
    // Ausgangsstand = Master aus dem Link. Nur was danach in einer Gruppe
    // gespeichert wurde (neuer als t), überschreibt ihn beim ersten Abgleich.
    gs.me = { name: dev.name || gs.me.name, base: master ? dev.t : 0, baseP: master ? encodeSel(store.sel) : null, syncedKey: selKey(store.sel) };
    for (const x of dev.list) {
      const have = gs.list.find((g) => g.skHex === x.g);
      if (have) Object.assign(have, { meSk: x.me, mePk: null, name: x.name, label: have.label || x.label, sharedKey: null, members: {} });
      else gs.list.push({ id: newId(), skHex: x.g, label: x.label, meSk: x.me, mePk: null, name: x.name, sharedKey: null, members: {} });
    }
    await setMembers();
    saveGroups(); save();
    return true;
  }
  async function afterDevice() {
    const G = await groupLib();
    for (const g of gs.list) if (g.meSk && !g.mePk) g.mePk = await G.keyFromSecret(g.meSk);
    saveGroups();
    await loadAll(true);
    for (const g of gs.list) {
      const own = g.members && g.members[g.mePk];
      if (!g.name && own && own.name) g.name = own.name;
    }
    if (!gs.me.name) gs.me.name = myName();
    saveGroups();
    const missing = gs.list.find((g) => g.meSk && !g.name);
    if (missing && !(await ensureIdentity(missing))) return;
    render();
    toast(L(`Verbunden: Du bist hier „${myName()}“ – dein Plan wird zwischen deinen Geräten abgeglichen`, `Connected: you are “${myName()}” here – your plan syncs between your devices`));
  }

  // Nach dem Beitritt: Name festlegen, eigenen Plan teilen, Gruppen laden
  async function afterJoin(g) {
    if (!(await ensureIdentity(g))) { toast(L('Ohne Namen kannst du die Pläne sehen, aber deinen nicht teilen', 'Without a name you can see the plans but not share yours'), 'warn'); await loadAll(true); return; }
    toast(L(`Willkommen in „${gLabel(g)}“, ${g.name}!`, `Welcome to “${gLabel(g)}”, ${g.name}!`));
    await shareAll();
  }

  // Alle Gruppen abfragen. Pro Gruppe: Mitglieder-Cache, Relay-Stand und mein
  // eigenes Event darin (own). Eine nicht erreichbare Gruppe stört die anderen nicht.
  async function fetchGroups(G) {
    const res = await Promise.all(gs.list.map(async (g) => {
      try { return { g, r: await G.fetchAll(g.skHex) }; }
      catch (e) { return { g, err: (e && e.message) || String(e) }; }
    }));
    for (const x of res) {
      const { g, r, err } = x;
      if (err) { g.loadError = err; continue; }
      g.loadError = '';
      const cache = {};
      r.members.forEach((m) => { cache[m.pubkey] = { name: m.data.name, p: m.data.p, created_at: m.created_at }; });
      g.members = cache;
      g.lastLoad = { answered: r.answered, total: r.total, at: Date.now(), count: r.members.length };
      x.own = g.mePk ? r.members.find((m) => m.pubkey === g.mePk) || null : null;
      // Was steht dort von mir? Fehlt mein Plan (z. B. Relay hat ihn verworfen), wird er neu geteilt.
      if (x.own) { try { g.sharedKey = selKey(x.own.data.p ? await decodeP(x.own.data.p) : {}); } catch (e) { g.sharedKey = null; } }
      else if (g.name && g.meSk && r.answered) g.sharedKey = null;
    }
    return res;
  }
  const newestOwn = (res) => res.reduce((best, x) => (x.own && (!best || x.own.created_at > best.created_at) ? x.own : best), null);

  // Alle Pläne holen. Mein eigener Plan wird nur übernommen, wenn er in einer
  // Gruppe neuer ist (z. B. vom anderen Gerät) – nie fremde Pläne in meinen.
  async function loadAll(auto) {
    if (!hasGroup()) return false;
    const G = await groupLib();
    const res = await fetchGroups(G);
    if (res.every((x) => x.err)) { saveGroups(); throw new Error(res[0].err); }
    let tookOwn = false;
    const own = newestOwn(res);
    // Eigenen Plan übernehmen, wenn er neuer ist – oder wenn hier gar nichts
    // gewählt ist (z. B. Browserdaten weg), dann als Wiederherstellung.
    const restore = own && own.data.p && !Object.keys(store.sel).length;
    if (own && (own.created_at > (gs.me.base || 0) || restore)) {
      const remoteSel = own.data.p ? await decodeP(own.data.p) : {};
      let take = true;
      if (selKey(remoteSel) !== selKey(store.sel)) {
        // Ungespeicherte Änderungen hier behalten – beim Teilen werden beide
        // Stände zusammengeführt (merge3), es geht nichts verloren.
        if (ownDirty() && Object.keys(store.sel).length && !restore) take = false;
        else { store.sel = remoteSel; withDur(); save(); tookOwn = true; }
      }
      if (take) { gs.me.syncedKey = selKey(store.sel); gs.me.base = own.created_at; gs.me.baseP = own.data.p || ''; }
    }
    saveGroups();
    await setMembers();
    const others = Object.keys(members).length;
    if (!auto) toast(L(`Aktualisiert: ${others} weitere Person${others === 1 ? '' : 'en'}`, `Updated: ${others} other ${others === 1 ? 'person' : 'people'}`));
    return tookOwn;
  }
  // Hintergrund-Abgleich: leise, ohne Ladeanzeige. Neu gezeichnet wird nur,
  // wenn sich bei jemandem etwas geändert hat.
  const SYNC_MS = 60 * 1000;
  let syncing = false;
  async function groupSync() {
    if (DEMO || !hasGroup() || syncing || groupUi.busy || groupUi.saving || !navigator.onLine || document.visibilityState !== 'visible') return;
    if ($('#dialog-root').innerHTML) return;
    syncing = true;
    const before = {};
    gs.list.forEach((g) => { before[g.id] = JSON.parse(JSON.stringify(g.members || {})); });
    try {
      if (groupDirty()) await autoSave(true);
      const mine = await loadAll(true);   // nur true, wenn mein Plan von woanders kam
      if (!groupDirty()) groupUi.error = '';
      const changes = [];
      let gone = false;
      for (const g of gs.list) {
        const old = before[g.id] || {};
        const where = gs.list.length > 1 ? ` (${gLabel(g)})` : '';
        for (const [pk, m] of Object.entries(g.members || {})) {
          if (pk === g.mePk) continue;
          if (!old[pk]) changes.push(L(`${m.name} ist beigetreten${where}`, `${m.name} joined${where}`));
          else if (m.created_at > old[pk].created_at) changes.push(L(`${m.name} hat den Plan aktualisiert${where}`, `${m.name} updated their plan${where}`));
        }
        if (Object.keys(old).some((pk) => !(g.members || {})[pk])) gone = true;
      }
      if (changes.length || gone || mine) {
        rerender();
        if (changes.length) toast(changes.length > 2 ? L(`${changes.length} Pläne aktualisiert`, `${changes.length} plans updated`) : changes.join(' · '));
        if (mine) toast(L('Dein Plan wurde auf deinem anderen Gerät geändert – übernommen', 'Your plan was changed on your other device – applied'));
      } else renderSidebar();
    } catch (e) {
      groupUi.error = (e && e.message) || String(e);  // leise: nur Status-Punkt
      renderSidebar();
    } finally { syncing = false; }
  }
  function syncSoon(minAgeMs) {
    const last = Math.max(0, ...gs.list.map((g) => (g.lastLoad && g.lastLoad.at) || 0));
    if (Date.now() - last >= (minAgeMs || 0)) groupSync();
  }

  // Eigenen Plan in alle Gruppen veröffentlichen. Andere Pläne bleiben unberührt,
  // und aus einer Gruppe Gelesenes wandert nie in eine andere.
  // Kein Konflikt mit anderen möglich: Das Event gehört nur mir. Meine eigene
  // neueste Fassung (aus irgendeiner Gruppe) wird für den Abgleich mit dem
  // anderen Gerät und einen eindeutig neueren Zeitstempel gelesen.
  async function shareAll() {
    for (const g of gs.list) {
      if ((!g.meSk || !g.name) && (myName() || g === gs.list[0])) { if (!(await ensureIdentity(g))) return; }
    }
    const G = await groupLib();
    const res = await fetchGroups(G);
    if (res.every((x) => x.err)) { saveGroups(); throw new Error(res[0].err); }
    const own = newestOwn(res);
    // Auf einem anderen Gerät wurde inzwischen gespeichert: beide Änderungen
    // zusammenführen statt überschreiben.
    let merged = false;
    // (Ohne bekannten Ausgangsstand – ältere Fassung – gewinnt einfach dieser Stand.)
    if (own && own.created_at > (gs.me.base || 0) && gs.me.baseP != null) {
      const remoteSel = own.data.p ? await decodeP(own.data.p) : {};
      const baseSel = gs.me.baseP ? await decodeP(gs.me.baseP) : {};
      const next = merge3(baseSel, store.sel, remoteSel);
      if (selKey(next) !== selKey(store.sel)) { store.sel = next; withDur(); merged = true; }
    }
    const key = selKey(store.sel);
    const p = encodeSel(store.sel);
    const floor = Math.max(gs.me.base || 0, own ? own.created_at : 0);
    const savedAt = new Date().toISOString();
    const todo = res.filter((x) => !x.err && x.g.meSk && x.g.name && (x.g.needsShare || x.g.sharedKey !== key || !x.own));
    const failed = [];
    let newest = 0;
    await Promise.all(todo.map(async ({ g }) => {
      try {
        // NUR der eigene Plan: Name in dieser Gruppe + eigene Auswahl
        const pr = await G.publish(g.skHex, g.meSk, { v: 2, name: g.name, p, savedAt }, floor);
        if (!pr.ok) throw new Error(L('Kein Relay hat das Speichern bestätigt', 'No relay confirmed the save'));
        g.sharedKey = key; g.needsShare = false; g.saveError = '';
        g.lastSave = { ok: pr.ok, total: pr.total, created_at: pr.created_at, errors: pr.errors };
        g.members = Object.assign({}, g.members, { [g.mePk]: { name: g.name, p, created_at: pr.created_at } });
        newest = Math.max(newest, pr.created_at);
      } catch (e) {
        g.saveError = (e && e.message) || String(e);
        failed.push(`${gLabel(g)}: ${g.saveError}`);
      }
    }));
    if (newest) { gs.me.base = newest; gs.me.baseP = p; gs.me.syncedKey = key; }
    else if (!todo.length && own) { gs.me.base = Math.max(gs.me.base || 0, own.created_at); gs.me.baseP = own.data.p || ''; gs.me.syncedKey = key; }
    saveGroups();
    await setMembers();
    if (merged) { save(); rerender(); toast(L('Änderungen von deinem anderen Gerät übernommen', 'Changes from your other device applied')); }
    if (failed.length) throw new Error(failed.join(' · '));
    groupUi.error = '';
    groupUi.savedAt = Date.now();
  }
  // Drei-Wege-Abgleich pro Talk: Ausgangsstand, meine Änderungen, Stand vom
  // anderen Gerät. Was ich hier geändert habe, gewinnt; alles andere kommt vom
  // anderen Gerät.
  function merge3(base, mine, theirs) {
    const out = Object.assign({}, theirs);
    const codes = new Set([...Object.keys(base), ...Object.keys(mine)]);
    // nur was der Mensch einstellt (Komme/Gehe/Notiz/festgelegt/übersprungen), nicht abgeleitete Felder wie dur
    const norm = (x) => x ? [x.a ?? null, x.l ?? null, x.note || '', !!x.pick, !!x.skip] : null;
    const same = (a, b) => JSON.stringify(norm(a)) === JSON.stringify(norm(b));
    for (const c of codes) {
      const inBase = c in base, inMine = c in mine;
      if (inMine && (!inBase || !same(base[c], mine[c]))) out[c] = mine[c];      // hier hinzugefügt/geändert
      else if (inBase && !inMine) delete out[c];                                // hier entfernt
    }
    return out;
  }

  // ---- Automatisch teilen: kurz nach jeder Änderung, ohne Klick ----------
  let autoTimer = null;
  function scheduleAutoSave() {
    if (!sharing()) return;
    clearTimeout(autoTimer);
    if (!groupDirty()) { paintSaveState(); return; }
    paintSaveState();
    autoTimer = setTimeout(() => autoSave(), 2500);
  }
  async function autoSave(fromSync) {
    if (!sharing() || !groupDirty() || groupUi.saving) return;
    if (!navigator.onLine) { paintSaveState(); return; }       // später, beim Online-Ereignis
    if (!fromSync && (syncing || groupUi.busy)) { autoTimer = setTimeout(() => autoSave(), 1500); return; }
    groupUi.saving = true; paintSaveState();
    try { await shareAll(); }
    catch (e) { groupUi.error = (e && e.message) || String(e); }   // leise; nächster Versuch im Minuten-Takt
    finally {
      groupUi.saving = false; paintSaveState();
      if (route.view === 'gruppe' || route.view === 'mein') rerender();
    }
    if (!groupUi.error && groupDirty()) scheduleAutoSave();       // inzwischen weiter geändert
  }
  // Dezente Anzeige des Teilen-Status (statt Meldung)
  function saveBadge() {
    if (!sharing()) return '';
    const muted = 'text-slate-400 dark:text-slate-500';
    if (groupUi.saving) return `<span class="${muted}">${icon('refresh', 'size-3 inline animate-spin')} ${L('teilt …', 'sharing …')}</span>`;
    if (groupDirty()) {
      return groupUi.error || !navigator.onLine
        ? `<span class="text-amber-600 dark:text-amber-400" title="${esc(groupUi.error || 'offline')}">${L('nicht geteilt · neuer Versuch folgt', 'not shared · will retry')}</span>`
        : `<span class="${muted}">${L('teilt gleich …', 'sharing soon …')}</span>`;
    }
    const at = groupUi.savedAt || (gs.me.base ? gs.me.base * 1000 : 0);
    return at ? `<span class="${muted}">${icon('check', 'size-3 inline')} ${L('geteilt', 'shared')} ${fTime.format(at)}</span>` : '';
  }
  function paintSaveState() {
    if (!data) return;
    document.querySelectorAll('[data-save-badge]').forEach((el) => { el.innerHTML = saveBadge(); });
    document.querySelectorAll('[data-group-dot]').forEach((dot) => { dot.outerHTML = groupDot(gById(dot.dataset.gid)); });
  }
  async function groupCreate() {
    const label = await askName(L('Gruppe erstellen', 'Create group'), L('Wie soll die Gruppe heißen? Der Name steckt im Einladungslink.', 'What should the group be called? The name is part of the invite link.'), '', L('z. B. Hackspace', 'e.g. Hackspace'));
    if (!label) return;
    const G = await groupLib();
    const k = await G.newKey();
    const g = { id: newId(), skHex: k.skHex, label, sharedKey: null, members: {} };
    gs.list.push(g);
    saveGroups();
    if (!(await ensureIdentity(g))) { render(); return; }
    save(); render();
    try { await shareAll(); } catch (e) { toast(L('Gruppe erstellt, Teilen klappte noch nicht: ', 'Group created, sharing did not work yet: ') + e.message, 'warn'); }
    await showInvite(g, true);
  }
  // Welche Gruppe? Bei nur einer gar nicht erst fragen.
  async function pickGroup(title) {
    if (gs.list.length < 2) return gs.list[0] || null;
    const c = await askChoice(title, L('Welche Gruppe?', 'Which group?'),
      gs.list.map((g, i) => ({ id: g.id, label: gLabel(g), primary: i === 0 })).concat([{ id: null, label: L('Abbrechen', 'Cancel') }]));
    return c ? gById(c) : null;
  }
  async function renameMe(g) {
    if (!g) return;
    const name = await askName(L('Eigenen Namen ändern', 'Change your name'), gs.list.length > 1
      ? L(`So sehen dich die anderen in „${gLabel(g)}“.`, `This is how the others see you in “${gLabel(g)}”.`)
      : L('So sehen dich die anderen im Gesamtplan.', 'This is how the others see you in the group plan.'), g.name);
    if (!name || name === g.name) return;
    if (gs.list.length === 1 || gs.me.name === g.name) gs.me.name = name;
    g.name = name; g.needsShare = true; saveGroups();
    await runGroup('save', shareAll);
  }
  async function renameGroup(g) {
    if (!g) return;
    const label = await askName(L('Gruppe umbenennen', 'Rename group'), L('Nur auf diesem Gerät. Neue Einladungen tragen den neuen Namen.', 'Only on this device. New invites carry the new name.'), g.label, L('z. B. Hackspace', 'e.g. Hackspace'));
    if (!label || label === g.label) return;
    g.label = label; saveGroups(); render();
  }
  async function showInvite(g, fresh) {
    if (!g) return;
    if (DEMO) { toast(L('Demo: Einladen geht hier nicht', 'Demo: inviting is not possible here'), 'warn'); return; }
    const url = inviteUrl(g);
    const c = await askChoice(fresh ? L(`Gruppe „${gLabel(g)}“ erstellt`, `Group “${gLabel(g)}” created`) : L(`Zu „${gLabel(g)}“ einladen`, `Invite to “${gLabel(g)}”`),
      `${L('Schicke diesen Link an deine Gruppe. Wer ihn öffnet, gibt sich einen Namen und teilt dann seinen eigenen Plan. Jede Person kann nur ihren eigenen Plan ändern – aber alle mit dem Link können alle Pläne dieser Gruppe lesen.', 'Send this link to your group. Whoever opens it picks a name and then shares their own plan. Each person can only change their own plan – but everyone with the link can read all plans of this group.')}
       <input readonly value="${esc(url)}" class="${inputCls} mt-3 font-mono text-xs" onclick="this.select()">`,
      [{ id: 'copy', label: L('Link kopieren', 'Copy link'), primary: true }, { id: null, label: L('Fertig', 'Done') }]);
    if (c !== 'copy') return;
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      try { await navigator.share({ title: L(`Einladung: ${gLabel(g)}`, `Invite: ${gLabel(g)}`), url }); return; } catch (e) { /* abgebrochen */ }
    }
    try { await navigator.clipboard.writeText(url); toast(L('Einladungslink kopiert', 'Invite link copied')); } catch (e) { toast(L('Kopieren nicht möglich – bitte markieren und kopieren', 'Copying not possible – please select and copy'), 'warn'); }
  }
  // Auf das eigene Smartphone mitnehmen: QR-Code + Link mit eigener Identität
  async function qrSvg(text) {
    try {
      const mod = await import('https://esm.sh/qrcode-generator@1.4.4');
      const qrcode = mod.default || mod;
      const qr = qrcode(0, 'L'); qr.addData(text); qr.make();
      return qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
    } catch (e) { return ''; }   // offline: dann eben nur der Link
  }
  async function showDevice() {
    if (!hasGroup()) return;
    for (const g of gs.list) if (!(g.meSk && g.name) && !(await ensureIdentity(g))) return;
    const url = deviceUrl();
    const svg = await qrSvg(url);
    const nG = gs.list.length;
    const name = esc(myName());
    const c = await askChoice(L('Auf dein Smartphone mitnehmen', 'Take it to your phone'),
      `<p class="rounded-lg bg-amber-50 p-2 text-xs text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">${icon('alert', 'size-3.5 inline')} ${L('Nur an dich selbst schicken – wer diesen Link hat, kann deinen Plan ändern. Für andere gibt es „Einladen“.', 'Only send this to yourself – anyone with this link can change your plan. For others there is “Invite”.')}</p>
       ${svg ? `<div class="mx-auto my-2 w-40 rounded-lg bg-white p-2 sm:w-52 [&_svg]:h-auto [&_svg]:w-full">${svg}</div><p class="text-center text-xs text-slate-500">${L('Mit der Handy-Kamera scannen', 'Scan with your phone camera')}</p>` : ''}
       <p class="mt-2">${L(`Öffne diesen Link auf deinem anderen Gerät. Dort bist du dann ebenfalls <b>${name}</b> in ${nG === 1 ? 'deiner Gruppe' : `allen ${nG} Gruppen`} und bearbeitest denselben Plan. Dein jetziger Plan ist die <b>Master-Version</b>: Nach einer Bestätigung ersetzt er den Plan auf dem anderen Gerät. Danach werden Änderungen automatisch abgeglichen.`, `Open this link on your other device. There you are also <b>${name}</b> in ${nG === 1 ? 'your group' : `all ${nG} groups`} and edit the same plan. Your current plan is the <b>master version</b>: after you confirm, it replaces the plan on the other device. After that, changes sync automatically.`)}</p>
       <p class="mt-2 text-xs text-slate-500 dark:text-slate-400">${L('Home-Bildschirm-App auf diesem iPhone? Sie hat einen eigenen Speicher: Link kopieren und in der App unter <b>Link einfügen</b> einsetzen.', 'Home screen app on this iPhone? It has its own storage: copy the link and paste it in the app under <b>Paste link</b>.')}</p>
       <input readonly value="${esc(url)}" class="${inputCls} mt-3 font-mono text-xs" onclick="this.select()">`,
      [{ id: 'copy', label: navigator.share && matchMedia('(pointer: coarse)').matches ? L('Link senden', 'Send link') : L('Link kopieren', 'Copy link'), primary: true }, { id: null, label: L('Fertig', 'Done') }]);
    if (c !== 'copy') return;
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      try { await navigator.share({ title: L(`Mein Fahrplan (${myName()})`, `My schedule (${myName()})`), url }); return; } catch (e) { /* abgebrochen */ }
    }
    try { await navigator.clipboard.writeText(url); toast(L('Geräte-Link kopiert – nur für dich', 'Device link copied – just for you')); } catch (e) { toast(L('Kopieren nicht möglich – bitte markieren und kopieren', 'Copying not possible – please select and copy'), 'warn'); }
  }
  async function leaveGroup(g) {
    if (!g) return;
    const c = await askChoice(L(`„${gLabel(g)}“ verlassen?`, `Leave “${gLabel(g)}”?`), L('Gruppenschlüssel und dein Schlüssel für diese Gruppe werden auf diesem Gerät gelöscht. Deine Auswahl und deine anderen Gruppen bleiben. Dein zuletzt geteilter Plan bleibt für diese Gruppe sichtbar.', 'The group key and your key for this group are deleted on this device. Your selection and your other groups stay. Your last shared plan stays visible to this group.'),
      [{ id: 'yes', label: L('Verlassen', 'Leave'), danger: true }, { id: null, label: L('Abbrechen', 'Cancel') }]);
    if (!c) return;
    gs.list = gs.list.filter((x) => x !== g);
    if (gpScope === g.id) gpScope = 'all';
    sideGOpen.delete(g.id);
    saveGroups(); await setMembers(); save();
    if (route.view === 'gruppe' && !hasGroup()) go({ view: 'mein' }); else render();
    toast(L(`„${gLabel(g)}“ verlassen`, `Left “${gLabel(g)}”`));
  }
  function groupStatus(g) {
    if (!g) return '';
    const parts = [];
    if (g.name) parts.push(L(`Du bist ${g.name}`, `You are ${g.name}`));
    const mine = g.members && g.mePk && g.members[g.mePk];
    const at = mine ? mine.created_at : 0;
    parts.push(at ? L(`dein Plan vom ${fStampSec.format(at * 1000)}`, `your plan from ${fStampSec.format(at * 1000)}`) : L('dein Plan noch nicht geteilt', 'your plan not shared yet'));
    if (g.lastSave && g.lastSave.created_at === at) parts.push(L(`auf ${g.lastSave.ok}/${g.lastSave.total} Relays`, `on ${g.lastSave.ok}/${g.lastSave.total} relays`));
    else if (g.lastLoad) parts.push(L(`${g.lastLoad.answered}/${g.lastLoad.total} Relays erreicht`, `${g.lastLoad.answered}/${g.lastLoad.total} relays reached`));
    if (g.lastLoad && g.lastLoad.at) parts.push(L(`abgeglichen ${fTime.format(g.lastLoad.at)}`, `synced ${fTime.format(g.lastLoad.at)}`));
    const n = Object.keys(g.members || {}).filter((pk) => pk !== g.mePk).length;
    parts.push(L(`${n} weitere Person${n === 1 ? '' : 'en'}`, `${n} other ${n === 1 ? 'person' : 'people'}`));
    return parts.join(' · ');
  }
  // Zustand einer Gruppe: 0 Relays, offline oder Teilen fehlgeschlagen = Fehler,
  // 1 Relay = Warnung, sonst online. Ohne g: der schlechteste Zustand aller Gruppen.
  function gHealth(g) {
    const err = (why) => ({ level: 'error', label: L('Fehler', 'Error'), why });
    if (!navigator.onLine) return err(L('Offline – kein Abgleich', 'Offline – no sync'));
    if (g.loadError) return err(g.loadError);
    if (g.saveError && gDirty(g)) return err(g.saveError);
    const n = g.lastLoad ? g.lastLoad.answered : null;
    if (n === 0) return err(L('Kein Relay erreichbar', 'No relay reachable'));
    if (n === 1) return { level: 'warn', label: L('Warnung', 'Warning'), why: L('Nur 1 Relay erreicht', 'Only 1 relay reached') };
    return { level: 'ok', label: 'Online', why: '' };
  }
  function groupHealth(g) {
    if (g) return gHealth(g);
    if (!hasGroup()) return null;
    const hs = gs.list.map(gHealth);
    if (groupUi.error && groupDirty()) hs.unshift({ level: 'error', label: L('Fehler', 'Error'), why: groupUi.error });
    return hs.find((h) => h.level === 'error') || hs.find((h) => h.level === 'warn') || hs[0];
  }
  const HEALTH_DOT = { ok: 'bg-emerald-500', warn: 'bg-amber-500', error: 'bg-red-500' };
  const HEALTH_TEXT = { ok: 'text-emerald-600 dark:text-emerald-400', warn: 'text-amber-600 dark:text-amber-400', error: 'text-red-600 dark:text-red-400' };
  function groupDot(g) {
    const h = groupHealth(g);
    if (!h) return '';
    return `<span data-group-dot ${g ? `data-gid="${esc(g.id)}"` : ''} class="inline-block size-2 shrink-0 rounded-full ${HEALTH_DOT[h.level]}" title="${esc(h.why || h.label)}"></span>`;
  }
  // Gruppen im Seitenmenü: pro Gruppe eine einklappbare Zeile mit Zustand
  const sideGOpen = new Set();
  document.addEventListener('toggle', (ev) => {
    const d = ev.target;
    if (d.matches && d.matches('details[data-side-gid]')) d.open ? sideGOpen.add(d.dataset.sideGid) : sideGOpen.delete(d.dataset.sideGid);
  }, true);
  function sideGroups() {
    const b = groupUi.busy;
    const head = `<span class="text-xs font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">${gs.list.length > 1 ? L('Gruppen', 'Groups') : L('Gruppe', 'Group')}</span>`;
    const rows = gs.list.map((g) => {
      const h = gHealth(g);
      return `<details data-side-gid="${esc(g.id)}" class="group/sg" ${sideGOpen.has(g.id) ? 'open' : ''}>
        <summary class="${sideItem} cursor-pointer list-none [&::-webkit-details-marker]:hidden">${icon('users', 'size-4')}
          <span class="min-w-0 flex-1 truncate">${esc(gLabel(g))}</span>
          ${groupDot(g)}<span class="text-xs font-medium ${HEALTH_TEXT[h.level]}">${esc(h.label)}</span>
          <span class="text-slate-400 transition-transform group-open/sg:rotate-180">${icon('chevron', 'size-4')}</span>
        </summary>
        <div class="ml-[1.4rem] mt-0.5 space-y-0.5 border-l border-slate-200 pl-2 dark:border-ink-800">
          <div class="px-3 pt-0.5 pb-1 text-xs text-slate-500 dark:text-slate-400">
            ${h.why ? `<div class="mb-0.5 font-medium ${HEALTH_TEXT[h.level]}">${esc(h.why)}</div>` : ''}${esc(groupStatus(g))}
          </div>
          <button type="button" data-action="group-invite" data-gid="${esc(g.id)}" class="${sideItem}">${icon('share', 'size-4')}${L('Einladen', 'Invite')}</button>
          <button type="button" data-action="group-rename" data-gid="${esc(g.id)}" class="${sideItem}">${icon('edit', 'size-4')}${L('Eigenen Namen ändern', 'Change your name')}</button>
          <button type="button" data-action="group-label" data-gid="${esc(g.id)}" class="${sideItem}">${icon('edit', 'size-4')}${L('Gruppe umbenennen', 'Rename group')}</button>
          <button type="button" data-action="group-leave" data-gid="${esc(g.id)}" class="${sideItem}">${icon('door', 'size-4')}${L('Gruppe verlassen', 'Leave group')}</button>
        </div>
      </details>`;
    }).join('');
    return `
      <div class="mt-5 flex items-center gap-2 px-3">${head}${hasGroup() ? groupDot() : ''}
        ${hasGroup() ? `<span data-save-badge class="min-w-0 truncate text-[11px]">${saveBadge()}</span>
        <button type="button" data-action="group-load" ${b ? 'disabled' : ''} title="${L('Alle Gruppen aktualisieren', 'Refresh all groups')}" aria-label="${L('Aktualisieren', 'Refresh')}"
          class="ml-auto rounded-md p-1 text-slate-400 hover:bg-slate-200/60 hover:text-slate-900 disabled:opacity-50 dark:hover:bg-ink-850 dark:hover:text-slate-100">${icon('refresh', `size-4 ${b === 'load' ? 'animate-spin' : ''}`)}</button>` : ''}
      </div>
      <div class="mt-1 space-y-0.5">
        ${rows}
        ${groupDirty() && groupUi.error ? `<button type="button" data-action="group-save" ${b || groupUi.saving ? 'disabled' : ''} class="${sideItem}">${icon('upload', 'size-4')}${L('Jetzt teilen', 'Share now')}</button>` : ''}
        ${hasGroup() ? `<button type="button" data-action="group-device" class="${sideItem}">${icon('phone', 'size-4')}${L('Aufs Handy', 'To phone')}</button>` : ''}
        <button type="button" data-action="group-create" ${b ? 'disabled' : ''} class="${sideItem}">${icon('users', 'size-4')}${b === 'create' ? L('Wird erstellt …', 'Creating …') : hasGroup() ? L('Neue Gruppe', 'New group') : L('Gruppe erstellen', 'Create group')}</button>
        <button type="button" data-action="group-join" ${b ? 'disabled' : ''} class="${sideItem}">${icon('download', 'size-4')}${L('Gruppe beitreten', 'Join group')}</button>
      </div>`;
  }
  // Knöpfe der Gruppen-Karte („Mein Fahrplan“, leerer Gesamtplan)
  function groupButtons() {
    const b = groupUi.busy;
    const cls = `${btnSoft} py-1.5`;
    if (!hasGroup()) {
      return `<button type="button" data-action="group-create" ${b ? 'disabled' : ''} class="${btnPrimary} py-1.5">${icon('users', 'size-4')}${b === 'create' ? L('Wird erstellt …', 'Creating …') : L('Gruppe erstellen', 'Create group')}</button>
        <button type="button" data-action="group-join" ${b ? 'disabled' : ''} class="${cls}">${icon('download', 'size-4')}${L('Gruppe beitreten', 'Join group')}</button>`;
    }
    return `
      <button type="button" data-action="group-load" ${b ? 'disabled' : ''} class="${cls}">${icon('refresh', 'size-4')}${b === 'load' ? L('Lädt …', 'Loading …') : L('Aktualisieren', 'Refresh')}</button>
      ${groupDirty() && groupUi.error ? `<button type="button" data-action="group-save" ${b || groupUi.saving ? 'disabled' : ''} class="${btnGhost} py-1.5">${icon('upload', 'size-4')}${L('Jetzt teilen', 'Share now')}</button>` : ''}
      <button type="button" data-action="group-invite" class="${cls}">${icon('share', 'size-4')}${L('Einladen', 'Invite')}</button>
      <button type="button" data-action="group-device" class="${cls}">${icon('phone', 'size-4')}${L('Aufs Handy', 'To phone')}</button>
      <button type="button" data-action="group-create" ${b ? 'disabled' : ''} class="${btnGhost} py-1.5">${icon('users', 'size-4')}${L('Neue Gruppe', 'New group')}</button>
      <button type="button" data-action="group-join" ${b ? 'disabled' : ''} class="${btnGhost} py-1.5">${icon('download', 'size-4')}${L('Beitreten', 'Join')}</button>`;
  }
  // Gruppen-Karte. compact: in „Mein Fahrplan“ als schmale, aufklappbare Zeile
  let groupCardOpen = false;
  function renderGroupCard(compact = false) {
    const n = Object.keys(members).length;
    const title = gs.list.length > 1 ? L(`${gs.list.length} Gruppen`, `${gs.list.length} groups`) : hasGroup() ? esc(gLabel(gs.list[0])) : '';
    const details = hasGroup()
      ? `<ul class="space-y-1.5">${gs.list.map((g) => {
          const h = gHealth(g);
          const errs = g.lastSave && g.lastSave.errors && g.lastSave.errors.length && g.members && g.members[g.mePk] && g.lastSave.created_at === g.members[g.mePk].created_at ? g.lastSave.errors : [];
          return `<li>
            <div class="flex items-center gap-1.5 font-medium">${groupDot(g)}${esc(gLabel(g))}<span class="text-xs font-normal ${HEALTH_TEXT[h.level]}">${esc(h.label)}</span></div>
            <div class="text-xs text-slate-600 dark:text-slate-400">${h.why ? `<span class="${HEALTH_TEXT[h.level]}">${esc(h.why)}</span> · ` : ''}${esc(groupStatus(g))}</div>
            ${errs.length ? `<div class="text-xs text-amber-600 dark:text-amber-400" title="${esc(errs.join('\n'))}">${errs.length} Relay${errs.length > 1 ? 's' : ''} ${L('nicht erreicht', 'not reached')}</div>` : ''}
          </li>`;
        }).join('')}</ul>`
      : `<div class="text-slate-600 dark:text-slate-400">${L('Jede Person gibt sich einen Namen und teilt ihren eigenen Plan, verschlüsselt über Nostr. Im Gesamtplan seht ihr, wer wann wo ist. Du kannst in mehreren Gruppen sein.', 'Each person picks a name and shares their own plan, encrypted via Nostr. The group plan shows who is where and when. You can be in several groups.')}</div>`;
    const buttons = `<div class="no-print mt-2 flex flex-wrap gap-1.5">${groupButtons()}</div>`;
    const badge = `<span class="grid size-7 shrink-0 place-items-center rounded-full bg-violet-100 text-violet-600 dark:bg-violet-500/15 dark:text-violet-300">${icon('users', 'size-4')}</span>`;
    const people = `<span class="text-xs font-normal text-slate-500 dark:text-slate-400">${n + 1} ${n ? L('Personen', 'people') : L('Person', 'person')}</span>`;

    if (compact) {
      const head = hasGroup()
        ? `<span class="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-0.5">
             <span class="inline-flex min-w-0 items-center gap-1.5 font-semibold">${groupDot()}<span class="truncate">${title}</span></span>
             ${people}
             <span data-save-badge class="text-xs">${saveBadge()}</span>
           </span>
           <a href="${hashFor({ view: 'gruppe', day: route.day })}" class="shrink-0 rounded-lg px-2 py-1 text-xs font-semibold text-violet-600 hover:bg-violet-50 dark:text-violet-300 dark:hover:bg-violet-500/10">${L('Gesamtplan', 'Group plan')}</a>`
        : `<span class="min-w-0 flex-1 font-semibold">${L('Mit einer Gruppe planen', 'Plan with a group')}</span>`;
      return `
      <details data-gcard class="no-print group/gc mt-4 rounded-xl border border-slate-200 bg-white dark:border-ink-800 dark:bg-ink-900" ${groupCardOpen ? 'open' : ''}>
        <summary class="flex cursor-pointer list-none items-center gap-2.5 px-3 py-2 text-sm [&::-webkit-details-marker]:hidden">
          ${badge}${head}
          <span class="shrink-0 text-slate-400 transition-transform group-open/gc:rotate-180">${icon('chevron', 'size-4')}</span>
        </summary>
        <div class="border-t border-slate-100 px-3 pt-2 pb-3 text-sm dark:border-ink-800">${details}${buttons}</div>
      </details>`;
    }
    return `
      <div class="mt-4 rounded-xl border border-slate-200 bg-white p-3 dark:border-ink-800 dark:bg-ink-900">
        <div class="flex items-start gap-3">
          ${badge}
          <div class="min-w-0 flex-1 text-sm">
            ${hasGroup() ? `
              <div class="mb-1 flex flex-wrap items-center gap-2 font-semibold">${groupDot()}${title}${people}
                <span data-save-badge class="text-xs font-normal">${saveBadge()}</span></div>` : `<div class="font-semibold">${L('Mit einer Gruppe planen', 'Plan with a group')}</div>`}
            ${details}${buttons}
          </div>
        </div>
      </div>`;
  }
  // Auf-/Zugeklappt merken (die Karte wird bei jedem Sync neu gezeichnet)
  document.addEventListener('toggle', (ev) => { if (ev.target.matches && ev.target.matches('details[data-gcard]')) groupCardOpen = ev.target.open; }, true);

  // ---------------------------------------------------------------- Gesamtplan
  const gpOpen = new Set();   // aufgeklappte Personen in „Wer ist wo“
  const gpAll = new Set();    // … davon mit allen weiteren Talks statt nur zwei
  let gpScope = 'all';        // welche Gruppe im Gesamtplan: 'all' oder die id einer Gruppe
  function renderGroupView() {
    if (!hasGroup()) {
      $('#view').innerHTML = `<div class="mx-auto max-w-3xl px-3 py-4 pb-24 sm:px-5 lg:py-6"><h1 class="text-2xl font-bold">${L('Gesamtplan', 'Group plan')}</h1>${renderGroupCard()}</div>`;
      return;
    }
    const t = now();
    // Personen: ich (mit lokaler, auch ungespeicherter Auswahl) + die anderen
    if (gpScope !== 'all' && !gById(gpScope)) gpScope = 'all';
    const scopeG = gpScope === 'all' ? (gs.list.length === 1 ? gs.list[0] : null) : gById(gpScope);
    const people = [{ pk: (gs.list.find((g) => g.mePk) || {}).mePk || 'me', name: myName() || L('Du', 'You'), me: true, sel: withoutSkipped(store.sel), created_at: gs.me.base }]
      .concat(Object.entries(members).filter(([, m]) => gpScope === 'all' || m.gid === gpScope)
        .map(([pk, m]) => ({ pk, name: m.name, sel: m.sel, created_at: m.created_at }))
        .sort((a, b) => a.name.localeCompare(b.name, LANG)));
    // Personen-Filter (bleibt in diesem Browser gespeichert)
    const hidden = new Set((store.settings.gpHidden || []).filter((pk) => people.some((p) => p.pk === pk)));
    const shown = people.filter((p) => !hidden.has(p.pk));
    const commonOnly = !!store.settings.gpCommon && shown.length > 1;
    const evOf = (p) => Object.keys(p.sel).map((c) => data.byCode[c]).filter(Boolean)
      .map((e) => ({ e, w: winOf(e, p.sel[e.code]), st: statesOf(p.sel)[e.guid].st })).sort((a, b) => a.w.from - b.w.from);
    const maybeText = `<span class="text-xs font-normal text-slate-500 dark:text-slate-400">(${L('vielleicht', 'maybe')})</span>`;
    const maybe = (p, e) => isMaybe(statesOf(p.sel)[e.guid]);
    const chip = (p, extra = '') => `<span class="inline-flex items-center gap-1 rounded-full py-0.5 pr-2 pl-0.5 text-xs font-semibold text-white" style="background:${memberColor(p.pk)}" ${extra}><span class="grid size-5 place-items-center rounded-full bg-white/25 text-[10px]">${esc(initials(p.name))}</span>${esc(p.me ? `${p.name} (${L('du', 'you')})` : p.name)}</span>`;

    // Wer ist gerade wo / als Nächstes wo?
    const where = shown.map((p) => {
      const list = evOf(p);
      const going = list.filter((x) => x.st !== 'alt');
      const cur = going.find((x) => t >= x.w.from && t < x.w.to);
      const next = going.find((x) => x.w.from > t);
      // Kopf: Wann + Raum, darunter der Titel (einzeilig). Auf dem Handy steht die
      // Statistik neben dem Namen, ab sm rechts in derselben Zeile.
      const muted = 'text-slate-500 dark:text-slate-400';
      const line = cur
        ? `<span class="font-semibold text-red-600 dark:text-red-400">${L('jetzt', 'now')}</span> · <strong>${esc(cur.e.room)}</strong> ${cur.st === 'open' ? maybeText : ''} <span class="${muted}">${L('bis', 'until')} ${hm(cur.w.to)}</span>
           <span class="block truncate">${esc(cur.e.title)}</span>`
        : next ? `<span class="font-semibold tabular-nums">${hm(next.w.from)}</span> <span class="${muted}">${esc(relLabel(next.w.from - t))}</span> · <strong>${esc(next.e.room)}</strong> ${next.st === 'open' ? maybeText : ''}
           <span class="block truncate">${esc(next.e.title)}</span>`
          : `<span class="${muted}">${L('keine weiteren Talks geplant', 'no more talks planned')}</span>`;
      const stats = `${list.length} Talk${list.length === 1 ? '' : 's'}${!p.me && p.created_at ? ` · ${L('Stand', 'as of')} ${fStamp.format(p.created_at * 1000)}` : ''}`;
      // Antippen klappt die weiteren Talks dieser Person auf
      const open = gpOpen.has(p.pk);
      const shownNow = cur || next;
      const rest = going.filter((x) => x.w.to > t && x !== shownNow);
      const MAX = gpAll.has(p.pk) ? Infinity : 2;   // erst nach Tipp auf „+ N weitere“ alles
      const more = !rest.length
        ? `<p class="px-2 py-1.5 text-sm ${muted}">${L('Danach nichts mehr geplant.', 'Nothing else planned after that.')}</p>`
        : rest.slice(0, MAX).map((x) => {
          const wd = data.days.find((d) => d.index === x.e.day)?.weekday || '';
          return `<button type="button" data-open="${esc(x.e.guid)}" class="flex w-full min-w-0 items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-slate-100 dark:hover:bg-ink-850">
            <span class="w-1 self-stretch rounded-full" style="background:${x.e.color}"></span>
            <span class="w-[6.75rem] shrink-0 whitespace-nowrap text-xs tabular-nums ${muted}">${esc(wd)} <span class="font-semibold text-slate-700 dark:text-slate-200">${hm(x.w.from)}–${hm(x.w.to)}</span></span>
            <span class="min-w-0 flex-1"><span class="block truncate font-medium">${esc(x.e.title)}</span><span class="block truncate text-xs ${muted}">${esc(x.e.room)} ${x.st === 'open' ? maybeText : ''}</span></span>
          </button>`;
        }).join('') + (rest.length > 2
          ? `<button type="button" data-action="gp-more" data-pk="${esc(p.pk)}" class="px-2 pt-1 text-xs font-medium text-violet-600 underline underline-offset-2 dark:text-violet-300">${gpAll.has(p.pk) ? L('Weniger anzeigen', 'Show less') : L(`+ ${rest.length - 2} weitere`, `+ ${rest.length - 2} more`)}</button>`
          : '');
      return `<li class="py-1">
        <button type="button" data-action="gp-where" data-pk="${esc(p.pk)}" aria-expanded="${open}" title="${open ? L('Zuklappen', 'Collapse') : L('Weitere Talks zeigen', 'Show more talks')}"
          class="grid w-full grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1 rounded-lg py-1.5 text-left sm:grid-cols-[auto_minmax(0,1fr)_auto]">
          <span class="order-1">${chip(p)}</span>
          <span class="order-2 inline-flex items-center justify-end gap-1 text-right text-xs ${muted} sm:order-3">${stats}<span class="transition-transform ${open ? 'rotate-180' : ''}">${icon('chevron', 'size-4')}</span></span>
          <span class="order-3 col-span-2 min-w-0 text-sm leading-snug sm:order-2 sm:col-span-1">${line}</span>
        </button>
        ${open ? `<div class="mb-1 mt-1 space-y-0.5 border-l-2 pl-2" style="border-color:${memberColor(p.pk)}">
          <div class="px-2 text-[11px] font-semibold uppercase tracking-wider ${muted}">${L('Danach', 'After that')}</div>${more}</div>` : ''}
      </li>`;
    }).join('');

    // Alle Talks, die irgendwer gewählt hat, mit den Personen und ihren Zeiten
    const codes = new Set(shown.flatMap((p) => Object.keys(p.sel)));
    const all = [...codes].map((c) => data.byCode[c]).filter(Boolean)
      .filter((e) => !commonOnly || shown.every((p) => p.sel[e.code]))
      .sort((a, b) => a.start - b.start);
    const filterBar = `
      <div class="no-print mt-4 flex flex-wrap items-center gap-1.5">
        <span class="mr-1 text-xs font-medium text-slate-500 dark:text-slate-400">${icon('filter', 'size-3.5 inline')} ${L('Personen', 'People')}:</span>
        ${people.map((p) => {
          const on = !hidden.has(p.pk);
          const n = evOf(p).length;
          return `<button type="button" data-action="gp-person" data-pk="${esc(p.pk)}" aria-pressed="${on}" title="${on ? L('Ausblenden', 'Hide') : L('Einblenden', 'Show')}"
            class="inline-flex items-center gap-1 rounded-full border py-0.5 pr-2 pl-0.5 text-xs font-semibold transition-colors ${on ? 'border-transparent text-white' : 'border-dashed border-slate-300 bg-transparent text-slate-400 line-through dark:border-ink-700 dark:text-slate-500'}"
            style="${on ? `background:${memberColor(p.pk)}` : ''}">
            <span class="grid size-5 place-items-center rounded-full text-[10px] ${on ? 'bg-white/25' : 'bg-slate-200 dark:bg-ink-800'}">${esc(initials(p.name))}</span>${esc(p.me ? `${p.name} (${L('du', 'you')})` : p.name)}<span class="opacity-75">· ${n}</span></button>`;
        }).join('')}
        ${hidden.size ? `<button type="button" data-action="gp-all" class="rounded-full px-2 py-0.5 text-xs font-medium text-violet-600 underline underline-offset-2 dark:text-violet-300">${L('Alle zeigen', 'Show all')}</button>` : ''}
        ${people.length > 1 ? `<label class="ml-auto inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-200 px-2.5 py-1 text-xs font-medium dark:border-ink-700 ${shown.length < 2 ? 'opacity-50' : ''}">
          <input type="checkbox" data-action="gp-common" ${store.settings.gpCommon ? 'checked' : ''} ${shown.length < 2 ? 'disabled' : ''} class="size-3.5 accent-violet-500"> ${L('Nur gemeinsame Talks', 'Shared talks only')}</label>` : ''}
      </div>`;
    const days = data.days.map((d) => {
      const items = all.filter((e) => e.day === d.index);
      if (!items.length) return '';
      return `
        <section class="mt-6">
          <h2 class="mb-2 text-lg font-bold">${esc(d.label)} <span class="text-sm font-normal text-slate-500 dark:text-slate-400">· ${L('Tag', 'Day')} ${d.index}</span></h2>
          <div class="space-y-1.5">${items.map((e) => {
            const who = shown.filter((p) => p.sel[e.code]);
            const everyone = people.length > 1 && people.every((p) => p.sel[e.code] && !maybe(p, e));
            const past = e.end < t;
            return `
            <div role="button" tabindex="0" data-open="${esc(e.guid)}" class="flex cursor-pointer items-stretch gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-xs hover:shadow-md dark:border-ink-800 dark:bg-ink-900 ${past ? 'opacity-55' : ''}">
              <div class="w-12 shrink-0 text-sm tabular-nums leading-tight"><div class="font-bold">${hm(e.start)}</div><div class="text-xs text-slate-500">${durLabel(e.dur)}</div></div>
              <div class="w-1 shrink-0 rounded-full" style="background:${e.color}"></div>
              <div class="min-w-0 flex-1">
                <div class="inline-flex items-center gap-1 text-sm font-semibold text-slate-700 dark:text-slate-200">${icon('pin', 'size-3.5')}${roomLink(e.room)}</div>
                <h3 class="font-semibold leading-snug text-pretty">${esc(e.title)}</h3>
                <div class="mt-1.5 flex flex-wrap gap-1.5">${who.map((p) => {
                  const w = winOf(e, p.sel[e.code]);
                  return `<span class="inline-flex items-center gap-1">${chip(p, `title="${esc(p.name)}: ${hm(w.from)}–${hm(w.to)}"`)}${maybe(p, e) ? maybeText : ''}${w.partial ? `<span class="text-[11px] text-slate-500 tabular-nums">${hm(w.from)}–${hm(w.to)}</span>` : ''}</span>`;
                }).join('')}${everyone ? '<span class="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">' + L('alle', 'all') + '</span>' : ''}</div>
              </div>
              ${toggleButton(e)}
            </div>`;
          }).join('')}</div>
        </section>`;
    }).join('');

    $('#view').innerHTML = `
      <div class="mx-auto max-w-3xl px-3 py-4 pb-24 sm:px-5 lg:py-6 lg:pb-10">
        <div class="flex flex-wrap items-center gap-2">
          <h1 class="mr-auto text-2xl font-bold">${L('Gesamtplan', 'Group plan')}</h1>
          <button type="button" data-action="group-load" ${groupUi.busy ? 'disabled' : ''} class="${btnSoft} py-1.5">${icon('refresh', 'size-4')}${groupUi.busy === 'load' ? L('Lädt …', 'Loading …') : L('Aktualisieren', 'Refresh')}</button>
          <button type="button" data-action="group-invite" ${scopeG ? `data-gid="${esc(scopeG.id)}"` : ''} class="${btnSoft} py-1.5">${icon('share', 'size-4')}${L('Einladen', 'Invite')}</button>
        </div>
        ${gs.list.length > 1 ? `<div class="no-print mt-3 flex gap-1 overflow-x-auto rounded-lg bg-slate-200/70 p-1 dark:bg-ink-850" role="tablist">
          ${[{ id: 'all', label: L('Alle', 'All') }].concat(gs.list.map((g) => ({ id: g.id, label: gLabel(g), g }))).map((x) => {
            const on = gpScope === x.id;
            return `<button type="button" role="tab" aria-selected="${on}" data-action="gp-scope" data-gid="${esc(x.id)}"
              class="inline-flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${on ? 'bg-white text-slate-900 shadow-sm dark:bg-ink-700 dark:text-white' : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'}">${x.g ? groupDot(x.g) : ''}${esc(x.label)}</button>`;
          }).join('')}
        </div>` : ''}
        <div data-save-badge class="mt-1 text-xs">${saveBadge()}</div>
        ${filterBar}
        <div class="mt-2 rounded-xl border border-slate-200 bg-white px-3 dark:border-ink-800 dark:bg-ink-900">
          <ul class="divide-y divide-slate-100 dark:divide-ink-850">${where || `<li class="py-3 text-sm text-slate-500">${L('Niemand ausgewählt – tippe oben auf einen Namen.', 'Nobody selected – tap a name above.')}</li>`}</ul>
        </div>
        ${people.length < 2 ? `<p class="mt-4 text-sm text-slate-500 dark:text-slate-400">${scopeG || gpScope !== 'all' ? L('Noch niemand sonst in dieser Gruppe. Lade jemanden ein – sobald die Person ihren Plan teilt, erscheint sie hier.', 'Nobody else in this group yet. Invite someone – once they share their plan, they show up here.') : L('Noch niemand sonst in deinen Gruppen. Lade jemanden ein – sobald die Person ihren Plan teilt, erscheint sie hier.', 'Nobody else in your groups yet. Invite someone – once they share their plan, they show up here.')}</p>` : ''}
        ${days || `<p class="mt-6 text-center text-slate-500">${commonOnly ? L('Keine Talks, die alle Ausgewählten gemeinsam besuchen.', 'No talks that everyone selected attends together.') : shown.length ? L('Noch keine Talks geplant.', 'No talks planned yet.') : L('Niemand ausgewählt.', 'Nobody selected.')}</p>`}
      </div>`;
  }

  // Kalenderdatei (.ics) – für Handy-Kalender, Outlook usw.
  function doIcs() {
    const states = myStates();
    const list = goingEvents();   // ohne Alternativen
    if (!list.length) { toast(L('Wähle zuerst ein paar Talks aus', 'Select some talks first'), 'warn'); return; }
    const icsDate = (ms) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    const txt = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
    const fold = (line) => {
      const out = [];
      let cur = '';
      for (const ch of line) {
        if (new TextEncoder().encode(cur + ch).length > 73) { out.push(cur); cur = ' ' + ch; } else cur += ch;
      }
      out.push(cur);
      return out.join('\r\n');
    };
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', `PRODID:-//Mein Fahrplan//40C3//${LANG.toUpperCase()}`, 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', L(`X-WR-CALNAME:Mein ${data.acronym.toUpperCase()}-Fahrplan`, `X-WR-CALNAME:My ${data.acronym.toUpperCase()} schedule`)];
    const stamp = icsDate(Date.now());
    list.forEach((e) => {
      const w = win(e);
      const where = roomWhere(e.room);
      const open = states[e.guid].st === 'open';
      const desc = [
        open ? L('Noch offen: Du hast dir zur selben Zeit mehrere Talks gemerkt.', 'Still open: you saved several talks for this time.') : '',
        e.persons.length ? L('Mit: ', 'With: ') + e.persons.map((p) => p.name).join(', ') : '',
        w.partial ? L(`Talk läuft ${hm(e.start)}–${hm(e.end)}`, `Talk runs ${hm(e.start)}–${hm(e.end)}`) : '',
        store.sel[e.code]?.note ? L('Notiz: ', 'Note: ') + store.sel[e.code].note : '',
        e.abstract, e.url,
      ].filter(Boolean).join('\n\n');
      lines.push('BEGIN:VEVENT', `UID:${e.guid}@mein-fahrplan`, `DTSTAMP:${stamp}`,
        `STATUS:${open ? 'TENTATIVE' : 'CONFIRMED'}`, `DTSTART:${icsDate(w.from)}`, `DTEND:${icsDate(w.to)}`,
        `SUMMARY:${txt(e.title)}`, `LOCATION:${txt(e.room + (where ? ' (' + where + ')' : ''))}`,
        `DESCRIPTION:${txt(desc)}`, e.url ? `URL:${e.url}` : '', e.track ? `CATEGORIES:${txt(e.track)}` : '',
        'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-PT10M', `DESCRIPTION:${txt(e.title + ' in ' + e.room)}`, 'END:VALARM',
        'END:VEVENT');
    });
    lines.push('END:VCALENDAR');
    download(`mein-fahrplan-${data.acronym}.ics`, lines.filter(Boolean).map(fold).join('\r\n') + '\r\n', 'text/calendar');
    toast(L('Kalenderdatei erstellt (mit Erinnerung 10 min vorher)', 'Calendar file created (with a reminder 10 min before)'));
  }

  // ---------------------------------------------------------------- Dialoge & Toasts
  let lastDialogValue = null;
  function askChoice(title, html, buttons) {
    return new Promise((resolve) => {
      const root = $('#dialog-root');
      // Mit Eingabefeld oben andocken, sonst verdeckt die Handy-Tastatur den Dialog
      const hasInput = /data-dlg-input/.test(html);
      root.innerHTML = `
        <div class="dlg-wrap below-top fixed inset-0 z-[90] flex justify-center p-3 sm:items-center sm:p-4 ${hasInput ? 'items-start' : 'items-end'}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
          <div class="absolute inset-0 bg-slate-900/50" data-dlg="__cancel"></div>
          <div class="dlg-box relative flex w-full max-w-md flex-col overflow-hidden rounded-2xl bg-white shadow-2xl dark:bg-ink-900">
            <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-5 pb-1">
              <h2 class="text-lg font-semibold leading-snug">${esc(title)}</h2>
              <div class="mt-2 break-words text-sm text-slate-600 dark:text-slate-400">${html}</div>
            </div>
            <div class="flex shrink-0 flex-col gap-2 px-5 pt-4 pb-5 sm:flex-row sm:flex-wrap sm:justify-end">
              ${buttons.map((b, i) => `<button type="button" data-dlg="${i}" class="${b.primary ? btnPrimary : b.danger ? `${btn} bg-red-600 text-white hover:bg-red-700` : btnSoft} w-full justify-center py-2.5 sm:w-auto sm:py-2">${esc(b.label)}</button>`).join('')}
            </div>
          </div>
        </div>`;
      const onClick = (ev) => {
        const t = ev.target.closest('[data-dlg]');
        if (!t) return;
        lastDialogValue = root.querySelector('[data-dlg-input]')?.value ?? null;
        root.removeEventListener('click', onClick);
        root.innerHTML = '';
        resolve(t.dataset.dlg === '__cancel' ? null : buttons[+t.dataset.dlg].id);
      };
      root.addEventListener('click', onClick);
      const input = root.querySelector('[data-dlg-input]');
      if (input) {
        input.focus({ preventScroll: true }); input.select();
        input.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); root.querySelector('[data-dlg="0"]')?.click(); } });
      } else root.querySelector('[data-dlg="0"]')?.focus();
    });
  }
  function toast(msg, kind = 'ok') {
    const root = $('#toast-root');
    const el = document.createElement('div');
    const color = kind === 'error' ? 'bg-red-600' : kind === 'warn' ? 'bg-amber-600' : 'bg-slate-900 dark:bg-slate-100 dark:text-slate-900';
    el.className = `pointer-events-auto max-w-md rounded-xl px-4 py-2.5 text-sm font-medium text-white shadow-lg transition-all duration-300 ${color}`;
    el.style.opacity = '0'; el.style.transform = 'translateY(8px)';
    el.textContent = msg;
    root.appendChild(el);
    requestAnimationFrame(() => { el.style.opacity = '1'; el.style.transform = 'none'; });
    setTimeout(() => { el.style.opacity = '0'; setTimeout(() => el.remove(), 300); }, 2800);
    while (root.children.length > 3) root.firstChild.remove();
  }

  // ---------------------------------------------------------------- Rendern
  // ---------------------------------------------------------------- Anleitung

  // Englische Anleitung (gleiche Abschnitte wie die deutsche)
  const HELP_EN = [
    ['start', 'star', 'Picking talks', `
      <p>In the <b>calendar</b> (all halls side by side) or the <b>list</b>, tap <b>＋</b> on a talk. An orange tick shows it is selected. Tap again to remove it.</p>
      <ul>
        <li>Switch the <b>day</b> at the top. Under <b>“Rooms”</b> you can hide halls. With a mouse, <b>click and drag</b> between talks to move the calendar in any direction. On the far right, <b>“No fixed room”</b> lists events whose location is still open or only described.</li>
        <li><b>“Highlight mine only”</b> greys out everything else.</li>
        <li>In the list you can <b>search</b> by title, person or topic.</li>
        <li>You can save <b>several talks for the same time</b>. They stay marked as <b>“Option”</b> with a dashed outline until you pick one.</li>
      </ul>`],
    ['zeiten', 'clock', 'Arrive, leave, notes', `
      <p>Tap a talk to open its details. There you can set <b>when you arrive and leave</b> if you only see part of it, and write a <b>note</b>.</p>
      <p>These times also count for overlaps: if you leave early, the next talk may fit after all.</p>`],
    ['live', 'clock', 'On the go: Live Schedule', `
      <p>The <b>Live Schedule</b> (bottom left on the phone) shows only what is on now and what is up next, with all the options you saved for that time. <b>“Pick this one”</b> settles it, <b>“Skip”</b> drops the slot. Skipped talks stay saved, and <b>“Go after all”</b> brings them back.</p>
      <p>If the app knows which room you are in, it also tells you <b>when to leave</b>. In a group, tap a name at the top to see the same view for that person.</p>`],
    ['mein', 'star', 'My schedule', `
      <p><b>My schedule</b> shows only your talks, sorted by day, with room and times. At the top you see what is <b>on now</b> and what is <b>up next</b>.</p>
      <p>Talks at the same time are grouped into one block. <b>“Pick this one”</b> settles it, now or later. The others are kept as <b>alternatives</b>, so you can switch at any time, for example when the room is full. Breaks, walks and statistics follow your pick.</p>
      <p>Between two talks you see the estimated walk. <b>“tight!”</b> means the break is barely enough for it, or too short.</p>`],
    ['karte', 'map', 'Map', `
      <p>The <b>Map</b> (in the menu) shows halls, rooms and entrances. Tap a room to see where it is and what is on there. <b>“Route from here”</b> estimates the walk to a second room. Rooms in your schedule and in the talk details link to the map.</p>
      <p>Zoom with <b>+ / −</b> or two fingers. A dashed outline means the position is only approximate. The map also works offline.</p>`],
    ['statistik', 'chart', 'Statistics', `
      <p><b>Statistics</b> (in the menu) adds up your minutes per category, day, room and language. In a group, <b>Talk buddies</b> shows who shares the most talks with you. During the congress, <b>“So far”</b> only counts what has already happened.</p>`],
    ['link', 'share', 'Stored in the link', `
      <p>Your selection with times and notes lives <b>compressed in the page address</b>. There is no account and no server.</p>
      <ul>
        <li><b>Bookmark it</b> to always get your plan back.</li>
        <li><b>Share link</b> (in the menu): whoever opens it sees exactly your schedule.</li>
        <li>If you open someone else’s link, the page asks: <b>replace</b>, <b>merge</b> or <b>keep mine</b>.</li>
        <li>If you open the page without a link, your last used plan comes back.</li>
      </ul>`],
    ['gruppe', 'users', 'Planning together (group)', `
      <ol>
        <li><b>Create group</b> (in the menu under “Group” or in “My schedule”) and enter your name.</li>
        <li>Send the <b>invite link</b> to your people. Whoever opens it also picks a name. Or: copy the link and paste it under <b>Join group</b> – handy in the web app.</li>
        <li>Done: everyone picks their talks as usual.</li>
      </ol>
      <ul>
        <li>Your plan is <b>shared automatically</b> a few seconds after each change. A quiet “shared 11:42” shows at the top.</li>
        <li>The others’ plans arrive <b>every minute on their own</b> while the page is open. When someone changes something, a short notice appears.</li>
        <li>Each person can change <b>only their own plan</b>, so there are no conflicts.</li>
        <li>The <b>group plan</b> shows who is where right now and who attends which talks. Tap people to <b>show or hide</b> them, and “Shared talks only” shows where you are together. <b>“maybe”</b> means the person has saved the talk but not settled on it.</li>
        <li>In the calendar and the list, the others’ <b>initials</b> appear right on the talk.</li>
        <li>Plans travel <b>encrypted</b> via public Nostr relays. Anyone with the invite link can read all plans of the group, so only share it with people you trust.</li>
        <li><b>Several groups</b>, e.g. friends and your hackspace: just create or join more groups. Each group has its own row in the menu with a status dot; tap it for invite, change name, rename and leave.</li>
        <li>Each group gets <b>only your own plan</b>. What you see in one group never ends up in another. You have a separate key per group, so the groups cannot tell that you are elsewhere too.</li>
        <li>In the group plan, pick the group or <b>All</b> at the top.</li>
      </ul>`],
    ['handy', 'phone', 'Continue on your phone', `
      <p>Planning on the laptop and want the same plan on your phone? In the menu under “Group”, tap <b>“To phone”</b> (or “For me – to my phone” under “Share link”) and scan the <b>QR code</b> with your phone.</p>
      <ul>
        <li>On the phone you are then <b>the same person</b> with the same name in all your groups, not a second one.</li>
        <li>The plan from the sending device is the <b>master version</b>. When opened, the phone asks and, after you confirm, <b>replaces</b> the plan it had before. So there is only one state to start with.</li>
        <li>Changes <b>sync automatically</b> between your devices. If you change things on both, the changes are merged per talk.</li>
        <li>Send this link <b>only to yourself</b>: anyone who has it can change your plan. For others there is “Invite”.</li>
      </ul>
      <p>Without a group the normal link is enough: it contains your plan but does not sync.</p>`],
    ['daten', 'download', 'Export, import, calendar', `
      <ul>
        <li><b>Export as JSON</b> saves your plan as a file, <b>Import from JSON</b> loads it again, replacing or merging.</li>
        <li><b>To calendar (.ics)</b> puts your talks into your phone or computer calendar, with your arrive/leave times. Alternatives are left out; open options are marked as tentative.</li>
        <li><b>Reset device</b> (menu or gear icon) deletes everything <b>on this device</b>: selection, group, name, settings. Type “reset” to confirm. Your other devices and the group stay unchanged.</li>
      </ul>`],
    ['offline', 'monitor', 'Offline and as an app', `
      <p>After the first visit the page also works <b>without internet</b>, with the last loaded schedule. When the network is back, it updates itself.</p>
      <p>On a phone you can add it like an app via “Share → Add to Home Screen”.</p>
      <ul>
        <li><b>Without a group:</b> first open your plan in Safari and <i>then</i> add the page – your plan lives in the link and comes along.</li>
        <li><b>With a group:</b> on the iPhone the app has its <b>own storage</b>, separate from Safari, and does not know your group at first. In Safari tap “Share link → For me – to my phone”, copy the link and paste it in the app under <b>“Paste link”</b>. After that you are the same person in the app.</li>
        <li>The iPhone always opens links and QR codes in Safari, never directly in the app. That is why you go via “Paste link”.</li>
        <li><b>Updates:</b> when there is a new version, the page shows “New version available” at the top. Tap <b>Reload</b> – your talks and your group are kept.</li>
      </ul>`],
    ['aussehen', 'moon', 'Appearance and language', `
      <p>At the bottom of the menu: <b>System</b> (default, follows your device), <b>Light</b>, <b>Dark</b> or <b>Auto</b> (dark from 7 pm to 7 am).</p>
      <p>Below it you switch the <b>language</b>: Auto (like your browser), Deutsch or English.</p>`],
  ];
  function renderHelp() {
    const sections = EN ? HELP_EN : [
      ['start', 'star', 'Talks auswählen', `
        <p>Im <b>Kalender</b> (alle Säle nebeneinander) oder in der <b>Liste</b> tippst du bei einem Talk auf <b>＋</b>. Ein orangefarbener Haken zeigt: gewählt. Nochmal tippen entfernt ihn.</p>
        <ul>
          <li>Oben wechselst du den <b>Tag</b>. Unter <b>„Räume“</b> blendest du Säle aus. Mit der Maus verschiebst du den Kalender bei <b>gedrückter Taste</b> zwischen den Talks in alle Richtungen. Ganz rechts unter <b>„Ohne festen Raum“</b> stehen Events, deren Ort noch offen oder nur beschrieben ist.</li>
          <li><b>„Nur meine hervorheben“</b> graut alles andere aus.</li>
          <li>In der Liste kannst du nach Titel, Person oder Thema <b>suchen</b>.</li>
          <li>Du kannst dir <b>mehrere Talks zur selben Zeit</b> merken. Sie sind gestrichelt umrandet und als <b>„Option“</b> markiert, bis du dich festlegst.</li>
        </ul>`],
      ['zeiten', 'clock', 'Kommen, gehen, Notizen', `
        <p>Tippe auf einen Talk, um die Details zu öffnen. Dort kannst du eintragen, <b>wann du kommst und gehst</b>, falls du nur einen Teil siehst, und eine <b>Notiz</b> schreiben.</p>
        <p>Die Zeiten zählen auch bei Überschneidungen: Gehst du früher, passt der nächste Talk vielleicht doch.</p>`],
      ['live', 'clock', 'Unterwegs: Live-Fahrplan', `
        <p>Der <b>Live-Fahrplan</b> (auf dem Handy unten links) zeigt nur, was jetzt läuft und was als Nächstes kommt, mit allen Optionen, die du dir für die Zeit gemerkt hast. Mit <b>„Diesen nehmen“</b> legst du dich fest, mit <b>„Überspringen“</b> lässt du die Zeit aus. Übersprungene Talks bleiben gemerkt, <b>„Doch hingehen“</b> holt sie zurück.</p>
        <p>Weiß die App, in welchem Raum du bist, steht dort auch, <b>wann du losgehen musst</b>. In einer Gruppe tippst du oben auf einen Namen und siehst dieselbe Ansicht für diese Person.</p>`],
      ['mein', 'star', 'Mein Fahrplan', `
        <p>Unter <b>Mein Fahrplan</b> stehen nur deine Talks, nach Tagen sortiert, mit Raum und Zeiten. Oben siehst du, was <b>gerade läuft</b> und was <b>als Nächstes</b> kommt.</p>
        <p>Talks zur selben Zeit stehen zusammen in einem Block. Mit <b>„Diesen nehmen“</b> legst du dich fest, jetzt oder später. Die anderen bleiben als <b>Alternativen</b> erhalten. So kannst du jederzeit wechseln, zum Beispiel wenn der Saal voll ist. Pausen, Wege und Statistik richten sich nach deiner Wahl.</p>
        <p>Zwischen zwei Talks steht der geschätzte Weg. <b>„knapp!“</b> heißt: Die Pause reicht dafür gerade so oder nicht.</p>`],
      ['karte', 'map', 'Karte', `
        <p>Die <b>Karte</b> (im Menü) zeigt Hallen, Räume und Eingänge. Tippe auf einen Raum, um zu sehen, wo er liegt und was dort läuft. <b>„Weg von hier“</b> schätzt den Weg zu einem zweiten Raum. Räume in deinem Fahrplan und in den Talk-Details führen direkt zur Karte.</p>
        <p>Zoomen mit <b>+ / −</b> oder zwei Fingern. Ein gestrichelter Rand heißt: Lage nur ungefähr bekannt. Die Karte geht auch offline.</p>`],
      ['statistik', 'chart', 'Statistik', `
        <p>Die <b>Statistik</b> (im Menü) zählt deine Minuten pro Kategorie, Tag, Raum und Sprache zusammen. In einer Gruppe zeigt <b>Talk-Buddies</b>, wer die meisten Talks mit dir teilt. Während des Congress zählt <b>„Bis jetzt“</b> nur, was schon vorbei ist.</p>`],
      ['link', 'share', 'Gespeichert im Link', `
        <p>Deine Auswahl mit Zeiten und Notizen steckt <b>komprimiert in der Adresse</b> der Seite. Es gibt kein Konto und keinen Server.</p>
        <ul>
          <li><b>Lesezeichen setzen</b>: so hast du deinen Plan immer wieder.</li>
          <li><b>Link teilen</b> (links im Menü): Wer ihn öffnet, sieht genau deinen Fahrplan.</li>
          <li>Öffnest du einen fremden Link, fragt die Seite: <b>ersetzen</b>, <b>zusammenführen</b> oder <b>behalten</b>.</li>
          <li>Öffnest du die Seite ohne Link, kommt dein zuletzt benutzter Plan zurück.</li>
        </ul>`],
      ['gruppe', 'users', 'Gemeinsam planen (Gruppe)', `
        <ol>
          <li><b>Gruppe erstellen</b> (links unter „Gruppe“ oder in „Mein Fahrplan“), der Gruppe einen Namen geben und deinen Namen eingeben.</li>
          <li>Den <b>Einladungslink</b> an deine Leute schicken. Wer ihn öffnet, gibt sich ebenfalls einen Namen. Alternativ: Link kopieren und unter <b>Gruppe beitreten</b> einfügen – praktisch in der Web-App.</li>
          <li>Fertig: Jede Person wählt ihre Talks wie gewohnt.</li>
        </ol>
        <ul>
          <li>Dein Plan wird <b>automatisch geteilt</b>, ein paar Sekunden nach jeder Änderung. Oben steht dann leise „geteilt 11:42“.</li>
          <li>Die Pläne der anderen kommen <b>jede Minute von selbst</b>, solange die Seite offen ist. Ändert jemand etwas, erscheint ein kurzer Hinweis.</li>
          <li>Jede Person kann <b>nur ihren eigenen Plan</b> ändern. Konflikte gibt es deshalb nicht.</li>
          <li>Im <b>Gesamtplan</b> siehst du, wer gerade wo ist und wer welche Talks besucht. Personen lassen sich per Tippen <b>ein- und ausblenden</b>, und „Nur gemeinsame Talks“ zeigt, wo ihr zusammen seid. <b>„vielleicht“</b> heißt: gemerkt, aber nicht festgelegt.</li>
          <li>Im Kalender und in der Liste stehen die <b>Kürzel</b> der anderen direkt am Talk.</li>
          <li>Die Pläne laufen <b>verschlüsselt</b> über öffentliche Nostr-Relays. Wer den Einladungslink hat, kann alle Pläne der Gruppe lesen, also nur an Vertraute weitergeben.</li>
          <li><b>Mehrere Gruppen</b>, z. B. Freunde und Hackspace: Einfach weitere Gruppen erstellen oder beitreten. Jede Gruppe hat links eine eigene Zeile mit Status-Punkt; antippen zeigt Einladen, Namen ändern, Umbenennen und Verlassen.</li>
          <li>In jede Gruppe geht <b>nur dein eigener Plan</b>. Was du in einer Gruppe siehst, landet nie in einer anderen. Du hast pro Gruppe einen eigenen Schlüssel, die Gruppen können also nicht erkennen, dass du auch woanders bist.</li>
          <li>Im Gesamtplan wählst du oben die Gruppe oder <b>Alle</b>.</li>
        </ul>`],
      ['handy', 'phone', 'Auf dem Handy weiterplanen', `
        <p>Du planst am Laptop und willst denselben Plan auf dem Smartphone? Tippe links unter „Gruppe“ auf <b>„Aufs Handy“</b> (oder bei „Link teilen“ auf „Für mich – aufs Handy“) und scanne den <b>QR-Code</b> mit dem Handy.</p>
        <ul>
          <li>Auf dem Handy bist du dann <b>dieselbe Person</b> mit demselben Namen in allen deinen Gruppen, nicht eine zweite.</li>
          <li>Der Plan vom sendenden Gerät ist die <b>Master-Version</b>. Beim Öffnen fragt das Handy nach und <b>ersetzt</b> nach deiner Bestätigung den Plan, der dort bisher war. So gibt es zu Beginn nur einen Stand.</li>
          <li>Änderungen werden zwischen deinen Geräten <b>automatisch abgeglichen</b>. Änderst du auf beiden Geräten etwas, werden die Änderungen pro Talk zusammengeführt.</li>
          <li>Diesen Link <b>nur an dich selbst</b> schicken: Wer ihn hat, kann deinen Plan ändern. Für andere gibt es „Einladen“.</li>
        </ul>
        <p>Ohne Gruppe reicht der normale Link: Er enthält deinen Plan, wird aber nicht abgeglichen.</p>`],
      ['daten', 'download', 'Export, Import, Kalender', `
        <ul>
          <li><b>Export als JSON</b> speichert deinen Plan als Datei, <b>Import aus JSON</b> lädt ihn wieder, als Ersatz oder zusammengeführt.</li>
          <li><b>In Kalender (.ics)</b> legt deine Talks in deinen Handy- oder Computer-Kalender, mit deinen Komme/Gehe-Zeiten. Alternativen fehlen darin, offene Optionen sind als vorläufig markiert.</li>
          <li><b>Gerät zurücksetzen</b> (Menü bzw. Zahnrad) löscht alles <b>auf diesem Gerät</b>: Auswahl, Gruppe, Name, Einstellungen. Zum Bestätigen „reset“ eingeben. Deine anderen Geräte und die Gruppe bleiben unverändert.</li>
        </ul>`],
      ['offline', 'monitor', 'Offline und als App', `
        <p>Nach dem ersten Öffnen funktioniert die Seite <b>auch ohne Internet</b>, mit dem zuletzt geladenen Fahrplan. Ist wieder Netz da, aktualisiert sie sich von selbst.</p>
        <p>Am Handy kannst du sie über „Teilen → Zum Home-Bildschirm“ wie eine App ablegen.</p>
        <ul>
          <li><b>Ohne Gruppe:</b> Öffne zuerst deinen Plan in Safari und füge die Seite <i>dann</i> hinzu – dein Plan steckt im Link und kommt mit.</li>
          <li><b>Mit Gruppe:</b> Die App hat auf dem iPhone einen <b>eigenen Speicher</b>, getrennt von Safari, und kennt deine Gruppe zuerst nicht. In Safari „Link teilen → Für mich – aufs Handy“ antippen, den Link kopieren und in der App unter <b>„Link einfügen“</b> einsetzen. Danach bist du in der App dieselbe Person.</li>
          <li>Links und QR-Codes öffnet das iPhone immer in Safari, nie direkt in der App. Deshalb der Weg über „Link einfügen“.</li>
          <li><b>Updates:</b> Gibt es eine neue Version, zeigt die Seite oben „Neue Version verfügbar“. Ein Tipp auf <b>Neu laden</b> genügt – deine Talks und deine Gruppe bleiben erhalten.</li>
        </ul>`],
      ['aussehen', 'moon', 'Darstellung und Sprache', `
        <p>Unten im Menü: <b>System</b> (Standard, folgt deinem Gerät), <b>Hell</b>, <b>Dunkel</b> oder <b>Auto</b> (abends von 19 bis 7 Uhr dunkel).</p>
        <p>Darunter wechselst du die <b>Sprache</b>: Auto (wie dein Browser), Deutsch oder English.</p>`],
    ];
    $('#view').innerHTML = `
      <div class="mx-auto max-w-3xl px-3 py-4 pb-24 sm:px-5 lg:py-6 lg:pb-10">
        <h1 class="text-2xl font-bold">${L('Anleitung', 'Guide')}</h1>
        <p class="mt-1 text-sm text-slate-500 dark:text-slate-400">${L('So planst du deinen Congress – allein oder mit Freund*innen.', 'How to plan your Congress – alone or with friends.')}</p>
        <nav class="mt-4 flex flex-wrap gap-1.5">${sections.map(([id, , title]) => `<a href="#" data-help-jump="${id}" class="rounded-full border border-slate-200 px-2.5 py-1 text-xs font-medium hover:bg-slate-100 dark:border-ink-700 dark:hover:bg-ink-800">${esc(title)}</a>`).join('')}</nav>
        <div class="mt-4 space-y-3">${sections.map(([id, ic, title, body]) => `
          <section id="hilfe-${id}" class="scroll-mt-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-ink-800 dark:bg-ink-900">
            <h2 class="flex items-center gap-2 font-semibold"><span class="grid size-7 place-items-center rounded-full bg-orange-100 text-orange-600 dark:bg-orange-500/15 dark:text-orange-300">${icon(ic, 'size-4')}</span>${esc(title)}</h2>
            <div class="help-body mt-2 space-y-2 text-sm leading-relaxed text-slate-700 dark:text-slate-300">${body}</div>
          </section>`).join('')}
        </div>
        <p class="mt-6 text-center text-xs text-slate-400 dark:text-slate-500">${L('Inoffizielle Planungshilfe · Daten vom offiziellen Fahrplan', 'Unofficial planning aid · data from the official schedule')}</p>
      </div>`;
    $('#view').querySelectorAll('[data-help-jump]').forEach((a) => a.addEventListener('click', (ev) => {
      ev.preventDefault();
      document.getElementById('hilfe-' + a.dataset.helpJump)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }));
  }

  function render(opts) {
    renderSidebar();
    renderTopbar();
    renderBottomNav();
    if (!data) {
      $('#view').innerHTML = '<div class="grid h-64 place-items-center text-slate-500">' + L('Fahrplan wird geladen …', 'Loading schedule …') + '</div>';
      return;
    }
    const main = $('#main');
    const keep = main.scrollTop;
    if (route.view !== 'mein') groupCardOpen = false;   // Gruppen-Zeile ist beim Öffnen von „Mein Fahrplan“ immer zu
    if (route.view === 'kalender') renderCalendar(opts);
    else if (route.view === 'live') renderLive();
    else if (route.view === 'liste') renderList();
    else if (route.view === 'mein') renderMine();
    else if (route.view === 'gruppe') renderGroupView();
    else if (route.view === 'karte') renderMap();
    else if (route.view === 'statistik') renderStats();
    else if (route.view === 'anleitung') renderHelp();
    else renderSpeakers();
    if (opts && opts.scroll) { if (route.view !== 'kalender') main.scrollTop = 0; }
    else main.scrollTop = keep;
    renderModal();
    document.title = (route.e && data.byGuid[route.e] ? data.byGuid[route.e].title + ' · ' : '') + L('Mein Fahrplan · ', 'My schedule · ') + (data.acronym || '').toUpperCase();
  }

  // ---------------------------------------------------------------- Ereignisse
  const actions = {
    'open-menu': () => {   // Menü-Symbol schaltet um: die Kopfleiste liegt auf dem Handy über dem offenen Menü
      if (!$('#drawer-overlay').classList.contains('hidden')) { actions['close-menu'](); return; }
      $('#sidebar').classList.remove('-translate-x-full'); $('#drawer-overlay').classList.remove('hidden');
    },
    'close-menu': () => { $('#sidebar').classList.add('-translate-x-full'); $('#drawer-overlay').classList.add('hidden'); },
    'close-detail': closeDetail,
    lang: (t) => {
      const l = t.dataset.lang;
      if ((store.settings.lang || 'auto') === l) return;
      store.settings.lang = l; save();
      location.reload();
    },
    theme: (t) => { store.settings.theme = t.dataset.theme; store.settings.themeChosen = true; save(); applyTheme(); render(); },
    'cycle-theme': () => {
      const i = THEMES.findIndex((x) => x.id === store.settings.theme);
      const next = THEMES[(i + 1) % THEMES.length];
      store.settings.theme = next.id; store.settings.themeChosen = true; save(); applyTheme(); render();
      toast(`${L('Darstellung', 'Appearance')}: ${next.label}`);
    },
    // Auswahl auf der Karte ersetzt den Eintrag: „Zurück“ führt zur vorigen Ansicht
    'map-place': (t) => {
      const inList = !t.closest('svg');
      location.replace(hashFor(Object.assign({}, route, { o: t.dataset.place, e: null })));
      if (inList) $('#main').scrollTop = 0;
    },
    'map-from': () => location.replace(hashFor(Object.assign({}, route, { von: route.o, o: null, e: null }))),
    'map-clear': () => location.replace(hashFor(Object.assign({}, route, { von: null, o: null, e: null }))),
    'stat-range': (t) => { statPast = !!t.dataset.past; render(); },
    'map-in': () => zoomMap(1.6),
    'map-out': () => zoomMap(1 / 1.6),
    'list-day': (t) => { listState.day = t.dataset.day; renderList(); },
    'list-mine': () => { listState.mine = !listState.mine; renderList(); },
    'list-filters': () => { listState.open = !listState.open; renderList(); },
    'list-reset': () => { Object.assign(listState, { q: '', day: '', track: '', room: '', lang: '', mine: false }); renderList(); },
    'cal-rooms': () => { calRoomsOpen = !calRoomsOpen; render(); },
    'cal-rooms-all': () => { store.settings.hiddenRooms = []; save(); render(); },
    room: (t) => {
      const name = t.dataset.room;
      const h = new Set(store.settings.hiddenRooms || []);
      h.has(name) ? h.delete(name) : h.add(name);
      store.settings.hiddenRooms = [...h]; save(); render();
    },
    export: () => { actions['close-menu'](); doExport(); },
    import: () => { actions['close-menu'](); doImport(); },
    ics: () => { actions['close-menu'](); doIcs(); },
    share: () => { actions['close-menu'](); doShare(); },
    refresh: () => refresh(true),
    'group-create': () => { actions['close-menu'](); runGroup('create', groupCreate); },
    'group-save': () => { actions['close-menu'](); clearTimeout(autoTimer); groupUi.error = ''; gs.list.forEach((g) => { g.saveError = ''; }); autoSave(); },
    'group-load': () => { actions['close-menu'](); runGroup('load', () => loadAll(false)); },
    'group-invite': async (t) => { actions['close-menu'](); showInvite(gById(t.dataset.gid) || (t.dataset.gid ? null : await pickGroup(L('Einladen', 'Invite')))); },
    'group-leave': (t) => { actions['close-menu'](); leaveGroup(gById(t.dataset.gid)); },
    'group-rename': (t) => { actions['close-menu'](); renameMe(gById(t.dataset.gid)); },
    'group-label': (t) => { actions['close-menu'](); renameGroup(gById(t.dataset.gid)); },
    'gp-scope': (t) => { gpScope = t.dataset.gid || 'all'; render(); },
    'group-device': () => { actions['close-menu'](); showDevice(); },
    'paste-link': () => { actions['close-menu'](); pasteLink(); },
    'group-join': () => { actions['close-menu'](); pasteLink(true); },
    'reset-device': () => { actions['close-menu'](); resetDevice(); },
    'gp-person': (t) => {
      const h = new Set(store.settings.gpHidden || []);
      h.has(t.dataset.pk) ? h.delete(t.dataset.pk) : h.add(t.dataset.pk);
      store.settings.gpHidden = [...h]; save(); render();
    },
    'gp-where': (t) => { const pk = t.dataset.pk; if (gpOpen.has(pk)) { gpOpen.delete(pk); gpAll.delete(pk); } else gpOpen.add(pk); render(); },
    'gp-more': (t) => { const pk = t.dataset.pk; gpAll.has(pk) ? gpAll.delete(pk) : gpAll.add(pk); render(); },
    'gp-all': () => { store.settings.gpHidden = []; save(); render(); },
    clear: async () => {
      const n = Object.keys(store.sel).length;
      const ok = await askChoice(L('Alles entfernen?', 'Remove everything?'), L(`Damit werden alle ${n} gewählten Talks samt Notizen aus diesem Browser gelöscht. Tipp: Vorher exportieren.`, `This deletes all ${n} selected talks with their notes from this browser. Tip: export first.`),
        [{ id: 'export', label: L('Erst exportieren', 'Export first') }, { id: 'yes', label: L('Alles entfernen', 'Remove all'), danger: true }, { id: null, label: L('Abbrechen', 'Cancel') }]);
      if (ok === 'export') { doExport(); return; }
      if (ok !== 'yes') return;
      store.sel = {}; save(); render(); toast(L('Fahrplan geleert', 'Schedule cleared'));
    },
    pick: (t) => setPick(data.byGuid[t.dataset.guid], true),
    unpick: (t) => setPick(data.byGuid[t.dataset.guid], false),
    skip: (t) => setSkip(t.dataset.guids.split(',').map((g) => data.byGuid[g]), true),
    unskip: (t) => setSkip([data.byGuid[t.dataset.guid]], false),
    'live-person': (t) => { livePk = t.dataset.pk; render({ scroll: true }); },
    alts: (t) => { const g = t.dataset.guid; altOpen.has(g) ? altOpen.delete(g) : altOpen.add(g); render(); },
    'drop-missing': () => { missing().forEach((g) => delete store.sel[g]); save(); render(); },
    'reset-window': () => { const e = data.byGuid[route.e]; if (e) { store.sel[e.code].a = 0; store.sel[e.code].l = e.dur; save(); render(); } },
  };

  document.addEventListener('click', (ev) => {
    // Aufklappmenü schließen: nach Auswahl oder bei Tipp daneben
    document.querySelectorAll('details[data-menu][open]').forEach((d) => {
      if (!d.contains(ev.target) || ev.target.closest('[data-action]')) d.removeAttribute('open');
    });
    const t = ev.target.closest('[data-toggle],[data-open],[data-action]');
    if (!t || t.closest('#dialog-root')) return;
    if (t.dataset.toggle) { ev.preventDefault(); ev.stopPropagation(); toggleSel(data.byGuid[t.dataset.toggle]); return; }
    if (t.dataset.open) {
      ev.preventDefault();
      if (route.e) location.replace(hashFor(Object.assign({}, route, { e: t.dataset.open })));
      else openDetail(t.dataset.open);
      $('#modal-root .overflow-y-auto')?.scrollTo(0, 0);
      return;
    }
    const a = t.dataset.action;
    if (a === 'only-mine' || a === 'gp-common') return; // Checkbox → change-Ereignis
    if (actions[a]) actions[a](t, ev);
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') {
      if ($('#dialog-root').innerHTML) { $('#dialog-root [data-dlg="__cancel"]')?.click(); return; }
      if (route.e) { closeDetail(); return; }
      actions['close-menu']();
    }
    if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches('[role="button"][data-open]')) {
      ev.preventDefault(); ev.target.click();
    }
    // SVG-Elemente haben kein click()
    if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches('svg [data-place]')) {
      ev.preventDefault(); ev.target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    }
  });
  document.addEventListener('change', (ev) => {
    const t = ev.target;
    if (t.matches('[data-action="only-mine"]')) { store.settings.onlyMine = t.checked; save(); render(); return; }
    if (t.matches('[data-action="gp-common"]')) { store.settings.gpCommon = t.checked; save(); render(); return; }
    if (t.matches('select[data-filter], input[type="checkbox"][data-filter]')) {
      listState[t.dataset.filter] = t.type === 'checkbox' ? t.checked : t.value;
      renderList();
      return;
    }
    if (t.matches('#modal-root [data-field]')) {
      const e = data.byGuid[route.e];
      const s = e && store.sel[e.code];
      if (!s) return;
      if (t.dataset.field === 'note') { s.note = t.value; save(); render(); return; }
      const ms = timeToMs(e, t.value);
      if (ms === null) return;
      const w = win(e);
      if (t.dataset.field === 'arrive') {
        s.a = clamp(Math.round((ms - e.start) / MIN), 0, e.dur);
        if (s.a > w.l) s.l = s.a;
      } else {
        s.l = clamp(Math.round((ms - e.start) / MIN), 0, e.dur);
        if (s.l < w.a) s.a = s.l;
      }
      if (ms < e.start || ms > e.end) toast(L(`Nur innerhalb ${hm(e.start)}–${hm(e.end)} möglich`, `Only possible within ${hm(e.start)}–${hm(e.end)}`), 'warn');
      save(); render();
    }
  });
  document.addEventListener('input', (ev) => {
    const t = ev.target;
    if (t.matches('input[data-filter="q"]')) { listState.q = t.value; renderListResults(); }
    if (t.matches('input[data-speaker-q]')) { speakerQuery = t.value; renderSpeakerResults(); }
    if (t.matches('#modal-root textarea[data-field="note"]')) {
      const e = data.byGuid[route.e]; const s = e && store.sel[e.code]; if (s) { s.note = t.value; save(); }
    }
  });

  // Jede Minute: Theme (abends dunkel), Jetzt-Linie, Jetzt/Als-Nächstes
  setInterval(() => {
    applyTheme();
    const busy = document.activeElement && document.activeElement.matches('input, textarea, select');
    if (!busy && !$('#dialog-root').innerHTML && (route.view === 'live' || route.view === 'kalender' || route.view === 'mein' || route.view === 'gruppe' || (route.view === 'karte' && !mapBusy))) render();
  }, 60 * 1000);
  // Alle 10 Minuten nach Fahrplan-Änderungen schauen
  setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    refresh(false);
  }, 10 * 60 * 1000);
  // Gruppe: jede Minute im Hintergrund abgleichen, solange die Seite sichtbar ist
  setInterval(() => syncSoon(SYNC_MS - 5000), SYNC_MS);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') { applyTheme(); render(); syncSoon(15 * 1000); }
  });

  // ---------------------------------------------------------------- Neue Version?
  // Die App läuft oft lange im Hintergrund (iPhone-Web-App). Beim Zurückholen und
  // regelmäßig beim Server nachsehen, ob es eine neuere Fassung gibt.
  let lastUpdateCheck = 0;
  let updateOffered = null;
  async function checkForUpdate(force) {
    if (!navigator.onLine || !/^https?:$/.test(location.protocol)) return;
    if (!force && Date.now() - lastUpdateCheck < 2 * 60 * 1000) return;
    lastUpdateCheck = Date.now();
    try {
      const res = await fetch('./?vcheck=' + Date.now(), { cache: 'no-store' });
      if (!res.ok) return;
      const m = (await res.text()).match(/window\.APP_VERSION\s*=\s*['"]([^'"]+)['"]/);
      const latest = m && m[1];
      const cur = window.APP_VERSION || '0';
      if (!latest || latest === cur || latest === updateOffered) return;
      if (/^\d+$/.test(latest) && /^\d+$/.test(cur) && +latest < +cur) return;
      updateOffered = latest;
      showUpdateBanner();
    } catch (e) { /* offline oder Server nicht erreichbar: nächstes Mal */ }
  }
  function showUpdateBanner() {
    document.getElementById('update-banner')?.remove();
    const el = document.createElement('div');
    el.id = 'update-banner';
    el.className = 'update-banner fixed inset-x-3 z-[95] mx-auto flex max-w-md items-center gap-3 rounded-xl bg-slate-900 px-4 py-3 text-sm text-white shadow-2xl dark:bg-slate-100 dark:text-slate-900';
    el.setAttribute('role', 'status');
    el.innerHTML = `${icon('refresh', 'size-5 shrink-0 text-orange-400 dark:text-orange-500')}
      <span class="min-w-0 flex-1"><span class="block font-semibold">${L('Neue Version verfügbar', 'New version available')}</span><span class="block text-xs opacity-75">${L('Deine Talks und deine Gruppe bleiben erhalten.', 'Your talks and your group are kept.')}</span></span>
      <button type="button" data-update="reload" class="shrink-0 rounded-lg bg-orange-500 px-3 py-2 font-semibold text-white hover:bg-orange-600">${L('Neu laden', 'Reload')}</button>
      <button type="button" data-update="later" class="-mr-1 shrink-0 rounded-lg p-1.5 opacity-70 hover:opacity-100" aria-label="${L('Später', 'Later')}">${icon('x', 'size-4')}</button>`;
    el.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-update]');
      if (!b) return;
      if (b.dataset.update === 'reload') location.reload();   // Auswahl liegt schon im Speicher; offenes Teilen holt die App danach nach
      else el.remove();
    });
    document.body.appendChild(el);
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkForUpdate(); });
  window.addEventListener('online', () => checkForUpdate(true));
  setTimeout(() => checkForUpdate(true), 8000);
  setInterval(() => { if (document.visibilityState === 'visible') checkForUpdate(true); }, 30 * 60 * 1000);

  // ---------------------------------------------------------------- Start
  // Offline-Fähigkeit: Service Worker (geht nur über http(s), nicht per file://)
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener('load', () => {
      // Versionsnummer im Namen: neue Fassung = neuer Service Worker, auch hinter einem CDN-Cache
      navigator.serviceWorker.register('sw.js?v=' + encodeURIComponent(window.APP_VERSION || '0')).catch(() => { /* ohne Offline-Modus weiter */ });
    });
  }
  // Zoomen am Smartphone verhindern (Safari ignoriert user-scalable=no):
  // Pinch-Gesten abfangen (nur iOS-Gesten, kein touchmove – das würde das Scrollen bremsen).
  // Doppeltipp-Zoom ist per CSS (touch-action: manipulation) aus.
  ['gesturestart', 'gesturechange', 'gestureend'].forEach((ev) => document.addEventListener(ev, (e) => e.preventDefault(), { passive: false }));
  // Kalender-Kopf so breit wie der sichtbare Bereich (bleibt beim seitlichen Scrollen stehen)
  window.addEventListener('resize', () => {
    const head = document.querySelector('.cal-head');
    if (head) head.style.width = $('#main').clientWidth + 'px';
  });
  window.addEventListener('offline', () => { toast(L('Offline – der Fahrplan funktioniert trotzdem', 'Offline – the schedule still works'), 'warn'); renderSidebar(); renderTopbar(); });
  window.addEventListener('online', () => { toast(L('Wieder online', 'Back online')); renderSidebar(); renderTopbar(); refresh(false); syncSoon(0); autoSave(); });

  (async () => {
    applyTheme();
    let initial = null;
    try { const c = localStorage.getItem(CACHE_KEY); if (c) initial = JSON.parse(c); } catch (e) { initial = null; }
    if (!initial || !initial.schedule) initial = window.FAHRPLAN_FALLBACK || null;
    if (initial) data = normalize(initial);
    parseHash();
    if (data) {
      if (!location.hash.includes('day=')) route.day = defaultDay();
      if (!data.days.some((d) => d.index === route.day)) route.day = defaultDay();
    }
    // Auswahl aus der Adresse; ohne p= → zuletzt benutzter Plan
    const q = location.hash.split('?')[1] || '';
    try {
      // Geräte-Link: Dessen Plan wird erst nach Bestätigung übernommen (adoptDevice)
      let sel = deviceFromHash() ? null : await selFromQuery(q);
      // Adresse ohne Auswahl (z. B. #/gruppe oder leer): zuletzt benutzten Plan zeigen
      if (sel === null && store.lastP) sel = await decodeP(store.lastP);
      if (DEMO && data) sel = await seedDemo(sel);
      store.sel = sel || {};
    } catch (e) {
      store.sel = {};
      toast(L('Der Link ist beschädigt – Auswahl konnte nicht gelesen werden', 'The link is damaged – selection could not be read'), 'error');
    }
    // Geräte-Link (eigene Identität) oder Einladungslink? Schlüssel wandern in
    // localStorage und verschwinden aus der Adresse.
    const dev = deviceFromHash();
    const devJoined = dev ? await adoptDevice(dev) : false;
    const gk = groupFromHash();
    const joined = gk ? joinGroup(gk.sk, gk.label) : null;
    // Zuletzt bekannte Pläne der anderen (auch offline sichtbar)
    await setMembers();
    withDur();
    save();
    render({ scroll: true });
    refresh(false);
    // Neu beigetreten: Name festlegen und eigenen Plan teilen.
    // Sonst mit Gruppenschlüssel automatisch alle Pläne holen.
    if (devJoined) runGroup('join', afterDevice);
    else if (joined) runGroup('join', () => afterJoin(joined));
    else if (!DEMO && hasGroup() && navigator.onLine) runGroup('load', () => loadAll(true), true);
    // Erster Start als Web-App: einmal fragen, ob Gruppe/Plan aus dem Browser mitkommen soll
    if (!dev && !gk && !DEMO) setTimeout(appFirstRun, 1200);
  })();
})();

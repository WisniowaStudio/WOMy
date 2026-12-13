/* Centrum drużyny siatkówki – cała logika strony.
   Zwykły skrypt (bez modułów ES i bez fetch), żeby działał z file:// i na GitHub Pages. */
(function () {
'use strict';

/* =====================================================================
   ETAP 1a: narzędzia
   ===================================================================== */
const $ = (s, r) => (r || document).querySelector(s);
const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
const ENT = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ENT[c]);
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const clone = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const MINUS = '−';

function uid() {
  const a = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let s = '';
  let r = null;
  try { r = crypto.getRandomValues(new Uint8Array(8)); } catch (e) { r = null; }
  for (let i = 0; i < 8; i++) s += a[(r ? r[i] : Math.floor(Math.random() * 256)) % 36];
  return s;
}

function deepMerge(a, b) {
  const out = isObj(a) ? Object.assign({}, a) : {};
  Object.keys(b || {}).forEach(k => {
    if (isObj(b[k]) && isObj(out[k])) out[k] = deepMerge(out[k], b[k]);
    else out[k] = clone(b[k]);
  });
  return out;
}

/* Daty jako tekst RRRR-MM-DD w czasie lokalnym */
const MON = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];
const DOW = ['nd', 'pn', 'wt', 'śr', 'cz', 'pt', 'sb'];
const pad = n => String(n).padStart(2, '0');
const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const today = () => ymd(new Date());
function parseYmd(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
}
function dayMon(s) {
  const d = parseYmd(s);
  return d ? d.getDate() + ' ' + MON[d.getMonth()] : '';
}
function daysFromToday(s) {
  const d = parseYmd(s), t = parseYmd(today());
  return d && t ? Math.round((d - t) / 864e5) : 0;
}

/* Liczby */
const sgn = n => (n > 0 ? '+' + n : n < 0 ? MINUS + Math.abs(n) : '0');
const pct = (a, b) => (b ? Math.round((100 * a) / b) + '%' : '–');
const mb = bytes => (bytes / 1048576).toFixed(1).replace('.', ',');
function plMecz(n) {
  if (n === 1) return '1 mecz';
  const d = n % 10, dd = n % 100;
  return n + (d >= 2 && d <= 4 && (dd < 12 || dd > 14) ? ' mecze' : ' meczów');
}

/* Linki od użytkownika tylko z https:// */
function safeHttps(u) {
  if (typeof u !== 'string' || !/^https:\/\//i.test(u) || u.length > 500) return '';
  try { const x = new URL(u); return x.protocol === 'https:' ? x.href : ''; } catch (e) { return ''; }
}
function hostOf(u) {
  try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; }
}

/* localStorage (bezpieczne) */
function lsGet(k, def) {
  try { const v = localStorage.getItem(k); return v == null ? def : JSON.parse(v); } catch (e) { return def; }
}
function lsSet(k, v) {
  try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; }
}

const reduceMotion = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

/* Komunikat (#toast) */
let toastTimer = 0;
function toast(msg) {
  const t = $('#toast');
  if (!t) return;
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 3500);
}

const MSG = {
  noStore: 'Przeglądarka nie pozwala zapisać danych na tym urządzeniu.',
  noPerm: 'Nie masz uprawnień do zapisu. Poproś właściciela strony o dostęp z edycją.',
  noPermSb: 'Nie masz uprawnień do tej zmiany. Poproś trenera.',
  full: 'Baza danych jest pełna. Usuńcie stare mecze lub wydarzenia.',
  saveErr: 'Nie udało się zapisać. Spróbuj ponownie.'
};

/* =====================================================================
   ETAP 1b: warstwa danych
   listen(kolekcja, fn) · put(k, id, dok) · upd(k, id, łata) · del(k, id)
   ===================================================================== */
const COLLS = ['players', 'events', 'matches', 'rivals', 'cfg', 'checks', 'clips', 'comments'];
const LS_KEY = 'druzyna-siatkowka-v1';

const store = {
  mode: 'pending',          // 'pending' | 'local' | 'shared' | 'supabase' | 'out' (supabase po wylogowaniu)
  data: {},                 // efektywne dane: kolekcja -> id -> dokument
  snap: {},                 // tryb wspólny: ostatni stan z bazy
  overlay: {},              // tryb wspólny: zapisy w drodze (dokument albo null = usunięty)
  fresh: {},                // tryb wspólny: kolekcje, które przyszły już z bazy (nie z pamięci podręcznej)
  subs: {},
  db: null,
  claude: false,
  queue: {},
  readyResolve: null
};
COLLS.forEach(c => { store.data[c] = {}; store.snap[c] = {}; store.overlay[c] = {}; store.subs[c] = []; });
const ready = new Promise(res => { store.readyResolve = res; });

function listDocs(c) {
  const m = store.data[c] || {};
  return Object.keys(m).map(id => Object.assign({}, m[id], { id }));
}
function emit(c) {
  const docs = listDocs(c);
  store.subs[c].forEach(fn => { try { fn(docs); } catch (e) { console.error(e); } });
}
function emitAll() { COLLS.forEach(emit); }

function listen(c, fn) {
  store.subs[c].push(fn);
  fn(listDocs(c));
  return () => { store.subs[c] = store.subs[c].filter(f => f !== fn); };
}

/* --- tryb lokalny --- */
function loadLocal() {
  const raw = lsGet(LS_KEY, null);
  COLLS.forEach(c => {
    const src = raw && raw[c];
    store.data[c] = isObj(src) ? src : {};
  });
}
let saveQueued = false;
function saveLocalSoon() {
  if (saveQueued) return;
  saveQueued = true;
  queueMicrotask(() => {
    saveQueued = false;
    try { localStorage.setItem(LS_KEY, JSON.stringify(store.data)); }
    catch (e) { toast(MSG.noStore); }
  });
}
function writeLocal(c, id, op, v) {
  const m = store.data[c];
  if (op === 'set') m[id] = v;
  else if (op === 'upd') m[id] = deepMerge(m[id] || {}, v);
  else delete m[id];
  saveLocalSoon();
  emit(c);
  return Promise.resolve(true);
}

/* --- tryb wspólny --- */
function recompute(c) {
  const out = Object.assign({}, store.snap[c]);
  const ov = store.overlay[c];
  Object.keys(ov).forEach(id => { if (ov[id] === null) delete out[id]; else out[id] = ov[id]; });
  store.data[c] = out;
  emit(c);
}
function writeError(e) {
  const code = e && e.code;
  if (store.mode === 'supabase') {
    // 42501 = RLS / brak uprawnień, sb_denied = usunięcie odrzucone przez RLS
    if (code === '42501' || code === 'sb_denied') toast(MSG.noPermSb);
    else toast(MSG.saveErr);
    return;
  }
  if (code === 'invalid_argument') toast(MSG.noPerm);
  else if (code === 'quota_exceeded') toast(MSG.full);
  else toast(MSG.saveErr);
}
function coalesce(prev, op, v) {
  if (!prev || op === 'set' || op === 'del') return { op, v };
  // supabase: łata jest scalana głęboko w bazie, więc łaty w kolejce też scalamy głęboko
  const join = store.mode === 'supabase' ? deepMerge : (a, b) => Object.assign({}, a, b);
  if (prev.op === 'set') return { op: 'set', v: join(prev.v, v) };
  if (prev.op === 'upd') return { op: 'upd', v: join(prev.v, v) };
  return { op: 'set', v };            // upd po usunięciu = nowy dokument
}
function writeShared(c, id, op, v) {
  const cur = store.data[c][id];
  let send = v;
  if (op === 'upd') {
    const merged = deepMerge(cur || {}, v);
    store.overlay[c][id] = merged;
    if (store.mode !== 'supabase') {
      // głębokie scalenie liczymy tu, a do bazy idą pełne wartości pól najwyższego poziomu
      send = {};
      Object.keys(v).forEach(k => { send[k] = merged[k]; });
      if (!cur) op = 'set', send = merged;
    }
    // supabase: do bazy idzie sama łata, a funkcja doc_merge scala ją głęboko w jednym poleceniu
  } else if (op === 'set') {
    store.overlay[c][id] = v;
  } else {
    store.overlay[c][id] = null;
  }
  recompute(c);
  const key = c + '/' + id;
  const q = store.queue[key] || (store.queue[key] = { busy: false, pending: null });
  q.pending = coalesce(q.pending, op, send);   // w kolejce zostaje tylko najnowsza wersja
  if (!q.busy) return pump(c, id, q);
  return Promise.resolve(true);
}
async function pump(c, id, q) {
  q.busy = true;
  let ok = true;
  while (q.pending) {
    const w = q.pending;
    q.pending = null;
    if (store.mode === 'out') break;      // wylogowano w trakcie: nie ma dokąd zapisać
    try {
      if (store.mode === 'supabase') {
        await SBK[w.op](c, id, w.v);
      } else {
        const ref = store.db.collection(c).doc(id);
        if (w.op === 'set') await ref.set(w.v);
        else if (w.op === 'upd') await ref.update(w.v);
        else await ref.delete();
      }
    } catch (e) {
      ok = false;
      writeError(e);
    }
  }
  q.busy = false;
  delete store.overlay[c][id];
  recompute(c);
  return ok;
}

function write(c, id, op, v) {
  if (store.mode === 'pending') return ready.then(() => write(c, id, op, v));
  if (store.mode === 'out') return Promise.resolve(false);
  if (store.mode === 'shared' || store.mode === 'supabase') return writeShared(c, id, op, v);
  return writeLocal(c, id, op, v);
}
const put = (c, id, doc) => write(c, id, 'set', clone(doc));
const upd = (c, id, patch) => write(c, id, 'upd', clone(patch));
const del = (c, id) => write(c, id, 'del');

/* Stan danych w nagłówku */
const STAT = {
  connecting: 'Łączenie z danymi drużyny…',
  synced: 'Dane drużyny zsynchronizowane: każdy widzi to samo.',
  slow: 'Nie udało się jeszcze połączyć: dane mogą być nieaktualne.',
  error: 'Brak połączenia z danymi drużyny.',
  localClaude: 'Tryb lokalny: zaloguj się w Claude, żeby zmiany trafiały do całej drużyny.',
  localOut: 'Dane zapisują się na tym urządzeniu. Przeniesiesz je kopią zapasową w zakładce Skład.',
  login: 'Zaloguj się, żeby zobaczyć dane drużyny.'
};
let statKey = '';
function setStat(k) {
  statKey = k || '';
  const el = $('#stat');            // tekst stanu danych na ekranie „Więcej”
  if (el) el.textContent = STAT[statKey] || '';
  // błąd albo brak połączenia po 10 s: wąski żółty pasek nad treścią każdego ekranu
  const bar = $('#netbar');
  if (bar) {
    const on = statKey === 'error' || statKey === 'slow';
    bar.textContent = on ? STAT[statKey] : '';
    bar.hidden = !on;
  }
}

/* Motyw: localStorage „motyw” = "light" | "dark"; brak = Auto (jak w systemie).
   Atrybut data-theme na <html> ustawia już skrypt w <head>, przed pierwszym rysowaniem. */
const THEME_KEY = 'motyw';
function themeGet() { const v = lsGet(THEME_KEY, ''); return v === 'light' || v === 'dark' ? v : ''; }
function themeApply(v) {
  const r = document.documentElement;
  if (v === 'light' || v === 'dark') r.setAttribute('data-theme', v);
  else r.removeAttribute('data-theme');
}

/* window.claude.use(nazwa) → obietnica z obiektem albo null; nigdy nie blokuje strony */
const useCache = {};
function claudeUse(name) {
  if (!(window.claude && typeof window.claude.use === 'function')) return Promise.resolve(null);
  if (!useCache[name]) {
    useCache[name] = Promise.resolve()
      .then(() => window.claude.use(name))
      .then(x => x || null)
      .catch(() => null);
  }
  return useCache[name];
}

function goLocal(statKey) {
  store.mode = 'local';
  loadLocal();
  setStat(statKey);
  store.readyResolve();
  emitAll();
}

function initData() {
  if (SB.on) { initSupabase(); return; }
  store.claude = !!(window.claude && typeof window.claude.use === 'function');
  if (!store.claude) { goLocal('localOut'); return; }
  setStat('connecting');
  let answered = false;
  const slowTimer = setTimeout(() => { if (!answered) setStat('slow'); }, 10000);
  claudeUse('db').then(db => {
    if (!db || typeof db.collection !== 'function') {
      clearTimeout(slowTimer);
      goLocal('localClaude');
      return;
    }
    store.db = db;
    store.mode = 'shared';
    store.readyResolve();
    COLLS.forEach(c => {
      try {
        db.collection(c).onSnapshot(snap => {
          const m = {};
          (snap && snap.docs || []).forEach(d => { try { m[d.id] = d.data(); } catch (e) { /* pomiń */ } });
          store.snap[c] = m;
          if (!(snap && snap.metadata && snap.metadata.fromCache)) {
            answered = true;
            store.fresh[c] = true;
            clearTimeout(slowTimer);
            setStat('synced');
          }
          recompute(c);
        }, () => { clearTimeout(slowTimer); setStat('error'); });
      } catch (e) {
        clearTimeout(slowTimer);
        setStat('error');
      }
    });
  });
}

/* --- pliki filmów na urządzeniu: IndexedDB womy-filmy / v --- */
const IDB = {
  p: null,
  open() {
    if (this.p) return this.p;
    this.p = new Promise((res, rej) => {
      try {
        if (!window.indexedDB) { rej(new Error('noidb')); return; }
        const r = indexedDB.open('womy-filmy', 1);
        r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains('v')) r.result.createObjectStore('v'); };
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error || new Error('idb'));
        r.onblocked = () => rej(new Error('blocked'));
      } catch (e) { rej(e); }
    });
    this.p.catch(() => { this.p = null; });
    return this.p;
  },
  tx(mode, fn) {
    return this.open().then(db => new Promise((res, rej) => {
      const t = db.transaction('v', mode);
      const st = t.objectStore('v');
      let out;
      const r = fn(st);
      if (r) r.onsuccess = () => { out = r.result; };
      t.oncomplete = () => res(out);
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error);
    }));
  },
  put(k, v) { return this.tx('readwrite', st => st.put(v, k)); },
  get(k) { return this.tx('readonly', st => st.get(k)); },
  del(k) { return this.tx('readwrite', st => st.delete(k)); }
};

/* =====================================================================
   ETAP 1c: tryb supabase (konta drużyny, logowanie, tabela docs, Realtime)
   Włącza się, gdy assets/config.js ma adres i klucz anon. Bez nich strona działa lokalnie.
   ===================================================================== */
const SBCFG = isObj(window.WOMY_SUPABASE) ? window.WOMY_SUPABASE : {};
const SB = {
  on: typeof SBCFG.url === 'string' && !!SBCFG.url.trim() && typeof SBCFG.anonKey === 'string' && !!SBCFG.anonKey.trim(),
  client: null,
  ses: null,          // { team_id, code, team_name, role: 'coach' | 'stat' | 'player', player_id, login }
  email: '',          // e-mail zalogowanego konta
  chan: null,         // kanał Realtime
  buffer: null,       // zmiany z Realtime, które przyszły w trakcie wczytywania
  loading: null,      // obietnica trwającego wczytywania
  again: false,
  answered: false,
  loadedAt: 0,
  slowTimer: 0,
  ts: {}              // 'kolekcja/id' -> czas ostatniej znanej zmiany (ms)
};
const PLAYER_DOMAIN = '@gracze.womy.app';
const ROLE_NAME = { coach: 'Trener', stat: 'Statystyk', player: 'Zawodnik' };

/* Rola zalogowanej osoby. 'local' = tryb bez logowania (wszystko wolno, jak dawniej). */
function role() {
  if (!SB.on) return 'local';
  return SB.ses && store.mode === 'supabase' ? SB.ses.role : 'none';
}
const isCoach = () => role() === 'coach';
const canEdit = () => { const r = role(); return r === 'local' || r === 'coach'; };            // skład, kalendarz, rywale, boisko
const canMatch = () => { const r = role(); return r === 'local' || r === 'coach' || r === 'stat'; };  // zapis meczów

/* Ekran logowania */
const AUTH = { gate: SB.on, screen: 'loading', busy: false, msg: '', info: '', first: null, created: null, recovery: false, linkErr: '' };
const AM = {
  badP: 'Zły login albo hasło.',
  badMail: 'Wpisz poprawny adres e-mail.',
  mailTaken: 'Ten e-mail ma już konto z innym hasłem. Wpisz inny e-mail albo użyj „Nie pamiętam hasła”.',
  sent: 'Jeśli ten e-mail należy do trenera, za chwilę przyjdzie wiadomość z linkiem do ustawienia nowego hasła. Sprawdź też folder spam.',
  linkBad: 'Link do zmiany hasła wygasł albo był już użyty. Wyślij nowy w „Nie pamiętam hasła”.',
  loginTaken: 'Ten login jest już zajęty. Wybierz inny (login musi być unikalny na całej stronie).',
  badLogin: 'Login może mieć od 1 do 30 znaków, bez spacji i znaków @ / \\.',
  lock: 'Za dużo prób. Spróbuj za 15 minut.',
  net: 'Brak połączenia z serwerem. Sprawdź internet i spróbuj ponownie.',
  pwShort: 'Hasło musi mieć co najmniej 8 znaków.',
  pwDiff: 'Hasła nie są takie same.',
  groupShort: 'Hasło grupowe musi mieć co najmniej 6 znaków.',
  pwIsGroup: 'Własne hasło musi być inne niż hasło grupowe.',
  confirm: 'W Supabase jest włączone potwierdzanie e-maili. Trener musi je wyłączyć (SUPABASE.md, krok 3).',
  blocked: 'Nie da się dokończyć pierwszego logowania. Poproś trenera o „Resetuj hasło” w Panelu trenera.',
  weak: 'To hasło jest za słabe albo zbyt popularne. Wybierz inne.',
  kicked: 'To konto nie jest już połączone z drużyną. Zawodnik loguje się znowu hasłem grupowym od trenera, a trener zmienia hasło przez „Nie pamiętam hasła”.'
};
function isNetErr(e) {
  return !!e && (e.name === 'AuthRetryableFetchError' || e.status === 0 || /fetch|network|load failed/i.test(String(e.message || '')));
}
function authErr(e, fallback) {
  const c = (e && e.code) || '';
  if (c === 'over_request_rate_limit' || (e && e.status === 429)) return 'Za dużo prób. Spróbuj za kilka minut.';
  if (c === 'weak_password') return AM.weak;
  if (c === 'email_not_confirmed') return AM.confirm;
  if (c === 'signup_disabled') return 'W Supabase jest wyłączone zakładanie kont (SUPABASE.md, krok 3).';
  if (c === 'email_address_invalid') return 'Supabase odrzuca ten adres e-mail.';
  if (c === 'same_password') return 'Nowe hasło musi być inne niż poprzednie.';
  if (isNetErr(e)) return AM.net;
  return fallback;
}

async function rpc(fn, args) {
  const r = await SB.client.rpc(fn, args || {});
  if (r.error) throw r.error;
  return r.data;
}

/* --- zapis dokumentów (wywoływany przez pump z warstwy danych) --- */
function sbApply(c, id, data, at) {
  if (!store.snap[c] || !isObj(data)) return false;
  const k = c + '/' + id;
  const t = Date.parse(at || '') || 0;
  if (t && (SB.ts[k] || 0) > t) return false;      // przyszła starsza wersja niż znana
  if (t) SB.ts[k] = t;
  store.snap[c][id] = data;
  return true;
}
const SBK = {
  async set(c, id, v) {
    const row = { team_id: SB.ses.team_id, coll: c, id, data: v };
    const q = SB.client.from('docs');
    // zawodnik może tylko dodawać (swoje filmy), więc bez nadpisywania
    const r = (canEdit() || (c === 'matches' && canMatch()))
      ? await q.upsert(row, { onConflict: 'team_id,coll,id' }).select('updated_at').single()
      : await q.insert(row).select('updated_at').single();
    if (r.error) throw r.error;
    sbApply(c, id, v, r.data && r.data.updated_at);
  },
  async upd(c, id, patch) {
    let out;
    if (c === 'events' && !isCoach() && isObj(patch) && Object.keys(patch).length === 1 && isObj(patch.att)) {
      // obecność zawodnika: tylko własne pole, przez funkcję w bazie
      out = await rpc('set_attendance', { p_event: id, p_value: String(patch.att[SB.ses.player_id] || '') });
    } else {
      out = await rpc('doc_merge', { p_coll: c, p_id: id, p_patch: patch });
    }
    if (out && isObj(out.data)) sbApply(c, id, out.data, out.updated_at);
  },
  async del(c, id) {
    const r = await SB.client.from('docs').delete({ count: 'exact' }).match({ team_id: SB.ses.team_id, coll: c, id });
    if (r.error) throw r.error;
    if (!r.count && store.snap[c][id]) throw { code: 'sb_denied' };   // RLS nie pozwoliło usunąć
    delete store.snap[c][id];
    delete SB.ts[c + '/' + id];
  }
};

/* --- odczyt: pełne wczytanie + zmiany na żywo z Realtime --- */
function sbApplyChange(p) {
  if (!SB.ses || !p) return;
  const isDel = p.eventType === 'DELETE';
  const row = isDel ? p.old : p.new;
  if (!row || row.team_id !== SB.ses.team_id || !store.snap[row.coll]) return;
  if (isDel) {
    delete store.snap[row.coll][row.id];
    delete SB.ts[row.coll + '/' + row.id];
  } else if (!sbApply(row.coll, row.id, row.data, row.updated_at)) return;
  recompute(row.coll);
}
function sbChange(p) {
  if (SB.buffer) SB.buffer.push(p);
  else sbApplyChange(p);
}
function sbLoad() {
  if (SB.loading) { SB.again = true; return SB.loading; }
  SB.loading = (async () => {
    try {
      do {
        SB.again = false;
        if (!SB.ses) return;
        const T = SB.ses.team_id;
        SB.buffer = [];
        try {
          const rows = [];
          for (let from = 0; ; from += 1000) {
            const r = await SB.client.from('docs').select('coll,id,data,updated_at').eq('team_id', T)
              .order('coll').order('id').range(from, from + 999);
            if (r.error) throw r.error;
            const part = r.data || [];
            for (let i = 0; i < part.length; i++) rows.push(part[i]);
            if (part.length < 1000) break;
          }
          if (!SB.ses || SB.ses.team_id !== T) return;
          const snap = {}, ts = {};
          COLLS.forEach(c => { snap[c] = {}; });
          rows.forEach(x => {
            if (!snap[x.coll] || !isObj(x.data)) return;
            snap[x.coll][x.id] = x.data;
            ts[x.coll + '/' + x.id] = Date.parse(x.updated_at) || 0;
          });
          store.snap = snap;
          SB.ts = ts;
          SB.loadedAt = Date.now();
          SB.answered = true;
          clearTimeout(SB.slowTimer);
          setStat('synced');
        } catch (e) {
          setStat(SB.answered ? 'error' : 'slow');
        }
        const buf = SB.buffer || [];
        SB.buffer = null;
        buf.forEach(sbApplyChange);
        COLLS.forEach(recompute);
      } while (SB.again);
    } finally {
      SB.buffer = null;
      SB.loading = null;
    }
  })();
  return SB.loading;
}
function sbStop() {
  clearTimeout(SB.slowTimer);
  if (SB.chan) {
    try { SB.client.removeChannel(SB.chan); } catch (e) { /* brak */ }
    SB.chan = null;
  }
}
function sbStart() {
  sbStop();
  SB.answered = false;
  setStat('connecting');
  SB.slowTimer = setTimeout(() => { if (!SB.answered) setStat('slow'); }, 10000);
  const T = SB.ses.team_id;
  try {
    SB.chan = SB.client.channel('docs-' + T)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'docs', filter: 'team_id=eq.' + T }, sbChange)
      .subscribe(status => {
        if (status === 'SUBSCRIBED') sbLoad();         // także po ponownym połączeniu: dociąga to, co przepadło
        else if ((status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') && SB.answered) setStat('error');
      });
  } catch (e) { /* bez Realtime dane i tak się wczytają */ }
  sbLoad();
}
/* Rola mogła się zmienić (np. trener nadał „Statystyk”), a konto mogło zostać zresetowane */
function sbRecheck() {
  if (store.mode !== 'supabase' || !SB.ses) return;
  rpc('my_session').then(s => {
    if (!SB.ses) return;
    if (!s) { logout(AM.kicked); return; }
    if (s.role !== SB.ses.role || s.code !== SB.ses.code) { SB.ses = s; refresh(); }
    else SB.ses = s;
  }, () => { /* bez sieci: spróbujemy później */ });
}

/* --- logowanie i wylogowanie --- */
function cleanAuthHash() {
  if (/access_token=|error_code=|error=|type=recovery/.test(location.hash || '')) {
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* brak */ }
  }
}
function showGate() {
  document.body.classList.toggle('gate', !!AUTH.gate);
  onHash();
}
function gateError(msg) {
  AUTH.gate = true;
  AUTH.screen = 'error';
  AUTH.msg = msg;
  setStat('error');
  showGate();
}
/* Link „Nie pamiętam hasła” z e-maila wraca na stronę z #…type=recovery albo z błędem */
function readAuthLink() {
  const h = String(location.hash || '').replace(/^#/, '');
  if (!/(^|&)(type|error_code|error)=/.test(h)) return;
  let q;
  try { q = new URLSearchParams(h); } catch (e) { return; }
  if (q.get('type') === 'recovery') AUTH.recovery = true;
  if (q.get('error_code') || q.get('error')) AUTH.linkErr = AM.linkBad;
}
function initSupabase() {
  document.body.classList.add('sb');
  readAuthLink();
  setStat('connecting');
  if (!(window.supabase && typeof window.supabase.createClient === 'function')) {
    gateError('Nie udało się wczytać logowania. Sprawdź internet i odśwież stronę.');
    return;
  }
  try {
    SB.client = window.supabase.createClient(SBCFG.url.trim(), SBCFG.anonKey.trim(), {
      auth: { flowType: 'implicit', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });
  } catch (e) {
    gateError('Zły adres albo klucz Supabase w pliku assets/config.js.');
    return;
  }
  // Wywołania Supabase wewnątrz onAuthStateChange mogą się zakleszczyć, więc obsługa idzie przez setTimeout.
  SB.client.auth.onAuthStateChange((ev, session) => { setTimeout(() => onAuthEvent(ev, session), 0); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || store.mode !== 'supabase') return;
    if (Date.now() - SB.loadedAt > 60000) { sbRecheck(); sbLoad(); }
  });
  setInterval(() => {
    if (store.mode !== 'supabase' || document.visibilityState !== 'visible') return;
    sbRecheck();                                           // nowa rola (Statystyk) bez odświeżania strony
    if (UI.tab === 'highlights') requestRender();          // odnowienie podpisanych adresów filmów
  }, 120000);
}
function onAuthEvent(ev, session) {
  if (ev === 'PASSWORD_RECOVERY' || (AUTH.recovery && session && (ev === 'INITIAL_SESSION' || ev === 'SIGNED_IN'))) {
    cleanAuthHash();
    showNewPw();
  } else if (ev === 'INITIAL_SESSION') {
    cleanAuthHash();
    if (!session) { toLoggedOut(AUTH.linkErr || ''); AUTH.linkErr = ''; }
    else enterApp();
  } else if (ev === 'SIGNED_OUT') {
    if (!AUTH.gate || AUTH.screen === 'loading') toLoggedOut('');        // np. wylogowanie w innej karcie
  } else if (ev === 'SIGNED_IN') {
    // logowanie w innej karcie; ekran z kodami nowej drużyny czeka na „Wchodzę”
    if (AUTH.gate && !AUTH.busy && AUTH.screen !== 'created') enterApp();
  }
}
async function enterApp() {
  AUTH.gate = true;
  AUTH.screen = 'loading';
  AUTH.msg = '';
  showGate();
  let ses;
  try {
    const g = await SB.client.auth.getSession();
    const s = g && g.data && g.data.session;
    if (!s) { toLoggedOut(''); return; }
    SB.email = String((s.user && s.user.email) || '');
    ses = await rpc('my_session');
  } catch (e) {
    AUTH.screen = 'error';
    AUTH.msg = 'Nie udało się połączyć z bazą drużyny. Sprawdź internet.';
    setStat('error');
    showGate();
    return;
  }
  if (!ses) { logout(AM.kicked); return; }     // konto zresetowane, odzyskane gdzie indziej albo drużyna usunięta
  SB.ses = ses;
  AUTH.gate = false;
  AUTH.first = null;
  AUTH.info = '';
  AUTH.created = null;
  store.mode = 'supabase';
  UI.assetMode = 'sb';
  store.readyResolve();
  rpc('touch_login').catch(() => { /* niekrytyczne */ });
  sbStart();
  showGate();
}
/* Trener wszedł z linku z e-maila: ustawia nowe hasło, potem wchodzi do drużyny */
function showNewPw() {
  AUTH.recovery = true;
  AUTH.gate = true;
  AUTH.busy = false;
  AUTH.msg = '';
  AUTH.info = '';
  goScreen('newpw');
  setStat('login');
  showGate();
}
function toLoggedOut(msg) {
  sbStop();
  SB.ses = null;
  if (store.mode === 'supabase') store.mode = 'out';
  COLLS.forEach(c => { store.snap[c] = {}; store.overlay[c] = {}; });
  store.queue = {};
  SB.ts = {};
  COLLS.forEach(recompute);
  Object.keys(SIGNED).forEach(k => { delete SIGNED[k]; });
  ACC.list = null;
  UI.mfOpen = false; UI.hfOpen = false; UI.hfile = null; UI.evOpen = false; UI.rvOpen = false;
  UI.pfOpen = false; UI.luEdit = false; UI.pEdit = null; UI.watch = null; UI.assetMode = 'checking';
  UI.pvEdit = false;
  UI.lockOpen = false;
  pvDrop();                     // wylogowanie kończy podgląd zmian na boisku
  rxDrop();                     // i podgląd pozycji przyjęcia
  AUTH.gate = true;
  AUTH.busy = false;
  AUTH.first = null;
  AUTH.created = null;
  AUTH.screen = 'login';
  AUTH.msg = msg || '';
  setStat('login');
  showGate();
}
async function logout(msg) {
  disarm();
  const info = AUTH.info;
  try { await SB.client.auth.signOut({ scope: 'local' }); } catch (e) { /* sesja i tak znika z tego urządzenia */ }
  toLoggedOut(msg || '');
  if (info) { AUTH.info = info; refresh(); }
}

/* =====================================================================
   ETAP 2a: pojęcia drużyny i stan strony
   ===================================================================== */
const POS = ['Rozgrywający', 'Atakujący', 'Przyjmujący', 'Środkowy', 'Libero', 'Uniwersalny'];
const SLOTS = ['S', 'OH1', 'MB1', 'OPP', 'OH2', 'MB2', 'L'];
const SLOT_NAME = { S: 'Rozgrywający', OH1: 'Przyjmujący 1', MB1: 'Środkowy 1', OPP: 'Atakujący', OH2: 'Przyjmujący 2', MB2: 'Środkowy 2', L: 'Libero' };
const SLOT_POS = { S: 'Rozgrywający', OH1: 'Przyjmujący', OH2: 'Przyjmujący', MB1: 'Środkowy', MB2: 'Środkowy', OPP: 'Atakujący', L: 'Libero' };
const SLOT_ABBR = { S: 'R', OPP: 'A', OH1: 'P1', OH2: 'P2', MB1: 'Ś1', MB2: 'Ś2', L: 'L' };
const SLOT_COLOR = {
  S: ['#ffd23f', '#0f1c2e'], OPP: ['#c2185b', '#ffffff'], OH1: ['#1a4f96', '#ffffff'], OH2: ['#1a4f96', '#ffffff'],
  MB1: ['#0f1c2e', '#ffffff'], MB2: ['#0f1c2e', '#ffffff'], L: ['#24a866', '#ffffff']
};
const R1ZONE = { S: 1, OH1: 2, MB1: 3, OPP: 4, OH2: 5, MB2: 6 };
const ROT_ORDER = [1, 6, 5, 4, 3, 2];
const FRONT = [2, 3, 4];
const nextRot = r => (r === 1 ? 6 : r - 1);
const zoneOf = (slot, R) => { const k = (7 - R) % 6; return (((R1ZONE[slot] - 1 - k) % 6) + 6) % 6 + 1; };
const TYPE_NAME = { trening: 'Trening', mecz: 'Mecz', womy: 'WOMY', inne: 'Inne' };

/* Dane widziane przez stronę (kolekcja -> id -> dokument z polem id) */
const D = {};
COLLS.forEach(c => { D[c] = {}; });
const cfg = id => D.cfg[id] || {};

function posList(p) {
  if (!p) return [];
  if (Array.isArray(p.pos)) return p.pos.filter(x => typeof x === 'string');
  return p.pos ? [String(p.pos)] : [];
}
function numKey(p) { const n = parseInt(p && p.num, 10); return isNaN(n) ? 1e9 : n; }
function sortPlayers(arr) {
  return arr.slice().sort((a, b) => numKey(a) - numKey(b) || String(a.name || '').localeCompare(String(b.name || ''), 'pl'));
}
const players = () => sortPlayers(Object.values(D.players));
const P = id => (id && D.players[id]) || null;
const hasNum = p => p && p.num !== '' && p.num != null;
const pnum = p => (hasNum(p) ? '#' + p.num + ' ' : '');
const plabel = p => (p ? pnum(p) + (p.name || '') : 'Usunięty zawodnik');
function pshort(p) {
  if (!p) return 'Usunięty zawodnik';
  const parts = String(p.name || '').trim().split(/\s+/).filter(Boolean);
  const nm = parts.length > 1 ? parts[0] + ' ' + parts[parts.length - 1].charAt(0) + '.' : (parts[0] || '');
  return pnum(p) + nm;
}
const pname = p => (p ? String(p.name || '') : 'Usunięty zawodnik');
const isLiberoP = p => posList(p).indexOf('Libero') >= 0;

/* Stan interfejsu (nie trafia do wspólnych danych) */
const UI = {
  tab: 'ustawienia',
  me: lsGet('me', ''),
  am: lsGet('am', null),
  focus: null,
  noRestore: null,
  // Ustawienia
  rot: 1, mode: 'zones', anim: null, stageCap: '',
  pvEdit: false, pvSel: null,      // ołówek na boisku: tryb zmiany i zaznaczona rola
  lockOpen: false,                 // kłódka tylko na tym urządzeniu; po wejściu na stronę zamknięta
  // Mecze: mdet = id meczu z adresu #mecz/<id>, nset = otwarty formularz „Następny set”
  mfOpen: false, who: null, sub: null, mdet: null, nset: false,
  // Statystyki: wybrany zawodnik ('' = wszyscy, '__del' = usunięci) i mecz ('' = wszystkie), otwarta lista
  stP: '', stM: '', stOpen: null,
  // Highlights (Filmy); hmatch = filtr meczu po wejściu ze szczegółów meczu
  hfOpen: false, hkind: 'file', hfile: null, hbusy: false, hfilter: '', hmatch: null, assetMode: 'checking',
  cAll: {}, cBusy: {},             // komentarze: rozwinięte listy i wysyłanie (id filmu -> true)
  // Kalendarz, Rywale
  evOpen: false, rvOpen: false,
  // Skład
  pfOpen: false, pfPos: [], luEdit: false, pEdit: null,
  // Mecze tylko do odczytu (podgląd trwającego meczu), Panel trenera
  watch: null, tpBusy: false
};
if (typeof UI.me !== 'string') UI.me = '';
/* Kim jestem: id zawodnika, 'trener' albo ''. W trybie supabase: zalogowana osoba. */
function meId() {
  if (SB.on) {
    if (!SB.ses) return '';
    return SB.ses.role === 'coach' ? 'trener' : String(SB.ses.player_id || '');
  }
  if (UI.me === 'trener') return 'trener';
  return UI.me && D.players[UI.me] ? UI.me : '';
}
function setMe(v) {
  UI.me = v || '';
  lsSet('me', UI.me);
  refresh();
}
function setAm(id) {
  UI.am = id || null;
  lsSet('am', UI.am);
}

/* =====================================================================
   ETAP 2b: rysowanie widoków
   ===================================================================== */
const VIEWS = {};
let renderQueued = false;
let deferredView = false;

function requestRender() {
  if (renderQueued) return;
  renderQueued = true;
  queueMicrotask(() => { if (renderQueued) { renderQueued = false; pvCheck(); renderHeader(); renderView(UI.tab); } });
}
/* Rysowanie na żądanie użytkownika (zawsze, nawet gdy fokus stoi w polu) */
function refresh() {
  renderQueued = false;
  pvCheck();
  renderHeader();
  renderView(UI.tab, true);
}

const TEXT_TYPES = ['text', 'search', 'url', 'email', 'tel', 'number', 'date', 'time', 'password', ''];
function isTypingEl(a) {
  if (!a) return false;
  if (a.tagName === 'TEXTAREA') return true;
  return a.tagName === 'INPUT' && TEXT_TYPES.indexOf(a.type) >= 0;
}
function isTyping(root) {
  const a = document.activeElement;
  return !!a && root.contains(a) && isTypingEl(a);
}

function renderView(tab, force) {
  const root = $('#v-' + tab);
  const fn = VIEWS[tab];
  if (!root || !fn) return;
  // Gdy ktoś pisze w polu (albo edytuje zawodnika), odświeżanie czeka.
  // Wyjątek: pole komentarza. Sekcja komentarzy odświeża się bez ruszania tego pola.
  if (!force && ((isTyping(root) && !document.activeElement.closest('.hcom')) || (tab === 'sklad' && UI.pEdit))) { deferredView = true; return; }
  deferredView = false;
  const snap = captureUI(root);
  try { fn(root); } catch (e) { console.error(e); }
  restoreUI(root, snap);
  UI.noRestore = null;
  reArm();
  if (UI.focus) {
    const f = typeof UI.focus === 'string' ? $(UI.focus) : UI.focus;
    UI.focus = null;
    if (f) { try { f.focus({ preventScroll: true }); } catch (e) { f.focus(); } }
  }
}

/* Klucz elementu, żeby po przerysowaniu oddać mu fokus */
function fkey(el) {
  if (!el || el === document.body) return null;
  if (el.id) return '#' + el.id;
  if (el.dataset && el.dataset.act) return 'a|' + el.dataset.act + '|' + (el.dataset.id || '') + '|' + (el.dataset.v || '') + '|' + (el.dataset.slot || '');
  if (el.dataset && el.dataset.chg) return 'c|' + el.dataset.chg + '|' + (el.dataset.id || '') + '|' + (el.dataset.f || '') + '|' + (el.dataset.slot || '');
  if (el.tagName === 'SUMMARY' && el.parentElement && el.parentElement.dataset.k) return 's|' + el.parentElement.dataset.k;
  if (el.name && el.form && el.form.id) return 'n|' + el.form.id + '|' + el.name;
  return null;
}
function findKey(root, k) {
  if (!k) return null;
  if (k.charAt(0) === '#') return root.querySelector(k.replace(/^#(.*)$/, (m, id) => '#' + (window.CSS && CSS.escape ? CSS.escape(id) : id)));
  const cands = $$('[data-act],[data-chg],summary,[name]', root);
  for (const el of cands) if (fkey(el) === k) return el;
  return null;
}
function captureUI(root) {
  const a = document.activeElement;
  const s = { focus: null, sel: null, forms: {}, det: {} };
  if (a && root.contains(a)) {
    s.focus = fkey(a);
    try { if (typeof a.selectionStart === 'number') s.sel = [a.selectionStart, a.selectionEnd]; } catch (e) { /* brak */ }
  }
  $$('form[id]', root).forEach(f => {
    if (UI.noRestore === f.id || f.hasAttribute('data-norestore')) return;
    const vals = {};
    $$('input,select,textarea', f).forEach(el => {
      if (!el.name || el.type === 'file') return;
      vals[el.name] = el.type === 'checkbox' ? el.checked : el.value;
    });
    s.forms[f.id] = vals;
  });
  $$('details[data-k]', root).forEach(d => { s.det[d.dataset.k] = d.open; });
  return s;
}
function restoreUI(root, s) {
  Object.keys(s.forms).forEach(id => {
    const f = root.querySelector('#' + id);
    if (!f) return;
    const vals = s.forms[id];
    $$('input,select,textarea', f).forEach(el => {
      if (!el.name || !(el.name in vals) || el.type === 'file') return;
      if (el.type === 'checkbox') el.checked = vals[el.name];
      else if (el.tagName === 'SELECT') {
        if ($$('option', el).some(o => o.value === vals[el.name])) el.value = vals[el.name];
      } else el.value = vals[el.name];
    });
  });
  $$('details[data-k]', root).forEach(d => {
    if (d.dataset.k in s.det && d.dataset.k !== 'more') d.open = s.det[d.dataset.k];
  });
  if (s.focus && !UI.focus) {
    const el = findKey(root, s.focus);
    if (el && el !== document.activeElement) {
      try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); }
      if (s.sel && typeof el.setSelectionRange === 'function') { try { el.setSelectionRange(s.sel[0], s.sel[1]); } catch (e) { /* brak */ } }
    }
  }
}

/* Potwierdzenie usunięcia: pierwsze kliknięcie zmienia napis, drugie w ciągu 3 s wykonuje akcję */
let armed = null;
function disarm() {
  if (!armed) return;
  clearTimeout(armed.timer);
  const el = findKey($('#main'), armed.key);
  if (el) { el.textContent = armed.orig; el.classList.remove('armed'); }
  armed = null;
}
function confirmClick(el) {
  const k = fkey(el);
  if (armed && armed.key === k && Date.now() < armed.until) {
    clearTimeout(armed.timer);
    el.textContent = armed.orig;
    el.classList.remove('armed');
    armed = null;
    return true;
  }
  disarm();
  armed = { key: k, orig: el.textContent, label: el.dataset.confirm || 'Na pewno?', until: Date.now() + 3000 };
  armed.timer = setTimeout(disarm, 3000);
  el.textContent = armed.label;
  el.classList.add('armed');
  return false;
}
function reArm() {
  if (!armed) return;
  if (Date.now() >= armed.until) { disarm(); return; }
  const el = findKey($('#main'), armed.key);
  if (el && el.textContent !== armed.label) { armed.orig = el.textContent; el.textContent = armed.label; el.classList.add('armed'); }
}

/* Ikony */
const ICON = {
  pencil: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 12.5l5 5L20 7"/></svg>',
  plus: '<svg viewBox="0 0 34 34" aria-hidden="true"><path d="M17 6v22M6 17h22"/></svg>',
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12.5-7.5z"/></svg>',
  lockClosed: '<svg viewBox="0 0 17 17" aria-hidden="true"><rect x="2.6" y="7.6" width="11.8" height="8" rx="1.6"/><path d="M5.2 7.6V5.3a3.3 3.3 0 0 1 6.6 0v2.3"/></svg>',
  lockOpen: '<svg viewBox="0 0 17 17" aria-hidden="true"><rect x="2.6" y="7.6" width="11.8" height="8" rx="1.6"/><path d="M5.2 7.6V4.8a3.3 3.3 0 0 1 6.4-1.1"/></svg>',
  courtPencil: '<svg viewBox="0 0 17 17" aria-hidden="true"><path d="M2.8 14.2h2.9l7.8-7.8-2.9-2.9-7.8 7.8z"/><path d="M9.6 4.6l2.8 2.8"/></svg>',
  courtCheck: '<svg viewBox="0 0 17 17" aria-hidden="true"><path d="M3.2 8.9l3.5 3.5 7.5-7.5"/></svg>',
  pin: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4h6l-1 6 4 3H6l4-3z"/><path d="M12 13v7"/></svg>',
  add: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  playFill: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4l13 8-13 8z"/></svg>',
  playSm: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5l12 7-12 7z"/></svg>',
  ok: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>',
  chev: '<svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>',
  down: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
  right: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>',
  undo: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/></svg>',
  close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  person: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8.5" r="3.8"/><path d="M4.5 20.5c1-4 4-6 7.5-6s6.5 2 7.5 6"/></svg>',
  cal: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
  shield: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6z"/></svg>',
  team: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5c2 .7 3.2 2.6 3.5 5.5"/></svg>',
  gear: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/></svg>'
};
/* Przycisk „Dodaj …” z widocznym napisem: stan rozwinięcia formularza */
function setPlus(btn, open) {
  if (!btn) return;
  btn.setAttribute('aria-expanded', open ? 'true' : 'false');
}
/* Polska odmiana: 1 mecz, 2–4 mecze, 5 meczów */
function plural(n, one, few, many) {
  if (n === 1) return n + ' ' + one;
  const d = n % 10, dd = n % 100;
  return n + ' ' + (d >= 2 && d <= 4 && (dd < 12 || dd > 14) ? few : many);
}

/* =====================================================================
   ETAP 2c: nagłówek
   ===================================================================== */
function evKey(e) { return (e.date || '') + ' ' + (e.time || ''); }
function byEvKey(a, b) { const x = evKey(a), y = evKey(b); return x < y ? -1 : x > y ? 1 : 0; }
function nextEvent() {
  const t = today();
  const up = Object.values(D.events).filter(e => e.date && e.date >= t).sort(byEvKey);
  // Mecz i WOMY mają pierwszeństwo; trening pokazuje się tylko, gdy nie ma żadnego meczu
  return up.find(e => e.type === 'mecz' || e.type === 'womy') || up[0] || null;
}
function evDisplayName(ev) {
  const tn = TYPE_NAME[ev.type] || 'Inne';
  const title = String(ev.title || '').trim();
  if (!title) return tn;
  return title.toLocaleLowerCase('pl').indexOf(tn.toLocaleLowerCase('pl')) === 0 ? title : tn + ': ' + title;
}
/* Odliczanie: „Dziś”, „Jutro”, „za N dni” */
function relDays(ev) {
  const n = daysFromToday(ev.date);
  return n === 0 ? 'Dziś' : n === 1 ? 'Jutro' : 'za ' + n + ' dni';
}
const capFirst = s => s.charAt(0).toLocaleUpperCase('pl') + s.slice(1);
function setOnce(el, html) {
  if (el && el._html !== html) { el.innerHTML = html; el._html = html; }
}
/* Kim jestem: imię i nazwisko, znak w kółku ('#7', 'T', ikona) i rola z pozycjami */
function meInfo() {
  const id = meId();
  if (SB.on && SB.ses) {
    if (SB.ses.role === 'coach') return { id, name: 'Trener', av: 'T', sub: 'Trener · login ' + (SB.ses.login || '') };
    const p = P(SB.ses.player_id);
    const ps = posList(p);
    return {
      id, name: p ? pname(p) : String(SB.ses.login || ''), av: p && hasNum(p) ? '#' + p.num : '',
      sub: (ROLE_NAME[SB.ses.role] || 'Zawodnik') + (ps.length ? ' · ' + ps.join(', ') : '')
    };
  }
  if (id === 'trener') return { id, name: 'Trener', av: 'T', sub: 'Trener' };
  const p = P(id);
  if (p) {
    const ps = posList(p);
    return { id, name: pname(p), av: hasNum(p) ? '#' + p.num : '', sub: 'Zawodnik' + (ps.length ? ' · ' + ps.join(', ') : '') };
  }
  return { id: '', name: '', av: '', sub: '' };
}
function avHTML(mi) {
  if (mi.av) return esc(String(mi.av).slice(0, 4));
  if (mi.name) return esc(mi.name.trim().charAt(0).toLocaleUpperCase('pl'));
  return ICON.person;
}
function renderHeader() {
  const nm = AUTH.gate ? 'Centrum drużyny siatkówki' : (String(cfg('team').name || '').trim() || 'Nasza drużyna');
  const h1 = $('#teamName');
  if (h1.textContent !== nm) { h1.textContent = nm; h1.title = nm; }

  // Pigułka odliczania: telefon „WOMY za 5 dni” (otwiera Więcej), komputer pełna nazwa i data (otwiera Kalendarz)
  const ev = AUTH.gate ? null : nextEvent();
  const cdM = $('#cd'), cdD = $('#cdD');
  cdM.hidden = cdD.hidden = !ev;
  if (ev) {
    const rel = relDays(ev);
    const type = TYPE_NAME[ev.type] || 'Inne';
    setOnce(cdM, '<span class="cdp">' + esc(type) + ' <b>' + esc(rel) + '</b></span>');
    cdM.title = evDisplayName(ev) + ' · ' + dayMon(ev.date);
    setOnce(cdD, '<span class="cdp"><span class="cdn">' + esc(evDisplayName(ev) + ' · ' + dayMon(ev.date)) + '</span> <b>' + esc(rel) + '</b></span>');
    cdD.title = evDisplayName(ev) + ' · ' + dayMon(ev.date) + (ev.time ? ' · ' + ev.time : '');
  }

  // Znaczek osoby: otwiera „Więcej” z kontem, motywem i wylogowaniem
  const mi = meInfo();
  const btn = $('#meBtn');
  btn.hidden = !!AUTH.gate;
  setOnce($('#meAv'), avHTML(mi));
  const nmEl = $('#meName');
  const shown = mi.name || 'Kim jesteś?';
  if (nmEl.textContent !== shown) nmEl.textContent = shown;
  const lab = mi.name ? 'Jestem: ' + mi.name : 'Jestem: nikt nie jest wybrany';
  if (btn.getAttribute('aria-label') !== lab) btn.setAttribute('aria-label', lab);

  // Panel trenera w pasku (komputer) tylko dla trenera w trybie supabase
  $('#tabTrener').hidden = !(SB.on && isCoach());
  // Czerwona kropka przy „Mecze”, gdy trwa mecz
  const live = !AUTH.gate && Object.values(D.matches).some(m => m && !m.done);
  $$('.live-dot, .live-sr').forEach(el => { el.hidden = !live; });
}

/* =====================================================================
   ETAP 2d: zakładki (adres po #)
   ===================================================================== */
const TABS = ['ustawienia', 'mecz', 'statystyki', 'highlights', 'wiecej', 'kalendarz', 'rywale', 'sklad', 'trener'];
const MORE_TABS = ['wiecej', 'kalendarz', 'rywale', 'sklad', 'trener'];   // na telefonie aktywne jest „Więcej”
function go(tab) {
  if (location.hash === '#' + tab) onHash();
  else location.hash = tab;
}
/* Zmiana adresu bez nowego wpisu w historii (np. powrót do listy po usuniętym meczu) */
function replaceHash(h) {
  try { history.replaceState(null, '', '#' + h); } catch (e) { location.replace('#' + h); return; }
  onHash();
}
function onHash(first) {
  const raw = (location.hash || '').slice(1);
  const cut = raw.indexOf('/');
  let t = cut >= 0 ? raw.slice(0, cut) : raw;
  let sub = cut >= 0 ? raw.slice(cut + 1) : '';
  try { sub = decodeURIComponent(sub); } catch (e) { sub = ''; }
  if (TABS.indexOf(t) < 0 || (t === 'trener' && !isCoach())) t = 'ustawienia';
  if (AUTH.gate) t = 'login';          // tryb supabase bez zalogowanej osoby: tylko ekran logowania
  const mdet = t === 'mecz' && ID_RE.test(sub) ? sub : null;
  const changed = t !== UI.tab;
  const moved = changed || mdet !== UI.mdet;
  if (changed && UI.tab === 'ustawienia') { stopAnim(); UI.pvEdit = false; UI.pvSel = null; }
  if (changed && UI.tab === 'highlights') UI.hmatch = null;      // filtr meczu tylko na czas wejścia ze szczegółów
  if (changed) { disarm(); UI.stOpen = null; }
  UI.tab = t;
  UI.mdet = mdet;
  document.body.dataset.tab = t;
  TABS.concat(['login']).forEach(x => {
    const sec = $('#v-' + x);
    if (sec) sec.hidden = x !== t;
  });
  $$('#tabs a, #btabs a').forEach(a => {
    const h = (a.getAttribute('href') || '').slice(1);
    const on = h === t || (h === 'wiecej' && MORE_TABS.indexOf(t) >= 0);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  refresh();
  if (moved && !first) window.scrollTo({ top: 0, behavior: 'auto' });
  scrollTabIntoView();
}
function scrollTabIntoView() {
  const box = $('#tabs .tabs-in');
  const a = $$('#tabs a[aria-current="page"]').find(x => x.offsetParent !== null);
  if (!box || !a || box.scrollWidth <= box.clientWidth) return;
  const r = a.getBoundingClientRect(), c = box.getBoundingClientRect();
  if (r.left < c.left) box.scrollLeft += r.left - c.left - 12;
  else if (r.right > c.right) box.scrollLeft += r.right - c.right + 12;
}

/* =====================================================================
   ETAP 2e: obsługa zdarzeń (jedno nasłuchiwanie na <main>)
   ===================================================================== */
const ACT = {};   // data-act -> fn(el, ev)
const CHG = {};   // data-chg -> fn(el, ev)
const SUB = {};   // id formularza -> fn(form, ev)

function bindMain() {
  const main = $('#main');
  main.addEventListener('click', e => {
    const el = e.target.closest('[data-act]');
    if (!el || !main.contains(el) || el.disabled || el.getAttribute('aria-disabled') === 'true') return;
    if (el.hasAttribute('data-cf') && !confirmClick(el)) return;
    const fn = ACT[el.dataset.act];
    if (fn) fn(el, e);
  });
  main.addEventListener('change', e => {
    const el = e.target.closest('[data-chg]');
    if (el && CHG[el.dataset.chg]) CHG[el.dataset.chg](el, e);
  });
  main.addEventListener('submit', e => {
    e.preventDefault();
    const f = e.target;
    const k = f && (f.id || f.dataset.sub);
    if (k && SUB[k]) SUB[k](f, e);
  });
  main.addEventListener('input', e => {
    const el = e.target;
    if (el && el.classList && el.classList.contains('hcin')) hcomBtn(el.form);
  });
  // film: po starcie znika duże kółko odtwarzania
  main.addEventListener('play', e => {
    const w = e.target && e.target.closest && e.target.closest('.hwin');
    if (w) w.classList.add('started');
  }, true);
  document.addEventListener('focusout', () => {
    if (!deferredView) return;
    setTimeout(() => { if (deferredView) renderView(UI.tab); }, 0);
  });
  window.addEventListener('hashchange', () => onHash());
  window.addEventListener('storage', e => {
    if ((e.key === LS_KEY || e.key === null) && store.mode === 'local') { loadLocal(); emitAll(); }
    if (e.key === 'me' || e.key === null) { const v = lsGet('me', ''); UI.me = typeof v === 'string' ? v : ''; requestRender(); }
    if (e.key === 'am' || e.key === null) { UI.am = lsGet('am', null); requestRender(); }
    if (e.key === PV_KEY || e.key === null) { pvRead(); UI.pvSel = null; requestRender(); }
    if (e.key === THEME_KEY || e.key === null) { themeApply(themeGet()); requestRender(); }
  });
  // Statystyki: kliknięcie obok rozwiniętej listy ją zamyka
  document.addEventListener('click', e => {
    if (!UI.stOpen || UI.tab !== 'statystyki') return;
    if (e.target.closest && e.target.closest('.picks')) return;
    UI.stOpen = null;
    renderView('statystyki', true);
  });
  document.addEventListener('keydown', pickKeys);
  document.addEventListener('keydown', e => {
    // Esc odznacza żeton wybrany w trybie zmiany na boisku
    if (e.key !== 'Escape' || UI.tab !== 'ustawienia' || !UI.pvEdit || !UI.pvSel) return;
    const s = UI.pvSel;
    UI.pvSel = null;
    const box = $('#pvPick');
    if (box && box.contains(document.activeElement)) UI.focus = COURT.toks[s];
    renderView('ustawienia', true);
  });
}

/* =====================================================================
   ETAP 3: zakładka „Ustawienia R1–R6”
   ===================================================================== */
const ZC = { 1: [0.83, 0.80], 2: [0.83, 0.16], 3: [0.50, 0.16], 4: [0.17, 0.16], 5: [0.17, 0.80], 6: [0.50, 0.80] };
/* Przyjęcie zagrywki: x / y według schematów trenera. MB = [która rola środkowego jest z przodu, x, y] */
const RECV = {
  1: { S: [0.92, 0.893], OH1: [0.73, 0.786], MB: ['MB1', 0.36, 0.591], OPP: [0.08, 0.627], OH2: [0.20, 0.786], L: [0.50, 0.822] },
  6: { S: [0.58, 0.37], OH1: [0.79, 0.786], MB: ['MB1', 0.93, 0.537], OPP: [0.66, 0.20], OH2: [0.12, 0.733], L: [0.36, 0.831] },
  5: { S: [0.22, 0.591], OH1: [0.49, 0.831], MB: ['MB2', 0.08, 0.502], OPP: [0.93, 0.564], OH2: [0.27, 0.769], L: [0.84, 0.822] },
  4: { S: [0.07, 0.431], OH1: [0.49, 0.742], MB: ['MB2', 0.17, 0.546], OPP: [0.88, 0.884], OH2: [0.22, 0.751], L: [0.75, 0.742] },
  3: { S: [0.64, 0.413], OH1: [0.16, 0.68], MB: ['MB2', 0.94, 0.502], OPP: [0.50, 0.884], OH2: [0.69, 0.706], L: [0.43, 0.733] },
  2: { S: [0.87, 0.413], OH1: [0.24, 0.689], MB: ['MB1', 0.08, 0.537], OPP: [0.375, 0.81], OH2: [0.53, 0.751], L: [0.80, 0.769] }
};
const MODES = [['zones', 'Strefy'], ['recv', 'Przyjęcie zagrywki'], ['serve', 'Nasza zagrywka'], ['play', 'Gra po przejściu']];
const CAP_DEFAULT = 'Linia końcowa i pole zagrywki';
const SX = x => 15 + x * 270;
const SY = y => 40 + y * 270;
const f1 = n => Math.round(n * 10) / 10;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const COURT = { built: false, svg: null, toks: {}, arrows: null, zones: null, cap: null, lock: null, edit: null, drag: null, lockTry: null, lastToast: 0 };

/* --- Podgląd zmian zawodników (ołówek na boisku) ---
   Tylko na tym urządzeniu: localStorage „podglad” = { p: { idZawodnika: rola }, base: { rola: idZawodnika } }.
   „base” to pierwszy skład trenera, z którego powstał podgląd: gdy trener go zmieni, podgląd znika.
   Nic z tego nie trafia do bazy ani do kopii zapasowej. */
const PV_KEY = 'podglad';
const PV = { p: null, base: null };
function pvRead() {
  PV.p = null; PV.base = null;
  const v = lsGet(PV_KEY, null);
  if (!isObj(v) || !isObj(v.p) || !isObj(v.base)) return;
  const p = {}, seen = new Set();
  for (const id of Object.keys(v.p)) {
    const s = v.p[id];
    if (SLOTS.indexOf(s) < 0 || seen.has(s)) return;
    seen.add(s);
    p[id] = s;
  }
  if (!seen.size) return;
  const base = {};
  SLOTS.forEach(s => { base[s] = typeof v.base[s] === 'string' ? v.base[s] : ''; });
  PV.p = p; PV.base = base;
}
function pvDrop() {
  PV.p = null; PV.base = null;
  UI.pvSel = null;
  try { localStorage.removeItem(PV_KEY); } catch (e) { /* brak */ }
}
/* Pierwszy skład z pominięciem usuniętych zawodników: rola -> id albo '' */
function normLU(lu) {
  const o = {};
  SLOTS.forEach(s => { const id = lu && lu[s]; o[s] = typeof id === 'string' && D.players[id] ? id : ''; });
  return o;
}
const sameLU = (a, b) => SLOTS.every(s => (a[s] || '') === (b[s] || ''));
function pvLineup() {
  const o = {};
  SLOTS.forEach(s => { o[s] = ''; });
  Object.keys(PV.p).forEach(id => { o[PV.p[id]] = id; });
  return o;
}
/* Skład widoczny na boisku: podgląd albo pierwszy skład trenera */
const courtLU = () => (PV.p ? pvLineup() : cfg('lineup'));
const pvCur = () => (PV.p ? pvLineup() : normLU(cfg('lineup')));
function pvStore(lu) {
  const base = normLU(cfg('lineup'));
  if (sameLU(lu, base)) { pvDrop(); return; }          // nic się nie różni: nie ma podglądu ani paska
  const p = {};
  SLOTS.forEach(s => { if (lu[s]) p[lu[s]] = s; });
  PV.p = p; PV.base = base;
  lsSet(PV_KEY, { p, base });
}
/* Dane drużyny są już wczytane z bazy (przed tym pusty skład nie znaczy, że trener go wyczyścił) */
function dataReady() {
  if (store.mode === 'local') return true;
  if (store.mode === 'shared') return !!(store.fresh.cfg && store.fresh.players);
  if (store.mode === 'supabase') return !!(SB.answered && SB.ses);
  return false;
}
/* Trener zmienił pierwszy skład albo usunął zawodnika z podglądu: podgląd znika */
function pvCheck() {
  if (!PV.p || !dataReady()) return;
  const changed = !sameLU(PV.base, normLU(cfg('lineup'))) || Object.keys(PV.p).some(id => !D.players[id]);
  if (!changed) return;
  pvDrop();
  toast('Trener zmienił pierwszy skład – podgląd wyczyszczony.');
}

function lineupInfo(R) {
  const z = {};
  ['S', 'OH1', 'MB1', 'OPP', 'OH2', 'MB2'].forEach(s => { z[s] = zoneOf(s, R); });
  const backMB = FRONT.indexOf(z.MB1) >= 0 ? 'MB2' : 'MB1';
  const frontMB = backMB === 'MB1' ? 'MB2' : 'MB1';
  const frontOH = FRONT.indexOf(z.OH1) >= 0 ? 'OH1' : 'OH2';
  const backOH = frontOH === 'OH1' ? 'OH2' : 'OH1';
  const sFront = FRONT.indexOf(z.S) >= 0;
  const server = Object.keys(z).find(s => z[s] === 1);
  return { z, backMB, frontMB, frontOH, backOH, sFront, server };
}
function validPt(c) { return Array.isArray(c) && c.length === 2 && isFinite(c[0]) && isFinite(c[1]); }
/* Pozycje przyjęcia z tabeli – jedyne źródło (boisko, animacja, zapis meczu) */
function recvDefault(R) {
  const t = RECV[R];
  const pos = { S: t.S.slice(), OH1: t.OH1.slice(), OH2: t.OH2.slice(), OPP: t.OPP.slice(), L: t.L.slice() };
  pos[t.MB[0]] = [t.MB[1], t.MB[2]];
  return pos;
}
/* --- Podgląd pozycji przyjęcia (kłódka) ---
   Ustawienie przyjęcia jest stałe: zawsze z tabeli (recvDefault). Przesunięte żetony to tylko
   podgląd w pamięci tej strony, osobno dla R1–R6: { R1: { rola: [x, y] } }.
   Nie trafia do localStorage ani do bazy; znika po odświeżeniu, wylogowaniu i przyciskach przywracania. */
const RKEYS = ['R1', 'R2', 'R3', 'R4', 'R5', 'R6'];
const RX = {};
const OLD_RX_KEYS = ['szkic_przyjecie', 'podglad_przyjecie'];   // klucze poprzedniej wersji, usuwane po starcie
const lsDel = k => { try { localStorage.removeItem(k); } catch (e) { /* brak */ } };
function rxDrop() { RKEYS.forEach(k => { delete RX[k]; }); }
const rxAny = () => RKEYS.some(k => RX[k]);
function samePos(a, b) {
  const ks = Object.keys(a);
  return ks.length === Object.keys(b).length &&
    ks.every(s => b[s] && Math.abs(a[s][0] - b[s][0]) < 5e-4 && Math.abs(a[s][1] - b[s][1]) < 5e-4);
}
/* Pozycje przyjęcia na boisku: tabela, a na niej podgląd z tego urządzenia */
function courtRecv(R) {
  const o = RX['R' + R];
  const pos = recvDefault(R);
  if (o) Object.keys(pos).forEach(s => { if (o[s]) pos[s] = o[s].slice(); });
  return pos;
}
/* Przesunięty żeton trafia tylko do podglądu w pamięci */
function rxMove(R, slot, pt) {
  const k = 'R' + R;
  const pos = courtRecv(R);
  pos[slot] = pt;
  if (samePos(pos, recvDefault(R))) delete RX[k]; else RX[k] = pos;
}

/* Pozycje 7 żetonów w danym trybie; „off” to żeton, którego nie ma na boisku */
function layoutFor(mode, R) {
  const info = lineupInfo(R);
  const pos = {};
  let liberoIn = mode !== 'zones';
  if (mode === 'serve' && info.z[info.backMB] === 1) liberoIn = false;   // środkowy zagrywa, zostaje
  if (mode === 'zones' || mode === 'serve') {
    Object.keys(info.z).forEach(s => {
      const zz = info.z[s];
      let x = ZC[zz][0], y = ZC[zz][1];
      if (mode === 'serve') {
        if (FRONT.indexOf(zz) >= 0) y = 0.10;
        if (zz === 1) { x = 0.86; y = 1.10; }
      }
      pos[s] = [x, y];
    });
    pos.L = pos[info.backMB].slice();
  } else if (mode === 'recv') {
    Object.assign(pos, courtRecv(R));
    pos[info.backMB] = pos.L.slice();
  } else {
    const fr = info.sFront ? 'S' : 'OPP';
    const bk = info.sFront ? 'OPP' : 'S';
    pos[info.frontOH] = [0.17, 0.12];
    pos[info.frontMB] = [0.50, 0.10];
    pos[fr] = [0.83, 0.12];
    pos.L = [0.17, 0.80];
    pos[info.backMB] = [0.17, 0.80];
    pos[info.backOH] = [0.50, 0.88];
    pos[bk] = [0.83, 0.80];
  }
  const zoneSlot = {};
  Object.keys(info.z).forEach(s => { zoneSlot[info.z[s]] = s; });
  if (liberoIn) zoneSlot[info.z[info.backMB]] = 'L';
  return { pos, off: liberoIn ? info.backMB : 'L', info, zoneSlot, liberoIn, mode, R };
}

/* Cele strzałek po przyjęciu */
function recvTargets(R) {
  const info = lineupInfo(R);
  const t = {};
  t.S = { to: [0.62, 0.05], kind: 'red', front: false };
  t[info.frontOH] = { to: R === 1 ? [0.93, 0.29] : [0.07, 0.29], kind: 'solid', front: true };
  t[info.frontMB] = { to: [0.45, 0.29], kind: 'solid', front: true };
  t[info.backOH] = { to: [0.45, 0.44], kind: 'dash', front: false };
  if (info.sFront) t.OPP = { to: [0.86, 0.44], kind: 'dash', front: false };
  else t.OPP = { to: R === 1 ? [0.07, 0.29] : [0.93, 0.29], kind: 'solid', front: true };
  return t;
}
function arrowPath(from, to) {
  const x0 = SX(from[0]), y0 = SY(from[1]), x2 = SX(to[0]), y2 = SY(to[1]);
  const dx = x2 - x0, dy = y2 - y0, L = Math.hypot(dx, dy);
  if (L < 30) return null;
  const bend = Math.min(26, 0.18 * L);
  let nx = -dy / L, ny = dx / L;
  const mx = (x0 + x2) / 2, my = (y0 + y2) / 2;
  const d2 = (x, y) => (x - 150) * (x - 150) + (y - 175) * (y - 175);
  if (d2(mx + nx, my + ny) < d2(mx - nx, my - ny)) { nx = -nx; ny = -ny; }   // łuk na zewnątrz
  const qx = mx + nx * bend, qy = my + ny * bend;
  const ux = qx - x0, uy = qy - y0, ul = Math.hypot(ux, uy) || 1;
  const sx = x0 + (ux / ul) * 21, sy = y0 + (uy / ul) * 21;
  return 'M' + f1(sx) + ' ' + f1(sy) + 'Q' + f1(qx) + ' ' + f1(qy) + ' ' + f1(x2) + ' ' + f1(y2);
}
function arrowsSVG(lay) {
  const t = recvTargets(lay.R);
  return Object.keys(t).map(s => {
    if (s === lay.off || !lay.pos[s]) return '';
    const d = arrowPath(lay.pos[s], t[s].to);
    if (!d) return '';
    const red = t[s].kind === 'red';
    return '<path class="arrow" d="' + d + '" stroke="' + (red ? '#d7192d' : '#0f1c2e') + '"' +
      (red ? '' : ' opacity="0.75"') + (t[s].kind === 'dash' ? ' stroke-dasharray="5 4"' : '') +
      ' marker-end="url(#' + (red ? 'ahRed' : 'ahDark') + ')"/>';
  }).join('');
}

function slotPersonName(slot) {
  const p = P(courtLU()[slot]);
  return p ? pname(p) : SLOT_NAME[slot];
}
function rulesCheck(lay) {
  const errs = [];
  const bad = new Set();
  const p = z => lay.pos[lay.zoneSlot[z]];
  const nm = z => slotPersonName(lay.zoneSlot[z]);
  [[4, 5], [3, 6], [2, 1]].forEach(pr => {
    const f = pr[0], b = pr[1];
    if (!(p(f)[1] < p(b)[1])) {
      errs.push(nm(f) + ' (strefa ' + f + ') musi stać bliżej siatki niż ' + nm(b) + ' (strefa ' + b + ').');
      bad.add(lay.zoneSlot[f]); bad.add(lay.zoneSlot[b]);
    }
  });
  [[4, 3], [3, 2], [5, 6], [6, 1]].forEach(pr => {
    const l = pr[0], r = pr[1];
    if (!(p(l)[0] < p(r)[0])) {
      errs.push(nm(l) + ' (strefa ' + l + ') musi stać bardziej w lewo niż ' + nm(r) + ' (strefa ' + r + ').');
      bad.add(lay.zoneSlot[l]); bad.add(lay.zoneSlot[r]);
    }
  });
  return { errs, bad };
}

function buildCourt() {
  const wrap = $('#courtWrap');
  const marker = (id, col) => '<marker id="' + id + '" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="4.5" markerHeight="4.5" orient="auto"><path d="M0 0L10 5L0 10z" fill="' + col + '"/></marker>';
  let zones = '';
  for (let z = 1; z <= 6; z++) zones += '<text class="zn" x="' + f1(SX(ZC[z][0])) + '" y="' + f1(SY(ZC[z][1])) + '">' + z + '</text>';
  let toks = '';
  SLOTS.forEach(s => {
    toks += '<g class="tok" data-slot="' + s + '" role="img" aria-label="' + esc(SLOT_NAME[s]) + '" style="transform:translate(150px,175px)">' +
      '<circle class="fr" r="28.5"/><circle class="ring" r="24"/>' +
      '<circle class="c" r="19" fill="' + SLOT_COLOR[s][0] + '"/><text y="1" fill="' + SLOT_COLOR[s][1] + '">' + SLOT_ABBR[s] + '</text></g>';
  });
  wrap.innerHTML =
    '<svg class="court" id="court" viewBox="0 0 300 350" role="group" aria-label="Boisko">' +
    '<defs>' + marker('ahRed', '#d7192d') + marker('ahDark', '#0f1c2e') + '</defs>' +
    '<rect width="300" height="350" rx="14" fill="#1a4f96"/>' +
    '<text class="net-lbl" x="150" y="22">Siatka · strona rywala</text>' +
    '<rect x="15" y="40" width="270" height="270" fill="#ef8a3a"/>' +
    '<rect x="15" y="40" width="270" height="90" fill="#e67d2e"/>' +
    '<line x1="15" y1="130" x2="285" y2="130" stroke="#fff" stroke-width="2"/>' +
    '<rect x="15" y="40" width="270" height="270" fill="none" stroke="#fff" stroke-width="2"/>' +
    '<rect x="6" y="33" width="288" height="7" fill="#0f1c2e"/><rect x="6" y="33" width="288" height="3" fill="#fff"/>' +
    '<g class="zones" aria-hidden="true">' + zones + '</g>' +
    '<g class="arrows" aria-hidden="true"></g>' +
    '<g class="toks">' + toks + '</g>' +
    '<text class="cap" x="150" y="334">' + CAP_DEFAULT + '</text>' +
    '</svg>' +
    '<button type="button" id="editbtn" data-act="pvedit" aria-pressed="false"></button>' +
    '<button type="button" id="lockbtn" data-act="lock"></button>';
  COURT.svg = $('#court');
  COURT.arrows = $('.arrows', COURT.svg);
  COURT.zones = $('.zones', COURT.svg);
  COURT.cap = $('.cap', COURT.svg);
  COURT.lock = $('#lockbtn');
  COURT.edit = $('#editbtn');
  $$('.tok', COURT.svg).forEach(g => { COURT.toks[g.dataset.slot] = g; });
  COURT.svg.addEventListener('click', e => {
    if (!UI.pvEdit) return;
    const g = e.target.closest && e.target.closest('.tok');
    if (g && !g.classList.contains('off')) pvTok(g.dataset.slot);
  });
  COURT.svg.addEventListener('keydown', e => {
    if (!UI.pvEdit || (e.key !== 'Enter' && e.key !== ' ')) return;
    const g = e.target.closest && e.target.closest('.tok');
    if (!g || g.classList.contains('off')) return;
    e.preventDefault();
    pvTok(g.dataset.slot);
  });
  COURT.svg.addEventListener('pointerdown', onCourtDown);
  COURT.svg.addEventListener('pointermove', onCourtMove);
  COURT.svg.addEventListener('pointerup', onCourtUp);
  COURT.svg.addEventListener('pointercancel', onCourtUp);
  COURT.svg.addEventListener('lostpointercapture', onCourtUp);
  COURT.built = true;
}

const isUnlocked = () => UI.lockOpen;

function drawCourt() {
  if (!COURT.built) buildCourt();
  const a = UI.anim;
  const lay = a ? a.lay : layoutFor(UI.mode, UI.rot);
  const checkOn = a ? a.stage === 1 : (UI.mode === 'zones' || UI.mode === 'recv');
  const rules = checkOn ? rulesCheck(lay) : { errs: [], bad: new Set() };
  const lu = courtLU();
  const ed = UI.pvEdit;
  if (UI.pvSel && (!ed || lay.off === UI.pvSel)) UI.pvSel = null;     // żeton zszedł z boiska (np. inny tryb)
  SLOTS.forEach(s => {
    const g = COURT.toks[s];
    const pp = lay.pos[s] || [0.5, 0.5];
    if (!g._drag) g.style.transform = 'translate(' + f1(SX(pp[0])) + 'px,' + f1(SY(pp[1])) + 'px)';
    const off = lay.off === s;
    g.classList.toggle('off', off);
    g.classList.toggle('err', rules.bad.has(s));
    g.classList.toggle('sel', UI.pvSel === s);
    if (off) g.setAttribute('aria-hidden', 'true'); else g.removeAttribute('aria-hidden');
    const p = P(lu[s]);
    const txt = p && hasNum(p) ? String(p.num).slice(0, 3) : SLOT_ABBR[s];
    const t = $('text', g);
    if (t.textContent !== txt) t.textContent = txt;
    if (ed && !off) {
      // tryb zmiany: żeton to przycisk wyboru (Tab, potem Enter albo Spacja)
      g.setAttribute('role', 'button');
      g.setAttribute('tabindex', '0');
      g.setAttribute('aria-pressed', UI.pvSel === s ? 'true' : 'false');
      g.setAttribute('aria-label', (p ? pname(p) + ' (' + SLOT_NAME[s] + ')' : SLOT_NAME[s] + ': nie przypisano'));
    } else {
      g.setAttribute('role', 'img');
      g.removeAttribute('tabindex');
      g.removeAttribute('aria-pressed');
      g.setAttribute('aria-label', p ? pname(p) : SLOT_NAME[s]);
    }
  });
  COURT.svg.classList.toggle('pvedit', ed);
  if (COURT.edit._on !== ed) {
    const el = 'Zmień zawodników na boisku (tylko podgląd)';
    COURT.edit.innerHTML = ed ? ICON.courtCheck : ICON.courtPencil;
    COURT.edit.classList.toggle('on', ed);
    COURT.edit.setAttribute('aria-pressed', ed ? 'true' : 'false');
    COURT.edit.setAttribute('aria-label', el);
    COURT.edit.title = el;
    COURT.edit._on = ed;
  }
  const showArrows = a ? a.arrows : UI.mode === 'recv';
  COURT.arrows.innerHTML = showArrows && !COURT.drag ? arrowsSVG(lay) : '';
  const zonesOn = !a && (UI.mode === 'zones' || UI.mode === 'serve');
  COURT.zones.style.display = zonesOn ? '' : 'none';
  const cap = a ? a.cap : CAP_DEFAULT;
  if (COURT.cap.textContent !== cap) COURT.cap.textContent = cap;
  COURT.cap.classList.toggle('stage', !!a);
  COURT.svg.classList.toggle('slow', !!(a && a.slow));
  const open = isUnlocked();
  // kłódka u każdego osobno; przeciąganie tylko w „Przyjęciu zagrywki”, przy otwartej kłódce i poza trybem ołówka
  COURT.svg.classList.toggle('dragok', UI.mode === 'recv' && open && !a && !ed);
  const lab = open ? 'Przesuwasz pozycje u siebie (podgląd) – kliknij, aby zablokować'
    : 'Pozycje zablokowane – kliknij, aby przesuwać u siebie';
  if (COURT.lock._lab !== lab) {
    COURT.lock.innerHTML = open ? ICON.lockOpen : ICON.lockClosed;
    COURT.lock.classList.toggle('open', open);
    COURT.lock.setAttribute('aria-label', lab);
    COURT.lock.title = lab;
    COURT.lock._lab = lab;
  }
  return { lay, rules };
}

function rotSegHTML() {
  return '<span class="lab" id="rotLab">Ustawienie</span><div class="seg rots" role="group" aria-labelledby="rotLab">' +
    ROT_ORDER.map(r => '<button type="button" data-act="rot" data-v="' + r + '" aria-pressed="' + (r === UI.rot) + '">R' + r + '</button>').join('') + '</div>';
}
function setupPanelHTML(lay, rules) {
  const R = UI.rot;
  const chipsM = MODES.map(m => '<button type="button" class="chip" data-act="mode" data-v="' + m[0] + '" aria-pressed="' + (m[0] === UI.mode) + '">' + m[1] + '</button>').join('');
  const who = z => esc(slotPersonName(lay.zoneSlot[z]));
  let h = '<div class="grp"><span class="lab" id="modeLab">Moment akcji</span><div class="pills" role="group" aria-labelledby="modeLab">' + chipsM + '</div></div>' +
    '<div class="pbtns"><button type="button" class="primary" data-act="play" title="przyjęcie → rozegranie → atak → powrót">' + ICON.playFill + 'Odtwórz akcję</button>' +
    '<button type="button" data-act="nextrot">Następny obrót →</button></div>' +
    '<section class="card info" aria-labelledby="infoH"><h3 id="infoH">R' + R + ' · rozgrywający w strefie ' + R + '</h3><dl>' +
    '<dt>Przód</dt><dd>' + who(4) + ' · ' + who(3) + ' · ' + who(2) + '</dd>' +
    '<dt>Tył</dt><dd>' + who(5) + ' · ' + who(6) + ' · ' + who(1) + '</dd>' +
    '<dt>Zagrywa</dt><dd>' + esc(slotPersonName(lay.info.server)) + '</dd></dl>';
  if (UI.mode === 'zones' || UI.mode === 'recv') {
    if (!rules.errs.length) h += '<div class="rules ok">' + ICON.ok + 'Ustawienie zgodne z przepisami.</div>';
    else h += '<div class="rules bad"><b>Błąd ustawienia</b> (zaznaczone na czerwono):<ul>' + rules.errs.map(e => '<li>' + esc(e) + '</li>').join('') + '</ul></div>';
  }
  if (UI.mode === 'recv' && !samePos(courtRecv(R), recvDefault(R))) h += '<button type="button" class="x" data-act="recvreset">Przywróć domyślne ustawienie przyjęcia</button>';
  return h + '</section>';
}

VIEWS.ustawienia = function () {
  const res = drawCourt();
  const a = UI.anim;
  const rules = a && a.stage === 1 ? res.rules : (a ? { errs: [], bad: new Set() } : res.rules);
  setOnce($('#rotSec'), rotSegHTML());
  $('#setupPanel').innerHTML = setupPanelHTML(res.lay, rules);
  setHTML($('#pvBar'), pvBarHTML());
  setHTML($('#pvPick'), pvPickHTML());
};
function setHTML(el, html) {
  if (!el || el._html === html) return;
  el.innerHTML = html;
  el._html = html;
  el.hidden = !html;
}
/* Pasek nad boiskiem, gdy podgląd różni się od pierwszego składu */
function pvBarHTML() {
  let h = '';
  // jeden pasek dla obu podglądów (ołówek i pozycje przyjęcia); przycisk czyści oba
  if (PV.p || rxAny()) {
    h += '<div class="pvbar"><span>Podgląd zmian – ustawienie drużyny się nie zmienia.</span>' +
      '<button type="button" data-act="pvreset">Wróć do ustawienia drużyny</button></div>';
  }
  return h;
}
/* Pod boiskiem: lista zawodników spoza boiska dla zaznaczonego żetonu */
function pvPickHTML() {
  if (!UI.pvEdit) return '';
  const s = UI.pvSel;
  if (!s) return '<p class="pvhint">Tryb zmiany: kliknij żeton, a potem drugi żeton albo zawodnika z listy.</p>';
  const lu = courtLU();
  const cur = P(lu[s]);
  const q = cur ? 'Kto zamiast: ' + plabel(cur) + ' (' + SLOT_NAME[s] + ')?' : 'Kto na pozycję: ' + SLOT_NAME[s] + '?';
  const used = new Set(SLOTS.map(x => lu[x]).filter(Boolean));
  const bench = players().filter(p => !used.has(p.id));
  const want = SLOT_POS[s];
  const fit = bench.filter(p => posList(p).indexOf(want) >= 0);
  const rest = bench.filter(p => posList(p).indexOf(want) < 0);
  const chip = p => {
    const ps = posList(p);
    return '<button type="button" class="chip" data-act="pvput" data-id="' + esc(p.id) + '">' + esc(plabel(p) + (ps.length ? ' · ' + ps.join(', ') : '')) + '</button>';
  };
  const grp = (label, arr) => '<span class="pvg">' + esc(label) + '</span>' + arr.map(chip).join('');
  let h = '<div class="pick pvpick" role="group" aria-label="' + esc(q) + '"><span class="q">' + esc(q) + '</span>' +
    '<span class="pvsub">Albo kliknij drugi żeton, żeby zamienić ich miejscami.</span>';
  if (!bench.length) h += '<span class="mut">Wszyscy zawodnicy są już na boisku.</span>';
  else if (fit.length) h += grp(want, fit) + (rest.length ? grp('Pozostali', rest) : '');
  else h += grp('Zawodnicy', rest);
  return h + '<button type="button" class="x" data-act="pvcancel">Anuluj</button></div>';
}
/* Klik (albo Enter / Spacja) w żeton w trybie zmiany */
function pvTok(slot) {
  if (!UI.pvEdit) return;
  pvCheck();
  const a = UI.pvSel;
  if (!a) UI.pvSel = slot;
  else if (a === slot) UI.pvSel = null;
  else {
    const lu = pvCur();
    const t = lu[a];
    lu[a] = lu[slot];
    lu[slot] = t;
    UI.pvSel = null;
    pvStore(lu);
  }
  renderView('ustawienia', true);
}
ACT.pvedit = () => {
  UI.pvEdit = !UI.pvEdit;
  UI.pvSel = null;
  renderView('ustawienia', true);
};
ACT.pvput = el => {
  pvCheck();
  const s = UI.pvSel, id = el.dataset.id;
  if (!UI.pvEdit || !s || !P(id)) return;
  const lu = pvCur();
  if (SLOTS.some(x => lu[x] === id)) return;
  lu[s] = id;
  UI.pvSel = null;
  pvStore(lu);
  UI.focus = COURT.toks[s];
  renderView('ustawienia', true);
};
ACT.pvcancel = () => {
  const s = UI.pvSel;
  UI.pvSel = null;
  if (s) UI.focus = COURT.toks[s];
  renderView('ustawienia', true);
};
ACT.pvreset = () => {
  pvDrop();
  rxDrop();
  UI.focus = '#editbtn';
  renderView('ustawienia', true);
};

/* --- animacja „Odtwórz całą akcję” (łącznie 10,9 s) --- */
function stopAnim() {
  const a = UI.anim;
  if (!a) return;
  a.timers.forEach(clearTimeout);
  UI.anim = null;
}
function startAnim() {
  stopAnim();
  const R = UI.rot;
  UI.mode = 'recv';
  const recv = layoutFor('recv', R);
  const tg = recvTargets(R);
  const a = { timers: [], stage: 1, lay: recv, arrows: true, slow: false, cap: '1. Przyjęcie zagrywki' };
  UI.anim = a;
  renderView('ustawienia', true);
  const at = (ms, fn) => a.timers.push(setTimeout(() => { if (UI.anim === a) fn(); }, ms));
  at(1800, () => {
    const pos = clone(recv.pos);
    pos.S = [0.62, 0.05];
    a.stage = 2; a.arrows = false; a.slow = true; a.cap = '2. Rozgrywający wbiega do siatki';
    a.lay = Object.assign({}, recv, { pos });
    drawCourt();
  });
  at(4400, () => {
    const pos = clone(a.lay.pos);
    Object.keys(tg).forEach(s => {
      if (s === 'S' || s === recv.off) return;
      pos[s] = [tg[s].to[0], tg[s].front ? 0.13 : 0.42];
    });
    a.stage = 3; a.cap = '3. Atakujący nabiegają do ataku';
    a.lay = Object.assign({}, recv, { pos });
    drawCourt();
  });
  at(7800, () => {
    a.stage = 4; a.cap = '4. Powrót na swoje pozycje';
    a.lay = layoutFor('play', R);
    UI.mode = 'play';
    renderView('ustawienia', true);
  });
  at(10900, () => {
    UI.anim = null;
    UI.mode = 'play';
    renderView('ustawienia', true);
  });
}

ACT.rot = el => { stopAnim(); UI.rot = +el.dataset.v; renderView('ustawienia', true); };
ACT.mode = el => { stopAnim(); UI.mode = el.dataset.v; renderView('ustawienia', true); };
ACT.nextrot = () => { stopAnim(); UI.rot = nextRot(UI.rot); renderView('ustawienia', true); };
ACT.play = () => startAnim();
ACT.lock = () => {
  UI.lockOpen = !UI.lockOpen;      // tylko blokada przesuwania; podgląd zostaje na boisku
  renderView('ustawienia', true);
};
/* Przywrócenie tabeli w bieżącym ustawieniu – od razu, tylko na tym urządzeniu */
ACT.recvreset = () => {
  delete RX['R' + UI.rot];
  UI.focus = '#lockbtn';
  renderView('ustawienia', true);
};

/* --- przeciąganie żetonów (tylko „Przyjęcie zagrywki” i otwarta kłódka) --- */
function svgPt(e) {
  const m = COURT.svg.getScreenCTM();
  if (!m) return null;
  const pt = COURT.svg.createSVGPoint();
  pt.x = e.clientX; pt.y = e.clientY;
  const p = pt.matrixTransform(m.inverse());
  return [(p.x - 15) / 270, (p.y - 40) / 270];
}
function onCourtDown(e) {
  const g = e.target.closest && e.target.closest('.tok');
  if (!g || g.classList.contains('off') || UI.mode !== 'recv' || UI.anim || UI.pvEdit) return;   // w trybie zmiany klik służy do wyboru
  if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
  if (!isUnlocked()) { COURT.lockTry = { x: e.clientX, y: e.clientY, id: e.pointerId }; return; }
  e.preventDefault();
  try { g.setPointerCapture(e.pointerId); } catch (err) { /* brak */ }
  COURT.drag = { g, slot: g.dataset.slot, id: e.pointerId, moved: false, x: 0, y: 0 };
  g._drag = true;
  g.classList.add('drag');
  COURT.arrows.innerHTML = '';
}
function onCourtMove(e) {
  const lt = COURT.lockTry;
  if (lt && e.pointerId === lt.id) {
    if (Math.hypot(e.clientX - lt.x, e.clientY - lt.y) > 8) {
      COURT.lockTry = null;
      if (Date.now() - COURT.lastToast > 3500) { COURT.lastToast = Date.now(); toast('Pozycje są zablokowane. Kliknij kłódkę, żeby je przesuwać.'); }
    }
    return;
  }
  const d = COURT.drag;
  if (!d || e.pointerId !== d.id) return;
  const p = svgPt(e);
  if (!p) return;
  d.x = clamp(p[0], -0.04, 1.10);
  d.y = clamp(p[1], 0.03, 1.15);
  d.moved = true;
  d.g.style.transform = 'translate(' + f1(SX(d.x)) + 'px,' + f1(SY(d.y)) + 'px)';
}
function onCourtUp(e) {
  if (COURT.lockTry && e.pointerId === COURT.lockTry.id) COURT.lockTry = null;
  const d = COURT.drag;
  if (!d || e.pointerId !== d.id) return;
  COURT.drag = null;
  d.g._drag = false;
  d.g.classList.remove('drag');
  if (d.moved) {
    // nic nie idzie do bazy ani do localStorage: tylko podgląd w pamięci tej strony
    const r3 = n => Math.round(n * 1000) / 1000;
    rxMove(UI.rot, d.slot, [r3(d.x), r3(d.y)]);
  }
  if (UI.tab === 'ustawienia') renderView('ustawienia', true);
}

/* =====================================================================
   ETAP 4: zakładka „Mecze”
   ===================================================================== */
const strip = d => { const o = clone(d) || {}; delete o.id; return o; };
const REC_Q = { neg: '-', poz: '+', perf: '#' };
const KIND_NAME = { rec: 'Przyjęcie', att: 'Atak', blk: 'Blok', srv: 'Zagrywka', def: 'Obrona' };
const VAL_NAME = {
  rec: { neg: 'Błąd', poz: 'Pozytywne', perf: 'Idealne' },
  att: { '+': '+1', '0': '0', '-': MINUS + '1' },
  blk: { pkt: 'Punktowy' },
  srv: { err: 'Błąd', poz: 'Pozytywna', as: 'As' },
  def: { pkt: '' }
};
/* Przyciski z panelem „kto?”. mid = sekcja „2. W trakcie akcji” (bez punktu, bez „Bez zawodnika”) */
const WHO = {
  att: { label: 'Atak', k: 'att', v: '+' },
  blk: { label: 'Blok', k: 'blk', v: 'pkt' },
  atte: { label: 'Błąd ataku', k: 'att', v: '-', alt: 'Błąd ataku' },
  attb: { label: 'Zablokowani', k: 'att', v: '-', alt: 'Zablokowani' },
  att0: { label: 'Atak w grze', k: 'att', v: '0', mid: true },
  def: { label: 'Obrona', k: 'def', v: 'pkt', mid: true }
};
const MISSING_ROLES = 'Przypisz zawodników do ról w zakładce Skład, żeby strona wiedziała, kto jest na boisku (obwódka) i kto zagrywa.';

const setsOf = m => (m && Array.isArray(m.sets) ? m.sets : []);
const arr = v => (Array.isArray(v) ? v : []);
const curSet = m => { const s = setsOf(m); return s[s.length - 1] || { r0: 1, s0: 0, ra: [], ps: [], sb: [] }; };
function setScore(set) {
  let a = 0, b = 0;
  arr(set.ra).forEach(p => { if (p.w === 1) a++; else if (p.w === 0) b++; });
  return [a, b];
}
/* Stan zawsze liczony od nowa z listy akcji seta, od r0 i s0 */
function setState(set) {
  let r = ROT_ORDER.indexOf(+set.r0) >= 0 ? +set.r0 : 1;
  let s = set.s0 ? 1 : 0;
  arr(set.ra).forEach(p => {
    if (p.w === 1) { if (!s) { r = nextRot(r); s = 1; } }
    else if (p.w === 0) s = 0;
  });
  return { r, s };
}
function lastN(set) {
  let n = 0;
  ['ra', 'ps', 'sb'].forEach(k => arr(set[k]).forEach(x => { if (+x.n > n) n = +x.n; }));
  return n;
}
function lastPointN(set) { const ra = arr(set.ra); return ra.length ? +ra[ra.length - 1].n || 0 : 0; }
function rallyPs(set) { const ln = lastPointN(set); return arr(set.ps).filter(x => (+x.n || 0) > ln); }
/* Wynik w setach z listy setów: [wygrane, przegrane] */
function setsResult(list) {
  let w = 0, l = 0;
  list.forEach(s => { const sc = setScore(s); if (sc[0] > sc[1]) w++; else if (sc[1] > sc[0]) l++; });
  return [w, l];
}
const matchResult = m => setsResult(setsOf(m));
/* W trwającym meczu w setach liczą się tylko sety skończone (bez bieżącego) */
const liveResult = m => setsResult(setsOf(m).slice(0, -1));
const resCls = r => (r[0] > r[1] ? ' win' : r[0] < r[1] ? ' loss' : '');
const setsTxt = list => list.map(s => setScore(s).join(':')).join(', ');
const matchDate = m => dayMon(m.date) || String(m.date || '');
function byMatchDesc(a, b) {
  const x = (a.date || '') + String(a.at || 0).padStart(15, '0');
  const y = (b.date || '') + String(b.at || 0).padStart(15, '0');
  return x < y ? 1 : x > y ? -1 : 0;
}
function activeMatch() {
  if (!canMatch()) return null;        // zapis meczu tylko dla trenera i statystyka
  const m = UI.am && D.matches[UI.am];
  return m && !m.done ? m : null;
}
function psTxt(x) { return ((KIND_NAME[x.k] || '') + ' ' + ((VAL_NAME[x.k] || {})[x.v] || '')).trim(); }
function autoPoint(k, v, alt) {
  if (k === 'rec' && v === 'neg') return { w: 0, y: 'Złe przyjęcie' };
  if (k === 'srv' && v === 'as') return { w: 1, y: 'As' };
  if (k === 'srv' && v === 'err') return { w: 0, y: 'Błąd zagrywki' };
  if (k === 'att' && v === '+') return { w: 1, y: 'Atak' };
  if (k === 'att' && v === '-') return { w: 0, y: alt || 'Błąd ataku' };
  if (k === 'blk' && v === 'pkt') return { w: 1, y: 'Blok' };
  return null;                         // atak w grze (0), pozytywne przyjęcie, obrona: bez punktu
}
/* Imię i inicjał nazwiska bez numeru, np. „Kasia Z.” */
function nshort(p) {
  if (!p) return 'Usunięty zawodnik';
  const parts = String(p.name || '').trim().split(/\s+/).filter(Boolean);
  return parts.length > 1 ? parts[0] + ' ' + parts[parts.length - 1].charAt(0) + '.' : (parts[0] || plabel(p));
}

/* Kto jest teraz na boisku (z libero za środkowego z tyłu, chyba że środkowy zagrywa) */
function onCourtSlots(m) {
  const st = setState(curSet(m));
  const info = lineupInfo(st.r);
  const lu = m.lu || {};
  let slots = ['S', 'OH1', 'MB1', 'OPP', 'OH2', 'MB2'];
  if (P(lu.L) && !(st.s === 1 && info.z[info.backMB] === 1)) slots = slots.map(s => (s === info.backMB ? 'L' : s));
  return slots;
}
/* Lista do panelu „kto?”: najpierw przód (strefy 4–3–2), potem tył z dopiskiem „2. linia” */
function whoOptions(m, wk) {
  const st = setState(curSet(m));
  const info = lineupInfo(st.r);
  const lu = m.lu || {};
  const zOrder = { 4: 0, 3: 1, 2: 2, 5: 3, 6: 4, 1: 5 };
  const zone = s => (s === 'L' ? info.z[info.backMB] : info.z[s]);
  const isFront = s => FRONT.indexOf(zone(s)) >= 0;
  const six = ['S', 'OH1', 'MB1', 'OPP', 'OH2', 'MB2'];
  let fr, bk = [];
  if (wk.k === 'def') {
    // obrona: wszyscy na boisku, z libero
    const on = onCourtSlots(m);
    fr = on.filter(isFront);
    bk = on.filter(s => !isFront(s));
  } else if (wk.k === 'blk') fr = six.filter(isFront);
  else {
    // atak: bez rozgrywającego z przodu, bez libero i środkowego z tyłu
    fr = six.filter(s => isFront(s) && s !== 'S');
    bk = [info.backOH].concat(info.sFront ? ['OPP'] : []);
  }
  const byZone = (a, b) => zOrder[zone(a)] - zOrder[zone(b)];
  const out = [];
  fr.sort(byZone).forEach(s => { const p = P(lu[s]); if (p) out.push({ p, front: true }); });
  bk.sort(byZone).forEach(s => { const p = P(lu[s]); if (p) out.push({ p, front: false }); });
  return out;
}

/* Zapis jednego kliknięcia: akcja zawodnika i/lub punkt, wspólny numer n */
function addEntry(o) {
  const m0 = activeMatch();
  if (!m0) return;
  const id = m0.id;
  const m = strip(m0);
  if (!m.sets || !m.sets.length) m.sets = [{ r0: 1, s0: 0, ra: [], ps: [], sb: [] }];
  const set = m.sets[m.sets.length - 1];
  set.ra = arr(set.ra); set.ps = arr(set.ps); set.sb = arr(set.sb);
  if (o.replaceRally) {
    const ln = lastPointN(set);
    let same = false;
    set.ps = set.ps.filter(x => {
      const inRally = (+x.n || 0) > ln && x.k === o.replaceRally;
      if (inRally && x.p === o.p && x.v === o.v) same = true;
      return !inRally;
    });
    if (same && !(o.w === 0 || o.w === 1)) {       // ponowne kliknięcie odznacza
      UI.who = null;
      put('matches', id, m);
      refresh();
      return;
    }
  }
  const n = lastN(set) + 1;
  const st = setState(set);
  if (o.p && o.k) set.ps.push({ p: o.p, k: o.k, v: o.v, n });
  const isPoint = o.w === 0 || o.w === 1;
  if (isPoint) {
    const pt = { r: st.r, s: st.s, w: o.w, y: o.y || '', n };
    if (!st.s) {
      const recs = rallyPs(set).filter(x => x.k === 'rec');
      const rec = recs[recs.length - 1];
      if (rec && REC_Q[rec.v]) pt.q = REC_Q[rec.v];
    }
    set.ra.push(pt);
  }
  if (!isPoint && !(o.p && o.k)) return;
  UI.who = null;
  put('matches', id, m);
  if (isPoint) toast((o.w ? 'Punkt dla nas' : 'Punkt dla rywala') + (o.y ? ': ' + o.y : ''));
  else toast(plabel(P(o.p)) + ': ' + psTxt(o));
  refresh();
}
function recordPS(p, k, v, alt, extra) {
  addEntry(Object.assign({ p, k, v }, autoPoint(k, v, alt) || {}, extra || {}));
}

function mfHTML() {
  const rivals = Object.values(D.rivals).map(r => String(r.name || '')).filter(Boolean).sort((a, b) => a.localeCompare(b, 'pl'));
  return '<form id="mf" class="form" autocomplete="off" aria-label="Nowy mecz"><div class="fgrid">' +
    '<label>Rywal<input id="mfOpp" name="opp" required maxlength="80" list="rivList" placeholder="np. SP 123"></label>' +
    '<label>Data<input name="date" type="date" value="' + today() + '"></label>' +
    '<label>Zaczynamy w<select name="r">' + ROT_ORDER.map(r => '<option value="' + r + '">R' + r + '</option>').join('') + '</select></label>' +
    '<label>Pierwsza zagrywka<select name="s"><option value="0">Rywal (przyjmujemy)</option><option value="1">My</option></select></label>' +
    '</div><datalist id="rivList">' + rivals.map(n => '<option value="' + esc(n) + '"></option>').join('') + '</datalist>' +
    '<div class="fbtns"><button type="submit" class="btn primary">Zacznij mecz</button>' +
    '<button type="button" class="x mutx" data-act="mfclose">Anuluj</button></div></form>';
}

/* Lista meczów: trwające (granatowe karty) i zakończone (wiersze-linki do szczegółów) */
function listHTML(selId) {
  let h = UI.mfOpen ? mfHTML() : '';
  const all = Object.values(D.matches);
  const open = all.filter(m => !m.done).sort(byMatchDesc);
  const edit = canMatch();
  open.forEach(m => {
    const sets = setsOf(m);
    const sc = setScore(curSet(m));
    const ds = liveResult(m);
    h += '<div class="livec"><a class="livec-main" href="#mecz/' + esc(m.id) + '"' + (m.id === selId ? ' aria-current="true"' : '') + '>' +
      '<span class="livec-txt"><span class="ltag"><i></i>W trakcie</span><b>' + esc('vs ' + m.opp + ' · set ' + (sets.length || 1)) + '</b>' +
      '<span class="livec-sub">' + esc(matchDate(m) + ' · w setach ' + ds[0] + ':' + ds[1]) + '</span></span>' +
      '<span class="livec-sc num">' + sc[0] + ':' + sc[1] + '</span></a>' +
      (edit ? '<button type="button" class="btn-y" data-act="mcont" data-id="' + esc(m.id) + '">Kontynuuj</button>'
        : '<button type="button" class="btn-y" data-act="mwatch" data-id="' + esc(m.id) + '">Podgląd</button>') + '</div>';
  });
  const done = all.filter(m => m.done).sort(byMatchDesc);
  if (!done.length) {
    h += edit ? '<p class="empty">Nie ma jeszcze zakończonych meczów. Kliknij <b>Nowy mecz</b>, żeby zacząć.</p>'
      : '<p class="empty">Nie ma jeszcze zakończonych meczów.</p>';
  } else {
    h += '<span class="lab" id="doneLab">Zakończone</span><nav class="card mrows" aria-labelledby="doneLab">' + done.map(m => {
      const r = matchResult(m);
      const st = setsTxt(setsOf(m));
      return '<a class="mrow" href="#mecz/' + esc(m.id) + '"' + (m.id === selId ? ' aria-current="true"' : '') + '>' +
        '<span class="res' + resCls(r) + '">' + r[0] + ':' + r[1] + '</span>' +
        '<span class="mrow-t"><b>' + esc(m.opp) + '</b><span>' + esc(matchDate(m) + (st ? ' · ' + st : '')) + '</span></span>' + ICON.chev + '</a>';
    }).join('') + '</nav>';
  }
  return h;
}

/* Szczegóły meczu (#mecz/<id>) */
function detailHTML(m) {
  const sets = setsOf(m);
  const live = !m.done;
  const r = live ? liveResult(m) : matchResult(m);
  const pill = live ? '<span class="rpill live">W trakcie</span>'
    : r[0] > r[1] ? '<span class="rpill win">Wygrana</span>'
      : r[0] < r[1] ? '<span class="rpill loss">Przegrana</span>' : '<span class="rpill">Remis</span>';
  let h = '<div class="stack"><section class="mdh" aria-labelledby="mdhH"><h3 id="mdhH" class="sr">' + esc('Mecz z ' + m.opp + ', ' + matchDate(m)) + '</h3>' +
    '<a class="back" href="#mecz">' + ICON.back + 'Mecze</a>' +
    '<div class="mdh-sc"><div class="side"><span class="nm">My</span><span class="bn">' + r[0] + '</span></div>' +
    '<div class="mid">' + pill + '<span>' + esc(matchDate(m)) + '</span></div>' +
    '<div class="side r"><span class="nm">' + esc(m.opp) + '</span><span class="bn">' + r[1] + '</span></div></div></section>';
  if (sets.length) {
    h += '<div class="setgrid">' + sets.map((s, i) => {
      const sc = setScore(s);
      return '<div class="settile' + resCls(sc) + '"><span>Set ' + (i + 1) + '</span><b>' + sc[0] + ':' + sc[1] + '</b></div>';
    }).join('') + '</div>';
  }
  const S = teamStats([m]);
  const T = psTotals(S.pss);
  const worst = worstRot(S.rs);
  h += '<div class="mdcols"><section class="card" aria-labelledby="skH"><h3 id="skH">W skrócie</h3><div class="short3">' +
    '<div><b class="c-blue">' + pct(S.rw, S.rn) + '</b><span>side-out</span></div>' +
    '<div><b class="c-brk">' + pct(S.sw, S.sn) + '</b><span>break</span></div>' +
    '<div><b>' + T.srv.as + '</b><span>asy</span></div></div>' +
    (worst ? '<p class="warnbox">Najwięcej punktów straciliśmy w R' + worst.r + ' (<b>' + sgn(worst.b) + '</b>)</p>' : '') + '</section>';
  const rows = playerStats(S.pss).sort((a, b) => b.pts - a.pts || numKey(a.p) - numKey(b.p)).slice(0, 3);
  if (S.pss.length && rows.length) {
    h += '<section class="card" aria-labelledby="tpH"><h3 id="tpH">Najwięcej punktów</h3>' + rows.map((x, i) =>
      '<div class="toprow"><span class="rk' + (i === 0 ? ' r1' : '') + '">' + (i + 1) + '</span><b class="who">' + esc(pshort(x.p)) + '</b><span><b>' + x.pts + '</b> pkt</span></div>').join('') + '</section>';
  }
  h += '</div><div class="mdacts">';
  const clips = Object.values(D.clips).filter(c => c && c.match === m.id);
  if (clips.length) {
    const ids = new Set(clips.map(c => c.id));
    const nc = Object.values(D.comments).filter(x => isCom(x) && ids.has(x.clip)).length;
    h += '<a class="card linkrow" href="#highlights" data-act="mclips" data-id="' + esc(m.id) + '"><span class="lic">' + ICON.playSm + '</span>' +
      '<span class="lt"><b>Filmy z meczu</b><span>' + plural(clips.length, 'film', 'filmy', 'filmów') + ' · ' + plural(nc, 'komentarz', 'komentarze', 'komentarzy') + '</span></span>' + ICON.chev + '</a>';
  }
  if (live) {
    h += canMatch() ? '<button type="button" class="btn primary wide" data-act="mcont" data-id="' + esc(m.id) + '">Kontynuuj mecz</button>'
      : '<button type="button" class="btn wide" data-act="mwatch" data-id="' + esc(m.id) + '">Podgląd meczu</button>';
  }
  h += '<button type="button" class="btn navyb wide" data-act="mallstats" data-id="' + esc(m.id) + '">Wszystkie statystyki meczu' + ICON.right + '</button>';
  if (canMatch()) h += '<button type="button" class="x" data-act="mdel" data-id="' + esc(m.id) + '" data-cf>Usuń mecz</button>';
  return h + '</div></div>';
}

/* Dziennik „Ostatnie akcje”: jeden wiersz na kliknięcie (wspólne n), z wynikiem po akcji */
function logHTML(set) {
  const by = {};
  const ent = n => by[n] || (by[n] = { n, pt: null, ps: [], sb: [] });
  arr(set.ra).forEach(p => { ent(+p.n || 0).pt = p; });
  arr(set.ps).forEach(x => ent(+x.n || 0).ps.push(x));
  arr(set.sb).forEach(x => ent(+x.n || 0).sb.push(x));
  const list = Object.keys(by).map(k => by[k]).sort((a, b) => a.n - b.n);
  let a = 0, b = 0;
  const items = [];
  list.forEach(e => {
    const parts = [];
    if (e.pt) {
      const p = e.pt;
      if (p.w === 1) a++; else if (p.w === 0) b++;
      const q = p.q === '!' || p.q === '-' ? MINUS : p.q;
      const why = p.y || (p.w ? 'Punkt dla nas' : 'Punkt dla rywala');
      const who = e.ps.map(x => pshort(P(x.p))).join(', ');
      parts.push(esc('R' + p.r + ' · ' + (p.s ? 'zagrywka' : 'przyjęcie' + (q ? ' ' + q : '')) + ' · ') + '<b>' + esc(why) + '</b>' + (who ? ' ' + esc(who) : ''));
    } else {
      e.ps.forEach(x => parts.push(esc(plabel(P(x.p)) + ' · ' + psTxt(x))));
    }
    e.sb.forEach(x => parts.push('<b>Zmiana:</b> ' + esc(plabel(P(x.in)) + ' za ' + plabel(P(x.out)) + ' (' + (SLOT_NAME[x.slot] || '') + ')')));
    if (!parts.length) return;
    items.push({ t: parts.join('<br>'), sc: a + ':' + b, cls: e.pt ? (e.pt.w === 1 ? ' w' : e.pt.w === 0 ? ' l' : '') : '' });
  });
  items.reverse();
  const head = '<section class="card logc" aria-labelledby="logH"><h3 id="logH">Ostatnie akcje</h3>';
  if (!items.length) return head + '<p class="lognone">W tym secie nie ma jeszcze akcji.</p></section>';
  return head + '<ul class="logl">' + items.slice(0, 8).map(i =>
    '<li><span>' + i.t + '</span><span class="sc' + i.cls + '">' + i.sc + '</span></li>').join('') + '</ul></section>';
}

function qButtons(act, id, cur, defs) {
  return defs.map(d => {
    const on = !!(cur && cur.v === d[0]);
    return '<button type="button" class="' + (d[2] || '') + '" data-act="' + act + '" data-id="' + esc(id) + '" data-v="' + d[0] + '" aria-pressed="' + on + '">' + d[1] + '</button>';
  }).join('');
}
function whoPanel(m) {
  const w = WHO[UI.who];
  const opts = whoOptions(m, w);
  const q = w.label + ': kto?';
  return '<div class="pick" role="group" aria-label="' + esc(q) + '"><span class="q">' + esc(q) + '</span>' +
    '<button type="button" class="x mutx qx" data-act="whocancel">Anuluj</button><div class="pick-row">' +
    opts.map(o => '<button type="button" class="chip' + (o.front ? ' front' : '') + '" data-act="who" data-id="' + esc(o.p.id) + '">' +
      esc(pshort(o.p)) + (o.front ? '' : ' <small>· 2. linia</small>') + '</button>').join('') +
    (w.mid ? '' : '<button type="button" class="chip" data-act="who" data-id="">Bez zawodnika</button>') +
    '</div>' +
    (!opts.length ? '<span class="pick-note">' + MISSING_ROLES + '</span>' : '') +
    (w.mid ? '<span class="pick-note">Wybór osoby od razu zapisuje akcję. ' + esc(w.label) + ' nie zmienia wyniku.</span>' : '') + '</div>';
}
function endBtns(defs, cls, extra, labId) {
  return '<div class="bigs' + extra + '" role="group" aria-labelledby="' + labId + '">' + defs.map(d =>
    '<button type="button" class="' + cls + (UI.who === d[0] ? ' wait' : '') + '" data-act="end" data-v="' + d[0] + '"' +
    (WHO[d[0]] ? ' aria-expanded="' + (UI.who === d[0]) + '"' : '') + '>' + d[1] + '</button>').join('') + '</div>';
}
function subPanel(m) {
  const lu = m.lu || {};
  if (UI.sub.step === 1) {
    const on = SLOTS.filter(s => P(lu[s]));
    return '<div class="pick subp" role="group" aria-label="Kto schodzi?"><span class="q">Kto schodzi?</span>' +
      '<button type="button" class="x mutx qx" data-act="subcancel">Anuluj</button><div class="pick-row">' +
      on.map(s => '<button type="button" class="chip" data-act="subout" data-slot="' + s + '">' + esc(pshort(P(lu[s])) + ' · ' + SLOT_NAME[s]) + '</button>').join('') +
      '</div>' + (on.length ? '' : '<span class="pick-note">' + MISSING_ROLES + '</span>') + '</div>';
  }
  const slot = UI.sub.slot;
  const out = P(lu[slot]);
  const used = new Set(SLOTS.map(s => lu[s]).filter(Boolean));
  const bench = players().filter(p => !used.has(p.id));
  const q = 'Kto wchodzi za ' + pshort(out) + ' (' + SLOT_NAME[slot] + ')?';
  return '<div class="pick subp" role="group" aria-label="' + esc(q) + '"><span class="q">' + esc(q) + '</span><div class="pick-row">' +
    (bench.length ? bench.map(p => {
      const ps = posList(p);
      return '<button type="button" class="chip" data-act="subin" data-id="' + esc(p.id) + '">' + esc(pshort(p) + (ps.length ? ' · ' + ps.join(', ') : '')) + '</button>';
    }).join('') : '<span class="pick-note">Brak zawodników na ławce. Dodaj ich w zakładce Skład.</span>') +
    '</div><button type="button" class="x mutx" data-act="subback">Wstecz</button>' +
    '<button type="button" class="x mutx" data-act="subcancel">Anuluj</button></div>';
}

/* Granatowa tablica wyniku; ro = podgląd bez przycisków meczu */
function boardHTML(m, ro) {
  const set = curSet(m);
  const sc = setScore(set);
  const sets = setsOf(m);
  const ds = liveResult(m);
  const prev = setsTxt(sets.slice(0, -1));
  let h = '<section class="board" aria-labelledby="bdH"><h3 id="bdH" class="sr">Tablica wyniku</h3>' +
    '<div class="b-top"><span class="ltag"><i></i>Mecz w trakcie</span><span class="b-vs">' + esc('vs ' + m.opp + ' · ' + matchDate(m)) + '</span></div>' +
    '<div class="b-sc"><div class="b-side"><span class="b-t">My</span><span class="bn">' + sc[0] + '</span></div>' +
    '<div class="b-mid"><span class="bset">Set ' + (sets.length || 1) + '</span><span>' + ds[0] + ' : ' + ds[1] + ' w setach</span>' +
    (prev ? '<span>' + esc(prev) + '</span>' : '') + '</div>' +
    '<div class="b-side r"><span class="b-t">' + esc(m.opp) + '</span><span class="bn">' + sc[1] + '</span></div></div>';
  if (!ro) {
    h += '<div class="b-btns"><button type="button" class="ghost" data-act="nsettoggle" aria-expanded="' + !!UI.nset + '">Następny set</button>' +
      '<button type="button" class="endb" data-act="mend" data-cf data-confirm="Na pewno zakończyć?">Zakończ mecz</button>' +
      '<button type="button" class="cancelb" data-act="mcancel" data-cf data-confirm="Usunąć cały mecz?">Anuluj mecz</button></div>';
  }
  return h + '</section>';
}
function stateHTML(m, btn) {
  const st = setState(curSet(m));
  const info = lineupInfo(st.r);
  const server = P((m.lu || {})[info.server]);
  return '<section class="card mstate" aria-label="Stan akcji"><span class="rbox">R' + st.r + '</span><span class="st"><strong>' + (st.s ? 'Zagrywamy' : 'Przyjmujemy') + '</strong>' +
    '<span>' + esc(st.s ? 'zagrywa ' + (server ? nshort(server) : SLOT_NAME[info.server]) : 'zagrywa rywal') + '</span></span>' + btn + '</section>';
}

function liveHTML(m) {
  const set = curSet(m);
  const st = setState(set);
  const nset = setsOf(m).length || 1;
  const lu = m.lu || {};
  const info = lineupInfo(st.r);
  const server = P(lu[info.server]);
  const rally = rallyPs(set);
  let h = boardHTML(m, false);
  if (UI.nset) {
    h += '<form id="nsf" class="form nsform" data-norestore aria-label="Następny set"><div class="fgrid">' +
      '<label>Zaczynamy w<select id="nsR" name="r">' + ROT_ORDER.map(r => '<option value="' + r + '"' + (r === st.r ? ' selected' : '') + '>R' + r + '</option>').join('') + '</select></label>' +
      '<label>Pierwsza zagrywka<select name="s"><option value="0">Rywal</option><option value="1">My</option></select></label>' +
      '</div><div class="fbtns"><button type="submit" class="btn primary">Zacznij set ' + (nset + 1) + '</button>' +
      '<button type="button" class="x mutx" data-act="nsettoggle">Anuluj</button></div></form>';
  }
  h += '<div class="live-grid"><div class="live-main">' + stateHTML(m, '<button type="button" class="sec" data-act="showrot">Pokaż ustawienie</button>');

  // 1. Przyjęcie albo zagrywka
  h += '<section class="card msec" aria-labelledby="s1H">';
  if (!st.s) {
    h += '<h3 id="s1H"><span class="n">1.</span> Przyjęcie – kto i jak?</h3>';
    const rp = recvDefault(st.r);
    const rows = ['OH1', 'OH2', 'L'].filter(s => P(lu[s])).sort((a, b) => rp[a][0] - rp[b][0]);
    if (!rows.length) h += '<p class="mut small">' + MISSING_ROLES + '</p>';
    rows.forEach(s => {
      const p = P(lu[s]);
      const cur = rally.filter(x => x.k === 'rec' && x.p === p.id).pop();
      h += '<div class="qrow"><span class="qname">' + esc(pshort(p)) + (s === 'L' ? ' <small>· libero</small>' : '') + '</span>' +
        '<div class="q3" role="group" aria-label="' + esc('Przyjęcie: ' + pshort(p)) + '">' +
        qButtons('qrec', p.id, cur, [['neg', 'Błąd', 'qb-bad'], ['poz', 'Pozytywne'], ['perf', 'Idealne', 'qb-good']]) + '</div></div>';
    });
  } else {
    h += '<h3 id="s1H"><span class="n">1.</span> Zagrywka</h3>';
    const cur = server && rally.filter(x => x.k === 'srv' && x.p === server.id).pop();
    h += '<div class="qrow"><span class="qname">' + esc(server ? pshort(server) : SLOT_NAME[info.server]) + ' <small>· zagrywa</small></span>' +
      '<div class="q3" role="group" aria-label="Zagrywka">' +
      qButtons('qsrv', server ? server.id : '', cur, [['err', 'Błąd', 'qb-bad'], ['poz', 'Pozytywna'], ['as', 'As', 'qb-good']]) + '</div></div>';
  }
  h += '</section>';

  // 2. W trakcie akcji: atak w grze i obrona (bez punktu)
  h += '<section class="card msec" aria-labelledby="s2H"><h3 id="s2H"><span class="n">2.</span> W trakcie akcji</h3><div class="two inact">' +
    '<button type="button" data-act="end" data-v="att0" aria-pressed="' + (UI.who === 'att0') + '">Atak w grze <small>(0)</small></button>' +
    '<button type="button" data-act="end" data-v="def" aria-pressed="' + (UI.who === 'def') + '">Obrona</button></div>';
  if (UI.who === 'att0' || UI.who === 'def') h += whoPanel(m);
  h += '</section>';

  // 3. Jak skończyła się akcja
  h += '<section class="card msec" aria-labelledby="s3H"><h3 id="s3H"><span class="n">3.</span> Jak skończyła się akcja?</h3>' +
    '<span class="elab g" id="eUs">Punkt dla nas</span>' + endBtns([['att', 'Atak'], ['blk', 'Blok'], ['rivErr', 'Błąd rywala']], 'b-good', '', 'eUs');
  if (UI.who === 'att' || UI.who === 'blk') h += whoPanel(m);
  h += '<span class="elab r" id="eThem">Punkt dla rywala</span>' + endBtns([['atte', 'Błąd ataku'], ['attb', 'Zablokowani'], ['rivAtt', 'Atak rywala'], ['other', 'Inny błąd']], 'b-bad', ' b4', 'eThem');
  if (UI.who === 'atte' || UI.who === 'attb') h += whoPanel(m);
  h += '<span class="elab" id="eNd">Bez szczegółów</span><div class="two nodet" role="group" aria-labelledby="eNd">' +
    '<button type="button" class="nd-g" data-act="pt" data-v="1">+1 Punkt dla nas</button>' +
    '<button type="button" class="nd-r" data-act="pt" data-v="0">+1 Punkt dla rywala</button></div></section>';

  // Prawa kolumna (komputer) albo dół (telefon): Cofnij, Zmiana, Ostatnie akcje
  const nsb = arr(set.sb).length;
  h += '</div><div class="live-side"><div class="two side2">' +
    '<button type="button" data-act="undo" title="Cofnij ostatnią akcję"' + (lastN(set) ? '' : ' disabled') + '>' + ICON.undo + 'Cofnij</button>' +
    '<button type="button" data-act="subtoggle" aria-expanded="' + !!UI.sub + '" title="Zmiana zawodnika' + (nsb ? ' · ' + nsb + ' w secie' : '') + '">Zmiana</button></div>';
  if (UI.sub) h += subPanel(m);
  h += logHTML(set) + '</div></div>';
  return h;
}

/* Podgląd trwającego meczu tylko do odczytu: tablica wyniku, stan i dziennik */
function watchHTML(m) {
  return boardHTML(m, true) + '<div class="live-grid"><div class="live-main">' +
    stateHTML(m, '<button type="button" class="sec" data-act="mwatchclose">Wróć do listy</button>') +
    '</div><div class="live-side">' + logHTML(curSet(m)) + '</div></div>';
}

let mqDesk = null;
const isDesk = () => !!(mqDesk && mqDesk.matches);
VIEWS.mecz = function () {
  const sec = $('#v-mecz');
  const box = $('#b-mecz');
  const plus = $('#plusm');
  if (!canMatch()) UI.mfOpen = false;
  let sel = UI.mdet;
  if (sel && !D.matches[sel]) {
    if (!dataReady()) { box.innerHTML = '<p class="empty">Wczytywanie meczu…</p>'; plus.hidden = true; return; }
    // nieistniejący albo usunięty mecz: powrót do listy z komunikatem
    UI.mdet = sel = null;
    toast('Nie ma takiego meczu.');
    setTimeout(() => { if (UI.tab === 'mecz' && /^#mecz\//.test(location.hash)) replaceHash('mecz'); }, 0);
  }
  const m = activeMatch();
  const w = !canMatch() && UI.watch && D.matches[UI.watch];
  if (w && w.done) UI.watch = null;
  const live = !sel && m;
  const watching = !sel && !live && w && !w.done;
  sec.classList.toggle('is-live', !!(live || watching));
  sec.classList.toggle('det-open', !!sel);
  plus.hidden = !canMatch() || !!m || !!watching;
  setPlus(plus, UI.mfOpen);
  if (live) { box.innerHTML = liveHTML(m); return; }
  if (watching) { box.innerHTML = watchHTML(w); return; }
  // lista; na komputerze obok szczegóły wybranego (bez adresu: najnowszy zakończony)
  let det = sel;
  if (!det && isDesk()) {
    const all = Object.values(D.matches).sort(byMatchDesc);
    const d0 = all.find(x => x.done) || all[0];
    det = d0 ? d0.id : null;
  }
  box.innerHTML = '<div class="mx' + (sel ? ' has-sel' : '') + '"><div class="mx-list">' + listHTML(det) + '</div>' +
    '<div class="mx-det">' + (det ? detailHTML(D.matches[det]) : '') + '</div></div>';
};
ACT.mwatch = el => {
  UI.watch = el.dataset.id;
  if (UI.mdet) go('mecz'); else refresh();
};
ACT.mwatchclose = () => { UI.watch = null; refresh(); };

ACT.plusm = () => {
  UI.mfOpen = !UI.mfOpen;
  if (UI.mfOpen) UI.focus = '#mfOpp';
  refresh();
};
ACT.mfclose = () => { UI.mfOpen = false; UI.focus = '#plusm'; refresh(); };
SUB.mf = f => {
  const opp = f.opp.value.trim();
  if (!opp) { f.opp.focus(); return; }
  const lu = {};
  const base = cfg('lineup');
  SLOTS.forEach(s => { if (base[s] && D.players[base[s]]) lu[s] = base[s]; });
  const id = uid();
  put('matches', id, {
    opp, date: f.date.value || today(), at: Date.now(), done: false, lu,
    sets: [{ r0: +f.r.value || 1, s0: f.s.value === '1' ? 1 : 0, ra: [], ps: [], sb: [] }]
  });
  setAm(id);
  UI.mfOpen = false; UI.who = null; UI.sub = null; UI.nset = false;
  UI.noRestore = 'mf';
  if (UI.mdet) go('mecz'); else refresh();
};
ACT.mcont = el => {
  setAm(el.dataset.id);
  UI.who = null; UI.sub = null; UI.nset = false;
  if (UI.mdet) go('mecz'); else refresh();
};
ACT.mdel = el => {
  if (!canMatch()) return;
  const id = el.dataset.id;
  if (UI.am === id) setAm(null);
  if (UI.watch === id) UI.watch = null;
  if (UI.stM === id) UI.stM = '';
  const back = UI.mdet === id;
  if (back) UI.mdet = null;            // własne usunięcie: bez komunikatu „Nie ma takiego meczu.”
  del('matches', id);
  if (back) replaceHash('mecz');
};
/* „Wszystkie statystyki meczu”: Statystyki z tym meczem i wszystkimi zawodnikami */
ACT.mallstats = el => { UI.stM = el.dataset.id; UI.stP = ''; UI.stOpen = null; go('statystyki'); };
/* „Filmy z meczu”: link otwiera Filmy z filtrem tego meczu */
ACT.mclips = el => { UI.hmatch = el.dataset.id; UI.hfilter = ''; };
ACT.showrot = () => {
  const m = activeMatch();
  if (!m) return;
  stopAnim();
  UI.rot = setState(curSet(m)).r;
  UI.mode = 'recv';
  go('ustawienia');
};
ACT.qrec = el => {
  const v = el.dataset.v;
  recordPS(el.dataset.id, 'rec', v, null, { replaceRally: 'rec' });
};
ACT.qsrv = el => {
  const id = el.dataset.id, v = el.dataset.v;
  if (!id) { const ap = autoPoint('srv', v); if (ap) addEntry(ap); return; }
  recordPS(id, 'srv', v, null, { replaceRally: 'srv' });
};
ACT.end = el => {
  const v = el.dataset.v;
  if (WHO[v]) { UI.who = UI.who === v ? null : v; refresh(); return; }   // ponowne kliknięcie zamyka pole
  if (v === 'rivErr') addEntry({ w: 1, y: 'Błąd rywala' });
  else if (v === 'rivAtt') addEntry({ w: 0, y: 'Atak rywala' });
  else if (v === 'other') addEntry({ w: 0, y: 'Inny błąd' });
};
ACT.who = el => {
  const w = WHO[UI.who];
  if (!w) return;
  const id = el.dataset.id;
  const back = '[data-act="end"][data-v="' + UI.who + '"]';
  if (id) { UI.focus = back; recordPS(id, w.k, w.v, w.alt); return; }
  const ap = autoPoint(w.k, w.v, w.alt);
  if (ap) addEntry(ap);
  else { UI.who = null; refresh(); }
};
ACT.whocancel = () => { const v = UI.who; UI.who = null; if (v) UI.focus = '[data-act="end"][data-v="' + v + '"]'; refresh(); };
ACT.pt = el => addEntry({ w: el.dataset.v === '1' ? 1 : 0 });
ACT.nsettoggle = () => { UI.nset = !UI.nset; if (UI.nset) UI.focus = '#nsR'; refresh(); };
ACT.subtoggle = () => { UI.sub = UI.sub ? null : { step: 1 }; refresh(); };
ACT.subcancel = () => { UI.sub = null; UI.focus = '[data-act="subtoggle"]'; refresh(); };
ACT.subback = () => { UI.sub = { step: 1 }; refresh(); };
ACT.subout = el => { UI.sub = { step: 2, slot: el.dataset.slot }; refresh(); };
ACT.subin = el => {
  const m0 = activeMatch();
  if (!m0 || !UI.sub || UI.sub.step !== 2) return;
  const m = strip(m0);
  const slot = UI.sub.slot;
  m.lu = m.lu || {};
  const out = m.lu[slot];
  const inn = el.dataset.id;
  const set = m.sets[m.sets.length - 1];
  set.sb = arr(set.sb);
  set.sb.push({ slot, out, in: inn, n: lastN(set) + 1 });
  m.lu[slot] = inn;
  put('matches', m0.id, m);
  UI.sub = null;
  toast('Zmiana: ' + pshort(P(inn)) + ' za ' + pshort(P(out)));
  refresh();
};
ACT.undo = () => {
  const m0 = activeMatch();
  if (!m0) return;
  const m = strip(m0);
  const set = m.sets[m.sets.length - 1];
  const n = lastN(set);
  if (!n) return;
  const sbs = arr(set.sb).filter(x => +x.n === n);
  m.lu = m.lu || {};
  sbs.forEach(x => { m.lu[x.slot] = x.out; });
  set.ra = arr(set.ra).filter(x => +x.n !== n);
  set.ps = arr(set.ps).filter(x => +x.n !== n);
  set.sb = arr(set.sb).filter(x => +x.n !== n);
  put('matches', m0.id, m);
  UI.who = null;
  if (sbs.length) toast('Cofnięto zmianę');
  refresh();
};
ACT.mend = () => {
  const m0 = activeMatch();
  if (!m0) return;
  const m = strip(m0);
  m.done = true;
  put('matches', m0.id, m);
  setAm(null);
  UI.who = null; UI.sub = null; UI.nset = false;
  go('mecz/' + m0.id);                 // po zakończeniu: szczegóły meczu
};
ACT.mcancel = () => {
  const m0 = activeMatch();
  if (!m0) return;
  del('matches', m0.id);
  setAm(null);
  UI.who = null; UI.sub = null; UI.nset = false;
  toast('Mecz anulowany. Nic z niego nie zostało zapisane.');
  refresh();
};
SUB.nsf = f => {
  const m0 = activeMatch();
  if (!m0) return;
  const m = strip(m0);
  m.sets = arr(m.sets);
  m.sets.push({ r0: +f.r.value || 1, s0: f.s.value === '1' ? 1 : 0, ra: [], ps: [], sb: [] });
  put('matches', m0.id, m);
  UI.who = null; UI.sub = null; UI.nset = false;
  UI.focus = '[data-act="nsettoggle"]';
  refresh();
};

/* =====================================================================
   ETAP 5: zakładka „Statystyki”
   ===================================================================== */
/* Statystyki drużyny (side-out, break, bilanse, powody) z punktów ra[];
   elementy gry i kafelki z akcji zawodników ps[] */
function teamStats(ms) {
  const pts = [], pss = [];
  let nm = 0;
  ms.forEach(m => {
    let any = false;
    setsOf(m).forEach(s => {
      arr(s.ra).forEach(p => { if (p && (p.w === 0 || p.w === 1)) { pts.push(p); any = true; } });
      arr(s.ps).forEach(x => { if (isObj(x)) { pss.push(x); any = true; } });
    });
    if (any) nm++;
  });
  const rs = {};
  ROT_ORDER.forEach(r => { rs[r] = { w: 0, l: 0, rn: 0, rw: 0, sn: 0, sw: 0 }; });
  pts.forEach(p => {
    const r = rs[+p.r];
    if (!r) return;
    if (p.w === 1) r.w++; else r.l++;
    if (p.s) { r.sn++; if (p.w === 1) r.sw++; } else { r.rn++; if (p.w === 1) r.rw++; }
  });
  let rn = 0, rw = 0, sn = 0, sw = 0;
  ROT_ORDER.forEach(r => { rn += rs[r].rn; rw += rs[r].rw; sn += rs[r].sn; sw += rs[r].sw; });
  return { pts, pss, rs, rn, rw, sn, sw, nm };
}
/* Liczniki elementów gry z listy akcji zawodników */
function psTotals(pss) {
  const o = {
    att: { '+': 0, '0': 0, '-': 0, n: 0 }, rec: { neg: 0, poz: 0, perf: 0, n: 0 },
    srv: { err: 0, poz: 0, as: 0, n: 0 }, blk: 0, def: 0
  };
  pss.forEach(x => {
    if (x.k === 'att' && x.v in o.att && x.v !== 'n') { o.att[x.v]++; o.att.n++; }
    else if (x.k === 'rec' && x.v in o.rec && x.v !== 'n') { o.rec[x.v]++; o.rec.n++; }
    else if (x.k === 'srv' && x.v in o.srv && x.v !== 'n') { o.srv[x.v]++; o.srv.n++; }
    else if (x.k === 'blk' && x.v === 'pkt') o.blk++;
    else if (x.k === 'def') o.def++;
  });
  o.pts = o.att['+'] + o.srv.as + o.blk;       // punkty zawodnika: ataki + asy + bloki punktowe
  return o;
}
const rotBal = x => x.w - x.l;
const rotsWithData = rs => ROT_ORDER.filter(r => rs[r].w + rs[r].l > 0);
/* Ustawienie z najgorszym ujemnym bilansem (do „W skrócie”) */
function worstRot(rs) {
  let best = null;
  rotsWithData(rs).forEach(r => { const b = rotBal(rs[r]); if (b < 0 && (!best || b < best.b)) best = { r, b }; });
  return best;
}
/* Akcje zawodników pogrupowane: istniejący zawodnicy po numerze, „Usunięty zawodnik” na końcu */
function playerStats(pss) {
  const by = {};
  pss.forEach(x => { const id = D.players[x.p] ? x.p : '__del'; (by[id] || (by[id] = [])).push(x); });
  const ids = players().map(p => p.id).filter(id => by[id]);
  if (by.__del) ids.push('__del');
  return ids.map(id => { const o = psTotals(by[id]); return { id, p: P(id), o, pts: o.pts }; });
}
const stPlName = id => (id === '__del' ? 'Usunięty zawodnik' : pshort(P(id)));
const vsTxt = m => 'vs ' + m.opp + ' · ' + matchDate(m);
const redN = n => '<td class="c' + (n > 0 ? ' c-bad' : '') + '">' + n + '</td>';
function oneRow(id, title, heads, cells) {
  return '<h4 id="' + id + '">' + title + '</h4><table class="t" aria-labelledby="' + id + '"><thead><tr>' +
    heads.map(x => '<th scope="col" class="c">' + x + '</th>').join('') + '</tr></thead><tbody><tr class="big">' + cells.join('') + '</tr></tbody></table>';
}
/* „Elementy gry”: osobne tabele, każda z jednym wierszem liczb */
function egHTML(T, pre) {
  const a = T.att, r = T.rec, s = T.srv;
  return '<div class="eg">' +
    '<div>' + oneRow(pre + 'eA', 'Atak', ['Błąd', 'W grze', 'Punkt', 'Skut.'],
      [redN(a['-']), '<td class="c">' + a['0'] + '</td>', '<td class="c">' + a['+'] + '</td>', '<td class="c c-blue">' + pct(a['+'], a.n) + '</td>']) + '</div>' +
    '<div>' + oneRow(pre + 'eP', 'Przyjęcie', ['Błąd', 'Pozytywne', 'Idealne', 'Dobre'],
      [redN(r.neg), '<td class="c">' + r.poz + '</td>', '<td class="c">' + r.perf + '</td>', '<td class="c c-good">' + pct(r.poz + r.perf, r.n) + '</td>']) + '</div>' +
    '<div>' + oneRow(pre + 'eZ', 'Zagrywka', ['Błąd', 'Pozytywna', 'As', '% pozyt.'],
      [redN(s.err), '<td class="c">' + s.poz + '</td>', '<td class="c">' + s.as + '</td>', '<td class="c c-brk">' + pct(s.poz + s.as, s.n) + '</td>']) + '</div>' +
    '<div class="half">' + oneRow(pre + 'eB', 'Blok', ['Punktowy'], ['<td class="c">' + T.blk + '</td>']) + '</div>' +
    '<div class="half">' + oneRow(pre + 'eO', 'Obrona', ['Obrony'], ['<td class="c">' + T.def + '</td>']) + '</div></div>';
}
function setTilesHTML(m) {
  return '<div class="setgrid">' + setsOf(m).map((s, i) => {
    const sc = setScore(s);
    return '<div class="stile' + resCls(sc) + '"><span>Set ' + (i + 1) + '</span><strong>' + sc[0] + ':' + sc[1] + '</strong></div>';
  }).join('') + '</div>';
}
function resultCardHTML(m) {
  const r = matchResult(m);
  const rt = r[0] > r[1] ? '<span class="rt c-good">Wygrana</span>' : r[0] < r[1] ? '<span class="rt c-bad">Przegrana</span>' : '<span class="rt mut">Remis</span>';
  return '<section class="card mres" aria-label="Wynik meczu"><div class="mres-h"><div><strong>' + r[0] + ' : ' + r[1] + '</strong>' + rt + '</div>' +
    '<span>' + esc(vsTxt(m)) + '</span></div>' + setTilesHTML(m) + '</section>';
}
function matchPickHTML(list) {
  if (!list.length) return '';
  return '<section class="st-sec" aria-labelledby="stMl"><span class="lab" id="stMl">Zakończone mecze</span><div class="card mpick">' + list.map(m => {
    const r = matchResult(m);
    const st = setsTxt(setsOf(m));
    return '<button type="button" data-act="stpick" data-id="m" data-v="' + esc(m.id) + '"><span class="res' + resCls(r) + '">' + r[0] + ':' + r[1] + '</span>' +
      '<span class="mrow-t"><b>' + esc(m.opp) + '</b><span>' + esc(matchDate(m) + (st ? ' · ' + st : '')) + '</span></span>' + ICON.chev + '</button>';
  }).join('') + '</div></section>';
}
function reasonsTable(id, title, list) {
  const cnt = {};
  let none = 0;
  list.forEach(p => { if (p.y) cnt[p.y] = (cnt[p.y] || 0) + 1; else none++; });
  const keys = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a] || a.localeCompare(b, 'pl'));
  let rows = keys.map(k => '<tr><th scope="row">' + esc(k) + '</th><td class="n">' + cnt[k] + '</td></tr>').join('');
  if (none > 0) rows += '<tr><th scope="row" class="mut">Brak informacji</th><td class="n">' + none + '</td></tr>';
  if (!rows) rows = '<tr><td colspan="2" class="mut">Brak punktów.</td></tr>';
  return '<section class="st-sec" aria-labelledby="' + id + '"><h3 id="' + id + '">' + title + '</h3><table class="t"><thead><tr>' +
    '<th scope="col">Powód</th><th scope="col" class="n">Punkty</th></tr></thead><tbody>' + rows + '</tbody></table></section>';
}
function rotTable(S) {
  return '<section class="st-sec" aria-labelledby="stRot"><h3 id="stRot">Każde ustawienie</h3><table class="t"><thead><tr>' +
    '<th scope="col">Ustawienie</th><th scope="col" class="n">Side-out</th><th scope="col" class="n">Break</th><th scope="col" class="n">Bilans</th></tr></thead><tbody>' +
    ROT_ORDER.map(r => {
      const x = S.rs[r], b = rotBal(x);
      return '<tr><th scope="row" class="rn">R' + r + '</th>' +
        '<td class="n">' + pct(x.rw, x.rn) + ' <span class="ab">(' + x.rw + '/' + x.rn + ')</span></td>' +
        '<td class="n">' + pct(x.sw, x.sn) + ' <span class="ab">(' + x.sw + '/' + x.sn + ')</span></td>' +
        '<td class="n' + (b > 0 ? ' pos' : b < 0 ? ' neg' : '') + '">' + sgn(b) + '</td></tr>';
    }).join('') + '</tbody></table></section>';
}
function recPointTable(pts) {
  const qs = { '-': [0, 0], '+': [0, 0], '#': [0, 0], none: [0, 0] };
  pts.filter(p => !p.s).forEach(p => {
    const q = p.q === '!' ? '-' : (p.q === '-' || p.q === '+' || p.q === '#' ? p.q : 'none');
    qs[q][1]++;
    if (p.w === 1) qs[q][0]++;
  });
  const row = (k, name, cls) => '<tr><th scope="row"' + (cls ? ' class="' + cls + '"' : '') + '>' + name + '</th><td class="n">' + qs[k][0] + '/' + qs[k][1] +
    '</td><td class="n">' + pct(qs[k][0], qs[k][1]) + '</td></tr>';
  return '<section class="st-sec" aria-labelledby="stQ"><h3 id="stQ">Przyjęcie a punkt</h3><table class="t"><thead><tr>' +
    '<th scope="col">Przyjęcie</th><th scope="col" class="n">Wygrane</th><th scope="col" class="n">%</th></tr></thead><tbody>' +
    row('-', 'Błąd') + row('+', 'Pozytywne') + row('#', 'Idealne') + (qs.none[1] ? row('none', 'Brak informacji', 'mut') : '') + '</tbody></table></section>';
}
function playersTable(rows) {
  const T = psTotals([]);
  const add = o => {
    ['+', '0', '-', 'n'].forEach(k => { T.att[k] += o.att[k]; });
    ['neg', 'poz', 'perf', 'n'].forEach(k => { T.rec[k] += o.rec[k]; });
    ['err', 'poz', 'as', 'n'].forEach(k => { T.srv[k] += o.srv[k]; });
    T.blk += o.blk; T.def += o.def; T.pts += o.pts;
  };
  const cells = o => '<td class="n">' + o.pts + '</td><td class="n d-only">' + o.att['+'] + '</td>' +
    '<td class="n">' + pct(o.att['+'], o.att.n) + '</td><td class="n">' + pct(o.rec.poz + o.rec.perf, o.rec.n) + '</td>' +
    '<td class="n">' + o.srv.as + '</td><td class="n d-only">' + pct(o.srv.poz + o.srv.as, o.srv.n) + '</td>' +
    '<td class="n">' + o.blk + '</td><td class="n">' + o.def + '</td>';
  const body = rows.map(x => {
    add(x.o);
    const pos = x.p ? posList(x.p).join(', ') : '';
    return '<tr><th scope="row"><button type="button" class="plbtn" data-act="stpl" data-v="' + esc(x.id) + '">' + esc(stPlName(x.id)) + '</button></th>' +
      '<td class="d-only">' + esc(pos) + '</td>' + cells(x.o) + '</tr>';
  }).join('');
  const hd = (m, d, cls) => '<th scope="col" class="' + (cls || 'n') + '"><span class="m-only">' + m + '</span><span class="d-only">' + d + '</span></th>';
  return '<section class="st-sec" aria-labelledby="stPl"><h3 id="stPl">Zawodnicy</h3><table class="t tight ptab"><thead><tr>' +
    '<th scope="col">Zawodnik</th><th scope="col" class="d-only">Pozycja</th>' + hd('Pkt', 'Pkt') + '<th scope="col" class="n d-only">Atak +1</th>' +
    hd('Atak', 'Atak skut.') + hd('Przyj.', 'Przyj. dobre') + hd('Asy', 'Asy') + '<th scope="col" class="n d-only">Zagr. % pozyt.</th>' +
    hd('Blok', 'Blok') + hd('Obr.', 'Obrony') + '</tr></thead><tbody>' + body + '</tbody>' +
    '<tfoot><tr><th scope="row">Razem</th><td class="d-only"></td>' + cells(T) + '</tr></tfoot></table>' +
    '<p class="cap">Atak i przyjęcie w % skuteczności, blok i obrona: liczba. Kliknij zawodnika, żeby zobaczyć szczegóły.</p></section>';
}
function noDataHTML(who) {
  return '<p class="empty">' + (who ? 'Brak akcji tego zawodnika w tym zakresie. ' : 'Brak danych. ') +
    'Nagrajcie mecz albo sparing w zakładce <a href="#mecz">Mecze</a>, a tu zobaczycie, w którym ustawieniu tracicie najwięcej punktów.</p>';
}

/* Widok „Wszyscy zawodnicy” */
function statsAllHTML(ms, m1, done) {
  const S = teamStats(ms);
  const T = psTotals(S.pss);
  if (!S.pts.length && !S.pss.length) return (m1 ? '<div class="stgrid one">' + resultCardHTML(m1) + '</div>' : matchPickHTML(done)) + noDataHTML(false);
  let h = '<div class="stgrid">';
  h += m1 ? resultCardHTML(m1) : (done.length ? matchPickHTML(done) : '');
  h += '<section class="st-sec" aria-labelledby="stSum"><span class="lab" id="stSum">' + (m1 ? 'Podsumowanie meczu' : 'Podsumowanie') + '</span><div class="tiles t4">' +
    '<div class="tile"><span class="tl">Ataki</span><span class="tn">' + T.att['+'] + '</span></div>' +
    '<div class="tile"><span class="tl">Asy</span><span class="tn">' + T.srv.as + '</span></div>' +
    '<div class="tile"><span class="tl">Bloki</span><span class="tn">' + T.blk + '</span></div>' +
    '<div class="tile"><span class="tl">Obrony</span><span class="tn">' + T.def + '</span></div></div></section>';
  // granatowa karta: najsłabsze i najlepsze ustawienie
  const wd = rotsWithData(S.rs);
  if (wd.length) {
    let worst = wd[0], best = wd[0];
    wd.forEach(r => { if (rotBal(S.rs[r]) < rotBal(S.rs[worst])) worst = r; if (rotBal(S.rs[r]) > rotBal(S.rs[best])) best = r; });
    const half = (lab, r) => {
      const b = rotBal(S.rs[r]);
      return '<div><span class="lab">' + lab + '</span><span class="rv"><strong>R' + r + '</strong><span class="' + (b > 0 ? 'pos' : b < 0 ? 'neg' : '') + '">' + sgn(b) + '</span></span></div>';
    };
    h += '<section class="rotcard' + (worst === best ? ' one' : '') + '" aria-label="Ustawienia">' +
      (worst === best ? half('Bilans', worst) : half('Najsłabsze', worst) + half('Najlepsze', best)) + '</section>';
  }
  h += '<div class="tiles">' +
    '<div class="tile"><span class="tl">Side-out</span><span class="tn c-blue">' + pct(S.rw, S.rn) + '</span><span class="tc">' + S.rw + '/' + S.rn + ' przyjęć</span></div>' +
    '<div class="tile"><span class="tl">Break</span><span class="tn c-brk">' + pct(S.sw, S.sn) + '</span><span class="tc">' + S.sw + '/' + S.sn + ' zagrywek</span></div>' +
    '<div class="tile"><span class="tl">Akcje</span><span class="tn">' + S.pts.length + '</span><span class="tc">' + plMecz(S.nm) + '</span></div></div>';
  h += '</div>';
  h += '<section class="st-sec" aria-labelledby="stEg" style="margin-bottom:14px"><h3 id="stEg">Elementy gry</h3>' + egHTML(T, 'a') + '</section>';
  h += '<div class="stgrid">' + rotTable(S) + '<div class="stack">' +
    reasonsTable('stR1', 'Skąd nasze punkty', S.pts.filter(p => p.w === 1)) +
    reasonsTable('stR2', 'Skąd punkty rywala', S.pts.filter(p => p.w === 0)) +
    recPointTable(S.pts) + '</div></div>';
  const rows = playerStats(S.pss);
  if (rows.length) h += playersTable(rows);
  return h;
}

/* Widok jednego zawodnika */
function statsPlayerHTML(pid, ms, m1) {
  const mine = x => (pid === '__del' ? !D.players[x.p] : x.p === pid);
  const S = teamStats(ms);
  const pss = S.pss.filter(mine);
  let h = '';
  if (m1) {
    const r = matchResult(m1);
    h += '<section class="card plbar" aria-label="Mecz"><span class="res' + resCls(r) + '">' + r[0] + ':' + r[1] + '</span>' +
      '<span class="pt"><b>' + esc(vsTxt(m1)) + '</b><span>' + esc(setsTxt(setsOf(m1))) + '</span></span></section>';
  }
  if (!pss.length) return '<div class="stack">' + h + noDataHTML(true) + '</div>';
  const T = psTotals(pss);
  const per = ms.map(m => ({ m, o: psTotals(setsOf(m).reduce((a, s) => a.concat(arr(s.ps).filter(x => isObj(x) && mine(x))), [])) }))
    .filter(x => x.o.att.n + x.o.rec.n + x.o.srv.n + x.o.blk + x.o.def > 0);
  h += '<div class="tiles">' +
    '<div class="tile"><span class="tl">Punkty</span><span class="tn">' + T.pts + '</span><span class="tc">' + esc(m1 ? 'vs ' + m1.opp : plMecz(per.length)) + '</span></div>' +
    '<div class="tile"><span class="tl">Atak</span><span class="tn c-blue">' + pct(T.att['+'], T.att.n) + '</span><span class="tc">' + T.att['+'] + '/' + T.att.n + ' skut.</span></div>' +
    '<div class="tile"><span class="tl">Przyjęcie</span><span class="tn c-good">' + pct(T.rec.poz + T.rec.perf, T.rec.n) + '</span><span class="tc">' + (T.rec.poz + T.rec.perf) + '/' + T.rec.n + ' dobre</span></div></div>';
  h += '<section class="st-sec" aria-labelledby="stEgP"><h3 id="stEgP">Elementy gry</h3>' + egHTML(T, 'p') + '</section>';
  if (!m1 && per.length) {
    h += '<section class="card inm" aria-labelledby="stIn"><h3 id="stIn">W meczach</h3>' + per.map(x =>
      '<button type="button" data-act="stpick" data-id="m" data-v="' + esc(x.m.id) + '"><span>' + esc(vsTxt(x.m)) + '</span><b>' + x.o.pts + ' pkt</b></button>').join('') + '</section>';
  }
  return '<div class="stack">' + h + '</div>';
}

/* Własne listy wyboru: Zawodnik i Mecz */
function pickOpts(which) {
  if (which === 'p') {
    const o = [['', 'Wszyscy zawodnicy']].concat(players().map(p => [p.id, pshort(p)]));
    const del = Object.values(D.matches).some(m => setsOf(m).some(s => arr(s.ps).some(x => isObj(x) && !D.players[x.p])));
    if (del) o.push(['__del', 'Usunięty zawodnik']);
    return o;
  }
  return [['', 'Wszystkie mecze']].concat(Object.values(D.matches).sort(byMatchDesc).map(m => [m.id, vsTxt(m)]));
}
function pickHTML(which, cap) {
  const cur = which === 'p' ? UI.stP : UI.stM;
  const opts = pickOpts(which);
  const sel = opts.find(o => o[0] === cur) || opts[0];
  const open = UI.stOpen === which;
  const lid = 'pk' + which + 'L';
  let h = '<button type="button" class="pk-btn" id="pk' + which + '" data-act="stopen" data-v="' + which + '" aria-haspopup="listbox" aria-expanded="' + open + '"' +
    (open ? ' aria-controls="' + lid + '"' : '') + '><span class="pk-txt"><span class="pk-cap">' + cap + '</span><span class="pk-val">' + esc(sel[1]) + '</span></span>' + ICON.down + '</button>';
  if (open) {
    h += '<ul class="pk-list" id="' + lid + '" role="listbox" aria-label="' + cap + '">' + opts.map(o =>
      '<li role="option" tabindex="-1" data-act="stpick" data-id="' + which + '" data-v="' + esc(o[0]) + '" aria-selected="' + (o[0] === sel[0]) + '">' + esc(o[1]) + '</li>').join('') + '</ul>';
  }
  return h;
}
function pickKeys(e) {
  if (UI.tab !== 'statystyki' || !e.target || !e.target.closest) return;
  const t = e.target;
  const btn = t.closest('.pk-btn');
  if (btn && !UI.stOpen && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); stOpen(btn.dataset.v); return; }
  if (!UI.stOpen) return;
  if (e.key === 'Escape') { e.preventDefault(); stClose(true); return; }
  if (e.key === 'Tab') { stClose(false); return; }
  const list = $('.pk-list');
  if (!list) return;
  const opts = $$('[role="option"]', list);
  let i = opts.indexOf(t.closest('[role="option"]'));
  if (e.key === 'ArrowDown') i = i < 0 ? 0 : Math.min(opts.length - 1, i + 1);
  else if (e.key === 'ArrowUp') i = i < 0 ? opts.length - 1 : Math.max(0, i - 1);
  else if (e.key === 'Home') i = 0;
  else if (e.key === 'End') i = opts.length - 1;
  else if ((e.key === 'Enter' || e.key === ' ') && i >= 0) { e.preventDefault(); opts[i].click(); return; }
  else return;
  e.preventDefault();
  if (opts[i]) opts[i].focus();
}
function stOpen(which) {
  UI.stOpen = which;
  UI.focus = '#pk' + which + 'L [aria-selected="true"]';
  renderView('statystyki', true);
}
function stClose(toBtn) {
  const w = UI.stOpen;
  UI.stOpen = null;
  if (toBtn && w) UI.focus = '#pk' + w;
  renderView('statystyki', true);
}
ACT.stopen = el => { if (UI.stOpen === el.dataset.v) stClose(true); else stOpen(el.dataset.v); };
ACT.stpick = el => {
  const which = el.dataset.id, v = el.dataset.v || '';
  if (which === 'p') UI.stP = v; else UI.stM = v;
  UI.stOpen = null;
  UI.focus = '#pk' + which;
  refresh();
};
ACT.stpl = el => { UI.stP = el.dataset.v || ''; UI.stOpen = null; UI.focus = '#pkp'; refresh(); window.scrollTo({ top: 0, behavior: 'auto' }); };

VIEWS.statystyki = function () {
  if (UI.stM && !D.matches[UI.stM]) UI.stM = '';
  if (UI.stP && UI.stP !== '__del' && !D.players[UI.stP]) UI.stP = '';
  const all = Object.values(D.matches).sort(byMatchDesc);
  const m1 = UI.stM ? D.matches[UI.stM] : null;
  const ms = m1 ? [m1] : all;
  const done = all.filter(m => m.done);
  let h = '<div class="sthead"><h2 class="st-title" id="stTitle">Statystyki</h2><div class="picks">' +
    '<div class="pk">' + pickHTML('p', 'Zawodnik') + '</div><div class="pk">' + pickHTML('m', 'Mecz') + '</div></div></div>';
  h += UI.stP ? statsPlayerHTML(UI.stP, ms, m1) : statsAllHTML(ms, m1, done);
  $('#b-statystyki').innerHTML = h;
};

/* =====================================================================
   ETAP 6: zakładka „Highlights”
   ===================================================================== */
const HL_KINDS = ['Atak', 'Blok', 'Zagrywka', 'Przyjęcie', 'Obrona', 'Rozegranie', 'Cała akcja', 'Inne'];
const LIMIT_SHARED = 32 * 1048576;
const LIMIT_LOCAL = 300 * 1048576;
const LIMIT_SB = 50 * 1048576;
const localUrls = {};          // lid -> adres obiektu | null (wczytywanie) | false (brak na tym urządzeniu)
const SIGNED = {};             // supabase: ścieżka pliku -> { url, exp } | { pending } | { err, at }
let assetChecking = false;

const curLimit = () => (UI.assetMode === 'shared' ? LIMIT_SHARED : UI.assetMode === 'sb' ? LIMIT_SB : LIMIT_LOCAL);
const limitMB = () => Math.round(curLimit() / 1048576);
function checkAssets() {
  if (UI.assetMode !== 'checking' || assetChecking) return;
  if (SB.on) { if (store.mode === 'supabase') UI.assetMode = 'sb'; return; }
  assetChecking = true;
  ready.then(() => {
    if (store.mode === 'shared') {
      return claudeUse('assets').then(a => {
        store.assets = a;
        UI.assetMode = a && typeof a.upload === 'function' ? 'shared' : 'none';
      });
    }
    return IDB.open().then(() => { UI.assetMode = 'local'; }, () => { UI.assetMode = 'none'; });
  }).then(() => {
    if (UI.assetMode === 'none') UI.hkind = 'link';
    requestRender();
  });
}
function isVideoFile(f) {
  return /^video\//.test(f.type || '') || (!f.type && /\.(mp4|mov|m4v|webm|3gp|mkv|avi)$/i.test(f.name || ''));
}
function matchLabel(m) { return 'vs ' + (m.opp || '') + ' · ' + dayMon(m.date); }
function assetUrl(u) {
  if (typeof u !== 'string') return '';
  if (/^\/_blob\/[A-Za-z0-9._~-]+$/.test(u)) return u;
  return safeHttps(u);
}
/* supabase: podpisany adres pliku z prywatnego bucketa (ważny 1 godzinę, odnawiany przed końcem) */
function signedUrl(path) {
  const s = SIGNED[path];
  const now = Date.now();
  if (s && s.url && s.exp - now > 120000) return s.url;
  if (s && s.pending) return s.url || null;
  if (s && s.err && now - s.at < 30000) return false;
  SIGNED[path] = { pending: true, url: s && s.url };
  SB.client.storage.from('clips').createSignedUrl(path, 3600).then(r => {
    const u = r && r.data && r.data.signedUrl;
    SIGNED[path] = !r.error && typeof u === 'string' && /^https:\/\//.test(u)
      ? { url: u, exp: Date.now() + 3600 * 1000 } : { err: true, at: Date.now() };
    requestRender();
  }, () => { SIGNED[path] = { err: true, at: Date.now() }; requestRender(); });
  return s && s.url ? s.url : null;
}
const VTYPE = { mp4: 'video/mp4', mov: 'video/quicktime', m4v: 'video/x-m4v', webm: 'video/webm', '3gp': 'video/3gpp', mkv: 'video/x-matroska', avi: 'video/x-msvideo' };
function fileExt(f) {
  const m = /\.([a-z0-9]{1,5})$/i.exec(String(f.name || ''));
  if (m) return m[1].toLowerCase();
  const t = /^video\/([a-z0-9]{1,5})$/i.exec(f.type || '');
  return t ? t[1].toLowerCase() : 'mp4';
}
const videoType = (f, ext) => (/^video\//.test(f.type || '') ? f.type : VTYPE[ext] || 'video/mp4');
function isPlaying(el) {
  const v = el && el.querySelector('video');
  return !!v && !v.paused && !v.ended;
}

function hfHTML() {
  const isFile = UI.hkind === 'file';
  const none = UI.assetMode === 'none';
  const f = UI.hfile;
  const fileTxt = f ? f.name + ' · ' + mb(f.size) + ' MB' + (f.size > curLimit() ? ' (za duży, limit ' + limitMB() + ' MB)' : '') : 'Nie wybrano pliku';
  const me = meId();
  const am = activeMatch();
  let ms = Object.values(D.matches).sort(byMatchDesc);
  if (am) ms = [am].concat(ms.filter(m => m.id !== am.id));
  let note;
  if (none) note = 'Na tym koncie nie da się wgrywać plików. Dodaj link do filmu (YouTube, Google Drive).';
  else if (!isFile) note = 'Link musi zaczynać się od https://. Film otworzy się w nowej karcie.';
  else if (UI.assetMode === 'checking') note = 'Sprawdzam, gdzie zapisać film…';
  else if (UI.assetMode === 'shared') note = 'Film zobaczy cała drużyna. Limit: 32 MB na film (ok. 20–40 s z telefonu). Dłuższy film dodaj jako link.';
  else if (UI.assetMode === 'sb') note = 'Film zobaczy cała drużyna. Limit: 50 MB na film (ok. 30–60 s z telefonu). Dłuższy film dodaj jako link.';
  else note = 'Film zapisze się tylko na tym urządzeniu. Żeby zobaczyła go cała drużyna, dodaj link (YouTube, Google Drive).';
  const subLabel = UI.hbusy ? 'Wysyłanie filmu…' : isFile ? 'Wgraj film' : 'Dodaj link';
  return '<form id="hf" class="form" novalidate autocomplete="off">' +
    '<div class="seg segk" role="group" aria-label="Rodzaj filmu">' +
    '<button type="button" data-act="hkind" data-v="file" aria-pressed="' + isFile + '"' + (none || UI.hbusy ? ' disabled' : '') + '>Plik wideo</button>' +
    '<button type="button" data-act="hkind" data-v="link" aria-pressed="' + !isFile + '"' + (UI.hbusy ? ' disabled' : '') + '>Link</button></div>' +
    '<div class="filepick"' + (isFile ? '' : ' hidden') + '><button type="button" data-act="hpick"' + (UI.hbusy ? ' disabled' : '') + '>Wybierz film</button>' +
    '<span class="mut" id="hfname">' + esc(fileTxt) + '</span>' +
    '<input type="file" id="hfile" accept="video/*" hidden data-chg="hfile" tabindex="-1"></div>' +
    '<label class="hf-link"' + (isFile ? ' hidden' : '') + '>Link do filmu<input name="url" type="url" maxlength="500" placeholder="https://youtu.be/…"></label>' +
    '<div class="fgrid">' +
    '<label>Tytuł<input name="title" maxlength="80" placeholder="np. As w 3. secie"></label>' +
    '<label>Zawodnik<select name="player"><option value="">Cała drużyna</option>' +
    players().map(p => '<option value="' + esc(p.id) + '"' + (p.id === me ? ' selected' : '') + '>' + esc(pshort(p)) + '</option>').join('') + '</select></label>' +
    '<label>Akcja<select name="kind">' + HL_KINDS.map(k => '<option>' + k + '</option>').join('') + '</select></label>' +
    '<label>Mecz<select name="match"><option value="">Bez meczu</option>' +
    ms.map(m => '<option value="' + esc(m.id) + '"' + (am && m.id === am.id ? ' selected' : '') + '>' + esc(matchLabel(m)) + '</option>').join('') + '</select></label>' +
    '</div><div class="fbtns"><button type="submit" class="btn primary"' + (UI.hbusy || (isFile && UI.assetMode === 'checking') ? ' disabled' : '') + '>' + subLabel + '</button>' +
    '<button type="button" class="x mutx" data-act="hclose">Anuluj</button></div>' +
    '<p class="note">' + note + '</p></form>';
}

function loadLocalClip(lid) {
  if (lid in localUrls) return;
  localUrls[lid] = null;
  IDB.get(lid).then(b => b ? URL.createObjectURL(b) : false, () => false)
    .then(u => { localUrls[lid] = u; requestRender(); });
}
function clipSig(c) {
  return JSON.stringify([c, meId(), c.src === 'local' ? localUrls[c.lid] : c.src === 'sb' && SIGNED[c.path] ? SIGNED[c.path].url || !!SIGNED[c.path].err : 0, P(c.player) ? plabel(P(c.player)) : '', P(c.by) ? plabel(P(c.by)) : '',
    c.match && D.matches[c.match] ? matchLabel(D.matches[c.match]) : '']);
}
function clipCard(c) {
  const el = document.createElement('article');
  el.className = 'hcard';
  el.dataset.id = c.id;
  let win = '';
  if (c.src === 'link') {
    const u = safeHttps(c.url);
    if (u) win = '<a class="hlink" href="' + esc(u) + '" target="_blank" rel="noopener noreferrer"><span class="plc">' + ICON.playFill + '</span><span class="ot">Otwórz film</span><span class="host">' + esc(hostOf(u)) + '</span></a>';
  } else if (c.src === 'asset') {
    const u = assetUrl(c.url);
    if (u) win = '<video controls preload="metadata" playsinline src="' + esc(u) + '"></video>';
  } else if (c.src === 'sb') {
    const u = store.mode === 'supabase' && typeof c.path === 'string' ? signedUrl(c.path) : false;
    if (u) win = '<video controls preload="metadata" playsinline src="' + esc(u) + '"></video>';
    else if (u === false) win = '<p class="msg">Nie udało się wczytać filmu. Odśwież stronę.</p>';
  } else {
    if (c.lid) loadLocalClip(c.lid);
    const u = c.lid ? localUrls[c.lid] : false;
    if (u) win = '<video controls preload="metadata" playsinline src="' + esc(u) + '"></video>';
    else if (u === false) win = '<p class="msg">Ten film jest zapisany tylko na urządzeniu, z którego go wgrano.</p>';
  }
  // plik wideo: duże białe kółko odtwarzania, zanim film ruszy
  if (/^<video/.test(win)) win += '<button type="button" class="hplay" data-act="hplay" aria-label="' + esc('Odtwórz film: ' + (c.title || 'Film')) + '"><span class="plc">' + ICON.playFill + '</span></button>';
  const m = c.match && D.matches[c.match];
  const me = meId();
  const canDel = !!me && (me === 'trener' || me === c.by);
  const by = c.by === 'trener' ? 'Trener' : P(c.by) ? pshort(P(c.by)) : '—';
  const when = c.at ? dayMon(ymd(new Date(+c.at))) : '';
  el.innerHTML = '<div class="hwin">' + win + '</div><div class="hbody">' +
    ((c.kind || m) ? '<div class="hmeta">' + (c.kind ? '<span class="hpill">' + esc(c.kind) + '</span>' : '') + (m ? '<span>' + esc(matchLabel(m)) + '</span>' : '') + '</div>' : '') +
    '<h3>' + esc(c.title || 'Film') + '</h3>' +
    '<div class="hfoot"><span><b>' + esc(c.player ? pshort(P(c.player)) : 'Cała drużyna') + '</b> · dodał(a) ' + esc(by) + (when ? ', ' + esc(when) : '') +
    (c.src === 'local' ? ' · tylko na tym urządzeniu' : '') + '</span>' +
    (canDel ? '<button type="button" class="x" data-act="hdel" data-id="' + esc(c.id) + '" data-cf>Usuń</button>' : '') + '</div>' +
    '<section class="hcom" aria-label="Komentarze"><div class="hcom-l"></div><div class="hcom-f"></div></section></div>';
  el._sig = clipSig(c);
  return el;
}

/* Komentarze pod filmem: trener przypięty na górze (od najnowszego), potem reszta (od najstarszego).
   Sekcja odświeża się sama, bez przerysowania karty i filmu; pole do pisania zostaje nietknięte. */
const hasOwn = (o, k) => isObj(o) && Object.prototype.hasOwnProperty.call(o, k);
const isCom = x => isObj(x) && typeof x.clip === 'string' && typeof x.by === 'string' && typeof x.text === 'string';
const comAt = x => (isFinite(+x.at) ? +x.at : 0);
function comsByClip() {
  const m = new Map();
  Object.values(D.comments).forEach(x => {
    if (!isCom(x)) return;
    if (!m.has(x.clip)) m.set(x.clip, []);
    m.get(x.clip).push(x);
  });
  return m;
}
function comItem(x, me, pin) {
  const who = pin ? 'Trener' : P(x.by) ? pshort(P(x.by)) : 'Były zawodnik';
  const when = comAt(x) ? dayMon(ymd(new Date(comAt(x)))) : '';
  const can = !!me && (me === 'trener' || me === x.by);
  return '<li class="hc' + (pin ? ' pin' : '') + '"><div class="hc-top"><b>' + (pin ? ICON.pin : '') + esc(who) + '</b>' +
    '<span class="mut">' + (pin ? '· przypięte ' : '') + (when ? '· ' + esc(when) : '') + '</span>' +
    (can ? '<button type="button" class="x" data-act="cdel" data-id="' + esc(x.id) + '" data-cf>Usuń</button>' : '') +
    '</div><p class="hc-t">' + esc(x.text) + '</p></li>';
}
function hcomListHTML(c, list) {
  if (!list.length) return '';
  const me = meId();
  const pins = list.filter(x => x.by === 'trener').sort((a, b) => comAt(b) - comAt(a));
  const rest = list.filter(x => x.by !== 'trener').sort((a, b) => comAt(a) - comAt(b));
  const all = !!UI.cAll[c.id];
  const many = rest.length > 3;
  const shown = many && !all ? rest.slice(-3) : rest;
  return '<h4 class="hcom-h">Komentarze <span class="mut">' + list.length + '</span></h4>' +
    (pins.length ? '<ul class="hcl">' + pins.map(x => comItem(x, me, true)).join('') + '</ul>' : '') +
    (many ? '<button type="button" class="hcom-more" data-act="cmore" data-id="' + esc(c.id) + '" aria-expanded="' + all + '">' +
      (all ? 'Zwiń' : 'Pokaż wszystkie (' + rest.length + ')') + '</button>' : '') +
    (shown.length ? '<ul class="hcl">' + shown.map(x => comItem(x, me, false)).join('') + '</ul>' : '');
}
function hcomFormHTML(c) {
  return '<form class="hcf" data-sub="hcom" data-clip="' + esc(c.id) + '" novalidate autocomplete="off">' +
    '<input class="hcin" name="text" maxlength="300" placeholder="Napisz komentarz…" data-chg="hcin" data-id="' + esc(c.id) + '">' +
    '<button type="submit" class="hcsend" disabled>Wyślij</button></form>';
}
function hcomBtn(f) {
  if (!f || !f.elements || !f.elements.text) return;
  const b = $('.hcsend', f);
  if (b) b.disabled = !!UI.cBusy[f.dataset.clip] || !f.elements.text.value.trim();
}
function renderComs(el, c, list) {
  const l = $('.hcom-l', el), f = $('.hcom-f', el);
  if (!l || !f) return;
  const h = hcomListHTML(c, list);
  if (l._html !== h) { l.innerHTML = h; l._html = h; }
  const me = meId();
  const k = me ? 'f' : 'n';
  if (f._k !== k) {
    f.innerHTML = me ? hcomFormHTML(c) : '<p class="hcom-no">Wybierz, kim jesteś, w zakładce <a href="#wiecej">Więcej</a>, żeby komentować.</p>';
    f._k = k;
  }
  const inp = $('.hcin', f);
  if (inp) {
    const lab = 'Komentarz do filmu ' + (c.title || 'Film');
    if (inp.getAttribute('aria-label') !== lab) inp.setAttribute('aria-label', lab);
    hcomBtn(inp.form);
  }
}
function comForm(clipId) {
  return $$('#hgrid .hcf').find(f => f.dataset.clip === clipId) || null;
}
SUB.hcom = async f => {
  const id = f.dataset.clip;
  const inp = f.elements.text;
  if (!inp || UI.cBusy[id]) return;
  const text = inp.value.trim();
  const me = meId();
  if (!text || text.length > 300 || !me || !hasOwn(D.clips, id)) return;
  UI.cBusy[id] = true;
  hcomBtn(f);
  let ok;
  try { ok = await put('comments', uid(), { clip: id, by: me, text, at: Date.now() }); } catch (e) { ok = false; }
  delete UI.cBusy[id];
  const cur = comForm(id);               // karta mogła zostać w międzyczasie przerysowana
  if (ok === false) {
    toast('Nie udało się dodać komentarza.');
  } else if (cur) {
    const ci = cur.elements.text;
    if (ci.value.trim() === text) ci.value = '';
    const a = document.activeElement;
    if (!a || a === document.body || cur.contains(a)) { try { ci.focus({ preventScroll: true }); } catch (e) { ci.focus(); } }
  }
  if (cur) hcomBtn(cur);
};
ACT.cdel = async el => {
  const x = D.comments[el.dataset.id];
  if (!x) return;
  let ok;
  try { ok = await del('comments', x.id); } catch (e) { ok = false; }
  if (ok === false) toast('Nie udało się usunąć komentarza. Może go usunąć tylko autor albo trener.');
};
ACT.cmore = el => {
  const id = el.dataset.id;
  if (UI.cAll[id]) delete UI.cAll[id];
  else UI.cAll[id] = true;
  refresh();
};

VIEWS.highlights = function () {
  checkAssets();
  const plus = $('#plush');
  setPlus(plus, UI.hfOpen);
  plus.disabled = UI.hbusy;
  const wrap = $('#hfWrap');
  const fh = UI.hfOpen ? hfHTML() : '';
  if (wrap._html !== fh) { wrap.innerHTML = fh; wrap._html = fh; }

  const clips = Object.values(D.clips).sort((a, b) => (+b.at || 0) - (+a.at || 0));
  const groups = {};
  clips.forEach(c => { const k = c.player || '__team'; groups[k] = (groups[k] || 0) + 1; });
  const keys = Object.keys(groups);
  if (UI.hfilter && !groups[UI.hfilter]) UI.hfilter = '';
  if (UI.hmatch && !D.matches[UI.hmatch]) UI.hmatch = null;
  const hm = UI.hmatch && D.matches[UI.hmatch];
  const filt = $('#hfilt');
  let fhtml = '';
  if (keys.length >= 2 || hm) {
    const pk = keys.filter(k => k !== '__team');
    const known = players().map(p => p.id).filter(id => groups[id]);
    const unknown = pk.filter(k => !D.players[k]);
    const pill = (v, label, n) => '<button type="button" class="chip" data-act="hfilt" data-v="' + esc(v) + '" aria-pressed="' + (UI.hfilter === v) + '">' + esc(label) + ' <span>' + n + '</span></button>';
    fhtml = '<div class="pills" role="group" aria-label="Filtr filmów">' +
      (hm ? '<button type="button" class="chip mf" data-act="hmatchx" aria-label="' + esc('Filtr meczu vs ' + hm.opp + ', usuń filtr') + '">' + esc('vs ' + hm.opp) + ' ' + ICON.close + '</button>' : '') +
      (keys.length >= 2 ? pill('', 'Wszystkie', clips.length) +
        known.map(id => pill(id, pshort(P(id)), groups[id])).join('') +
        unknown.map(id => pill(id, 'Usunięty zawodnik', groups[id])).join('') +
        (groups.__team ? pill('__team', 'Cała drużyna', groups.__team) : '') : '') + '</div>';
  }
  if (filt._html !== fhtml) { filt.innerHTML = fhtml; filt._html = fhtml; }

  const vis = clips.filter(c => (!UI.hfilter || (c.player || '__team') === UI.hfilter) && (!hm || c.match === hm.id));
  const grid = $('#hgrid');
  const existing = {};
  $$('.hcard', grid).forEach(el => { existing[el.dataset.id] = el; });
  const coms = comsByClip();
  vis.forEach((c, i) => {
    let el = existing[c.id];
    if (c.src === 'sb' && store.mode === 'supabase' && typeof c.path === 'string') signedUrl(c.path);   // odnawia adres przed wygaśnięciem
    const sig = clipSig(c);
    if (el && el._sig !== sig && !isPlaying(el)) {      // grający film nie przerywa się
      const nel = clipCard(c);
      renderComs(nel, c, coms.get(c.id) || []);
      const oi = $('.hcin', el), ni = $('.hcin', nel);   // niewysłany komentarz przechodzi do nowej karty
      if (oi && ni && oi.value) ni.value = oi.value;
      grid.replaceChild(nel, el);
      el = nel;
    } else if (!el) el = clipCard(c);
    renderComs(el, c, coms.get(c.id) || []);           // sama sekcja komentarzy, bez ruszania filmu
    delete existing[c.id];
    const at = grid.children[i];
    if (at !== el) grid.insertBefore(el, at || null);
  });
  Object.keys(existing).forEach(id => existing[id].remove());
  $('#hempty').hidden = clips.length > 0;
};

ACT.plush = () => {
  if (UI.hbusy) return;
  UI.hfOpen = !UI.hfOpen;
  if (UI.hfOpen) UI.hkind = UI.assetMode === 'none' ? 'link' : 'file';
  else UI.hfile = null;
  refresh();
};
ACT.hclose = () => { if (UI.hbusy) return; UI.hfOpen = false; UI.hfile = null; UI.focus = '#plush'; refresh(); };
ACT.hkind = el => { UI.hkind = el.dataset.v === 'link' ? 'link' : 'file'; refresh(); };
ACT.hpick = () => { const i = $('#hfile'); if (i) i.click(); };
CHG.hfile = el => { UI.hfile = (el.files && el.files[0]) || null; refresh(); };
ACT.hmatchx = () => { UI.hmatch = null; refresh(); };
ACT.hplay = el => {
  const w = el.closest('.hwin');
  const v = w && $('video', w);
  if (!v) return;
  w.classList.add('started');
  try { v.focus({ preventScroll: true }); } catch (e) { v.focus(); }
  const p = v.play();
  if (p && p.catch) p.catch(() => { /* przeglądarka może zablokować; zostają kontrolki */ });
};
ACT.hfilt = el => { const v = el.dataset.v; UI.hfilter = UI.hfilter === v ? '' : v; refresh(); };
function hfDone(msg) {
  UI.hfOpen = false; UI.hfile = null; UI.hfilter = ''; UI.noRestore = 'hf';
  toast(msg);
  refresh();
}
SUB.hf = async f => {
  if (UI.hbusy) return;
  const isFile = UI.hkind === 'file';
  const title0 = f.title.value.trim().slice(0, 80);
  const base = { player: f.player.value, kind: f.kind.value, match: f.match.value, by: meId(), at: Date.now() };
  if (!isFile) {
    const url = safeHttps(f.url.value.trim());
    if (!url) { toast('Wklej link zaczynający się od https://'); f.url.focus(); return; }
    put('clips', uid(), Object.assign(base, { title: title0 || 'Film', src: 'link', url }));
    hfDone('Dodano link do filmu.');
    return;
  }
  const file = UI.hfile;
  if (!file) { toast('Wybierz film z telefonu lub komputera.'); return; }
  if (!isVideoFile(file)) { toast('To nie jest plik wideo.'); return; }
  if (file.size > curLimit()) { toast('Film ma ' + mb(file.size) + ' MB, a limit to ' + limitMB() + ' MB. Skróć go w telefonie albo dodaj jako link.'); return; }
  const title = title0 || String(file.name || '').replace(/\.[^.]+$/, '').slice(0, 80) || 'Film';
  UI.hbusy = true;
  refresh();
  try {
    if (UI.assetMode === 'shared' && store.assets) {
      const r = await store.assets.upload(file);
      if (!r || !r.id) throw new Error('upload');
      put('clips', uid(), Object.assign(base, { title, src: 'asset', aid: r.id, url: r.url || ('/_blob/' + r.id), size: file.size }));
    } else if (UI.assetMode === 'local') {
      const lid = uid();
      await IDB.put(lid, file);
      localUrls[lid] = URL.createObjectURL(file);
      put('clips', uid(), Object.assign(base, { title, src: 'local', lid, size: file.size }));
    } else if (UI.assetMode === 'sb' && store.mode === 'supabase') {
      // prywatny bucket „clips”, ścieżka <team_id>/<id>.<rozszerzenie>
      const id = uid();
      const ext = fileExt(file);
      const path = SB.ses.team_id + '/' + id + '.' + ext;
      const bucket = SB.client.storage.from('clips');
      const up = await bucket.upload(path, file, { contentType: videoType(file, ext), upsert: false });
      if (up.error) {
        const m = String(up.error.message || '') + ' ' + String(up.error.statusCode || '');
        if (/maximum allowed size|too large|413/i.test(m)) throw { code: 'sb_big' };
        if (/mime|content type|415/i.test(m)) throw { code: 'sb_type' };
        if (/row-level security|unauthorized|403/i.test(m)) throw { code: 'sb_perm' };
        throw up.error;
      }
      const ok = await put('clips', id, Object.assign(base, { title, src: 'sb', path, size: file.size }));
      if (ok === false) {
        bucket.remove([path]).catch(() => { /* plik bez wpisu usunie trener */ });
        throw { code: 'sb_doc' };
      }
    } else {
      throw new Error('nostore');
    }
    UI.hbusy = false;
    hfDone('Dodano film.');
  } catch (e) {
    UI.hbusy = false;
    const code = e && e.code;
    if (code === 'unsupported_type') toast(String(e.message || ''));
    else if (code === 'quota_exceeded' || (e && e.name === 'QuotaExceededError')) toast('Brak miejsca na filmy. Usuńcie starsze nagrania.');
    else if (code === 'sb_big') toast('Film ma ' + mb(file.size) + ' MB, a limit to ' + limitMB() + ' MB. Skróć go w telefonie albo dodaj jako link.');
    else if (code === 'sb_type') toast('To nie jest plik wideo.');
    else if (code === 'sb_perm') toast(MSG.noPermSb);
    else if (code !== 'sb_doc') toast('Nie udało się wgrać filmu. Spróbuj ponownie.');
    refresh();
  }
};
ACT.hdel = async el => {
  const c = D.clips[el.dataset.id];
  if (!c) return;
  try {
    if (c.src === 'asset' && c.aid) {
      const a = store.assets || await claudeUse('assets');
      if (!a) throw new Error('noassets');
      try { await a.delete(c.aid); } catch (e) { if (!(e && e.code === 'not_found')) throw e; }
    }
    if (c.src === 'local' && c.lid) {
      try { await IDB.del(c.lid); } catch (e) { /* pliku może nie być na tym urządzeniu */ }
      if (localUrls[c.lid]) URL.revokeObjectURL(localUrls[c.lid]);
      delete localUrls[c.lid];
    }
    if (c.src === 'sb' && typeof c.path === 'string' && store.mode === 'supabase') {
      // najpierw plik (polityka Storage sprawdza wpis filmu), potem wpis
      const r = await SB.client.storage.from('clips').remove([c.path]);
      if (r.error) throw r.error;
      delete SIGNED[c.path];
    }
    const ok = await del('clips', c.id);
    if (ok === false) throw new Error('del');
    // komentarze filmu: lokalnie i we wspólnej bazie usuwa je strona, w Supabase wyzwalacz w bazie
    if (store.mode !== 'supabase') {
      Object.values(D.comments).forEach(x => { if (isObj(x) && x.clip === c.id) del('comments', x.id); });
    }
    delete UI.cAll[c.id];
    toast('Usunięto film.');
  } catch (e) {
    toast(store.mode === 'supabase'
      ? 'Nie udało się usunąć filmu. Może go usunąć tylko osoba, która go dodała, albo trener.'
      : 'Nie udało się usunąć filmu. Może go usunąć tylko osoba, która go wgrała, albo właściciel strony.');
  }
};

/* =====================================================================
   ETAP 7: zakładka „Kalendarz”
   ===================================================================== */
function evfHTML() {
  return '<form id="evf" class="form" autocomplete="off"><div class="fgrid">' +
    '<label>Rodzaj<select name="type"><option value="trening">Trening</option><option value="mecz">Mecz</option><option value="womy">WOMY</option><option value="inne">Inne</option></select></label>' +
    '<label>Nazwa<input id="evName" name="title" required maxlength="100" placeholder="np. WOMY – półfinał"></label>' +
    '<label>Data<input name="date" type="date" required value="' + today() + '"></label>' +
    '<label>Godzina<input name="time" type="time"></label>' +
    '<label>Miejsce<input name="place" maxlength="120" placeholder="hala, adres"></label>' +
    '<label>Uwagi<input name="note" maxlength="200" placeholder="zbiórka 30 min wcześniej"></label>' +
    '</div><div class="fbtns"><button type="submit" class="btn primary">Dodaj</button>' +
    '<button type="button" class="x mutx" data-act="evclose">Anuluj</button></div></form>';
}
/* Obecność na wydarzeniu: kto będzie, kto nie, ilu bez odpowiedzi */
function attOf(e) {
  const att = isObj(e.att) ? e.att : {};
  const pl = players();
  const yes = pl.filter(p => att[p.id] === 'tak');
  const no = pl.filter(p => att[p.id] === 'nie');
  const rest = pl.filter(p => att[p.id] !== 'tak' && att[p.id] !== 'nie');
  return { att, yes, no, rest };
}
/* Granatowa karta najbliższego wydarzenia; z przyciskami Będę / Nie będę dla zawodnika */
function nearHTML(e, lab, withAtt) {
  const me = meId();
  let h = '<section class="navy" aria-labelledby="nearL"><span class="lab" id="nearL">' + lab + '</span><div class="near"><div class="near-t"><strong>' + esc(evDisplayName(e)) + '</strong>' +
    '<span>' + esc(dayMon(e.date) + (e.time ? ' · ' + e.time : '') + (e.place ? ' · ' + e.place : '')) + '</span></div>' +
    '<span class="near-big">' + esc(capFirst(relDays(e))) + '</span></div>';
  if (withAtt && me && me !== 'trener') {
    const mine = me ? attOf(e).att[me] : '';
    h += '<div class="two att2" role="group" aria-label="Obecność">' +
      '<button type="button" data-act="att" data-id="' + esc(e.id) + '" data-v="tak" aria-pressed="' + (mine === 'tak') + '">Będę</button>' +
      '<button type="button" data-act="att" data-id="' + esc(e.id) + '" data-v="nie" aria-pressed="' + (mine === 'nie') + '">Nie będę</button></div>';
  }
  return h + '</section>';
}
function evHTML(e) {
  const d = parseYmd(e.date);
  const me = meId();
  const A = attOf(e);
  const att = A.att, yes = A.yes, no = A.no, rest = A.rest.length;
  const type = TYPE_NAME[e.type] ? e.type : 'inne';
  let h = '<li><div class="ev-date">' +
    '<span class="d">' + (d ? d.getDate() : '–') + '</span>' +
    '<span class="md">' + (d ? MON[d.getMonth()] + ' · ' + DOW[d.getDay()] : '') + '</span>' +
    (e.time ? '<span class="t">' + esc(e.time) + '</span>' : '') + '</div>' +
    '<div class="ev-main"><span class="badge ' + type + '">' + TYPE_NAME[type] + '</span>' +
    '<h3>' + esc(e.title || TYPE_NAME[type]) + '</h3>' +
    (e.place ? '<p class="mut">' + esc(e.place) + '</p>' : '') +
    (e.note ? '<p>' + esc(e.note) + '</p>' : '');
  if (me !== 'trener') {
    const mine = me ? att[me] : '';
    h += '<div class="att" role="group" aria-label="Obecność">' +
      '<button type="button" class="chip" data-act="att" data-id="' + esc(e.id) + '" data-v="tak" aria-pressed="' + (mine === 'tak') + '">Będę</button>' +
      '<button type="button" class="chip no" data-act="att" data-id="' + esc(e.id) + '" data-v="nie" aria-pressed="' + (mine === 'nie') + '">Nie będę</button></div>';
  }
  h += '<details class="attsum" data-k="att-' + esc(e.id) + '"><summary>Będzie ' + yes.length + ' · Nie ' + no.length + ' · Bez odpowiedzi ' + rest + '</summary>' +
    '<p>Będą: ' + esc(yes.map(pname).join(', ') || '—') + '</p>' +
    '<p>Nie będzie: ' + esc(no.map(pname).join(', ') || '—') + '</p></details></div>' +
    (canEdit() ? '<button type="button" class="x" data-act="evdel" data-id="' + esc(e.id) + '" data-cf>Usuń</button>' : '') + '</li>';
  return h;
}
VIEWS.kalendarz = function () {
  const edit = canEdit();
  if (!edit) UI.evOpen = false;
  const plus = $('#plusc');
  plus.hidden = !edit;
  setPlus(plus, UI.evOpen);
  const t = today();
  const evs = Object.values(D.events);
  const up = evs.filter(e => (e.date || '') >= t).sort(byEvKey);
  const past = evs.filter(e => (e.date || '') < t).sort((a, b) => byEvKey(b, a));
  let h = '<div class="kal"><div class="kal-main">' + (UI.evOpen ? evfHTML() : '');
  h += up.length ? '<ul class="list evs">' + up.map(evHTML).join('') + '</ul>'
    : edit ? '<p class="empty">Brak nadchodzących wydarzeń. Kliknij <b>Dodaj wydarzenie</b>, żeby dodać trening albo mecz.</p>'
      : '<p class="empty">Brak nadchodzących wydarzeń.</p>';
  if (past.length) h += '<details class="past" data-k="past"><summary>Minione (' + past.length + ')</summary><ul class="list evs">' + past.map(evHTML).join('') + '</ul></details>';
  h += '</div>';
  // komputer: z prawej najbliższy mecz i obecność na nim
  const nm = up.find(e => e.type === 'mecz' || e.type === 'womy') || up[0];
  if (nm) {
    const A = attOf(nm);
    const names = l => esc(l.map(pname).join(', ') || '—');
    h += '<aside class="kal-side d-only" aria-label="Najbliższe wydarzenie">' +
      nearHTML(nm, nm.type === 'mecz' || nm.type === 'womy' ? 'Najbliższy mecz' : 'Najbliżej', false) +
      '<section class="card stack" aria-labelledby="atnH"><h3 id="atnH">Obecność</h3><div class="atn">' +
      '<div><b class="c-good">' + A.yes.length + '</b><span>będzie</span></div><div><b class="c-bad">' + A.no.length + '</b><span>nie będzie</span></div>' +
      '<div><b>' + A.rest.length + '</b><span>bez odpowiedzi</span></div></div>' +
      '<p class="atnames"><b>Będą:</b> ' + names(A.yes) + '</p><p class="atnames"><b>Nie będzie:</b> ' + names(A.no) + '</p>' +
      '<p class="atnames mut"><b>Bez odpowiedzi:</b> ' + names(A.rest) + '</p></section></aside>';
  }
  $('#b-kalendarz').innerHTML = h + '</div>';
};
ACT.plusc = () => { UI.evOpen = !UI.evOpen; if (UI.evOpen) UI.focus = '#evName'; refresh(); };
ACT.evclose = () => { UI.evOpen = false; UI.focus = '#plusc'; refresh(); };
SUB.evf = f => {
  const title = f.title.value.trim();
  const date = f.date.value;
  if (!title || !parseYmd(date)) { (title ? f.date : f.title).focus(); return; }
  put('events', uid(), {
    type: TYPE_NAME[f.type.value] ? f.type.value : 'trening', title, date,
    time: f.time.value || '', place: f.place.value.trim(), note: f.note.value.trim(), att: {}
  });
  UI.evOpen = false;
  UI.noRestore = 'evf';
  refresh();
};
ACT.att = el => {
  const me = meId();
  if (!me) { toast('Najpierw wybierz w zakładce Więcej, kim jesteś.'); return; }
  if (me === 'trener') return;
  const ev = D.events[el.dataset.id];
  if (!ev) return;
  const cur = isObj(ev.att) ? ev.att[me] : '';
  const v = el.dataset.v === cur ? '' : el.dataset.v;
  const patch = { att: {} };
  patch.att[me] = v;
  upd('events', ev.id, patch);
};
ACT.evdel = el => { if (canEdit()) del('events', el.dataset.id); };

/* =====================================================================
   ETAP 7b: ekran „Więcej” (#wiecej): kim jestem, najbliższe wydarzenie, linki, motyw
   ===================================================================== */
/* Wydarzenia w bieżącym tygodniu (od poniedziałku do niedzieli) */
function eventsThisWeek() {
  const t = parseYmd(today());
  const mon = new Date(t);
  mon.setDate(t.getDate() - ((t.getDay() + 6) % 7));
  const sun = new Date(mon);
  sun.setDate(mon.getDate() + 6);
  const a = ymd(mon), b = ymd(sun);
  return Object.values(D.events).filter(e => e.date && e.date >= a && e.date <= b).length;
}
function meSelectHTML() {
  const opts = [['', '— wybierz —']].concat(players().map(p => [p.id, plabel(p)]), [['trener', 'Trener']]);
  const v = meId();
  return '<label class="mesel">Jestem<select id="meSel" data-chg="me">' + opts.map(o =>
    '<option value="' + esc(o[0]) + '"' + (o[0] === v ? ' selected' : '') + '>' + esc(o[1]) + '</option>').join('') + '</select></label>';
}
VIEWS.wiecej = function () {
  const mi = meInfo();
  let h = '<div class="stack"><section class="card mecard" aria-label="Kim jestem"><span class="av" aria-hidden="true">' + avHTML(mi) + '</span>' +
    '<span class="who"><strong>' + esc(mi.name || 'Kim jesteś?') + '</strong><span>' + esc(mi.sub || 'Wybierz siebie z listy.') + '</span></span>' +
    (SB.on ? '<button type="button" data-act="logout">Wyloguj</button>' : meSelectHTML()) + '</section>' +
    '<p class="statline" id="stat" aria-live="polite">' + esc(STAT[statKey] || '') + '</p>';
  const ev = nextEvent();
  if (ev) h += nearHTML(ev, 'Najbliżej', true);
  const nw = eventsThisWeek();
  const nr = Object.keys(D.rivals).length;
  const np = players().length;
  const row = (href, cls, icon, title, sub) => '<a href="#' + href + '"><span class="mi ' + cls + '">' + icon + '</span>' +
    '<span class="lt"><b>' + title + '</b><span>' + esc(sub) + '</span></span>' + ICON.chev + '</a>';
  h += '<nav class="card morelist" aria-label="Więcej zakładek">' +
    row('kalendarz', 'blue', ICON.cal, 'Kalendarz i obecność', nw ? plural(nw, 'wydarzenie', 'wydarzenia', 'wydarzeń') + ' w tym tygodniu' : 'Brak wydarzeń') +
    row('rywale', 'or', ICON.shield, 'Rywale', plural(nr, 'drużyna', 'drużyny', 'drużyn')) +
    row('sklad', 'gr', ICON.team, 'Skład', plural(np, 'zawodnik', 'zawodników', 'zawodników')) +
    (SB.on && isCoach() ? row('trener', 'gy', ICON.gear, 'Panel trenera', 'Konta, nazwa drużyny, kopia zapasowa') : '') + '</nav>';
  const th = themeGet();
  h += '<section class="st-sec" aria-labelledby="thL"><span class="lab" id="thL">Motyw</span><div class="seg theme" role="group" aria-labelledby="thL">' +
    [['', 'Auto'], ['light', 'Jasny'], ['dark', 'Ciemny']].map(t =>
      '<button type="button" data-act="theme" data-v="' + t[0] + '" aria-pressed="' + (th === t[0]) + '">' + t[1] + '</button>').join('') + '</div></section></div>';
  $('#b-wiecej').innerHTML = h;
};
CHG.me = el => setMe(el.value);
ACT.logout = () => logout();
ACT.theme = el => {
  const v = el.dataset.v === 'light' || el.dataset.v === 'dark' ? el.dataset.v : '';
  if (v) lsSet(THEME_KEY, v); else lsDel(THEME_KEY);
  themeApply(v);
  refresh();
};

/* =====================================================================
   ETAP 8: zakładka „Rywale”
   ===================================================================== */
const RIV_F = [
  ['serve', 'Zagrywka', ''],
  ['recv', 'Przyjęcie i obrona', ''],
  ['att', 'Atak i kluczowi zawodnicy', ''],
  ['plan', 'Nasz plan na nich', 'np. zagrywać na nr 7, blok na lewym skrzydle']
];
VIEWS.rywale = function () {
  const edit = canEdit();
  if (!edit) UI.rvOpen = false;
  const plus = $('#plusr');
  plus.hidden = !edit;
  setPlus(plus, UI.rvOpen);
  let h = UI.rvOpen ? '<form id="rvf" class="form" autocomplete="off"><div class="fgrid">' +
    '<label>Nowa drużyna<input id="rvName" name="name" required maxlength="80" placeholder="np. SP 45 Mokotów"></label></div>' +
    '<div class="fbtns"><button type="submit" class="btn primary">Dodaj rywala</button>' +
    '<button type="button" class="x mutx" data-act="rvclose">Anuluj</button></div></form>' : '';
  const rs = Object.values(D.rivals).sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'pl'));
  if (!rs.length) {
    h += edit ? '<p class="empty">Kliknij <b>Dodaj rywala</b>, żeby dodać drużynę, z którą gracie na WOMY.</p>'
      : '<p class="empty">Trener nie dodał jeszcze rywali.</p>';
  } else if (edit) {
    h += '<div class="rgrid">' + rs.map(r => '<article class="card rcard"><div class="rh"><h3>' + esc(r.name) + '</h3>' +
      '<button type="button" class="x" data-act="rdel" data-id="' + esc(r.id) + '" data-cf>Usuń</button></div>' +
      RIV_F.map(f => '<label>' + f[1] + '<textarea data-chg="riv" data-id="' + esc(r.id) + '" data-f="' + f[0] + '" maxlength="4000"' +
        (f[2] ? ' placeholder="' + esc(f[2]) + '"' : '') + '>' + esc(r[f[0]] || '') + '</textarea></label>').join('') +
      '</article>').join('') + '</div>';
  } else {
    // tylko do odczytu: notatki jako tekst
    h += '<div class="rgrid">' + rs.map(r => '<article class="card rcard"><div class="rh"><h3>' + esc(r.name) + '</h3></div>' +
      RIV_F.map(f => {
        const t = String(r[f[0]] || '').trim();
        return '<div class="rf"><span class="rfl">' + f[1] + '</span><p' + (t ? '' : ' class="mut"') + '>' + esc(t || '—') + '</p></div>';
      }).join('') +
      '</article>').join('') + '</div>';
  }
  $('#b-rywale').innerHTML = h;
};
ACT.plusr = () => { UI.rvOpen = !UI.rvOpen; if (UI.rvOpen) UI.focus = '#rvName'; refresh(); };
ACT.rvclose = () => { UI.rvOpen = false; UI.focus = '#plusr'; refresh(); };
SUB.rvf = f => {
  const name = f.name.value.trim();
  if (!name) { f.name.focus(); return; }
  put('rivals', uid(), { name, serve: '', recv: '', att: '', plan: '' });
  UI.rvOpen = false;
  UI.noRestore = 'rvf';
  refresh();
};
CHG.riv = el => {
  if (!canEdit()) return;
  const r = D.rivals[el.dataset.id];
  if (!r || String(r[el.dataset.f] || '') === el.value) return;
  const patch = {};
  patch[el.dataset.f] = el.value;
  upd('rivals', r.id, patch);
};
ACT.rdel = el => { if (canEdit()) del('rivals', el.dataset.id); };

/* =====================================================================
   ETAP 9: zakładka „Skład”
   ===================================================================== */
/* Automatyczny pierwszy skład: puste role dostają zawodnika z pasującą pozycją */
function autofill() {
  const lu = cfg('lineup');
  const used = new Set(SLOTS.map(s => lu[s]).filter(id => id && D.players[id]));
  const patch = {};
  const added = [];
  const pl = players();
  SLOTS.forEach(s => {
    if (lu[s] && D.players[lu[s]]) return;
    const cands = pl.filter(p => !used.has(p.id) && posList(p).indexOf(SLOT_POS[s]) >= 0)
      .sort((a, b) => posList(a).length - posList(b).length || numKey(a) - numKey(b) || String(a.name).localeCompare(String(b.name), 'pl'));
    if (!cands.length) return;
    patch[s] = cands[0].id;
    used.add(cands[0].id);
    added.push(plabel(cands[0]) + ' (' + SLOT_NAME[s] + ')');
  });
  if (added.length) {
    upd('cfg', 'lineup', patch);
    toast('Dodano do pierwszego składu: ' + added.join(', '));
  }
}
function luSelect(s, cur, pl) {
  const want = SLOT_POS[s];
  const fit = pl.filter(p => posList(p).indexOf(want) >= 0);
  const rest = pl.filter(p => posList(p).indexOf(want) < 0);
  const opt = p => '<option value="' + esc(p.id) + '"' + (p.id === cur ? ' selected' : '') + '>' +
    esc(plabel(p) + (posList(p).length ? ' · ' + posList(p).join(', ') : '')) + '</option>';
  let o = '<option value="">— rola —</option>';
  if (fit.length) {
    o += '<optgroup label="' + esc(want) + '">' + fit.map(opt).join('') + '</optgroup>';
    if (rest.length) o += '<optgroup label="Pozostali">' + rest.map(opt).join('') + '</optgroup>';
  } else if (rest.length) {
    o += '<optgroup label="Zawodnicy">' + rest.map(opt).join('') + '</optgroup>';
  }
  return '<select data-chg="lu" data-slot="' + s + '" aria-label="' + esc(SLOT_NAME[s]) + '">' + o + '</select>';
}
function posToggles(act, id, list) {
  return POS.map(x => '<button type="button" class="tg" data-act="' + act + '"' + (id ? ' data-id="' + esc(id) + '"' : '') +
    ' data-v="' + esc(x) + '" aria-pressed="' + (list.indexOf(x) >= 0) + '">' + x + '</button>').join('');
}
function pRowHTML(p, edit) {
  const ps = posList(p);
  return '<li><span class="pn">' + (hasNum(p) ? esc(p.num) : '–') + '</span>' +
    '<span class="pnm"><b>' + esc(p.name) + '</b>' + (ps.length ? '<small>' + esc(ps.join(' · ')) + '</small>' : '') + '</span>' +
    (edit ? '<button type="button" class="pencil" data-act="pedit" data-id="' + esc(p.id) + '" aria-label="' + esc('Edytuj: ' + plabel(p)) + '" title="Edytuj zawodnika">' + ICON.pencil + '</button>' : '') + '</li>';
}
/* Kopia zapasowa: w trybie lokalnym w Składzie, w trybie supabase w Panelu trenera */
function backupHTML() {
  const txt = SB.on
    ? 'Pobierz plik z całą drużyną (skład, kalendarz, mecze, rywale, lista filmów bez samych nagrań). „Wczytaj kopię” przenosi dane z pliku do bazy drużyny, np. z wersji strony bez logowania. Filmy dodane jako link przechodzą, wgrane pliki nie. Wpisy o tych samych nazwach zostaną nadpisane.'
    : 'Pobierz plik z całą drużyną (skład, kalendarz, mecze, rywale, lista filmów bez samych nagrań) i wyślij go innym, np. na grupie. Po wczytaniu pliku ich strona będzie miała te same dane. Wpisy o tych samych nazwach zostaną nadpisane.';
  return '<section class="card backup"><h3>Kopia zapasowa i przenoszenie danych</h3>' +
    '<p>' + txt + '</p>' +
    '<div class="fbtns"><button type="button" data-act="bdl">Pobierz kopię (.json)</button>' +
    '<button type="button" data-act="bcopy">Kopiuj dane</button>' +
    '<button type="button" data-act="bload">Wczytaj kopię</button>' +
    '<input type="file" id="bfile" accept=".json,application/json" hidden data-chg="bfile" tabindex="-1"></div></section>';
}
function pEditHTML(p) {
  return '<li class="ed">' +
    '<input class="e-num" data-chg="pnum" data-id="' + esc(p.id) + '" inputmode="numeric" maxlength="3" aria-label="Nr" value="' + esc(hasNum(p) ? p.num : '') + '">' +
    '<input class="e-nm" data-chg="pname" data-id="' + esc(p.id) + '" maxlength="60" aria-label="Imię i nazwisko" value="' + esc(p.name) + '">' +
    '<button type="button" class="x e-del" data-act="pdel" data-id="' + esc(p.id) + '" data-cf>Usuń</button>' +
    '<button type="button" class="pencil ok e-ok" data-act="pok" data-id="' + esc(p.id) + '" aria-label="' + esc('Zatwierdź zmiany: ' + plabel(p)) + '" title="Zatwierdź zmiany">' + ICON.check + '</button>' +
    '<div class="tgs e-pos" role="group" aria-label="Pozycje">' + posToggles('ppos', p.id, posList(p)) + '</div></li>';
}
VIEWS.sklad = function () {
  const pl = players();
  const lu = cfg('lineup');
  const edit = canEdit();
  if (!edit) { UI.luEdit = false; UI.pfOpen = false; UI.pEdit = null; }
  if (UI.pEdit && !D.players[UI.pEdit]) UI.pEdit = null;
  // w trybie supabase nazwa drużyny i kopia zapasowa są w Panelu trenera
  let h = SB.on ? ''
    : '<div class="teamname"><label>Nazwa drużyny<input id="teamIn" data-chg="team" maxlength="60" placeholder="np. SP 12 Warszawa" value="' + esc(cfg('team').name || '') + '"></label></div>';
  h += '<div class="sk-cols"><div class="card sk-col"><div class="sk-h"><h3>Ustawienie wyjściowe (R1)</h3>' +
    (edit ? '<button type="button" class="pencil' + (UI.luEdit ? ' ok' : '') + '" id="luedit" data-act="luedit" aria-label="' +
      (UI.luEdit ? 'Zatwierdź ustawienie wyjściowe" title="Zatwierdź zmiany">' + ICON.check : 'Edytuj ustawienie wyjściowe" title="Edytuj ustawienie wyjściowe">' + ICON.pencil) +
      '</button>' : '') + '</div><dl class="lu">';
  SLOTS.forEach(s => {
    const p = P(lu[s]);
    h += '<div><dt>' + SLOT_NAME[s] + '</dt><dd>' + (UI.luEdit ? luSelect(s, lu[s], pl)
      : (p ? '<b>' + esc(plabel(p)) + '</b>' : '<span class="mut">nie przypisano</span>')) + '</dd></div>';
  });
  h += '</dl></div>';
  h += '<div class="card sk-col"><div class="sk-h"><h3>Zawodnicy <span class="mut">(' + pl.length + ')</span></h3>' +
    (edit ? '<button type="button" class="btn primary addbtn" id="plusp" data-act="pfopen" aria-expanded="' + UI.pfOpen + '">' + ICON.add + 'Dodaj<span class="sr"> zawodnika</span></button>' : '') + '</div>';
  if (UI.pfOpen) {
    h += '<form id="pf" class="form" autocomplete="off"><div class="fgrid pf-grid">' +
      '<label>Nr<input id="pfNum" name="num" inputmode="numeric" pattern="[0-9]*" maxlength="3"></label>' +
      '<label>Imię i nazwisko<input name="name" required maxlength="60"></label></div>' +
      '<div class="pf-pos"><span class="lab">Pozycje</span><div class="tgs" role="group" aria-label="Pozycje">' + posToggles('pfpos', '', UI.pfPos) + '</div></div>' +
      '<div class="fbtns"><button type="submit" class="btn primary">Dodaj zawodnika</button>' +
      '<button type="button" class="x mutx" data-act="pfclose">Zamknij</button></div></form>';
  }
  if (!pl.length) {
    h += edit ? '<p class="empty">Jeszcze nikogo. Kliknij <b>Dodaj</b> obok nagłówka, żeby dodać zawodników.</p>'
      : '<p class="empty">Trener nie dodał jeszcze zawodników.</p>';
  } else h += '<ul class="list pl">' + pl.map(p => (UI.pEdit === p.id ? pEditHTML(p) : pRowHTML(p, edit))).join('') + '</ul>';
  h += '</div></div>';
  if (!SB.on) h += backupHTML();
  $('#b-sklad').innerHTML = h;
};

CHG.team = el => {
  if (!canEdit()) return;
  const name = el.value.trim();
  if (name === String(cfg('team').name || '')) return;
  put('cfg', 'team', { name });
  renderHeader();
};
ACT.luedit = () => { UI.luEdit = !UI.luEdit; refresh(); };
CHG.lu = el => {
  const slot = el.dataset.slot;
  const v = el.value;
  const lu = cfg('lineup');
  const patch = {};
  patch[slot] = v;
  if (v) SLOTS.forEach(s => { if (s !== slot && lu[s] === v) patch[s] = ''; });   // jedna osoba = jedna rola
  upd('cfg', 'lineup', patch);
  refresh();
};
ACT.pfopen = () => {
  UI.pfOpen = !UI.pfOpen;
  if (UI.pfOpen) { UI.pEdit = null; UI.focus = '#pfNum'; } else UI.pfPos = [];
  refresh();
};
ACT.pfclose = () => { UI.pfOpen = false; UI.pfPos = []; UI.focus = '#plusp'; refresh(); };
ACT.pfpos = el => {
  const v = el.dataset.v;
  const i = UI.pfPos.indexOf(v);
  if (i >= 0) UI.pfPos.splice(i, 1); else UI.pfPos.push(v);
  el.setAttribute('aria-pressed', String(i < 0));
};
SUB.pf = f => {
  const name = f.name.value.trim();
  if (!name) { f.name.focus(); return; }
  const num = f.num.value.replace(/\D/g, '').slice(0, 3);
  put('players', uid(), { num, name, pos: POS.filter(x => UI.pfPos.indexOf(x) >= 0) });
  UI.pfPos = [];
  autofill();
  UI.noRestore = 'pf';
  UI.focus = '#pfNum';
  refresh();
};
ACT.pedit = el => { UI.pEdit = el.dataset.id; refresh(); };
ACT.pok = () => {
  const a = document.activeElement;
  if (a && a.dataset && (a.dataset.chg === 'pnum' || a.dataset.chg === 'pname')) CHG[a.dataset.chg](a);
  UI.pEdit = null;
  autofill();
  refresh();
};
ACT.ppos = el => {
  const p = P(el.dataset.id);
  if (!p) return;
  const list = posList(p);
  const v = el.dataset.v;
  const next = list.indexOf(v) >= 0 ? list.filter(x => x !== v) : POS.filter(x => x === v || list.indexOf(x) >= 0);
  upd('players', p.id, { pos: next });
  el.setAttribute('aria-pressed', String(next.indexOf(v) >= 0));
  // odznaczona pozycja pasowała do roli tej osoby w ustawieniu wyjściowym → zwolnij rolę,
  // żeby uzupełnianie mogło przenieść ją do nowej roli, a w starą wpisać kogoś innego
  if (next.indexOf(v) < 0) {
    const lu = cfg('lineup');
    const free = {};
    SLOTS.forEach(s => { if (lu[s] === p.id && SLOT_POS[s] === v) free[s] = ''; });
    if (Object.keys(free).length) upd('cfg', 'lineup', free);
  }
  autofill();
};
CHG.pnum = el => {
  const p = P(el.dataset.id);
  if (!p) return;
  const num = el.value.replace(/\D/g, '').slice(0, 3);
  el.value = num;
  if (num !== String(hasNum(p) ? p.num : '')) upd('players', p.id, { num });
};
CHG.pname = el => {
  const p = P(el.dataset.id);
  if (!p) return;
  const name = el.value.trim();
  if (!name) { el.value = p.name || ''; return; }
  if (name !== p.name) upd('players', p.id, { name });
};
ACT.pdel = el => {
  const id = el.dataset.id;
  UI.pEdit = null;
  del('players', id);
  if (UI.me === id) { UI.me = ''; lsSet('me', ''); }
  refresh();
};

/* =====================================================================
   ETAP 9b: zakładka „Panel trenera” (#trener, tylko trener w trybie supabase)
   ===================================================================== */
const ACC = { list: null, at: 0, loading: false, err: false };   // konta zawodników z tabeli accounts
function loadAccounts(force) {
  if (!isCoach() || ACC.loading) return;
  if (!force && ACC.list && Date.now() - ACC.at < 30000) return;
  ACC.loading = true;
  const done = () => { ACC.loading = false; ACC.at = Date.now(); if (UI.tab === 'trener') renderView('trener'); };
  SB.client.from('accounts').select('player_id,login,user_id,is_stat,last_login').eq('team_id', SB.ses.team_id).then(r => {
    if (r.error) ACC.err = true;
    else {
      ACC.err = false;
      ACC.list = {};
      (r.data || []).forEach(a => { ACC.list[a.player_id] = a; });
    }
    done();
  }, () => { ACC.err = true; done(); });
}
function whenTxt(iso) {
  const d = new Date(iso);
  return isNaN(d) ? '' : dayMon(ymd(d)) + ', ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}
function accRowHTML(p, a) {
  if (!a) return '<li><div class="acc-who"><b>' + esc(plabel(p)) + '</b><small>Konto w przygotowaniu…</small></div></li>';
  const st = a.user_id ? 'Ma własne hasło' : 'Czeka na pierwsze logowanie';
  const last = a.last_login ? 'ostatnie logowanie ' + whenTxt(a.last_login) : 'jeszcze bez logowania';
  return '<li><div class="acc-who"><b>' + esc(plabel(p)) + '</b><small><span class="' + (a.user_id ? 'acc-ok' : 'acc-wait') + '">' + st + '</span> · ' + esc(last) + '</small></div>' +
    '<label class="acc-login">Login<input data-chg="login" data-id="' + esc(p.id) + '" maxlength="30" autocomplete="off" autocapitalize="off" spellcheck="false" value="' + esc(a.login) + '"></label>' +
    '<div class="acc-acts"><button type="button" class="tg" data-act="pstat" data-id="' + esc(p.id) + '" aria-pressed="' + !!a.is_stat + '">Statystyk</button>' +
    '<button type="button" class="x" data-act="preset" data-id="' + esc(p.id) + '" data-cf data-confirm="Na pewno zresetować?">Resetuj hasło</button></div></li>';
}
/* E-mail trenera: tylko do linku „Nie pamiętam hasła” (nie do logowania) */
function mailHTML(busy) {
  const real = SB.email && !SB.email.endsWith(PLAYER_DOMAIN);
  return '<form id="cef" class="form"><h4>E-mail do zmiany hasła</h4>' +
    (real ? '' : '<p class="auth-msg">Nie masz jeszcze e-maila. Wpisz go, żeby nie stracić dostępu do drużyny.</p>') +
    '<input name="user" autocomplete="username" value="' + esc(SB.ses.login || '') + '" hidden>' +
    '<div class="fgrid"><label>E-mail<input name="email" type="email" maxlength="254" autocomplete="email" autocapitalize="off" spellcheck="false" value="' + (real ? esc(SB.email) : '') + '" required></label>' +
    '<label>Obecne hasło trenera<input name="cur" type="password" maxlength="72" autocomplete="current-password" required></label></div>' +
    '<div class="fbtns"><button type="submit" class="btn' + (real ? '' : ' primary') + '"' + busy + '>Zapisz e-mail</button></div>' +
    '<p class="note">Gdy zapomnisz hasła trenera, kliknij „Nie pamiętam hasła” na ekranie logowania: link przyjdzie na ten adres. Nie służy do logowania i nikt go nie widzi. Zmiana działa od razu.</p></form>';
}
VIEWS.trener = function () {
  const box = $('#b-trener');
  if (!isCoach()) { box.innerHTML = ''; return; }
  loadAccounts();
  const pl = players();
  if (ACC.list && !ACC.loading && pl.some(p => !ACC.list[p.id]) && Date.now() - ACC.at > 3000) loadAccounts(true);   // nowy zawodnik
  const name = String(cfg('team').name || '');
  const busy = UI.tpBusy ? ' disabled' : '';
  let h = '<section class="card tp-sec"><h3>Drużyna</h3><div class="tp-team">' +
    '<label class="tp-name">Nazwa drużyny<input id="teamIn" data-chg="team" maxlength="60" placeholder="np. SP 12 Warszawa" value="' + esc(name) + '"></label>' +
    '<label class="tp-login">Twój login<input data-chg="clogin" maxlength="30" autocomplete="off" autocapitalize="off" spellcheck="false" value="' + esc(SB.ses.login || '') + '"></label></div>' +
    '<p class="note">Wszyscy logują się swoim loginem i własnym hasłem. Zawodnik za pierwszym razem wpisuje zamiast własnego hasła hasło grupowe. Loginy są unikalne na całej stronie.</p></section>';

  h += '<section class="card tp-sec"><h3>Hasła</h3><div class="tp-grid">' +
    '<form id="gpf" class="form" autocomplete="off"><h4>Zmień hasło grupowe</h4>' +
    '<label>Nowe hasło grupowe (min. 6 znaków)<input name="pw" minlength="6" maxlength="72" autocomplete="off" autocapitalize="off" spellcheck="false" required></label>' +
    '<div class="fbtns"><button type="submit" class="btn primary"' + busy + '>Zmień hasło grupowe</button></div>' +
    '<p class="note">Hasło grupowe służy tylko do pierwszego logowania. Konta z własnym hasłem działają dalej.</p></form>' +
    '<form id="cpf" class="form"><h4>Zmień hasło trenera</h4>' +
    '<input name="user" autocomplete="username" value="' + esc(SB.ses.login || '') + '" hidden>' +
    '<div class="fgrid"><label>Obecne hasło<input name="cur" type="password" maxlength="72" autocomplete="current-password" required></label>' +
    '<label>Nowe hasło<input name="pw1" type="password" minlength="8" maxlength="72" autocomplete="new-password" required></label>' +
    '<label>Powtórz nowe hasło<input name="pw2" type="password" minlength="8" maxlength="72" autocomplete="new-password" required></label></div>' +
    '<div class="fbtns"><button type="submit" class="btn primary"' + busy + '>Zmień hasło trenera</button></div>' +
    '<p class="note">Logujesz się loginem ' + esc(SB.ses.login || '') + '.</p></form>' +
    mailHTML(busy) + '</div></section>';

  h += '<section class="card tp-sec"><h3>Konta zawodników</h3>' +
    '<p class="note">Login nadaje się sam, gdy dodajesz zawodnika w Składzie (unikalny na całej stronie, więc czasem z inicjałem albo numerem). Podaj go zawodnikowi razem z hasłem grupowym. „Statystyk” może też zapisywać mecze. „Resetuj hasło” przywraca logowanie hasłem grupowym.</p>';
  if (!pl.length) h += '<p class="empty">Dodaj zawodników w zakładce <a href="#sklad">Skład</a>, a tu pojawią się ich konta.</p>';
  else if (!ACC.list) {
    h += ACC.err ? '<p class="empty">Nie udało się wczytać kont.</p><button type="button" data-act="accreload">Spróbuj ponownie</button>'
      : '<p class="empty">Wczytywanie kont…</p>';
  } else h += '<ul class="list acc">' + pl.map(p => accRowHTML(p, ACC.list[p.id])).join('') + '</ul>';
  h += '</section>';

  h += backupHTML();

  h += '<section class="card tp-sec tp-out"><h3>Konto</h3><div class="fbtns"><button type="button" data-act="logout">Wyloguj</button></div></section>' +
    '<section class="card tp-sec tp-danger"><h3>Usuń drużynę</h3>' +
    '<p>Usuwa wszystkie dane drużyny, pliki filmów oraz konta zawodników i trenera. Tego nie da się cofnąć.</p>' +
    '<form id="tdf" class="tdf" autocomplete="off"><label>Wpisz nazwę drużyny, żeby potwierdzić<input id="delName" name="confirm" maxlength="60" autocomplete="off"></label>' +
    '<button type="button" class="b-bad" data-act="tdel" data-cf data-confirm="Na pewno? Kliknij jeszcze raz"' + busy + '>' +
    (UI.tpBusy === 'del' ? 'Usuwanie…' : 'Usuń drużynę') + '</button></form></section>';
  box.innerHTML = h;
};

ACT.accreload = () => loadAccounts(true);
SUB.cef = async f => {
  if (!isCoach() || UI.tpBusy) return;
  const email = f.email.value.trim().toLowerCase(), cur = f.cur.value;
  if (!okMail(email)) { toast(AM.badMail); return; }
  if (email === SB.email) { toast('To jest już Twój e-mail.'); return; }
  if (!cur) { toast('Wpisz obecne hasło trenera.'); return; }
  UI.tpBusy = true;
  refresh();
  try {
    // zmiana od razu w bazie, bez linku potwierdzającego (wymaga obecnego hasła)
    const r = await rpc('set_coach_email', { p_email: email, p_password: cur });
    const st = r && r.status;
    if (st === 'ok') {
      SB.email = r.email;
      UI.noRestore = 'cef';
      toast('E-mail zapisany. Na niego przyjdzie link, gdy zapomnisz hasła.');
      SB.client.auth.refreshSession().catch(() => { /* niekrytyczne */ });
    } else {
      toast(st === 'bad' ? 'Obecne hasło jest nieprawidłowe.' : st === 'locked' ? AM.lock
        : st === 'taken' ? 'Ten e-mail ma już inne konto. Wpisz inny.' : st === 'invalid' ? AM.badMail
        : 'Nie udało się zapisać e-maila.');
    }
  } catch (e) { toast(AM.net); }
  UI.tpBusy = false;
  refresh();
};
CHG.clogin = async el => {
  if (!isCoach()) return;
  const old = SB.ses.login || '';
  const v = el.value.trim();
  if (v === old) { el.value = old; return; }
  if (!/^[^\s@/\\]{1,30}$/.test(v)) { el.value = old; toast(AM.badLogin); return; }
  try {
    const r = await rpc('set_coach_login', { p_login: v });
    if (r && r.ok) { SB.ses.login = r.login; toast('Twój nowy login: ' + r.login); }
    else toast(r && r.error === 'taken' ? 'Login „' + v + '” jest już zajęty.' : 'Nie udało się zmienić loginu.');
  } catch (e) { toast(MSG.saveErr); }
  refresh();
};
ACT.logout = () => logout();
CHG.login = async el => {
  if (!isCoach() || !ACC.list) return;
  const a = ACC.list[el.dataset.id];
  if (!a) return;
  const v = el.value.trim();
  const old = a.login;
  if (v === old) { el.value = old; return; }
  if (!/^[^\s@/\\]{1,30}$/.test(v)) { el.value = old; toast(AM.badLogin); return; }
  a.login = v;                          // od razu w widoku; przy błędzie wraca stary
  try {
    const r = await rpc('set_login', { p_player: el.dataset.id, p_login: v });
    if (r && r.ok) toast('Nowy login: ' + r.login);
    else { a.login = old; toast(r && r.error === 'taken' ? 'Login „' + v + '” jest już zajęty.' : 'Nie udało się zmienić loginu.'); }
  } catch (e) { a.login = old; toast(MSG.saveErr); }
  loadAccounts(true);
};
ACT.pstat = async el => {
  if (!isCoach() || !ACC.list) return;
  const id = el.dataset.id;
  const a = ACC.list[id];
  if (!a) return;
  const on = !a.is_stat;
  a.is_stat = on;
  el.setAttribute('aria-pressed', String(on));
  try {
    const r = await rpc('set_stat', { p_player: id, p_on: on });
    if (!r || !r.ok) throw r;
    toast(on ? 'Statystyk: ' + plabel(P(id)) + '. Może zapisywać mecze.' : 'Odebrano rolę Statystyk: ' + plabel(P(id)) + '.');
  } catch (e) { a.is_stat = !on; toast(MSG.saveErr); }
  loadAccounts(true);
};
ACT.preset = async el => {
  if (!isCoach()) return;
  const p = P(el.dataset.id);
  try {
    const r = await rpc('reset_player', { p_player: el.dataset.id });
    if (!r || !r.ok) throw r;
    toast('Hasło zresetowane. ' + (p ? pname(p) : 'Zawodnik') + ' zaloguje się znowu hasłem grupowym.');
  } catch (e) { toast('Nie udało się zresetować hasła. Spróbuj ponownie.'); }
  loadAccounts(true);
};
SUB.gpf = async f => {
  if (!isCoach() || UI.tpBusy) return;
  const pw = f.pw.value;
  if (pw.length < 6) { toast(AM.groupShort); return; }
  UI.tpBusy = true;
  refresh();
  try {
    const r = await rpc('set_group_password', { p_new: pw });
    if (!r || !r.ok) throw r;
    UI.noRestore = 'gpf';
    toast('Hasło grupowe zmienione. Konta z własnym hasłem działają dalej.');
  } catch (e) { toast(e && e.error === 'group' ? AM.groupShort : MSG.saveErr); }
  UI.tpBusy = false;
  refresh();
};
SUB.cpf = async f => {
  if (!isCoach() || UI.tpBusy) return;
  const cur = f.cur.value, p1 = f.pw1.value, p2 = f.pw2.value;
  if (p1.length < 8) { toast(AM.pwShort); return; }
  if (p1 !== p2) { toast(AM.pwDiff); return; }
  UI.tpBusy = true;
  refresh();
  try {
    // obecne hasło sprawdzamy ponownym zalogowaniem, potem zmiana
    const s = await SB.client.auth.signInWithPassword({ email: SB.email, password: cur });
    if (s.error) toast(authErr(s.error, 'Obecne hasło jest nieprawidłowe.'));
    else {
      const u = await SB.client.auth.updateUser({ password: p1 });
      if (u.error) toast(authErr(u.error, 'Nie udało się zmienić hasła.'));
      else { UI.noRestore = 'cpf'; toast('Hasło trenera zmienione.'); }
    }
  } catch (e) { toast(AM.net); }
  UI.tpBusy = false;
  refresh();
};
SUB.tdf = () => { toast('Kliknij przycisk „Usuń drużynę”.'); };
/* Pliki filmów drużyny usuwa Storage API (baza nie usuwa samych plików) */
async function removeTeamFiles() {
  const T = SB.ses.team_id;
  const bucket = SB.client.storage.from('clips');
  for (let i = 0; i < 200; i++) {
    const r = await bucket.list(T, { limit: 100 });
    if (r.error) throw r.error;
    const paths = (r.data || []).filter(o => o && o.name && o.id).map(o => T + '/' + o.name);
    if (!paths.length) return;
    const d = await bucket.remove(paths);
    if (d.error) throw d.error;
    if (!d.data || !d.data.length) throw new Error('remove');
  }
}
ACT.tdel = async () => {
  if (!isCoach() || UI.tpBusy) return;
  const inp = $('#delName');
  const v = inp ? inp.value.trim() : '';
  const name = String(cfg('team').name || '').trim();
  if (!name) { toast('Najpierw wpisz nazwę drużyny w sekcji „Drużyna”.'); return; }
  if (v.toLocaleLowerCase('pl') !== name.toLocaleLowerCase('pl')) {
    toast('Wpisz dokładnie nazwę drużyny, żeby ją usunąć.');
    if (inp) inp.focus();
    return;
  }
  UI.tpBusy = 'del';
  refresh();
  try {
    await removeTeamFiles();
    const r = await rpc('delete_team', { p_confirm: v });
    if (!r || !r.ok) throw r;
  } catch (e) {
    UI.tpBusy = false;
    toast('Nie udało się usunąć drużyny. Spróbuj ponownie.');
    refresh();
    return;
  }
  UI.tpBusy = false;
  await logout('');
  AUTH.info = 'Drużyna usunięta razem z danymi, filmami i wszystkimi kontami.';
  refresh();
};

/* =====================================================================
   ETAP 9c: ekran logowania (tryb supabase, nikt nie jest zalogowany)
   Trener i zawodnicy logują się tak samo: login + hasło, bez kodu drużyny.
   Login jest unikalny na całej stronie, więc sam wskazuje konto i drużynę.
   Konta zawodników w Supabase Auth mają sztuczne adresy z losowego klucza (PLAYER_DOMAIN).
   Konto trenera ma jego prawdziwy e-mail, który służy tylko do linku „Nie pamiętam hasła”.
   ===================================================================== */
function authMsgHTML() {
  return (AUTH.msg ? '<p class="auth-msg" role="alert">' + esc(AUTH.msg) + '</p>' : '') +
    (AUTH.info ? '<p class="auth-info" role="status">' + esc(AUTH.info) + '</p>' : '');
}
const authBtn = label => '<button type="submit" class="btn primary"' + (AUTH.busy ? ' disabled' : '') + '>' + (AUTH.busy ? 'Chwileczkę…' : label) + '</button>';
const linkBtn = (v, label) => '<button type="button" class="linkbtn" data-act="authgo" data-v="' + v + '">' + label + '</button>';
const loginField = (id, label, ph) => '<label>' + label + '<input id="' + id + '" name="login" maxlength="30" autocomplete="username" autocapitalize="off" spellcheck="false"' + (ph ? ' placeholder="' + ph + '"' : '') + ' required></label>';

VIEWS.login = function () {
  const s = AUTH.screen;
  let h = '<div class="auth">';
  if (s === 'loading') {
    h += '<h2 id="h-login" class="sr">Logowanie</h2><p class="auth-load">Łączenie z danymi drużyny…</p>';
  } else if (s === 'error') {
    h += '<h2 id="h-login">Logowanie</h2>' + authMsgHTML() +
      '<div class="fbtns"><button type="button" class="btn primary" data-act="authretry">Spróbuj ponownie</button></div>';
  } else if (s === 'first') {
    const F = AUTH.first || {};
    h += '<h2 id="h-login">Ustaw własne hasło</h2>' +
      '<p>Witaj, <b>' + esc(F.login) + '</b>! To Twoje pierwsze logowanie. Ustaw własne hasło: od teraz będziesz logować się nim, a nie hasłem grupowym.</p>' +
      authMsgHTML() +
      '<form id="lnf" class="aform"><input name="user" autocomplete="username" value="' + esc(F.login) + '" hidden>' +
      '<label>Nowe hasło (min. 8 znaków)<input id="lnPw1" name="pw1" type="password" minlength="8" maxlength="72" autocomplete="new-password" required></label>' +
      '<label>Powtórz hasło<input name="pw2" type="password" minlength="8" maxlength="72" autocomplete="new-password" required></label>' +
      '<div class="fbtns">' + authBtn('Zapisz hasło i wejdź') + '<button type="button" class="x mutx" data-act="authgo" data-v="login">Anuluj</button></div></form>';
  } else if (s === 'create') {
    h += '<h2 id="h-login">Załóż drużynę</h2>' +
      '<p class="mut">Logujesz się swoim loginem i hasłem trenera. Zawodnicy dostaną od Ciebie swoje loginy i hasło grupowe.</p>' + authMsgHTML() +
      '<form id="ltf" class="aform">' +
      '<label>Nazwa drużyny<input id="ltTeam" name="team" maxlength="60" placeholder="np. SP 12 Warszawa" required></label>' +
      '<label>Twój login<input name="login" maxlength="30" autocomplete="username" autocapitalize="off" spellcheck="false" value="Trener" required>' +
      '<small class="hint">Bez spacji. Musi być unikalny na całej stronie, np. „TrenerKowalski”.</small></label>' +
      '<label>E-mail (tylko do zmiany hasła)<input name="email" type="email" maxlength="254" autocomplete="email" autocapitalize="off" spellcheck="false" placeholder="np. trener@szkola.pl" required>' +
      '<small class="hint">Nie służy do logowania i nikt go nie zobaczy. Wyślemy na niego link, gdy zapomnisz hasła.</small></label>' +
      '<label>Hasło trenera (min. 8 znaków)<input name="pw1" type="password" minlength="8" maxlength="72" autocomplete="new-password" required></label>' +
      '<label>Powtórz hasło trenera<input name="pw2" type="password" minlength="8" maxlength="72" autocomplete="new-password" required></label>' +
      '<label>Hasło grupowe dla zawodników (min. 6 znaków)<input name="group" minlength="6" maxlength="72" autocomplete="off" autocapitalize="off" spellcheck="false" required>' +
      '<small class="hint">Podasz je zawodnikom razem z ich loginami. Służy tylko do pierwszego logowania.</small></label>' +
      '<div class="fbtns">' + authBtn('Załóż drużynę') + '</div></form>' +
      '<div class="auth-links">' + linkBtn('login', 'Mam już drużynę: zaloguj się') + '</div>';
  } else if (s === 'created') {
    const C = AUTH.created || {};
    h += '<h2 id="h-login">Drużyna założona</h2>' +
      '<p>Zapamiętaj swój login: nim logujesz się na każdym urządzeniu. Gdy zapomnisz hasła, kliknij „Nie pamiętam hasła” i wpisz swój e-mail.</p>' +
      '<dl class="created">' +
      '<dt>Twój login</dt><dd><b>' + esc(C.login) + '</b></dd>' +
      '<dt>E-mail do zmiany hasła</dt><dd>' + esc(C.email) + '</dd></dl>' +
      '<p class="note">Dodaj zawodników w Składzie, a ich loginy zobaczysz w Panelu trenera. Każdemu podaj jego login i hasło grupowe.</p>' +
      '<div class="fbtns"><button type="button" class="btn primary" data-act="authin">Wchodzę</button>' +
      '<button type="button" data-act="copycreated">Kopiuj dane</button></div>';
  } else if (s === 'forgot') {
    h += '<h2 id="h-login">Nie pamiętam hasła</h2>' +
      '<p class="mut"><b>Zawodnik:</b> poproś trenera, żeby zresetował Twoje hasło w Panelu trenera. Potem zalogujesz się hasłem grupowym.</p>' +
      '<p class="mut"><b>Trener:</b> wpisz e-mail podany przy zakładaniu drużyny. Wyślemy na niego link do ustawienia nowego hasła.</p>' + authMsgHTML() +
      '<form id="lff" class="aform">' +
      '<label>E-mail trenera<input id="lfMail" name="email" type="email" maxlength="254" autocomplete="email" autocapitalize="off" spellcheck="false" required></label>' +
      '<div class="fbtns">' + authBtn('Wyślij link') + '</div></form>' +
      '<div class="auth-links">' + linkBtn('login', 'Wróć do logowania') + '</div>';
  } else if (s === 'newpw') {
    h += '<h2 id="h-login">Ustaw nowe hasło</h2>' +
      '<p>Link z e-maila zadziałał. Wpisz nowe hasło trenera: od teraz logujesz się nim razem ze swoim loginem.</p>' + authMsgHTML() +
      '<form id="lrf" class="aform">' +
      '<label>Nowe hasło (min. 8 znaków)<input id="lrPw1" name="pw1" type="password" minlength="8" maxlength="72" autocomplete="new-password" required></label>' +
      '<label>Powtórz nowe hasło<input name="pw2" type="password" minlength="8" maxlength="72" autocomplete="new-password" required></label>' +
      '<div class="fbtns">' + authBtn('Zapisz hasło i wejdź') + '<button type="button" class="x mutx" data-act="authcancelpw">Anuluj</button></div></form>';
  } else {
    h += '<h2 id="h-login">Zaloguj się</h2>' + authMsgHTML() +
      '<form id="lpf" class="aform">' + loginField('lpLogin', 'Login', 'np. Ola') +
      '<label>Hasło<input name="pw" type="password" maxlength="72" autocomplete="current-password" required></label>' +
      '<p class="note">Pierwszy raz? Wpisz hasło grupowe od trenera.</p>' +
      '<div class="fbtns">' + authBtn('Zaloguj się') + '</div></form>' +
      '<div class="auth-links">' + linkBtn('forgot', 'Nie pamiętam hasła') + linkBtn('create', 'Załóż drużynę') + '</div>';
  }
  $('#b-login').innerHTML = h + '</div>';
};

/* Jedna operacja logowania naraz; błąd sieci zamienia się w jasny komunikat */
async function authRun(fn) {
  if (AUTH.busy) return;
  AUTH.busy = true;
  AUTH.msg = '';
  AUTH.info = '';
  refresh();
  try { await fn(); } catch (e) { AUTH.msg = authErr(e, AM.net); }
  AUTH.busy = false;
  if (AUTH.gate) refresh();
}
const say = m => { AUTH.msg = m; };
const SCREEN_FOCUS = { login: '#lpLogin', forgot: '#lfMail', create: '#ltTeam', first: '#lnPw1', newpw: '#lrPw1' };
function goScreen(s) {
  AUTH.screen = s;
  UI.focus = SCREEN_FOCUS[s] || null;
}
ACT.authgo = el => {
  if (AUTH.busy) return;
  AUTH.msg = ''; AUTH.info = ''; AUTH.first = null;
  goScreen(el.dataset.v);
  refresh();
};
ACT.authretry = () => location.reload();
ACT.authin = () => { if (!AUTH.busy) enterApp(); };
ACT.authcancelpw = async () => {
  if (AUTH.busy) return;
  AUTH.recovery = false;
  await dropSession();
  toLoggedOut('');
};
ACT.copycreated = () => {
  const C = AUTH.created;
  if (!C) return;
  copyText('Login trenera: ' + C.login + '\nE-mail do zmiany hasła: ' + C.email)
    .then(ok => toast(ok ? 'Skopiowano. Zapisz to w bezpiecznym miejscu.' : 'Nie udało się skopiować.'));
};
/* Losowy identyfikator konta Auth (crypto.randomUUID nie zawsze jest dostępne, np. z file://) */
function randUuid() {
  try { if (crypto.randomUUID) return crypto.randomUUID(); } catch (e) { /* niżej zapas */ }
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 15) | 64;
  b[8] = (b[8] & 63) | 128;
  const x = Array.from(b, v => (v + 256).toString(16).slice(1)).join('');
  return x.slice(0, 8) + '-' + x.slice(8, 12) + '-' + x.slice(12, 16) + '-' + x.slice(16, 20) + '-' + x.slice(20);
}
const okMail = v => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) && v.length <= 254 && !v.endsWith(PLAYER_DOMAIN);
/* Konto Auth trenera z jego e-mailem. Gdy e-mail ma już konto (np. po usunięciu drużyny), logujemy się na nie. */
async function signUpCoach(email, password) {
  const s = await SB.client.auth.signUp({ email, password });
  if (s.error) {
    const c = s.error.code;
    if (c === 'user_already_exists' || c === 'email_exists') {
      const i = await SB.client.auth.signInWithPassword({ email, password });
      if (!i.error) return true;
      say(AM.mailTaken);
      return false;
    }
    if (c === 'email_address_invalid' || c === 'validation_failed') { say(AM.badMail); return false; }
    say(authErr(s.error, AM.net));
    return false;
  }
  if (!s.data || !s.data.session) { say(AM.confirm); return false; }
  return true;
}
async function dropSession() {
  try { await SB.client.auth.signOut({ scope: 'local' }); } catch (e) { /* brak */ }
}

/* Logowanie: login + hasło (własne; zawodnik za pierwszym razem grupowe) */
SUB.lpf = f => {
  const login = f.login.value.trim(), pw = f.pw.value;
  if (!login || !pw) { say('Wpisz login i hasło.'); refresh(); return; }
  authRun(async () => {
    const r = await rpc('player_lookup', { p_login: login });
    const st = r && r.status;
    if (st === 'locked') return say(AM.lock);
    if (st === 'coach') {
      const c = await rpc('coach_email', { p_login: login, p_password: pw });
      if (!c || c.status !== 'ok') return say(c && c.status === 'locked' ? AM.lock : AM.badP);
      const s = await SB.client.auth.signInWithPassword({ email: c.email, password: pw });
      if (s.error) return say(authErr(s.error, AM.badP));
      UI.noRestore = 'lpf';
      return enterApp();
    }
    if (st === 'password') {
      const s = await SB.client.auth.signInWithPassword({ email: r.email, password: pw });
      if (s.error) return say(authErr(s.error, AM.badP));
      UI.noRestore = 'lpf';
      return enterApp();
    }
    if (st === 'first') {
      const g = await rpc('player_check_group', { p_login: login, p_password: pw });
      if (g && g.status === 'ok') {
        AUTH.first = { login, group: pw, email: g.email };
        UI.noRestore = 'lpf';
        goScreen('first');
        return;
      }
      return say(g && g.status === 'locked' ? AM.lock : AM.badP);
    }
    say(AM.badP);
  });
};
/* Zawodnik, pierwsze logowanie: własne hasło → konto w Supabase Auth → połączenie z kontem zawodnika */
SUB.lnf = f => {
  const F = AUTH.first;
  const p1 = f.pw1.value, p2 = f.pw2.value;
  if (!F) { goScreen('login'); refresh(); return; }
  if (p1.length < 8) { say(AM.pwShort); refresh(); return; }
  if (p1 !== p2) { say(AM.pwDiff); refresh(); return; }
  if (p1 === F.group) { say(AM.pwIsGroup); refresh(); return; }
  authRun(async () => {
    const s = await SB.client.auth.signUp({ email: F.email, password: p1 });
    if (s.error) {
      const c = s.error.code;
      return say(c === 'user_already_exists' || c === 'email_exists' ? AM.blocked : authErr(s.error, AM.net));
    }
    if (!s.data || !s.data.session) return say(AM.confirm);
    const c = await rpc('player_claim', { p_login: F.login, p_password: F.group });
    if (!c || c.status !== 'ok') {
      await dropSession();
      return say(c && c.status === 'locked' ? AM.lock : AM.blocked);
    }
    AUTH.first = null;
    UI.noRestore = 'lnf';
    toast('Hasło ustawione. Od teraz logujesz się nim.');
    return enterApp();
  });
};
/* Trener zakłada drużynę: konto Auth ze sztucznym adresem, potem drużyna w bazie */
SUB.ltf = f => {
  const name = f.team.value.trim(), login = f.login.value.trim(), email = f.email.value.trim().toLowerCase(), p1 = f.pw1.value, p2 = f.pw2.value, group = f.group.value;
  if (!name) { say('Wpisz nazwę drużyny.'); refresh(); return; }
  if (!/^[^\s@/\\]{1,30}$/.test(login)) { say(AM.badLogin); refresh(); return; }
  if (!okMail(email)) { say(AM.badMail); refresh(); return; }
  if (p1.length < 8) { say(AM.pwShort); refresh(); return; }
  if (p1 !== p2) { say(AM.pwDiff); refresh(); return; }
  if (group.length < 6) { say(AM.groupShort); refresh(); return; }
  if (group === p1) { say('Hasło grupowe musi być inne niż hasło trenera.'); refresh(); return; }
  authRun(async () => {
    if (!(await rpc('login_available', { p_login: login }))) return say(AM.loginTaken);
    if (!(await signUpCoach(email, p1))) return;
    let r = null;
    try { r = await rpc('create_team', { p_name: name, p_login: login, p_group: group }); } catch (e) { r = null; }
    if (!r || !r.code) {
      await dropSession();
      return say(r && r.error === 'name' ? 'Wpisz nazwę drużyny (do 60 znaków).'
        : r && r.error === 'login' ? AM.badLogin
        : r && r.error === 'taken' ? AM.loginTaken
        : r && r.error === 'group' ? AM.groupShort
        : r && r.error === 'member' ? 'Ten e-mail ma już drużynę. Zaloguj się swoim loginem trenera.'
        : r && r.error === 'auth' ? AM.badMail
        : 'Nie udało się założyć drużyny. Spróbuj ponownie.');
    }
    AUTH.created = { code: r.code, login: r.login, email };
    UI.noRestore = 'ltf';
    goScreen('created');
  });
};
/* Trener nie pamięta hasła: Supabase wysyła link na jego e-mail; link wraca na tę stronę (ekran „newpw”) */
SUB.lff = f => {
  const email = f.email.value.trim().toLowerCase();
  if (!okMail(email)) { say(AM.badMail); refresh(); return; }
  authRun(async () => {
    const opt = /^https?:$/.test(location.protocol) ? { redirectTo: location.origin + location.pathname } : {};
    const r = await SB.client.auth.resetPasswordForEmail(email, opt);
    if (r.error && (r.error.status === 429 || r.error.code === 'over_email_send_rate_limit'))
      return say('Wysłano już dużo e-maili. Spróbuj ponownie za godzinę.');
    if (r.error && isNetErr(r.error)) return say(AM.net);
    if (r.error && r.error.code === 'email_address_not_authorized')
      return say('Supabase nie może wysłać e-maila na ten adres. Właściciel projektu musi dodać go do zespołu w Supabase albo ustawić własny serwer poczty (SUPABASE.md).');
    UI.noRestore = 'lff';
    AUTH.info = AM.sent;          // ta sama odpowiedź dla każdego adresu: nie zdradza, kto ma konto
  });
};
/* Nowe hasło trenera po kliknięciu linku z e-maila */
SUB.lrf = f => {
  const p1 = f.pw1.value, p2 = f.pw2.value;
  if (p1.length < 8) { say(AM.pwShort); refresh(); return; }
  if (p1 !== p2) { say(AM.pwDiff); refresh(); return; }
  authRun(async () => {
    const u = await SB.client.auth.updateUser({ password: p1 });
    if (u.error) {
      if (u.error.code === 'same_password') return say('Nowe hasło musi być inne niż poprzednie.');
      return say(authErr(u.error, AM.linkBad));
    }
    AUTH.recovery = false;
    UI.noRestore = 'lrf';
    toast('Nowe hasło zapisane.');
    return enterApp();
  });
};

/* =====================================================================
   ETAP 10: kopia zapasowa i uruchomienie
   ===================================================================== */
const ID_RE = /^[A-Za-z0-9_-]{1,40}$/;
function exportObj() {
  const data = {};
  COLLS.forEach(c => { data[c] = clone(store.data[c] || {}); });
  // komentarze tylko do filmów, które też trafiają do kopii
  Object.keys(data.comments).forEach(id => {
    const x = data.comments[id];
    if (!isObj(x) || typeof x.clip !== 'string' || !hasOwn(data.clips, x.clip)) delete data.comments[id];
  });
  return { app: 'druzyna-siatkowka', version: 1, exported: new Date().toISOString(), data };
}
function copyText(txt) {
  const fallback = () => {
    try {
      const ta = document.createElement('textarea');
      ta.value = txt;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed'; ta.style.left = '-9999px'; ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (e) { return false; }
  };
  if (navigator.clipboard && window.isSecureContext) {
    return navigator.clipboard.writeText(txt).then(() => true, () => fallback());
  }
  return Promise.resolve(fallback());
}
ACT.bdl = async () => {
  const json = JSON.stringify(exportObj(), null, 2);
  const filename = 'druzyna-' + today() + '.json';
  const dl = await claudeUse('downloads');
  if (dl && typeof dl.save === 'function') {
    try { await dl.save({ filename, data: json }); toast('Kopia zapisana.'); }
    catch (e) { toast(e && e.code === 'declined' ? 'Anulowano zapis.' : 'Nie udało się zapisać pliku. Użyj przycisku Kopiuj dane.'); }
    return;
  }
  try {
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    toast('Kopia zapisana.');
  } catch (e) {
    toast('Pobieranie zablokowane. Użyj przycisku Kopiuj dane.');
  }
};
ACT.bcopy = () => {
  copyText(JSON.stringify(exportObj())).then(ok => toast(ok ? 'Skopiowano dane do schowka.' : 'Nie udało się skopiować.'));
};
ACT.bload = () => { const i = $('#bfile'); if (i) i.click(); };
CHG.bfile = el => {
  const file = el.files && el.files[0];
  el.value = '';
  if (!file) return;
  if (file.size > 5 * 1048576) { toast('Plik jest za duży.'); return; }
  const rd = new FileReader();
  rd.onerror = () => toast('Nie da się odczytać pliku.');
  rd.onload = () => {
    let obj;
    try { obj = JSON.parse(String(rd.result || '')); } catch (e) { toast('Nie da się odczytać pliku.'); return; }
    if (!isObj(obj) || obj.app !== 'druzyna-siatkowka' || !isObj(obj.data)) { toast('To nie jest plik kopii tej strony.'); return; }
    if (store.mode === 'supabase') { if (isCoach()) importSb(obj); return; }
    let n = 0;
    COLLS.forEach(c => {
      const src = obj.data[c];
      if (!isObj(src)) return;
      Object.keys(src).forEach(id => {
        if (!ID_RE.test(id) || !isObj(src[id])) return;
        if (c === 'cfg' && id === 'receive') return;     // pozycje przyjęcia są stałe (tabela)
        if (c === 'comments' && !importClipOk(obj, src[id].clip, false)) return;
        const doc = clone(src[id]);
        delete doc.id;
        put(c, id, doc);
        n++;
      });
    });
    toast('Wczytano ' + n + ' wpisów.');
    refresh();
  };
  rd.readAsText(file);
};

/* Komentarz z kopii wchodzi tylko wtedy, gdy jego film jest na stronie albo wchodzi z tej samej kopii
   (w supabase z kopii wchodzą tylko filmy-linki) */
function importClipOk(obj, clip, linksOnly) {
  if (typeof clip !== 'string' || !ID_RE.test(clip)) return false;
  if (hasOwn(D.clips, clip)) return true;
  const src = obj.data.clips;
  return hasOwn(src, clip) && isObj(src[clip]) && (!linksOnly || src[clip].src === 'link');
}

/* supabase: kopia trafia do tabeli docs paczkami (bez plików filmów; filmy-linki przechodzą) */
async function importSb(obj) {
  const T = SB.ses.team_id;
  const rows = [];
  let skipped = 0;
  COLLS.forEach(c => {
    const src = obj.data[c];
    if (!isObj(src)) return;
    Object.keys(src).forEach(id => {
      if (!ID_RE.test(id) || !isObj(src[id])) return;
      if (c === 'cfg' && id === 'receive') return;       // pozycje przyjęcia są stałe (tabela)
      const doc = clone(src[id]);
      delete doc.id;
      if (c === 'clips' && doc.src !== 'link') { skipped++; return; }
      if (c === 'comments' && !importClipOk(obj, doc.clip, true)) return;
      rows.push({ team_id: T, coll: c, id, data: doc });
    });
  });
  toast('Wczytywanie kopii…');
  try {
    for (let i = 0; i < rows.length; i += 200) {
      const r = await SB.client.from('docs').upsert(rows.slice(i, i + 200), { onConflict: 'team_id,coll,id' });
      if (r.error) throw r.error;
    }
  } catch (e) {
    writeError(e);
    sbLoad();
    return;
  }
  await sbLoad();
  loadAccounts(true);
  toast('Wczytano ' + rows.length + ' wpisów.' + (skipped ? ' Pominięte filmy z plikami: ' + skipped + '.' : ''));
}

function boot() {
  pvRead();
  OLD_RX_KEYS.forEach(lsDel);
  COLLS.forEach(c => listen(c, docs => {
    const m = {};
    docs.forEach(d => { m[d.id] = d; });
    D[c] = m;
    requestRender();
  }));
  themeApply(themeGet());
  if (window.matchMedia) {
    mqDesk = window.matchMedia('(min-width: 900px)');
    const onMq = () => requestRender();
    if (mqDesk.addEventListener) mqDesk.addEventListener('change', onMq); else if (mqDesk.addListener) mqDesk.addListener(onMq);
  }
  bindMain();
  initData();
  onHash(true);
  setInterval(renderHeader, 60000);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();

})();

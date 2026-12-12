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
const COLLS = ['players', 'events', 'matches', 'rivals', 'cfg', 'checks', 'clips'];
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
function setStat(k) {
  const el = $('#stat');
  if (el) el.textContent = STAT[k] || '';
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
  rxDrop();                     // i podgląd albo szkic pozycji przyjęcia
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
  // Mecze
  mfOpen: false, who: null, sub: null, morePlayer: null, more: !!lsGet('more', false),
  // Statystyki
  scope: '',
  // Highlights
  hfOpen: false, hkind: 'file', hfile: null, hbusy: false, hfilter: '', assetMode: 'checking',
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
  if (!force && (isTyping(root) || (tab === 'sklad' && UI.pEdit))) { deferredView = true; return; }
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
  lockOpen: '<svg viewBox="0 0 17 17" aria-hidden="true"><rect x="2.6" y="7.6" width="11.8" height="8" rx="1.6"/><path d="M5.2 7.6V5.3a3.3 3.3 0 0 1 6.6 0v.4"/></svg>',
  courtPencil: '<svg viewBox="0 0 17 17" aria-hidden="true"><path d="M2.8 14.2h2.9l7.8-7.8-2.9-2.9-7.8 7.8z"/><path d="M9.6 4.6l2.8 2.8"/></svg>',
  courtCheck: '<svg viewBox="0 0 17 17" aria-hidden="true"><path d="M3.2 8.9l3.5 3.5 7.5-7.5"/></svg>'
};
function setPlus(btn, open, labels) {
  if (!btn) return;
  btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  if (labels) {
    const l = open ? labels[1] : labels[0];
    btn.setAttribute('aria-label', l);
    btn.title = open && labels[2] ? labels[2] : l;
  }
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
function renderHeader() {
  const nm = AUTH.gate ? 'Centrum drużyny siatkówki' : (String(cfg('team').name || '').trim() || 'Nasza drużyna');
  const h1 = $('#teamName');
  if (h1.textContent !== nm) h1.textContent = nm;
  renderWho();

  const ev = nextEvent();
  let html;
  if (ev) {
    const n = daysFromToday(ev.date);
    const big = n === 0 ? 'Dziś' : n === 1 ? 'Jutro' : 'Za ' + n + ' dni';
    html = '<span class="big">' + esc(big) + '</span><div class="cd-txt"><div class="cd-name">' + esc(evDisplayName(ev)) +
      '</div><div class="cd-date">' + esc(dayMon(ev.date) + (ev.time ? ' · ' + ev.time : '')) + '</div></div>';
  } else {
    html = '<p class="cd-none">Dodaj mecze w kalendarzu, a tu pojawi się odliczanie.</p>';
  }
  const cd = $('#cd');
  if (cd._html !== html) { cd.innerHTML = html; cd._html = html; }

  if (SB.on) return;                  // w trybie supabase nie ma pola „Jestem”
  const sel = $('#me');
  const opts = [['', '— wybierz —']].concat(players().map(p => [p.id, plabel(p)]), [['trener', 'Trener']]);
  const sig = JSON.stringify(opts);
  if (sel._sig !== sig) {
    sel.innerHTML = opts.map(o => '<option value="' + esc(o[0]) + '">' + esc(o[1]) + '</option>').join('');
    sel._sig = sig;
  }
  const v = meId();
  if (sel.value !== v) sel.value = v;
}
/* Zalogowana osoba z rolą i „Wyloguj” zamiast pola „Jestem” */
function renderWho() {
  if (!SB.on) return;
  $('#meBox').hidden = true;
  $('#tabTrener').hidden = !isCoach();
  const box = $('#who');
  const show = !AUTH.gate && !!SB.ses;
  box.hidden = !show;
  if (!show) return;
  const r = SB.ses.role;
  let html;
  if (r === 'coach') html = '<b>Trener</b>';
  else {
    const p = P(SB.ses.player_id);
    html = '<b>' + esc(p ? pname(p) : (SB.ses.login || '')) + '</b> · ' + esc(ROLE_NAME[r] || 'Zawodnik');
  }
  const nameEl = $('#whoName');
  if (nameEl._html !== html) { nameEl.innerHTML = html; nameEl._html = html; }
}

/* =====================================================================
   ETAP 2d: zakładki (adres po #)
   ===================================================================== */
const TABS = ['ustawienia', 'mecz', 'statystyki', 'highlights', 'kalendarz', 'rywale', 'sklad', 'trener'];
function go(tab) {
  if (location.hash === '#' + tab) onHash();
  else location.hash = tab;
}
function onHash(first) {
  let t = (location.hash || '').slice(1);
  if (TABS.indexOf(t) < 0 || (t === 'trener' && !isCoach())) t = 'ustawienia';
  if (AUTH.gate) t = 'login';          // tryb supabase bez zalogowanej osoby: tylko ekran logowania
  const changed = t !== UI.tab;
  if (changed && UI.tab === 'ustawienia') { stopAnim(); UI.pvEdit = false; UI.pvSel = null; }
  if (changed) disarm();
  UI.tab = t;
  TABS.concat(['login']).forEach(x => {
    const sec = $('#v-' + x);
    if (sec) sec.hidden = x !== t;
    const a = $('#tabs a[href="#' + x + '"]');
    if (a) { if (x === t) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
  });
  refresh();
  if (changed && !first) {
    const top = $('header.top').offsetHeight;
    if (window.scrollY > top) window.scrollTo({ top, behavior: reduceMotion() ? 'auto' : 'smooth' });
  }
  scrollTabIntoView();
}
function scrollTabIntoView() {
  const box = $('#tabs .tabs-in');
  const a = $('#tabs a[aria-current="page"]');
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
    if (f && SUB[f.id]) SUB[f.id](f, e);
  });
  main.addEventListener('toggle', e => {
    const d = e.target;
    if (d && d.tagName === 'DETAILS' && d.dataset.k === 'more') { UI.more = d.open; lsSet('more', UI.more); }
  }, true);
  document.addEventListener('focusout', () => {
    if (!deferredView) return;
    setTimeout(() => { if (deferredView) renderView(UI.tab); }, 0);
  });
  $('#me').addEventListener('change', e => setMe(e.target.value));
  $('#who').addEventListener('click', e => { if (e.target.closest('[data-act="logout"]')) askLogout(); });
  window.addEventListener('hashchange', () => onHash());
  window.addEventListener('storage', e => {
    if ((e.key === LS_KEY || e.key === null) && store.mode === 'local') { loadLocal(); emitAll(); }
    if (e.key === 'me' || e.key === null) { const v = lsGet('me', ''); UI.me = typeof v === 'string' ? v : ''; requestRender(); }
    if (e.key === 'am' || e.key === null) { UI.am = lsGet('am', null); requestRender(); }
    if (e.key === PV_KEY || e.key === null) { pvRead(); UI.pvSel = null; requestRender(); }
    if (e.key === SK_KEY || e.key === PR_KEY || e.key === null) { rxRead(); requestRender(); }
  });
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
const MODES = [['zones', 'Strefy (formalnie)'], ['recv', 'Przyjęcie zagrywki'], ['serve', 'Nasza zagrywka'], ['play', 'Gra po przejściu']];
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
  rxCheck();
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
/* Pozycje przyjęcia z tabeli (bez zmian trenera) */
function recvDefault(R) {
  const t = RECV[R];
  const pos = { S: t.S.slice(), OH1: t.OH1.slice(), OH2: t.OH2.slice(), OPP: t.OPP.slice(), L: t.L.slice() };
  pos[t.MB[0]] = [t.MB[1], t.MB[2]];
  return pos;
}
/* Pozycje przyjęcia zapisane dla drużyny (cfg/receive zastępuje tabelę) */
function recvBase(R) {
  const custom = cfg('receive')['R' + R] || {};
  const pos = recvDefault(R);
  Object.keys(pos).forEach(s => { if (validPt(custom[s])) pos[s] = [+custom[s][0], +custom[s][1]]; });
  return pos;
}

/* --- Pozycje przyjęcia tylko na tym urządzeniu (kłódka) ---
   szkic_przyjecie   (trener, tryb bez logowania): { R1: { rola: [x, y] } } – niezapisane zmiany; do bazy dopiero po zamknięciu kłódki i potwierdzeniu
   podglad_przyjecie (zawodnik, statystyk): { R1: { pos: { rola: [x, y] }, base: '…' } } – podgląd, nigdy do bazy;
                     base = zapisane ustawienie trenera, z którego powstał podgląd */
const SK_KEY = 'szkic_przyjecie';
const PR_KEY = 'podglad_przyjecie';
const RKEYS = ['R1', 'R2', 'R3', 'R4', 'R5', 'R6'];
const RX = { sk: {}, pr: {} };
const lsDel = k => { try { localStorage.removeItem(k); } catch (e) { /* brak */ } };
function rxPos(v) {
  if (!isObj(v)) return null;
  const o = {};
  let n = 0;
  Object.keys(v).forEach(s => { if (SLOTS.indexOf(s) >= 0 && validPt(v[s])) { o[s] = [+v[s][0], +v[s][1]]; n++; } });
  return n ? o : null;
}
function rxRead() {
  RX.sk = {}; RX.pr = {};
  const sk = lsGet(SK_KEY, null), pr = lsGet(PR_KEY, null);
  RKEYS.forEach(k => {
    if (isObj(sk)) { const p = rxPos(sk[k]); if (p) RX.sk[k] = p; }
    if (isObj(pr) && isObj(pr[k]) && typeof pr[k].base === 'string') { const p = rxPos(pr[k].pos); if (p) RX.pr[k] = { pos: p, base: pr[k].base }; }
  });
}
function rxSave() {
  if (Object.keys(RX.sk).length) lsSet(SK_KEY, RX.sk); else lsDel(SK_KEY);
  if (Object.keys(RX.pr).length) lsSet(PR_KEY, RX.pr); else lsDel(PR_KEY);
}
function rxDrop() { RX.sk = {}; RX.pr = {}; rxSave(); }
function samePos(a, b) {
  const ks = Object.keys(a);
  return ks.length === Object.keys(b).length &&
    ks.every(s => b[s] && Math.abs(a[s][0] - b[s][0]) < 5e-4 && Math.abs(a[s][1] - b[s][1]) < 5e-4);
}
const recvSig = R => JSON.stringify(recvBase(R));
/* Pozycje przyjęcia na boisku: szkic (kto może zapisywać) albo podgląd (pozostali) na zapisanym ustawieniu */
function courtRecv(R) {
  const k = 'R' + R;
  const o = canEdit() ? RX.sk[k] : (RX.pr[k] && RX.pr[k].pos);
  const pos = recvBase(R);
  if (o) Object.keys(pos).forEach(s => { if (o[s]) pos[s] = o[s].slice(); });
  return pos;
}
/* Ustawienia (R1…R6), w których szkic różni się od zapisanego */
function skChanged() {
  return RKEYS.filter(k => RX.sk[k] && !samePos(courtRecvFrom(RX.sk[k], +k.slice(1)), recvBase(+k.slice(1))));
}
function courtRecvFrom(o, R) {
  const pos = recvBase(R);
  Object.keys(pos).forEach(s => { if (o[s]) pos[s] = o[s].slice(); });
  return pos;
}
/* Przesunięty żeton trafia do szkicu albo podglądu tego urządzenia */
function rxMove(R, slot, pt) {
  const k = 'R' + R;
  const pos = courtRecv(R);
  pos[slot] = pt;
  const same = samePos(pos, recvBase(R));
  if (canEdit()) {
    if (same) delete RX.sk[k]; else RX.sk[k] = pos;
  } else if (same) delete RX.pr[k];
  else RX.pr[k] = { pos, base: (RX.pr[k] && RX.pr[k].base) || recvSig(R) };
  rxSave();
}
/* Zapis szkicu dla drużyny: do cfg/receive idą tylko role różne od tabeli */
function rxSaveTeam(keys) {
  const rec = Object.assign({}, cfg('receive'));
  delete rec.id;
  keys.forEach(k => {
    const R = +k.slice(1);
    const pos = courtRecvFrom(RX.sk[k] || {}, R);
    const def = recvDefault(R);
    const custom = {};
    Object.keys(pos).forEach(s => { if (!samePos({ a: pos[s] }, { a: def[s] })) custom[s] = pos[s]; });
    if (Object.keys(custom).length) rec[k] = custom; else delete rec[k];
    delete RX.sk[k];
  });
  rxSave();
  return put('cfg', 'receive', rec);
}
/* Trener zapisał nowe pozycje przyjęcia: podgląd tego ustawienia znika; szkic równy zapisowi też */
function rxCheck() {
  if (!dataReady()) return;
  let gone = false, ch = false;
  Object.keys(RX.pr).forEach(k => {
    if (RX.pr[k].base !== recvSig(+k.slice(1))) { delete RX.pr[k]; gone = true; }
  });
  Object.keys(RX.sk).forEach(k => {
    if (samePos(courtRecvFrom(RX.sk[k], +k.slice(1)), recvBase(+k.slice(1)))) { delete RX.sk[k]; ch = true; }
  });
  if (gone || ch) rxSave();
  if (gone) toast('Trener zmienił ustawienie przyjęcia – podgląd wyczyszczony.');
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
  const lab = !open ? 'Pozycje zablokowane, kliknij, aby przesuwać'
    : canEdit() ? 'Przesuwasz pozycje – zamknij, aby zapisać' : 'Przesuwasz pozycje u siebie (podgląd) – kliknij, aby zablokować';
  if (COURT.lock._lab !== lab) {
    COURT.lock.innerHTML = open ? ICON.lockOpen : ICON.lockClosed;
    COURT.lock.classList.toggle('open', open);
    COURT.lock.setAttribute('aria-label', lab);
    COURT.lock.title = lab;
    COURT.lock._lab = lab;
  }
  return { lay, rules };
}

function setupPanelHTML(lay, rules) {
  const R = UI.rot;
  const chipsR = ROT_ORDER.map(r => '<button type="button" class="chip" data-act="rot" data-v="' + r + '" aria-pressed="' + (r === R) + '">R' + r + '</button>').join('');
  const chipsM = MODES.map(m => '<button type="button" class="chip" data-act="mode" data-v="' + m[0] + '" aria-pressed="' + (m[0] === UI.mode) + '">' + m[1] + '</button>').join('');
  const who = z => esc(slotPersonName(lay.zoneSlot[z]));
  let h = '<div class="grp"><span class="lab">Ustawienie</span><div class="chips">' + chipsR + '</div></div>' +
    '<div class="grp"><span class="lab">Moment akcji</span><div class="chips">' + chipsM + '</div></div>' +
    '<div class="pbtns"><div class="withcap"><button type="button" data-act="play">Odtwórz całą akcję</button>' +
    '<small>przyjęcie → rozegranie → atak → powrót</small></div>' +
    '<button type="button" data-act="nextrot">Następny obrót</button></div>' +
    '<hr><div class="info"><h3>R' + R + ' · rozgrywający w strefie ' + R + '</h3><dl>' +
    '<dt>Przód 4–3–2</dt><dd>' + who(4) + ' · ' + who(3) + ' · ' + who(2) + '</dd>' +
    '<dt>Tył 5–6–1</dt><dd>' + who(5) + ' · ' + who(6) + ' · ' + who(1) + '</dd>' +
    '<dt>Zagrywa</dt><dd>' + esc(slotPersonName(lay.info.server)) + '</dd></dl>';
  if (UI.mode === 'zones' || UI.mode === 'recv') {
    if (!rules.errs.length) h += '<div class="rules ok">Ustawienie zgodne z przepisami.</div>';
    else h += '<div class="rules bad"><b>Błąd ustawienia</b> (zaznaczone na czerwono):<ul>' + rules.errs.map(e => '<li>' + esc(e) + '</li>').join('') + '</ul></div>';
  }
  if (UI.mode === 'recv' && canEdit() && !samePos(courtRecv(R), recvDefault(R))) h += '<button type="button" class="x" data-act="recvreset">Przywróć domyślne ustawienie przyjęcia</button>';
  return h + '</div>';
}

VIEWS.ustawienia = function () {
  const res = drawCourt();
  const a = UI.anim;
  const rules = a && a.stage === 1 ? res.rules : (a ? { errs: [], bad: new Set() } : res.rules);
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
  // jeden pasek dla obu podglądów (ołówek i kłódka); przycisk czyści oba
  if (PV.p || (!canEdit() && Object.keys(RX.pr).length)) {
    h += '<div class="pvbar"><span>Podgląd zmian – ustawienie drużyny się nie zmienia.</span>' +
      '<button type="button" data-act="pvreset">Wróć do ustawienia trenera</button></div>';
  }
  const ch = canEdit() ? skChanged() : [];
  if (ch.length) {
    h += '<div class="pvbar sk"><span>Niezapisane zmiany przyjęcia (' + ch.join(', ') + ')</span>' +
      '<button type="button" id="skask" data-act="skask">Zapisz albo odrzuć</button></div>';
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
  RX.pr = {};
  rxSave();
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
  if (!UI.lockOpen) { UI.lockOpen = true; renderView('ustawienia', true); return; }
  if (canEdit() && skChanged().length) { dlgOpen('lock'); return; }      // niezapisane zmiany: najpierw potwierdzenie
  UI.lockOpen = false;
  renderView('ustawienia', true);
};
ACT.skask = () => { if (canEdit() && skChanged().length) dlgOpen('lock'); };
ACT.recvreset = () => {
  if (!canEdit()) return;
  const R = UI.rot, k = 'R' + R;
  if (UI.lockOpen) {               // otwarta kłódka: przywrócenie trafia do szkicu
    const def = recvDefault(R);
    if (samePos(def, recvBase(R))) delete RX.sk[k]; else RX.sk[k] = def;
    rxSave();
    renderView('ustawienia', true);
    return;
  }
  dlgOpen('reset', R);             // zamknięta kłódka: pytanie i zapis od razu
};

/* --- okienko potwierdzenia (#dlg) --- */
const DLG = { kind: '', R: 0, back: null };
function dlgOpen(kind, R) {
  const box = $('#dlg');
  if (!box) return;
  DLG.kind = kind; DLG.R = R || 0;
  DLG.back = document.activeElement;
  const list = kind === 'reset' ? 'R' + R : skChanged().join(', ');
  const what = kind === 'reset' ? 'Przywrócenie domyślnego ustawienia przyjęcia: ' : 'Zmienione ustawienia: ';
  box.innerHTML = '<div class="dlg" role="dialog" aria-modal="true" aria-labelledby="dlgT" aria-describedby="dlgL">' +
    '<h2 id="dlgT">Wprowadzić zmiany dla całej drużyny?</h2>' +
    '<p id="dlgL">' + what + '<b>' + esc(list) + '</b>' + (kind === 'logout' ? '. Potem nastąpi wylogowanie.' : '') + '</p>' +
    '<div class="dlg-btns"><button type="button" class="btn primary" data-d="save">Zapisz dla drużyny</button>' +
    '<button type="button" data-d="discard">Odrzuć zmiany</button>' +
    (kind === 'lock' ? '<button type="button" data-d="back">Wróć do przesuwania</button>' : '') + '</div></div>';
  box.hidden = false;
  document.body.classList.add('dlg-on');
  $('[data-d="save"]', box).focus();
}
function dlgClose() {
  const box = $('#dlg');
  box.hidden = true;
  box.innerHTML = '';
  document.body.classList.remove('dlg-on');
  const b = DLG.back;
  DLG.kind = ''; DLG.back = null;
  if (b && b !== document.body && document.contains(b) && typeof b.focus === 'function') b.focus();
  else if (COURT.lock && UI.tab === 'ustawienia') COURT.lock.focus();
}
async function dlgAct(d) {
  const kind = DLG.kind;
  if (!kind) return;
  if (d === 'back' || d === 'esc' || (d === 'discard' && kind === 'reset')) { dlgClose(); return; }   // rezygnacja
  if (kind === 'reset') {
    const rec = Object.assign({}, cfg('receive'));
    delete rec.id;
    delete rec['R' + DLG.R];
    delete RX.sk['R' + DLG.R];
    rxSave();
    dlgClose();
    put('cfg', 'receive', rec);
    renderView(UI.tab, true);
    return;
  }
  const ch = skChanged();
  dlgClose();
  if (d === 'save') {
    const w = ch.length ? rxSaveTeam(ch) : Promise.resolve(true);
    UI.lockOpen = false;
    renderView(UI.tab, true);
    if (kind === 'logout') { await w; logout(); }     // zapis musi dojść do bazy przed wylogowaniem
  } else {
    RX.sk = {};
    rxSave();
    UI.lockOpen = false;
    renderView(UI.tab, true);
    if (kind === 'logout') logout();
  }
}
function bindDialog() {
  const box = $('#dlg');
  if (!box) return;
  box.addEventListener('click', e => { const b = e.target.closest('[data-d]'); if (b) dlgAct(b.dataset.d); });
  box.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); dlgAct(DLG.kind === 'lock' ? 'back' : 'esc'); return; }
    if (e.key !== 'Tab') return;
    const bs = $$('button', box);
    if (!bs.length) return;
    const i = bs.indexOf(document.activeElement);
    const n = e.shiftKey ? (i <= 0 ? bs.length - 1 : i - 1) : (i < 0 || i === bs.length - 1 ? 0 : i + 1);
    e.preventDefault();
    bs[n].focus();
  });
}
/* Wylogowanie przy niezapisanym szkicu trenera: najpierw okienko */
function askLogout() {
  if (canEdit() && skChanged().length) dlgOpen('logout');
  else logout();
}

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
    // nic nie idzie od razu do bazy: trener ma szkic, pozostali podgląd na tym urządzeniu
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
const KIND_NAME = { rec: 'Przyjęcie', att: 'Atak', blk: 'Blok', srv: 'Zagrywka' };
const VAL_NAME = {
  rec: { neg: 'Błąd', poz: 'Pozytywne', perf: 'Idealne' },
  att: { '+': '+1', '0': '0', '-': MINUS + '1' },
  blk: { pkt: 'Punktowy' },
  srv: { err: 'Błąd', poz: 'Pozytywna', as: 'As' }
};
const WHY_US = ['Atak', 'Blok', 'As', 'Błąd rywala'];
const WHY_THEM = ['Błąd zagrywki', 'Błąd ataku', 'Zablokowani', 'Złe przyjęcie', 'Atak rywala', 'Inny błąd'];
const WHO = {
  att: { label: 'Atak', k: 'att', v: '+' },
  blk: { label: 'Blok', k: 'blk', v: 'pkt' },
  atte: { label: 'Błąd ataku', k: 'att', v: '-', alt: 'Błąd ataku' },
  attb: { label: 'Zablokowani', k: 'att', v: '-', alt: 'Zablokowani' },
  att0: { label: 'Atak w grze (0)', k: 'att', v: '0' }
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
function matchResult(m) {
  let w = 0, l = 0;
  setsOf(m).forEach(s => { const sc = setScore(s); if (sc[0] > sc[1]) w++; else if (sc[1] > sc[0]) l++; });
  return [w, l];
}
const setsTxt = list => list.map(s => setScore(s).join(':')).join(', ');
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
function psTxt(x) { return (KIND_NAME[x.k] || '') + ' ' + ((VAL_NAME[x.k] || {})[x.v] || ''); }
function autoPoint(k, v, alt) {
  if (k === 'rec' && v === 'neg') return { w: 0, y: 'Złe przyjęcie' };
  if (k === 'srv' && v === 'as') return { w: 1, y: 'As' };
  if (k === 'srv' && v === 'err') return { w: 0, y: 'Błąd zagrywki' };
  if (k === 'att' && v === '+') return { w: 1, y: 'Atak' };
  if (k === 'att' && v === '-') return { w: 0, y: alt || 'Błąd ataku' };
  if (k === 'blk' && v === 'pkt') return { w: 1, y: 'Blok' };
  return null;
}
const isLiberoIn = (m, id) => (m.lu || {}).L === id || isLiberoP(P(id));

/* Kto jest teraz na boisku (z libero za środkowego z tyłu, chyba że środkowy zagrywa) */
function onCourtSlots(m) {
  const st = setState(curSet(m));
  const info = lineupInfo(st.r);
  const lu = m.lu || {};
  let slots = ['S', 'OH1', 'MB1', 'OPP', 'OH2', 'MB2'];
  if (P(lu.L) && !(st.s === 1 && info.z[info.backMB] === 1)) slots = slots.map(s => (s === info.backMB ? 'L' : s));
  return slots;
}
function whoOptions(m, wk) {
  const st = setState(curSet(m));
  const info = lineupInfo(st.r);
  const lu = m.lu || {};
  const zOrder = { 4: 0, 3: 1, 2: 2, 5: 3, 6: 4, 1: 5 };
  const six = ['S', 'OH1', 'MB1', 'OPP', 'OH2', 'MB2'];
  const front = six.filter(s => FRONT.indexOf(info.z[s]) >= 0);
  let fr, bk = [];
  if (wk.k === 'blk') fr = front;
  else {
    fr = front.filter(s => s !== 'S');
    bk = [info.backOH].concat(info.sFront ? ['OPP'] : []);
  }
  const byZone = (a, b) => zOrder[info.z[a]] - zOrder[info.z[b]];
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
  return '<form id="mf" class="form" autocomplete="off"><div class="fgrid">' +
    '<label>Rywal<input id="mfOpp" name="opp" required maxlength="80" list="rivList" placeholder="np. SP 123"></label>' +
    '<label>Data<input name="date" type="date" value="' + today() + '"></label>' +
    '<label>Zaczynamy w<select name="r">' + ROT_ORDER.map(r => '<option value="' + r + '">R' + r + '</option>').join('') + '</select></label>' +
    '<label>Pierwsza zagrywka<select name="s"><option value="0">Rywal (przyjmujemy)</option><option value="1">My</option></select></label>' +
    '</div><datalist id="rivList">' + rivals.map(n => '<option value="' + esc(n) + '"></option>').join('') + '</datalist>' +
    '<div class="fbtns"><button type="submit" class="btn primary">Zacznij mecz</button>' +
    '<button type="button" class="x" data-act="mfclose">Anuluj</button></div></form>';
}

function listHTML() {
  let h = UI.mfOpen ? mfHTML() : '';
  const all = Object.values(D.matches);
  const open = all.filter(m => !m.done).sort(byMatchDesc);
  const edit = canMatch();
  if (open.length) {
    h += '<div class="live-bar">' + open.map(m =>
      '<div class="row"><span>Mecz w trakcie: <b>' + esc(m.opp) + '</b> (' + esc(m.date) + ')</span>' +
      (edit ? '<button type="button" class="chip" data-act="mcont" data-id="' + esc(m.id) + '">Kontynuuj</button>' +
        '<button type="button" class="x" data-act="mdel" data-id="' + esc(m.id) + '" data-cf>Usuń</button>'
        : '<button type="button" class="chip" data-act="mwatch" data-id="' + esc(m.id) + '">Podgląd</button>') +
      '</div>').join('') + '</div>';
  }
  const done = all.filter(m => m.done).sort(byMatchDesc);
  if (!done.length) {
    h += edit ? '<p class="empty">Nie ma jeszcze zakończonych meczów. Kliknij <b>+</b> w prawym górnym rogu, żeby zacząć nowy.</p>'
      : '<p class="empty">Nie ma jeszcze zakończonych meczów.</p>';
  } else {
    h += '<ul class="list mlist">' + done.map(m => {
      const r = matchResult(m);
      const cls = r[0] > r[1] ? ' win' : r[0] < r[1] ? ' loss' : '';
      const st = setsTxt(setsOf(m));
      return '<li><span class="res' + cls + '">' + r[0] + ':' + r[1] + '</span>' +
        '<div class="who"><b>' + esc(m.opp) + '</b><small>' + esc(m.date) + (st ? ' · ' + esc(st) : '') + '</small></div>' +
        '<div class="acts"><button type="button" class="chip" data-act="mstats" data-id="' + esc(m.id) + '">Statystyki</button>' +
        (edit ? '<button type="button" class="x" data-act="mdel" data-id="' + esc(m.id) + '" data-cf>Usuń</button>' : '') + '</div></li>';
    }).join('') + '</ul>';
  }
  return h;
}

function pointTxt(p) {
  const q = p.q === '!' ? '-' : p.q;
  return 'R' + p.r + ' · ' + (p.s ? 'zagrywka' : 'przyjęcie' + (q ? ' ' + q : '')) + ' · ' + (p.w ? 'punkt' : 'strata') + (p.y ? ' · ' + p.y : '');
}
function logHTML(set) {
  const items = [];
  arr(set.ra).forEach(p => items.push({ n: +p.n || 0, o: 0, t: esc(pointTxt(p)) }));
  arr(set.ps).forEach(x => items.push({ n: +x.n || 0, o: 1, t: esc(plabel(P(x.p)) + ' · ' + psTxt(x)) }));
  arr(set.sb).forEach(x => items.push({ n: +x.n || 0, o: 2, t: '<b>Zmiana:</b> ' + esc(plabel(P(x.in)) + ' za ' + plabel(P(x.out)) + ' (' + (SLOT_NAME[x.slot] || '') + ')') }));
  items.sort((a, b) => b.n - a.n || a.o - b.o);
  return items.length ? '<ul class="log">' + items.slice(0, 8).map(i => '<li>' + i.t + '</li>').join('') + '</ul>' : '';
}

function qButtons(act, id, cur, defs) {
  return defs.map(d => {
    const on = !!(cur && cur.v === d[0]);
    return '<button type="button" class="' + (d[2] || '') + (on ? ' on' : '') + '" data-act="' + act + '" data-id="' + esc(id) + '" data-v="' + d[0] + '" aria-pressed="' + on + '">' + d[1] + '</button>';
  }).join('');
}
function whoPanel(m) {
  const w = WHO[UI.who];
  const opts = whoOptions(m, w);
  return '<div class="pick" role="group" aria-label="' + esc(w.label) + ': kto?"><span class="q">' + esc(w.label) + ': kto?</span>' +
    opts.map(o => '<button type="button" class="chip' + (o.front ? ' front' : '') + '" data-act="who" data-id="' + esc(o.p.id) + '">' + esc(pshort(o.p) + (o.front ? '' : ' · 2. linia')) + '</button>').join('') +
    '<button type="button" class="chip" data-act="who" data-id="">Bez zawodnika</button>' +
    '<button type="button" class="x" data-act="whocancel">Anuluj</button></div>';
}
function endBtns(defs, cls) {
  return '<div class="bigs">' + defs.map(d =>
    '<button type="button" class="' + cls + (UI.who === d[0] ? ' wait' : '') + '" data-act="end" data-v="' + d[0] + '"' +
    (WHO[d[0]] ? ' aria-expanded="' + (UI.who === d[0]) + '"' : '') + '>' + d[1] + '</button>').join('') + '</div>';
}
function subPanel(m) {
  const lu = m.lu || {};
  if (UI.sub.step === 1) {
    const on = SLOTS.filter(s => P(lu[s]));
    return '<div class="pick subp" role="group" aria-label="Kto schodzi?"><span class="q">Kto schodzi?</span>' +
      on.map(s => '<button type="button" class="chip" data-act="subout" data-slot="' + s + '">' + esc(pshort(P(lu[s])) + ' · ' + SLOT_NAME[s]) + '</button>').join('') +
      '<button type="button" class="x" data-act="subcancel">Anuluj</button></div>';
  }
  const slot = UI.sub.slot;
  const out = P(lu[slot]);
  const used = new Set(SLOTS.map(s => lu[s]).filter(Boolean));
  const bench = players().filter(p => !used.has(p.id));
  const q = 'Kto wchodzi za ' + pshort(out) + ' (' + SLOT_NAME[slot] + ')?';
  return '<div class="pick subp" role="group" aria-label="' + esc(q) + '"><span class="q">' + esc(q) + '</span>' +
    (bench.length ? bench.map(p => {
      const ps = posList(p);
      return '<button type="button" class="chip" data-act="subin" data-id="' + esc(p.id) + '">' + esc(pshort(p) + (ps.length ? ' · ' + ps.join(', ') : '')) + '</button>';
    }).join('') : '<span class="mut">Brak zawodników na ławce. Dodaj ich w zakładce Skład.</span>') +
    '<button type="button" class="x" data-act="subback">Wstecz</button>' +
    '<button type="button" class="x" data-act="subcancel">Anuluj</button></div>';
}
function moreHTML(m, st, info) {
  const lu = m.lu || {};
  const all = players();
  let h = '<details class="mdet more" data-k="more"' + (UI.more ? ' open' : '') + '><summary>Inne akcje zawodnika</summary><div>' +
    '<h3>Statystyki zawodników</h3>';
  if (!all.length) return h + '<p class="mut">Dodaj zawodników w zakładce Skład, żeby zapisywać ich akcje.</p></div></details>';
  const server = P(lu[info.server]);
  if (st.s && server) {
    h += '<div class="srow"><span>Zagrywa <b>' + esc(pshort(server)) + '</b></span>' +
      [['err', 'Błąd'], ['poz', 'Pozytywna'], ['as', 'As']].map(d =>
        '<button type="button" class="chip" data-act="mps" data-id="' + esc(server.id) + '" data-k="srv" data-v="' + d[0] + '">' + d[1] + '</button>').join('') + '</div>';
  }
  const court = onCourtSlots(m).map(s => lu[s]).filter(id => P(id));
  const courtSet = new Set(court);
  const ordered = court.map(P).concat(all.filter(p => !courtSet.has(p.id)));
  h += '<div class="chips plist">' + ordered.map(p => {
    const on = UI.morePlayer === p.id;
    return '<button type="button" class="chip' + (courtSet.has(p.id) ? ' oncourt' : '') + '" data-act="mpick" data-id="' + esc(p.id) + '" aria-pressed="' + on + '">' + esc(pshort(p)) + '</button>';
  }).join('') + '</div>';
  if (SLOTS.some(s => !P(lu[s]))) h += '<p class="mut small">' + MISSING_ROLES + '</p>';
  const sel = P(UI.morePlayer);
  if (!sel) return h + '<p class="mut">Wybierz zawodnika, potem jego akcję.</p></div></details>';
  const rows = [['rec', 'Przyjęcie', [['neg', 'Błąd'], ['poz', 'Pozytywne'], ['perf', 'Idealne']]]];
  if (!isLiberoIn(m, sel.id)) {
    rows.push(['att', 'Atak', [['+', '+1'], ['0', '0'], ['-', MINUS + '1']]]);
    rows.push(['blk', 'Blok', [['pkt', 'Punktowy']]]);
    rows.push(['srv', 'Zagrywka', [['err', 'Błąd'], ['poz', 'Pozytywna'], ['as', 'As']]]);
  }
  h += rows.map(r => '<div class="arow"><span class="lab">' + r[1] + '</span><div class="chips">' +
    r[2].map(d => '<button type="button" class="chip" data-act="mps" data-id="' + esc(sel.id) + '" data-k="' + r[0] + '" data-v="' + esc(d[0]) + '">' + d[1] + '</button>').join('') +
    '</div></div>').join('');
  return h + '</div></details>';
}

function liveHTML(m) {
  const set = curSet(m);
  const st = setState(set);
  const sc = setScore(set);
  const sets = setsOf(m);
  const nset = sets.length || 1;
  const lu = m.lu || {};
  const info = lineupInfo(st.r);
  const server = P(lu[info.server]);
  const rally = rallyPs(set);
  let h = '<div class="board"><div class="bt">My</div><div class="bset">Set ' + nset + '</div><div class="bt bopp">' + esc(m.opp) + '</div>' +
    '<div class="bn" aria-label="My: ' + sc[0] + '">' + sc[0] + '</div><div class="bprev">' + esc(setsTxt(sets.slice(0, -1))) + '</div>' +
    '<div class="bn" aria-label="' + esc(m.opp) + ': ' + sc[1] + '">' + sc[1] + '</div></div>';
  h += '<div class="mstate"><span class="rbox">R' + st.r + '</span><span class="st"><b>' + (st.s ? 'Zagrywamy' : 'Przyjmujemy') + '</b>' +
    (st.s ? esc(' · zagrywa ' + (server ? pname(server) : SLOT_NAME[info.server])) : '') + '</span>' +
    '<button type="button" class="chip" data-act="showrot">Pokaż ustawienie</button></div>';

  h += '<div class="quick">';
  if (!st.s) {
    h += '<h3>1. Przyjęcie: kto i jak?</h3>';
    const rp = recvBase(st.r);
    const rows = ['OH1', 'OH2', 'L'].filter(s => P(lu[s])).sort((a, b) => rp[a][0] - rp[b][0]);
    if (!rows.length) h += '<p class="mut small">' + MISSING_ROLES + '</p>';
    rows.forEach(s => {
      const p = P(lu[s]);
      const cur = rally.filter(x => x.k === 'rec' && x.p === p.id).pop();
      h += '<div class="qrow"><span class="qname">' + esc(pshort(p)) + '</span>' +
        qButtons('qrec', p.id, cur, [['neg', 'Błąd', 'qb-bad'], ['poz', 'Pozytywne'], ['perf', 'Idealne', 'qb-good']]) + '</div>';
    });
  } else {
    h += '<h3>1. Zagrywka</h3>';
    const cur = server && rally.filter(x => x.k === 'srv' && x.p === server.id).pop();
    h += '<div class="qrow"><span class="qname">' + esc(server ? pshort(server) : SLOT_NAME[info.server]) + ' <small>zagrywa</small></span>' +
      qButtons('qsrv', server ? server.id : '', cur, [['err', 'Błąd', 'qb-bad'], ['poz', 'Pozytywna'], ['as', 'As', 'qb-good']]) + '</div>';
  }
  h += '<div class="qsec"><h3>2. Jak skończyła się akcja?</h3>' +
    '<div class="endgrp"><span class="lab">Punkt dla nas</span>' + endBtns([['att', 'Atak'], ['blk', 'Blok'], ['rivErr', 'Błąd rywala']], 'b-good') + '</div>' +
    '<div class="endgrp"><span class="lab">Punkt dla rywala</span>' + endBtns([['atte', 'Błąd ataku'], ['attb', 'Zablokowani'], ['rivAtt', 'Atak rywala'], ['other', 'Inny błąd']], 'b-bad') + '</div>';
  if (UI.who && UI.who !== 'att0') h += whoPanel(m);
  h += '<div class="inplay"><span class="lab">W trakcie akcji:</span><button type="button" class="chip" data-act="end" data-v="att0" aria-pressed="' + (UI.who === 'att0') + '">Atak w grze (0)</button></div>';
  if (UI.who === 'att0') h += whoPanel(m);
  h += '</div></div>';

  h += '<div class="nodet"><button type="button" class="b-good" data-act="pt" data-v="1">Punkt dla nas <small>bez szczegółów</small></button>' +
    '<button type="button" class="b-bad" data-act="pt" data-v="0">Punkt dla rywala <small>bez szczegółów</small></button></div>';

  const ra = arr(set.ra);
  const last = ra[ra.length - 1];
  if (last) {
    const us = last.w === 1;
    h += '<div class="why"><span class="lab">Ostatnia akcja (' + (us ? 'nasz punkt' : 'punkt rywala') + '), dlaczego?</span><div class="chips">' +
      (us ? WHY_US : WHY_THEM).map(r => '<button type="button" class="chip" data-act="why" data-v="' + esc(r) + '" aria-pressed="' + (last.y === r) + '">' + esc(r) + '</button>').join('') + '</div></div>';
  }
  const nsb = arr(set.sb).length;
  h += '<div class="mbtns"><button type="button" data-act="subtoggle" aria-expanded="' + !!UI.sub + '">Zmiana zawodnika' + (nsb ? ' · ' + nsb + ' w secie' : '') + '</button>' +
    '<button type="button" data-act="undo"' + (lastN(set) ? '' : ' disabled') + '>Cofnij ostatnią akcję</button>' +
    '<button type="button" data-act="mend" data-cf data-confirm="Na pewno zakończyć?">Zakończ mecz</button>' +
    '<button type="button" class="x" data-act="mcancel" data-cf data-confirm="Usunąć cały mecz?">Anuluj mecz</button></div>';
  if (UI.sub) h += subPanel(m);

  h += '<details class="mdet" data-k="nset"><summary>Następny set</summary><div>' +
    '<form id="nsf" class="form" data-norestore><div class="fgrid">' +
    '<label>Zaczynamy w<select name="r">' + ROT_ORDER.map(r => '<option value="' + r + '"' + (r === st.r ? ' selected' : '') + '>R' + r + '</option>').join('') + '</select></label>' +
    '<label>Pierwsza zagrywka<select name="s"><option value="0">Rywal</option><option value="1">My</option></select></label>' +
    '</div><div class="fbtns"><button type="submit" class="btn primary">Zacznij set ' + (nset + 1) + '</button></div></form></div></details>';
  h += moreHTML(m, st, info);
  h += logHTML(set);
  return h;
}

/* Podgląd trwającego meczu tylko do odczytu: tablica wyniku, stan i dziennik */
function watchHTML(m) {
  const set = curSet(m);
  const st = setState(set);
  const sc = setScore(set);
  const sets = setsOf(m);
  const info = lineupInfo(st.r);
  const server = P((m.lu || {})[info.server]);
  return '<div class="board"><div class="bt">My</div><div class="bset">Set ' + (sets.length || 1) + '</div><div class="bt bopp">' + esc(m.opp) + '</div>' +
    '<div class="bn" aria-label="My: ' + sc[0] + '">' + sc[0] + '</div><div class="bprev">' + esc(setsTxt(sets.slice(0, -1))) + '</div>' +
    '<div class="bn" aria-label="' + esc(m.opp) + ': ' + sc[1] + '">' + sc[1] + '</div></div>' +
    '<div class="mstate"><span class="rbox">R' + st.r + '</span><span class="st"><b>' + (st.s ? 'Zagrywamy' : 'Przyjmujemy') + '</b>' +
    (st.s ? esc(' · zagrywa ' + (server ? pname(server) : SLOT_NAME[info.server])) : '') + '</span>' +
    '<button type="button" class="chip" data-act="mwatchclose">Wróć do listy</button></div>' +
    logHTML(set);
}

VIEWS.mecz = function () {
  const m = activeMatch();
  const plus = $('#plusm');
  plus.hidden = !!m || !canMatch();
  if (!canMatch()) UI.mfOpen = false;
  setPlus(plus, UI.mfOpen && !m);
  const w = !canMatch() && UI.watch && D.matches[UI.watch];
  if (w && w.done) UI.watch = null;
  $('#b-mecz').innerHTML = m ? liveHTML(m) : (w && !w.done) ? watchHTML(w) : listHTML();
};
ACT.mwatch = el => { UI.watch = el.dataset.id; refresh(); };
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
  UI.mfOpen = false; UI.who = null; UI.sub = null; UI.morePlayer = null;
  UI.noRestore = 'mf';
  refresh();
};
ACT.mcont = el => { setAm(el.dataset.id); UI.who = null; UI.sub = null; UI.morePlayer = null; refresh(); };
ACT.mdel = el => {
  if (!canMatch()) return;
  const id = el.dataset.id;
  if (UI.am === id) setAm(null);
  del('matches', id);
  if (UI.scope === id) UI.scope = '';
};
ACT.mstats = el => { UI.scope = el.dataset.id; go('statystyki'); };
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
  if (WHO[v]) { UI.who = UI.who === v ? null : v; refresh(); return; }
  if (v === 'rivErr') addEntry({ w: 1, y: 'Błąd rywala' });
  else if (v === 'rivAtt') addEntry({ w: 0, y: 'Atak rywala' });
  else if (v === 'other') addEntry({ w: 0, y: 'Inny błąd' });
};
ACT.who = el => {
  const w = WHO[UI.who];
  if (!w) return;
  const id = el.dataset.id;
  if (id) { recordPS(id, w.k, w.v, w.alt); return; }
  const ap = autoPoint(w.k, w.v, w.alt);
  if (ap) addEntry(ap);
  else { UI.who = null; refresh(); }
};
ACT.whocancel = () => { UI.who = null; refresh(); };
ACT.pt = el => addEntry({ w: el.dataset.v === '1' ? 1 : 0 });
ACT.why = el => {
  const m0 = activeMatch();
  if (!m0) return;
  const m = strip(m0);
  const set = m.sets[m.sets.length - 1];
  const last = set.ra[set.ra.length - 1];
  if (!last) return;
  last.y = last.y === el.dataset.v ? '' : el.dataset.v;
  put('matches', m0.id, m);
  refresh();
};
ACT.subtoggle = () => { UI.sub = UI.sub ? null : { step: 1 }; refresh(); };
ACT.subcancel = () => { UI.sub = null; refresh(); };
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
  UI.who = null; UI.sub = null; UI.morePlayer = null;
  UI.scope = m0.id;
  go('statystyki');
};
ACT.mcancel = () => {
  const m0 = activeMatch();
  if (!m0) return;
  del('matches', m0.id);
  setAm(null);
  UI.who = null; UI.sub = null; UI.morePlayer = null;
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
  UI.who = null; UI.sub = null;
  refresh();
  const d = $('details[data-k="nset"]');
  if (d) d.open = false;
};
ACT.mpick = el => { UI.morePlayer = UI.morePlayer === el.dataset.id ? null : el.dataset.id; refresh(); };
ACT.mps = el => recordPS(el.dataset.id, el.dataset.k, el.dataset.v);

/* =====================================================================
   ETAP 5: zakładka „Statystyki”
   ===================================================================== */
function bar(label, w, val, cls) {
  return '<div class="bar' + (cls ? ' ' + cls : '') + '"><span class="bl">' + esc(label) + '</span><span class="tr"><i style="width:' +
    Math.max(0, Math.min(100, w)).toFixed(1) + '%"></i></span><span class="bv">' + esc(val) + '</span></div>';
}
const ratioTxt = (a, b) => pct(a, b) + ' (' + a + '/' + b + ')';
const ratioW = (a, b) => (b ? (100 * a) / b : 0);
const numCell = (n, cls) => '<td class="' + (n > 0 ? 'nz' : 'z') + (cls ? ' ' + cls : '') + '">' + n + '</td>';

function playerStats(pss) {
  const out = {};
  pss.forEach(x => {
    const id = D.players[x.p] ? x.p : '__del';
    const o = out[id] || (out[id] = { blk: 0, a: { '+': 0, '0': 0, '-': 0 }, s: { err: 0, poz: 0, as: 0 }, r: { neg: 0, poz: 0, perf: 0 } });
    if (x.k === 'blk' && x.v === 'pkt') o.blk++;
    else if (x.k === 'att' && x.v in o.a) o.a[x.v]++;
    else if (x.k === 'srv' && x.v in o.s) o.s[x.v]++;
    else if (x.k === 'rec' && x.v in o.r) o.r[x.v]++;
  });
  const ids = players().map(p => p.id).filter(id => out[id]);
  if (out.__del) ids.push('__del');
  return ids.map(id => ({ id, p: P(id), o: out[id] }));
}
function playersHTML(rows) {
  if (!rows.length) return '';
  const att = o => o.a['+'] + o.a['0'] + o.a['-'];
  const rec = o => o.r.neg + o.r.poz + o.r.perf;
  let t = '<div class="ptable-wrap"><table class="ptable"><thead>' +
    '<tr class="grp"><th></th><th>Blok</th><th colspan="4" class="gs">Atak</th><th colspan="3" class="gs">Zagrywka</th><th colspan="4" class="gs">Przyjęcie</th></tr>' +
    '<tr><th class="nm">Zawodnik</th><th>pkt</th><th class="gs">+1</th><th>0</th><th>' + MINUS + '1</th><th>skut.</th>' +
    '<th class="gs">błąd</th><th>poz.</th><th>as</th><th class="gs">błąd</th><th>poz.</th><th>ideal.</th><th>dobre</th></tr></thead><tbody>';
  rows.forEach(r => {
    const o = r.o;
    const sk = pct(o.a['+'], att(o)), gd = pct(o.r.poz + o.r.perf, rec(o));
    t += '<tr><td class="nm">' + esc(plabel(r.p)) + '</td>' + numCell(o.blk) +
      numCell(o.a['+'], 'gs') + numCell(o.a['0']) + numCell(o.a['-']) + '<td class="' + (att(o) ? 'nz' : 'z') + '">' + sk + '</td>' +
      numCell(o.s.err, 'gs') + numCell(o.s.poz) + numCell(o.s.as) +
      numCell(o.r.neg, 'gs') + numCell(o.r.poz) + numCell(o.r.perf) + '<td class="' + (rec(o) ? 'nz' : 'z') + '">' + gd + '</td></tr>';
  });
  t += '</tbody></table></div><div class="pcards">';
  rows.forEach(r => {
    const o = r.o;
    t += '<div class="pcard"><h4>' + esc(plabel(r.p)) + '</h4>' +
      '<div class="r">Atak <span>skut. ' + pct(o.a['+'], att(o)) + '</span><b><i>+1</i> ' + o.a['+'] + ' · <i>0</i> ' + o.a['0'] + ' · <i>' + MINUS + '1</i> ' + o.a['-'] + '</b></div>' +
      '<div class="r">Przyjęcie <span>dobre ' + pct(o.r.poz + o.r.perf, rec(o)) + '</span><b><i>błąd</i> ' + o.r.neg + ' · <i>poz.</i> ' + o.r.poz + ' · <i>ideal.</i> ' + o.r.perf + '</b></div>' +
      '<div class="r">Zagrywka<b><i>błąd</i> ' + o.s.err + ' · <i>poz.</i> ' + o.s.poz + ' · <i>as</i> ' + o.s.as + '</b></div>' +
      '<div class="r">Blok<b><i>pkt</i> ' + o.blk + '</b></div></div>';
  });
  return t + '</div>';
}
function reasonsHTML(list, cls) {
  if (!list.length) return '<p class="mut">Brak punktów w tym zakresie.</p>';
  const cnt = {};
  let none = 0;
  list.forEach(p => { if (p.y) cnt[p.y] = (cnt[p.y] || 0) + 1; else none++; });
  const keys = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a] || a.localeCompare(b, 'pl'));
  const max = Math.max(none, ...keys.map(k => cnt[k]), 1);
  let h = '<div class="bars-wide">' + keys.map(k => bar(k, (100 * cnt[k]) / max, String(cnt[k]), cls)).join('');
  if (none > 0) h += bar('Brak informacji', (100 * none) / max, String(none), 'gr');
  return h + '</div>';
}

VIEWS.statystyki = function () {
  if (UI.scope && !D.matches[UI.scope]) UI.scope = '';
  const all = Object.values(D.matches).sort(byMatchDesc);
  const ms = UI.scope ? [D.matches[UI.scope]] : all;
  const pts = [], pss = [];
  let nm = 0;
  ms.forEach(m => {
    let any = false;
    setsOf(m).forEach(s => {
      arr(s.ra).forEach(p => { if (p.w === 0 || p.w === 1) { pts.push(p); any = true; } });
      arr(s.ps).forEach(x => pss.push(x));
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
  const bal = r => rs[r].w - rs[r].l;
  const withData = ROT_ORDER.filter(r => rs[r].w + rs[r].l > 0);
  let title = 'Statystyki';
  if (pts.length && withData.length) {
    let worst = withData[0], best = withData[0];
    withData.forEach(r => { if (bal(r) < bal(worst)) worst = r; if (bal(r) > bal(best)) best = r; });
    title = worst === best ? 'Bilans ustawień: R' + worst + ' (' + sgn(bal(worst)) + ')'
      : 'Najsłabsze ustawienie: R' + worst + ' (' + sgn(bal(worst)) + '), najlepsze: R' + best + ' (' + sgn(bal(best)) + ')';
  }
  $('#stTitle').textContent = title;

  let h = '<label class="scope">Zakres<select data-chg="scope"><option value="">Wszystkie mecze</option>' +
    all.map(m => '<option value="' + esc(m.id) + '"' + (m.id === UI.scope ? ' selected' : '') + '>' + esc(m.opp + ' · ' + m.date) + '</option>').join('') +
    '</select></label>';
  const prow = playerStats(pss);

  if (!pts.length) {
    if (prow.length) h += '<section class="st-sec"><h3>Statystyki zawodników</h3>' + playersHTML(prow) + '</section>';
    h += '<p class="empty">Brak danych. Nagrajcie mecz albo sparing w zakładce <a href="#mecz">Mecze</a>, a tu zobaczycie, w którym ustawieniu tracicie najwięcej punktów.</p>';
    $('#b-statystyki').innerHTML = h;
    return;
  }

  let rn = 0, rw = 0, sn = 0, sw = 0;
  ROT_ORDER.forEach(r => { rn += rs[r].rn; rw += rs[r].rw; sn += rs[r].sn; sw += rs[r].sw; });
  h += '<div class="tiles">' +
    '<div class="tile"><div class="tl">Side-out</div><div class="tn">' + pct(rw, rn) + '</div><div class="tc">' + rw + '/' + rn + ' przy przyjęciu</div></div>' +
    '<div class="tile"><div class="tl">Break</div><div class="tn">' + pct(sw, sn) + '</div><div class="tc">' + sw + '/' + sn + ' przy zagrywce</div></div>' +
    '<div class="tile"><div class="tl">Akcje</div><div class="tn">' + pts.length + '</div><div class="tc">' + plMecz(nm) + '</div></div></div>';

  if (prow.length) h += '<section class="st-sec"><h3>Statystyki zawodników</h3>' + playersHTML(prow) + '</section>';

  h += '<div class="st-grid"><section class="st-sec"><h3>Każde ustawienie</h3>' + ROT_ORDER.map(r => {
    const x = rs[r], b = bal(r);
    return '<div class="rot-row"><span class="rn">R' + r + '</span><div>' +
      bar('Side-out', ratioW(x.rw, x.rn), ratioTxt(x.rw, x.rn)) + bar('Break', ratioW(x.sw, x.sn), ratioTxt(x.sw, x.sn), 'or') +
      '</div><span class="bal' + (b > 0 ? ' pos' : b < 0 ? ' neg' : '') + '">' + sgn(b) + '</span></div>';
  }).join('') + '</section>';

  const qs = { '-': [0, 0], '+': [0, 0], '#': [0, 0], none: [0, 0] };
  pts.filter(p => !p.s).forEach(p => {
    const q = p.q === '!' ? '-' : (p.q in qs && p.q !== 'none' ? p.q : 'none');
    qs[q][1]++;
    if (p.w === 1) qs[q][0]++;
  });
  h += '<section class="st-sec"><h3>Przyjęcie a punkt</h3><div class="bars-wide">' +
    [['-', '- Błąd'], ['+', '+ Pozytywne'], ['#', '# Idealne']].map(d => {
      const v = qs[d[0]];
      return bar(d[1], ratioW(v[0], v[1]), v[1] ? ratioTxt(v[0], v[1]) : 'brak');
    }).join('') +
    (qs.none[1] ? bar('Brak informacji', ratioW(qs.none[0], qs.none[1]), ratioTxt(qs.none[0], qs.none[1]), 'gr') : '') +
    '</div></section>';

  h += '<section class="st-sec"><h3>Skąd nasze punkty</h3>' + reasonsHTML(pts.filter(p => p.w === 1), '') + '</section>';
  h += '<section class="st-sec"><h3>Skąd punkty rywala</h3>' + reasonsHTML(pts.filter(p => p.w === 0), 'or') + '</section></div>';
  $('#b-statystyki').innerHTML = h;
};
CHG.scope = el => { UI.scope = el.value; refresh(); };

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
    '<div class="seg" role="group" aria-label="Rodzaj filmu">' +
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
    '<button type="button" class="x" data-act="hclose">Anuluj</button></div>' +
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
    if (u) win = '<a class="hlink" href="' + esc(u) + '" target="_blank" rel="noopener noreferrer"><span class="pl">' + ICON.play + '</span><span class="ot">Otwórz film</span><span class="host">' + esc(hostOf(u)) + '</span></a>';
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
  const m = c.match && D.matches[c.match];
  const me = meId();
  const canDel = !!me && (me === 'trener' || me === c.by);
  const by = c.by === 'trener' ? 'Trener' : P(c.by) ? pshort(P(c.by)) : '—';
  const when = c.at ? dayMon(ymd(new Date(+c.at))) : '';
  el.innerHTML = '<div class="hwin">' + win + '</div><div class="hbody">' +
    ((c.kind || m) ? '<div class="hmeta">' + (c.kind ? '<span class="hpill">' + esc(c.kind) + '</span>' : '') + (m ? '<span>' + esc(matchLabel(m)) + '</span>' : '') + '</div>' : '') +
    '<h3>' + esc(c.title || 'Film') + '</h3>' +
    '<div class="hwho">' + esc(c.player ? pshort(P(c.player)) : 'Cała drużyna') + (c.src === 'local' ? ' <span class="mut">· tylko na tym urządzeniu</span>' : '') + '</div>' +
    '<div class="hfoot"><span>Dodał(a): ' + esc(by) + (when ? ' · ' + esc(when) : '') + '</span>' +
    (canDel ? '<button type="button" class="x" data-act="hdel" data-id="' + esc(c.id) + '" data-cf>Usuń</button>' : '') + '</div></div>';
  el._sig = clipSig(c);
  return el;
}

VIEWS.highlights = function () {
  checkAssets();
  const plus = $('#plush');
  setPlus(plus, UI.hfOpen, ['Dodaj film', 'Zamknij dodawanie filmu']);
  plus.disabled = UI.hbusy;
  const wrap = $('#hfWrap');
  const fh = UI.hfOpen ? hfHTML() : '';
  if (wrap._html !== fh) { wrap.innerHTML = fh; wrap._html = fh; }

  const clips = Object.values(D.clips).sort((a, b) => (+b.at || 0) - (+a.at || 0));
  const groups = {};
  clips.forEach(c => { const k = c.player || '__team'; groups[k] = (groups[k] || 0) + 1; });
  const keys = Object.keys(groups);
  if (UI.hfilter && !groups[UI.hfilter]) UI.hfilter = '';
  const filt = $('#hfilt');
  let fhtml = '';
  if (keys.length >= 2) {
    const pk = keys.filter(k => k !== '__team');
    const known = players().map(p => p.id).filter(id => groups[id]);
    const unknown = pk.filter(k => !D.players[k]);
    const pill = (v, label, n) => '<button type="button" class="chip" data-act="hfilt" data-v="' + esc(v) + '" aria-pressed="' + (UI.hfilter === v) + '">' + esc(label) + ' <span>' + n + '</span></button>';
    fhtml = '<div class="hfilt" role="group" aria-label="Filtr filmów">' + pill('', 'Wszystkie', clips.length) +
      known.map(id => pill(id, pshort(P(id)), groups[id])).join('') +
      unknown.map(id => pill(id, 'Usunięty zawodnik', groups[id])).join('') +
      (groups.__team ? pill('__team', 'Cała drużyna', groups.__team) : '') + '</div>';
  }
  if (filt._html !== fhtml) { filt.innerHTML = fhtml; filt._html = fhtml; }

  const vis = UI.hfilter ? clips.filter(c => (c.player || '__team') === UI.hfilter) : clips;
  const grid = $('#hgrid');
  const existing = {};
  $$('.hcard', grid).forEach(el => { existing[el.dataset.id] = el; });
  vis.forEach((c, i) => {
    let el = existing[c.id];
    if (c.src === 'sb' && store.mode === 'supabase' && typeof c.path === 'string') signedUrl(c.path);   // odnawia adres przed wygaśnięciem
    const sig = clipSig(c);
    if (el && el._sig !== sig && !isPlaying(el)) {      // grający film nie przerywa się
      const nel = clipCard(c);
      grid.replaceChild(nel, el);
      el = nel;
    } else if (!el) el = clipCard(c);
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
    hfDone('Dodano link do Highlights.');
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
    hfDone('Film dodany do Highlights.');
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
    '<button type="button" class="x" data-act="evclose">Anuluj</button></div></form>';
}
function evHTML(e) {
  const d = parseYmd(e.date);
  const me = meId();
  const att = isObj(e.att) ? e.att : {};
  const pl = players();
  const yes = pl.filter(p => att[p.id] === 'tak');
  const no = pl.filter(p => att[p.id] === 'nie');
  const rest = pl.length - yes.length - no.length;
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
  let h = UI.evOpen ? evfHTML() : '';
  h += up.length ? '<ul class="list evs">' + up.map(evHTML).join('') + '</ul>'
    : edit ? '<p class="empty">Brak nadchodzących wydarzeń. Kliknij <b>+</b> w prawym górnym rogu, żeby dodać trening albo mecz.</p>'
      : '<p class="empty">Brak nadchodzących wydarzeń.</p>';
  if (past.length) h += '<details class="past" data-k="past"><summary>Minione (' + past.length + ')</summary><ul class="list evs">' + past.map(evHTML).join('') + '</ul></details>';
  $('#b-kalendarz').innerHTML = h;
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
  if (!me) { toast('Najpierw wybierz u góry, kim jesteś.'); return; }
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
    '<button type="button" class="x" data-act="rvclose">Anuluj</button></div></form>' : '';
  const rs = Object.values(D.rivals).sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'pl'));
  if (!rs.length) {
    h += edit ? '<p class="empty">Kliknij <b>+</b> w prawym górnym rogu, żeby dodać drużynę, z którą gracie na WOMY.</p>'
      : '<p class="empty">Trener nie dodał jeszcze rywali.</p>';
  } else if (edit) {
    h += '<div class="rgrid">' + rs.map(r => '<article class="rcard"><div class="rh"><h3>' + esc(r.name) + '</h3>' +
      '<button type="button" class="x" data-act="rdel" data-id="' + esc(r.id) + '" data-cf>Usuń</button></div>' +
      RIV_F.map(f => '<label>' + f[1] + '<textarea data-chg="riv" data-id="' + esc(r.id) + '" data-f="' + f[0] + '" maxlength="4000"' +
        (f[2] ? ' placeholder="' + esc(f[2]) + '"' : '') + '>' + esc(r[f[0]] || '') + '</textarea></label>').join('') +
      '</article>').join('') + '</div>';
  } else {
    // tylko do odczytu: notatki jako tekst
    h += '<div class="rgrid">' + rs.map(r => '<article class="rcard"><div class="rh"><h3>' + esc(r.name) + '</h3></div>' +
      RIV_F.map(f => {
        const t = String(r[f[0]] || '').trim();
        return '<div class="rf"><span class="lab">' + f[1] + '</span><p' + (t ? '' : ' class="mut"') + '>' + esc(t || '—') + '</p></div>';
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
  return '<section class="backup"><h3>Kopia zapasowa i przenoszenie danych</h3>' +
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
  let h = SB.on ? '<div class="sk-gap"></div>'
    : '<div class="teamname"><label>Nazwa drużyny<input id="teamIn" data-chg="team" maxlength="60" placeholder="np. SP 12 Warszawa" value="' + esc(cfg('team').name || '') + '"></label></div>';
  h += '<div class="sk-cols"><div class="sk-col"><div class="sk-h"><h3>Ustawienie wyjściowe (R1)</h3>' +
    (edit ? '<button type="button" class="pencil' + (UI.luEdit ? ' ok' : '') + '" id="luedit" data-act="luedit" aria-label="' +
      (UI.luEdit ? 'Zatwierdź ustawienie wyjściowe" title="Zatwierdź zmiany">' + ICON.check : 'Edytuj ustawienie wyjściowe" title="Edytuj ustawienie wyjściowe">' + ICON.pencil) +
      '</button>' : '') + '</div><dl class="lu">';
  SLOTS.forEach(s => {
    const p = P(lu[s]);
    h += '<div><dt>' + SLOT_NAME[s] + '</dt><dd>' + (UI.luEdit ? luSelect(s, lu[s], pl)
      : (p ? '<b>' + esc(plabel(p)) + '</b>' : '<span class="mut">nie przypisano</span>')) + '</dd></div>';
  });
  h += '</dl></div>';
  h += '<div class="sk-col"><div class="sk-h"><h3>Zawodnicy (' + pl.length + ')</h3>' +
    (edit ? '<button type="button" class="plus sm" id="plusp" data-act="pfopen" aria-expanded="' + UI.pfOpen + '" aria-label="' +
      (UI.pfOpen ? 'Zamknij dodawanie zawodnika" title="Zamknij' : 'Dodaj zawodnika" title="Dodaj zawodnika') + '">' + ICON.plus + '</button>' : '') + '</div>';
  if (UI.pfOpen) {
    h += '<form id="pf" class="form" autocomplete="off"><div class="fgrid pf-grid">' +
      '<label>Nr<input id="pfNum" name="num" inputmode="numeric" pattern="[0-9]*" maxlength="3"></label>' +
      '<label>Imię i nazwisko<input name="name" required maxlength="60"></label></div>' +
      '<div class="pf-pos"><span class="lab">Pozycje</span><div class="tgs" role="group" aria-label="Pozycje">' + posToggles('pfpos', '', UI.pfPos) + '</div></div>' +
      '<div class="fbtns"><button type="submit" class="btn primary">Dodaj zawodnika</button>' +
      '<button type="button" class="x" data-act="pfclose">Zamknij</button></div></form>';
  }
  if (!pl.length) {
    h += edit ? '<p class="empty">Jeszcze nikogo. Kliknij <b>+</b> obok nagłówka, żeby dodać zawodników.</p>'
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
  if (UI.morePlayer === id) UI.morePlayer = null;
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
  let h = '<section class="tp-sec"><h3>Drużyna</h3><div class="tp-team">' +
    '<label class="tp-name">Nazwa drużyny<input id="teamIn" data-chg="team" maxlength="60" placeholder="np. SP 12 Warszawa" value="' + esc(name) + '"></label>' +
    '<label class="tp-login">Twój login<input data-chg="clogin" maxlength="30" autocomplete="off" autocapitalize="off" spellcheck="false" value="' + esc(SB.ses.login || '') + '"></label></div>' +
    '<p class="note">Wszyscy logują się swoim loginem i własnym hasłem. Zawodnik za pierwszym razem wpisuje zamiast własnego hasła hasło grupowe. Loginy są unikalne na całej stronie.</p></section>';

  h += '<section class="tp-sec"><h3>Hasła</h3><div class="tp-grid">' +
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

  h += '<section class="tp-sec"><h3>Konta zawodników</h3>' +
    '<p class="note">Login nadaje się sam, gdy dodajesz zawodnika w Składzie (unikalny na całej stronie, więc czasem z inicjałem albo numerem). Podaj go zawodnikowi razem z hasłem grupowym. „Statystyk” może też zapisywać mecze. „Resetuj hasło” przywraca logowanie hasłem grupowym.</p>';
  if (!pl.length) h += '<p class="empty">Dodaj zawodników w zakładce <a href="#sklad">Skład</a>, a tu pojawią się ich konta.</p>';
  else if (!ACC.list) {
    h += ACC.err ? '<p class="empty">Nie udało się wczytać kont.</p><button type="button" data-act="accreload">Spróbuj ponownie</button>'
      : '<p class="empty">Wczytywanie kont…</p>';
  } else h += '<ul class="list acc">' + pl.map(p => accRowHTML(p, ACC.list[p.id])).join('') + '</ul>';
  h += '</section>';

  h += backupHTML();

  h += '<section class="tp-sec tp-out"><h3>Konto</h3><div class="fbtns"><button type="button" data-act="logout">Wyloguj</button></div></section>' +
    '<section class="tp-sec tp-danger"><h3>Usuń drużynę</h3>' +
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
ACT.logout = () => askLogout();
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
      '<div class="fbtns">' + authBtn('Zapisz hasło i wejdź') + '<button type="button" class="x" data-act="authgo" data-v="login">Anuluj</button></div></form>';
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
      '<div class="fbtns">' + authBtn('Zapisz hasło i wejdź') + '<button type="button" class="x" data-act="authcancelpw">Anuluj</button></div></form>';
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
      const doc = clone(src[id]);
      delete doc.id;
      if (c === 'clips' && doc.src !== 'link') { skipped++; return; }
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
  rxRead();
  bindDialog();
  COLLS.forEach(c => listen(c, docs => {
    const m = {};
    docs.forEach(d => { m[d.id] = d; });
    D[c] = m;
    requestRender();
  }));
  bindMain();
  initData();
  onHash(true);
  setInterval(renderHeader, 60000);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();

})();

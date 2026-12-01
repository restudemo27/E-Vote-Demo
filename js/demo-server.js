/* ============================================================================
   E-VOTE SMAPATISPA — VERSI DEMO: server tiruan di dalam browser
   Menjalankan Kode.gs ASLI (dibungkus di demo-kode.js) dengan tiruan layanan Google
   (Sheets, Drive, Cache, Properties, Lock). Data disimpan di localStorage browser ini
   saja — tidak ada yang terkirim ke Google. Semua permintaan aplikasi ke alamat
   server demo dicegat (window.fetch) dan dijawab di sini.
   ============================================================================ */
(function () {
  'use strict';
  const URL_DEMO = 'https://demo.e-vote.invalid/exec';
  const KUNCI_DATA = 'evdemo_data_v1', KUNCI_REV = 'evdemo_rev_v1';

  // Sesi aplikasi (evs_*: login, mode bilik/monitor, tema) disimpan PER TAB di versi demo, supaya pengunjung
  // bisa membuka monitor di satu tab dan bilik/admin di tab lain dalam satu browser. Data demo (evdemo_*) tetap
  // bersama antar-tab sehingga suara dari bilik langsung terlihat di monitor.
  try {
    const LS = window.localStorage, SS = window.sessionStorage, P = Storage.prototype;
    const g = P.getItem, s = P.setItem, r = P.removeItem;
    const alih = (st, k) => (st === LS && /^evs_/.test(String(k)) ? SS : st);
    P.getItem = function (k) { return g.call(alih(this, k), k); };
    P.setItem = function (k, v) { return s.call(alih(this, k), k, v); };
    P.removeItem = function (k) { return r.call(alih(this, k), k); };
  } catch (e) { /* penyimpanan diblokir: aplikasi tetap jalan tanpa mengingat sesi */ }

  // ------------------------------------------------------------------ SHA-256 & HMAC (sinkron, seperti Utilities GAS)
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
    0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
    0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
    0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
  const W = new Uint32Array(64);
  function sha256(msg) {
    const l = msg.length, nb = ((l + 9 + 63) >> 6) << 6, m = new Uint8Array(nb);
    m.set(msg); m[l] = 0x80;
    const dv = new DataView(m.buffer), bit = l * 8;
    dv.setUint32(nb - 4, bit >>> 0); dv.setUint32(nb - 8, Math.floor(bit / 4294967296));
    let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a, h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
    for (let i = 0; i < nb; i += 64) {
      for (let t = 0; t < 16; t++) W[t] = dv.getUint32(i + t * 4);
      for (let t = 16; t < 64; t++) {
        const x = W[t - 15], y = W[t - 2];
        const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
        const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
        W[t] = (W[t - 16] + s0 + W[t - 7] + s1) | 0;
      }
      let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
      for (let t = 0; t < 64; t++) {
        const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        const t1 = (h + S1 + ((e & f) ^ (~e & g)) + K[t] + W[t]) | 0;
        const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        const t2 = (S0 + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0; h4 = (h4 + e) | 0; h5 = (h5 + f) | 0; h6 = (h6 + g) | 0; h7 = (h7 + h) | 0;
    }
    const out = new Uint8Array(32), od = new DataView(out.buffer);
    [h0, h1, h2, h3, h4, h5, h6, h7].forEach((v, i) => od.setUint32(i * 4, v >>> 0));
    return out;
  }
  function hmac256(key, msg) {
    if (key.length > 64) key = sha256(key);
    const k = new Uint8Array(64); k.set(key);
    const ip = new Uint8Array(64 + msg.length), op = new Uint8Array(96);
    for (let i = 0; i < 64; i++) { ip[i] = k[i] ^ 0x36; op[i] = k[i] ^ 0x5c; }
    ip.set(msg, 64); op.set(sha256(ip), 64);
    return sha256(op);
  }

  // ------------------------------------------------------------------ bita & base64
  const enc = new TextEncoder(), dec = new TextDecoder();
  function keBita(x) {
    if (x instanceof Uint8Array) return x;
    if (Array.isArray(x)) return Uint8Array.from(x, b => b & 255);
    return enc.encode(String(x));
  }
  const bertanda = u8 => Array.from(u8, b => (b > 127 ? b - 256 : b));
  function b64(u8) {
    let s = '';
    for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    return btoa(s);
  }
  function unb64(s) {
    s = String(s).replace(/[\s]/g, '').replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    const bin = atob(s), u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return u8;
  }
  function acakHex(n) { const a = new Uint8Array(n); crypto.getRandomValues(a); return Array.from(a, b => b.toString(16).padStart(2, '0')).join(''); }
  function uuid() {
    if (crypto.randomUUID) { try { return crypto.randomUUID(); } catch (e) { /* konteks tidak aman */ } }
    const h = acakHex(16); return h.slice(0, 8) + '-' + h.slice(8, 12) + '-4' + h.slice(13, 16) + '-a' + h.slice(17, 20) + '-' + h.slice(20, 32);
  }

  // ------------------------------------------------------------------ penyimpanan tiruan
  let store = null, rev = 0, revTersimpan = '';
  const ubah = () => { rev++; };
  function idBaru(p) { return p + acakHex(12); }

  function looksNumber(s) { return typeof s === 'string' && /^[+-]?\d+(\.\d+)?$/.test(s.trim()) && s.trim().length < 16; }
  class Sheet {
    constructor(ss, name) { this.ss = ss; this.name = name; this.data = []; this.textCols = new Set(); this.maxRows = 1000; }
    getName() { return this.name; }
    setName(n) { delete this.ss.sheets[this.name]; this.name = n; this.ss.sheets[n] = this; ubah(); return this; }
    getLastRow() { for (let r = this.data.length - 1; r >= 0; r--) if (this.data[r] && this.data[r].some(v => v !== '' && v !== null && v !== undefined)) return r + 1; return 0; }
    getLastColumn() { return this.data.reduce((m, r) => Math.max(m, r ? r.length : 0), 0); }
    getMaxRows() { return Math.max(this.maxRows, this.data.length); }
    getDataRange() { return new Range(this, 1, 1, Math.max(1, this.getLastRow()), Math.max(1, this.getLastColumn())); }
    getRange(r, c, nr, nc) {
      if (typeof r === 'string') throw new Error('Notasi A1 tidak didukung');
      if (nr === 0 || nc === 0) throw new Error('The number of rows in the range must be at least 1.');
      return new Range(this, r, c, nr || 1, nc || 1);
    }
    appendRow(arr) { this.setCells(this.getLastRow() + 1, 1, [arr]); return this; }
    deleteRow(r) { this.data.splice(r - 1, 1); ubah(); return this; }
    setFrozenRows() { return this; }
    autoResizeColumns() { return this; }
    setCells(r, c, vals) {
      ubah();
      vals.forEach((row, i) => {
        const rr = r - 1 + i;
        while (this.data.length <= rr) this.data.push([]);
        row.forEach((v, j) => {
          const cc = c - 1 + j, line = this.data[rr];
          while (line.length <= cc) line.push('');
          let val = v === undefined || v === null ? '' : v;
          if (typeof val === 'string' && !this.textCols.has(cc + 1) && looksNumber(val)) val = Number(val);
          if (typeof val === 'string' && !this.textCols.has(cc + 1) && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(val)) val = new Date(val);
          if (val instanceof Date) val = new Date(val.getTime());
          line[cc] = val;
        });
      });
    }
  }
  class Range {
    constructor(sheet, r, c, nr, nc) { this.sheet = sheet; this.r = r; this.c = c; this.nr = nr; this.nc = nc; }
    getValues() {
      const out = [];
      for (let i = 0; i < this.nr; i++) {
        const row = this.sheet.data[this.r - 1 + i] || [], o = [];
        for (let j = 0; j < this.nc; j++) { const v = row[this.c - 1 + j]; o.push(v === undefined ? '' : (v instanceof Date ? new Date(v.getTime()) : v)); }
        out.push(o);
      }
      return out;
    }
    setValues(vals) {
      if (vals.length !== this.nr || vals.some(r => r.length !== this.nc)) throw new Error('Jumlah baris/kolom data tidak cocok dengan rentang.');
      this.sheet.setCells(this.r, this.c, vals); return this;
    }
    setValue(v) { return this.setValues([[v]]); }
    setNumberFormat(f) { if (f === '@') { for (let j = 0; j < this.nc; j++) this.sheet.textCols.add(this.c + j); ubah(); } return this; }
    clearContent() {
      for (let i = 0; i < this.nr; i++) { const row = this.sheet.data[this.r - 1 + i]; if (row) for (let j = 0; j < this.nc; j++) if (row.length > this.c - 1 + j) row[this.c - 1 + j] = ''; }
      ubah(); return this;
    }
    setFontWeight() { return this; } setBackground() { return this; } setFontColor() { return this; }
  }
  class Spreadsheet {
    constructor(name, id) { this.idv = id || idBaru('SS'); this.name = name; this.sheets = {}; this.order = []; }
    getId() { return this.idv; }
    getUrl() { return 'https://docs.google.com/spreadsheets/d/' + this.idv + '/edit'; }
    getName() { return this.name; }
    getSheetByName(n) { return this.sheets[n] || null; }
    getSheets() { return this.order.filter(s => this.sheets[s.name] === s); }
    getActiveSheet() { return this.getSheets()[0]; }
    insertSheet(n) { const s = new Sheet(this, n); this.sheets[n] = s; this.order.push(s); ubah(); return s; }
    deleteSheet(s) { delete this.sheets[s.name]; this.order = this.order.filter(x => x !== s); ubah(); }
  }

  // ---------------------------------------------------------------- (de)serialisasi
  function keJson(st) {
    const ss = {};
    Object.keys(st.spreadsheets).forEach(id => {
      const s = st.spreadsheets[id];
      ss[id] = { name: s.name, sheets: s.getSheets().map(sh => ({ name: sh.name, data: sh.data, textCols: Array.from(sh.textCols), maxRows: sh.maxRows })) };
    });
    return JSON.stringify({ spreadsheets: ss, files: st.files, folders: st.folders, props: st.props, triggers: st.triggers, dibuat: st.dibuat },
      function (k, v) { const asli = this[k]; return asli instanceof Date ? { $d: asli.getTime() } : v; });
  }
  function dariObjek(o) {
    const st = { spreadsheets: {}, files: o.files || {}, folders: o.folders || {}, props: o.props || {}, triggers: o.triggers || [], cache: {}, lockHeld: false, dibuat: o.dibuat || Date.now() };
    Object.keys(o.spreadsheets || {}).forEach(id => {
      const src = o.spreadsheets[id], ss = new Spreadsheet(src.name, id);
      src.sheets.forEach(x => {
        const sh = new Sheet(ss, x.name);
        sh.data = x.data; sh.textCols = new Set(x.textCols || []); sh.maxRows = x.maxRows || 1000;
        ss.sheets[x.name] = sh; ss.order.push(sh);
      });
      st.spreadsheets[id] = ss;
    });
    return st;
  }
  const reviver = (k, v) => (v && typeof v === 'object' && typeof v.$d === 'number' && Object.keys(v).length === 1 ? new Date(v.$d) : v);

  // ---------------------------------------------------------------- layanan GAS tiruan
  function layanan() {
    const SpreadsheetApp = {
      create(name) { const ss = new Spreadsheet(name); ss.insertSheet('Sheet1'); store.spreadsheets[ss.getId()] = ss; store.files[ss.getId()] = { name, mime: 'sheet', trashed: false, isSheet: true }; ubah(); return ss; },
      openById(id) { const ss = store.spreadsheets[id]; if (!ss) throw new Error('Spreadsheet tidak ditemukan.'); return ss; },
      openByUrl() { throw new Error('Di versi demo, membuka spreadsheet Google lain tidak tersedia.'); },
      flush() {}
    };
    function berkas(id) {
      const f = store.files[id];
      if (!f) throw new Error('File tidak ditemukan: ' + id);
      return {
        getId: () => id, getName: () => f.name, isTrashed: () => !!f.trashed,
        setTrashed: t => { f.trashed = !!t; ubah(); },
        moveTo: folder => { f.parent = folder.getId(); ubah(); },
        getBlob: () => blobDari(f.b64 ? unb64(f.b64) : new Uint8Array(0), f.mime, f.name)
      };
    }
    function folder(id) {
      const f = store.folders[id];
      return {
        getId: () => id, getName: () => f.name, isTrashed: () => !!f.trashed,
        getUrl: () => 'https://drive.google.com/drive/folders/' + id,
        createFolder: n => { const nid = idBaru('FD'); store.folders[nid] = { name: n, parent: id }; ubah(); return folder(nid); },
        createFile: blob => { const nid = idBaru('FL'); store.files[nid] = { name: blob.getName(), mime: blob.getContentType(), b64: b64(keBita(blob.getBytes())), trashed: false, parent: id }; ubah(); return berkas(nid); }
      };
    }
    const DriveApp = {
      createFolder: n => { const id = idBaru('FD'); store.folders[id] = { name: n, parent: null }; ubah(); return folder(id); },
      getFolderById: id => { if (!store.folders[id]) throw new Error('Folder tidak ditemukan'); return folder(id); },
      getFileById: id => berkas(id)
    };
    function blobDari(data, mime, name) {
      const u8 = keBita(data);
      return { getBytes: () => bertanda(u8), getDataAsString: () => dec.decode(u8), getContentType: () => mime || 'application/octet-stream', getName: () => name || 'blob' };
    }
    const Utilities = {
      DigestAlgorithm: { SHA_256: 'sha256' },
      Charset: { UTF_8: 'utf8' },
      computeDigest: (alg, v) => bertanda(sha256(keBita(v))),
      computeHmacSha256Signature: (v, k) => bertanda(hmac256(keBita(k), keBita(v))),
      getUuid: uuid,
      base64Encode: x => b64(keBita(x)),
      base64EncodeWebSafe: x => b64(keBita(x)).replace(/\+/g, '-').replace(/\//g, '_'),
      base64Decode: s => bertanda(unb64(s)),
      base64DecodeWebSafe: s => bertanda(unb64(s)),
      newBlob: blobDari,
      sleep: () => {},
      formatDate: (d, tz, fmt) => {
        const x = new Date(d.getTime() + 7 * 3600e3), p = n => String(n).padStart(2, '0');
        return fmt.replace('yyyy', x.getUTCFullYear()).replace('MM', p(x.getUTCMonth() + 1)).replace('dd', p(x.getUTCDate())).replace('HH', p(x.getUTCHours())).replace('mm', p(x.getUTCMinutes())).replace('ss', p(x.getUTCSeconds()));
      }
    };
    const cache = {
      get(k) { const e = store.cache[k]; if (!e) return null; if (e.exp < Date.now()) { delete store.cache[k]; return null; } return e.v; },
      getAll(keys) { const o = {}; keys.forEach(k => { const v = this.get(k); if (v !== null) o[k] = v; }); return o; },
      put(k, v, ttl) {
        v = String(v);
        if (v.length > 33000 && enc.encode(v).length > 100 * 1024) throw new Error('Argument too large: value');
        store.cache[k] = { v, exp: Date.now() + Math.min(ttl || 600, 21600) * 1000 };
      },
      putAll(m, ttl) { Object.keys(m).forEach(k => this.put(k, m[k], ttl)); },
      remove(k) { delete store.cache[k]; },
      removeAll(keys) { keys.forEach(k => delete store.cache[k]); }
    };
    const props = {
      getProperties() { return Object.assign({}, store.props); },
      getProperty(k) { return store.props[k] === undefined ? null : store.props[k]; },
      setProperty(k, v) { v = String(v); if (v.length > 9000) throw new Error('Property terlalu besar'); if (store.props[k] !== v) { store.props[k] = v; ubah(); } return this; },
      setProperties(o) { Object.keys(o).forEach(k => this.setProperty(k, o[k])); return this; },
      deleteProperty(k) { if (k in store.props) { delete store.props[k]; ubah(); } return this; }
    };
    const LockService = {
      getScriptLock() {
        let milik = false;
        return {
          tryLock() { if (store.lockHeld) return false; store.lockHeld = true; milik = true; return true; },
          waitLock() { if (!this.tryLock()) throw new Error('Lock timeout'); },
          releaseLock() { if (milik) { store.lockHeld = false; milik = false; } },
          hasLock() { return milik; }
        };
      }
    };
    const ContentService = { MimeType: { JSON: 'json' }, createTextOutput(s) { return { content: s, setMimeType() { return this; }, getContent() { return this.content; } }; } };
    const ScriptApp = {
      getProjectTriggers: () => store.triggers.map(t => ({ getHandlerFunction: () => t.fn, _t: t })),
      deleteTrigger: t => { store.triggers = store.triggers.filter(x => x !== t._t); ubah(); },
      newTrigger: fn => ({ timeBased: () => ({ everyMinutes: m => ({ create: () => { store.triggers.push({ fn, m }); ubah(); } }) }) })
    };
    return {
      SpreadsheetApp, DriveApp, Utilities, CacheService: { getScriptCache: () => cache }, PropertiesService: { getScriptProperties: () => props },
      LockService, ContentService, ScriptApp, Logger: { log: () => {} }, Session: { getScriptTimeZone: () => 'Asia/Jakarta' },
      console: { log: () => {}, warn: () => {}, error: m => { try { window.console.warn('[demo-server]', m); } catch (e) { /* abaikan */ } } }
    };
  }

  // ---------------------------------------------------------------- persistensi & sinkron antar-tab
  function bacaLS(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function tulisLS(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }
  let peringatanPenuh = false;
  function simpan() {
    const id = Date.now().toString(36) + acakHex(4);
    if (tulisLS(KUNCI_DATA, keJson(store)) && tulisLS(KUNCI_REV, id)) revTersimpan = id;
    else if (!peringatanPenuh) { peringatanPenuh = true; try { window.console.warn('[demo] Penyimpanan browser tidak tersedia — data demo hanya bertahan sampai halaman ditutup.'); } catch (e) { /* abaikan */ } }
  }
  function sinkron() {
    const r = bacaLS(KUNCI_REV);
    if (!r || r === revTersimpan) return;
    const raw = bacaLS(KUNCI_DATA);
    if (!raw) return;
    try { store = dariObjek(JSON.parse(raw, reviver)); revTersimpan = r; } catch (e) { /* data rusak: abaikan */ }
  }

  // ---------------------------------------------------------------- eksekusi Kode.gs
  function jalankan(fn, arg) {
    sinkron();
    const L = layanan();
    const kode = window.EVDEMO_KODE(L.SpreadsheetApp, L.DriveApp, L.Utilities, L.CacheService, L.PropertiesService, L.LockService,
      L.ContentService, L.ScriptApp, L.Logger, L.Session, L.console);
    const awal = rev;
    try { return kode[fn](arg); }
    finally { store.lockHeld = false; if (rev !== awal) simpan(); }
  }
  function post(action, data, token) {
    return JSON.parse(jalankan('doPost', { postData: { contents: JSON.stringify({ action, token, data: data || {} }), type: 'text/plain' } }).getContent());
  }

  // ---------------------------------------------------------------- pembatasan khusus demo
  const HANYA_ASLI = {
    'hasil.ekspor': 'Di versi demo, ekspor ke Google Sheets tidak tersedia. Gunakan "Unduh CSV" atau "Cetak Rekap".',
    'migrasi.scan': 'Di versi demo, impor dari spreadsheet Google lain tidak tersedia. Coba impor file Excel/CSV atau tempel data.',
    'migrasi.run': 'Di versi demo, impor dari spreadsheet Google lain tidak tersedia. Coba impor file Excel/CSV atau tempel data.'
  };

  // ---------------------------------------------------------------- data awal
  function geserWaktu(st, delta) {
    Object.keys(st.spreadsheets).forEach(id => st.spreadsheets[id].getSheets().forEach(sh => sh.data.forEach(row => {
      for (let j = 0; j < row.length; j++) if (row[j] instanceof Date) row[j] = new Date(row[j].getTime() + delta);
    })));
  }
  function aturPengaturan(st, nilai) {
    const ss = st.spreadsheets[st.props.SPREADSHEET_ID], sh = ss && ss.getSheetByName('Pengaturan');
    if (!sh) return;
    const kol = sh.data[0].indexOf('kunci'), kolN = sh.data[0].indexOf('nilai');
    Object.keys(nilai).forEach(k => {
      let row = sh.data.findIndex((r, i) => i > 0 && r[kol] === k);
      if (row < 0) { sh.data.push([]); row = sh.data.length - 1; sh.data[row][kol] = k; }
      sh.setCells(row + 1, kolN + 1, [[String(nilai[k])]]);
    });
  }
  function mulaiSegar() {
    store = dariObjek(JSON.parse(JSON.stringify(window.EVDEMO_DATA), reviver));
    const now = Date.now();
    geserWaktu(store, now - store.dibuat);   // aktivitas contoh tampil seolah baru terjadi hari ini
    aturPengaturan(store, { jadwal_mulai: now - 75 * 60000, jadwal_selesai: now + 165 * 60000, status_diubah_pada: now - 75 * 60000 });
    store.dibuat = now;
    simpan();
  }
  function reset() {
    try { Object.keys(localStorage).filter(k => /^(evdemo_|evs_)/.test(k)).forEach(k => localStorage.removeItem(k)); } catch (e) { /* abaikan */ }
    try { Object.keys(sessionStorage).filter(k => /^(evdemo_|evs_)/.test(k)).forEach(k => sessionStorage.removeItem(k)); } catch (e) { /* abaikan */ }
    revTersimpan = '';
    mulaiSegar();
  }

  // muat data: dari browser ini bila ada (lanjutan sesi demo), kalau tidak dari data contoh
  const tersimpan = bacaLS(KUNCI_DATA);
  if (tersimpan) { try { store = dariObjek(JSON.parse(tersimpan, reviver)); revTersimpan = bacaLS(KUNCI_REV) || ''; } catch (e) { store = null; } }
  if (!store) mulaiSegar();

  // ---------------------------------------------------------------- cegat fetch ke "server"
  const fetchAsli = window.fetch ? window.fetch.bind(window) : null;
  window.fetch = function (input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    if (url.indexOf(URL_DEMO) !== 0) return fetchAsli(input, init);
    init = init || {};
    return new Promise(selesai => {
      setTimeout(() => {
        let teks;
        try {
          if ((init.method || 'GET').toUpperCase() === 'POST') {
            const body = JSON.parse(String(init.body || '{}'));
            teks = HANYA_ASLI[body.action] ? JSON.stringify({ success: false, code: 'DEMO', message: HANYA_ASLI[body.action] })
              : jalankan('doPost', { postData: { contents: String(init.body || ''), type: 'text/plain' } }).getContent();
          } else {
            const q = {}; new URL(url).searchParams.forEach((v, k) => { q[k] = v; });
            teks = jalankan('doGet', { parameter: q }).getContent();
          }
        } catch (e) {
          teks = JSON.stringify({ success: false, message: 'Server demo: ' + (e && e.message ? e.message : e) });
        }
        selesai(new Response(teks, { status: 200, headers: { 'Content-Type': 'application/json' } }));
      }, 70 + Math.round(Math.random() * 90));
    });
  };

  // ---------------------------------------------------------------- akses untuk panel demo
  function kartuContoh(n) {
    sinkron();
    const ss = store.spreadsheets[store.props.SPREADSHEET_ID], sh = ss && ss.getSheetByName('Pemilih');
    if (!sh) return [];
    const H = sh.data[0], ix = k => H.indexOf(k);
    return sh.data.slice(1).filter(r => r[ix('kode_kartu')] && r[ix('status_memilih')] !== 'Sudah' && r[ix('simulasi')] !== 'ya' && r[ix('status_kartu')] === 'Aktif')
      .slice(0, n || 6).map(r => ({ nama: String(r[ix('nama')]), kelas: String(r[ix('kelas')] || ''), jenis: String(r[ix('jenis')] || ''), kode: String(r[ix('kode_kartu')]) }));
  }
  window.EVDEMO = {
    URL: URL_DEMO, reset, kartuContoh, post,
    akun: { admin: ['admin', 'PanitiaOsis2026'], pencalon: ['rina', 'Pencalon2026'] }, pin: '123456'
  };
})();

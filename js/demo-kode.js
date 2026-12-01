/* Kode.gs ASLI dibungkus agar bisa dijalankan di browser oleh demo-server.js (versi demo). */
window.EVDEMO_KODE = function (SpreadsheetApp, DriveApp, Utilities, CacheService, PropertiesService, LockService, ContentService, ScriptApp, Logger, Session, console) {
/**
 * ============================================================================
 *  E-VOTE SMAPATISPA — Backend REST API (Google Apps Script)
 *  Versi 1.2.0
 * ----------------------------------------------------------------------------
 *  Arsitektur : Frontend statis (GitHub Pages) ⇄ fetch JSON ⇄ GAS (doGet/doPost)
 *  Database   : Google Sheets  •  Berkas: Google Drive  •  Rahasia: Script Properties
 *
 *  Cara pasang singkat (lihat PANDUAN-INSTALASI.md untuk lengkapnya):
 *   1. Tempel seluruh isi file ini ke editor Apps Script → Simpan.
 *   2. Pilih fungsi setupAppEnvironment → ▶ Jalankan → izinkan akses.
 *      Catat username & kata sandi admin pertama serta PIN petugas dari Log.
 *   3. Deploy → New deployment → Web app → Execute as: Me, Access: Anyone.
 *   4. Salin URL /exec ke js/config.js di frontend.
 *
 *  Aturan keamanan yang dipakai:
 *   - Tidak ada rahasia di kode ini. SESSION_SECRET, hash kata sandi, dan hash
 *     PIN petugas hanya disimpan di Script Properties (dibangkitkan otomatis).
 *   - Kata sandi disimpan sebagai hash iteratif + garam (tidak bisa dibaca ulang).
 *   - Pilihan pemilih TIDAK PERNAH dicatat bersama identitasnya (lihat apiBilikSubmit_).
 * ============================================================================
 */

const APP_VERSION = '1.2.0';

// ============================================================================
// 1. KONSTANTA & SKEMA
// ============================================================================

const SH = {
  PENGATURAN: 'Pengaturan',
  PENGGUNA: 'Pengguna',
  PEMILIHAN: 'Pemilihan',
  CALON: 'Calon',
  PEMILIH: 'Pemilih',
  REKAP: 'Rekap_Suara',
  LOG: 'Log_Aktivitas',
  APPCONFIG: 'AppConfig'
};

const HEADERS = {
  Pengaturan: ['kunci', 'nilai', 'diperbarui_pada', 'diperbarui_oleh'],
  Pengguna: ['id_pengguna', 'username', 'nama_lengkap', 'peran', 'wajib_ganti_sandi', 'status_akun',
    'gagal_login', 'terkunci_sampai', 'login_terakhir', 'dibuat_pada'],
  Pemilihan: ['id_pemilihan', 'nama_pemilihan', 'urutan_tampil', 'aktif'],
  Calon: ['id_calon', 'id_pengguna', 'id_pemilihan', 'nomor_urut', 'nama_calon', 'kelas', 'visi', 'misi',
    'foto_file_id', 'status_verifikasi', 'catatan_admin', 'terkunci', 'diajukan_pada', 'diperbarui_pada'],
  Pemilih: ['id_pemilih', 'nomor_induk', 'nama', 'kelas', 'jenis', 'kode_kartu', 'status_kartu',
    'status_memilih', 'waktu_memilih', 'dicetak_pada', 'simulasi'],
  Rekap_Suara: ['id_pemilihan', 'id_calon', 'jumlah_suara', 'simulasi'],
  Log_Aktivitas: ['waktu', 'pengguna', 'aksi', 'detail'],
  AppConfig: ['kunci', 'nilai', 'keterangan']
};

// Kolom yang wajib berformat teks agar angka 0 di depan / kode tidak berubah
const KOLOM_TEKS = {
  Pengaturan: ['nilai'],
  Pengguna: ['username'],
  Calon: ['kelas', 'nomor_urut'],
  Pemilih: ['nomor_induk', 'kelas', 'kode_kartu']
};

// Kolom waktu: disimpan sebagai Date di sheet (mudah dibaca), dibaca sebagai epoch ms
const KOLOM_WAKTU = {
  Pengaturan: ['diperbarui_pada'],
  Pengguna: ['terkunci_sampai', 'login_terakhir', 'dibuat_pada'],
  Calon: ['diajukan_pada', 'diperbarui_pada'],
  Pemilih: ['waktu_memilih', 'dicetak_pada']
};

const DEFAULT_SETTINGS = {
  nama_aplikasi: 'E-VOTE SMAPATISPA',
  nama_sekolah: 'SMAPATISPA',
  judul_acara: 'Pemilihan Ketua OSIS & MPK 2026/2027',
  logo_file_id: '',
  warna_utama: '#1E1B5E',
  warna_aksen: '#6366E8',
  tema_monitor: 'gelap',
  tata_letak_monitor: 'berdampingan',
  interval_monitor_detik: '5',
  sembunyikan_angka_sampai_tutup: 'tidak',
  teks_berjalan_monitor: 'Gunakan hak pilihmu! Satu siswa, satu suara. • Pilihanmu rahasia dan dijamin aman.',
  status_pemungutan: 'Persiapan',
  status_diubah_pada: '0',
  jadwal_mulai: '',
  jadwal_selesai: '',
  jadwal_otomatis: 'tidak',
  mode_simulasi: 'tidak',
  bunyi_bip_bilik: 'ya',
  batas_idle_bilik_detik: '60',
  jeda_monitor_menit: '3',        // hasil di monitor baru berubah setelah jeda ini (0 = langsung)
  jeda_monitor_min_suara: '3',    // … dan minimal sekian suara baru terkumpul (kerahasiaan pilihan)
  keluar_perangkat: 'dasbor'      // setelah PIN benar saat keluar mode bilik/monitor: 'dasbor' | 'login'
};

// Pengaturan yang boleh diubah lewat dasbor (allowlist) + validasinya
const SETTING_EDITABLE = {
  nama_aplikasi: { maks: 40, wajib: true },
  nama_sekolah: { maks: 60 },
  judul_acara: { maks: 80, wajib: true },
  warna_utama: { pola: /^#[0-9A-Fa-f]{6}$/, pesan: 'Warna utama harus berformat #RRGGBB.' },
  warna_aksen: { pola: /^#[0-9A-Fa-f]{6}$/, pesan: 'Warna aksen harus berformat #RRGGBB.' },
  tema_monitor: { pilihan: ['terang', 'gelap'] },
  tata_letak_monitor: { pilihan: ['berdampingan', 'bergantian'] },
  interval_monitor_detik: { pilihan: ['5', '30', '60'] },
  sembunyikan_angka_sampai_tutup: { pilihan: ['ya', 'tidak'] },
  teks_berjalan_monitor: { maks: 200 },
  bunyi_bip_bilik: { pilihan: ['ya', 'tidak'] },
  batas_idle_bilik_detik: { angka: [30, 180] },
  jeda_monitor_menit: { pilihan: ['0', '1', '2', '3', '5', '10'] },
  jeda_monitor_min_suara: { pilihan: ['1', '2', '3', '5', '10'] },
  keluar_perangkat: { pilihan: ['dasbor', 'login'] }
};

const STATUS_PEMUNGUTAN = ['Persiapan', 'Dibuka', 'Dijeda', 'Ditutup'];
const HURUF_KODE = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // tanpa 0/O, 1/I/L
const SESI_JAM = 8;           // sesi admin & pencalon
const SESI_PERANGKAT_JAM = 14; // sesi mode bilik / monitor
const SESI_SUARA_DETIK = 600;  // sesi memilih setelah kartu dipindai

// ============================================================================
// 2. SCRIPT PROPERTIES — satu pintu (aturan gas-rahasia-script-properties)
// ============================================================================

let _PROP_MEMO = null;
function props_() { return PropertiesService.getScriptProperties(); }
function prop_(key, def) {
  if (!_PROP_MEMO) _PROP_MEMO = props_().getProperties();
  const v = _PROP_MEMO[key];
  return v === undefined || v === null || v === '' ? (def === undefined ? '' : def) : v;
}
function setProp_(key, val) { props_().setProperty(key, String(val)); if (_PROP_MEMO) _PROP_MEMO[key] = String(val); }
function setProps_(obj) {
  props_().setProperties(obj);
  if (_PROP_MEMO) Object.keys(obj).forEach(function (k) { _PROP_MEMO[k] = String(obj[k]); });
}
function delProp_(key) { props_().deleteProperty(key); if (_PROP_MEMO) delete _PROP_MEMO[key]; }

// ============================================================================
// 3. KRIPTO: acak kuat, hash sandi, perbandingan aman, token HMAC
// ============================================================================

function acak_(n, huruf) {
  huruf = huruf || 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  let s = '';
  while (s.length < n) {
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid())
      .forEach(function (b) { if (s.length < n) s += huruf[(b & 0xff) % huruf.length]; });
  }
  return s;
}
function sandiAcak_(n) {
  const s = acak_(n || 12);
  return /\d/.test(s) && /[A-Za-z]/.test(s) ? s : sandiAcak_(n);
}
function pinAcak_() { return acak_(6, '0123456789'); }

function hashPass_(pass, salt) {
  let h = String(pass);
  for (let i = 0; i < 300; i++) {
    h = Utilities.base64Encode(Utilities.computeHmacSha256Signature(h + salt, salt, Utilities.Charset.UTF_8));
  }
  return h;
}
function samaAman_(a, b) {
  a = String(a); b = String(b);
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

function secret_() {
  let s = prop_('SESSION_SECRET');
  if (!s) { s = acak_(64); setProp_('SESSION_SECRET', s); }
  return s;
}
function hmac_(s) {
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(s, secret_(), Utilities.Charset.UTF_8)).replace(/=+$/, '');
}
function signToken_(p) {
  const body = Utilities.base64EncodeWebSafe(JSON.stringify(p), Utilities.Charset.UTF_8).replace(/=+$/, '');
  return body + '.' + hmac_(body);
}
/** u=id pengguna, r=peran (admin|pencalon|bilik|monitor), n=nama, i=terbit, x=kedaluwarsa */
function buatSesi_(user, peran, namaPerangkat) {
  const now = Date.now();
  const jam = (peran === 'bilik' || peran === 'monitor') ? SESI_PERANGKAT_JAM : SESI_JAM;
  return signToken_({
    u: user.id_pengguna, r: peran || user.peran, n: namaPerangkat || user.nama_lengkap,
    i: now, x: now + jam * 3600e3
  });
}
function verifyToken_(t) {
  try {
    const parts = String(t || '').split('.');
    if (parts.length !== 2 || !samaAman_(hmac_(parts[0]), parts[1])) return null;
    let b = parts[0];
    while (b.length % 4) b += '=';
    const p = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(b)).getDataAsString());
    if (!p.x || p.x < Date.now()) return null;
    const rev = Number(CacheService.getScriptCache().get('rev_' + p.u) || prop_('REV_' + p.u) || 0);
    if (p.i < rev) return null;
    return { id: p.u, peran: p.r, nama: p.n || '', exp: p.x, terbit: p.i };
  } catch (e) { return null; }
}
function revokeAll_(idPengguna) {
  const t = String(Date.now());
  setProp_('REV_' + idPengguna, t);
  CacheService.getScriptCache().put('rev_' + idPengguna, t, 21600);
}

/** Hash sandi per akun disimpan di Script Properties: PW_<id> = {"s":garam,"h":hash} */
function setSandi_(idPengguna, sandi) {
  const salt = Utilities.getUuid();
  setProp_('PW_' + idPengguna, JSON.stringify({ s: salt, h: hashPass_(sandi, salt) }));
}
function cekSandi_(idPengguna, sandi) {
  const raw = prop_('PW_' + idPengguna);
  if (!raw) return false;
  try { const r = JSON.parse(raw); return samaAman_(hashPass_(sandi, r.s), r.h); } catch (e) { return false; }
}
function setPin_(pin) {
  const salt = Utilities.getUuid();
  setProps_({ PIN_BILIK_SALT: salt, PIN_BILIK_HASH: hashPass_(pin, salt) });
}
function cekPin_(pin) {
  const salt = prop_('PIN_BILIK_SALT'), hash = prop_('PIN_BILIK_HASH');
  return !!salt && !!hash && samaAman_(hashPass_(String(pin), salt), hash);
}

// ============================================================================
// 4. CACHE: CacheX (dipecah >100 KB) + versi per lingkup
// ============================================================================

const CacheX = {
  SZ: 60000,
  c: function () { return CacheService.getScriptCache(); },
  get: function (key) {
    try {
      const c = this.c(), head = c.get(key);
      if (head == null) return null;
      if (head.indexOf('__chunks:') !== 0) return JSON.parse(head);
      const n = +head.slice(9), keys = [];
      for (let i = 0; i < n; i++) keys.push(key + '#' + i);
      const parts = c.getAll(keys);
      let s = '';
      for (let i = 0; i < n; i++) { if (parts[keys[i]] == null) return null; s += parts[keys[i]]; }
      return JSON.parse(s);
    } catch (e) { return null; }
  },
  put: function (key, val, ttl) {
    try {
      const s = JSON.stringify(val), c = this.c();
      ttl = ttl || 21600;
      if (s.length <= this.SZ) { c.put(key, s, ttl); return true; }
      const n = Math.ceil(s.length / this.SZ);
      if (n > 30) return false;
      const m = {};
      for (let i = 0; i < n; i++) m[key + '#' + i] = s.substr(i * this.SZ, this.SZ);
      c.putAll(m, ttl);
      c.put(key, '__chunks:' + n, ttl); // kepala ditulis terakhir
      return true;
    } catch (e) { return false; }
  },
  del: function (key) { try { this.c().remove(key); } catch (e) { /* abaikan */ } }
};

function ver_(scope) {
  const c = CacheService.getScriptCache();
  let v = c.get('ver_' + scope);
  if (!v) { v = String(Date.now()) + acak_(3, '0123456789'); c.put('ver_' + scope, v, 21600); }
  return v;
}
function bump_(scope) {
  CacheService.getScriptCache().put('ver_' + scope, String(Date.now()) + acak_(3, '0123456789'), 21600);
}
function bumpTabel_(nama) { bump_('t_' + nama); if (nama === SH.PENGATURAN) { _SET = null; CacheX.del('pubcfg'); } }
function clearLive_() { CacheX.del('live_0'); CacheX.del('live_1'); }

// ============================================================================
// 5. AKSES SHEETS
// ============================================================================

let _SS = null;
function ss_() {
  if (_SS) return _SS;
  const id = prop_('SPREADSHEET_ID');
  if (!id) throw new Error('Aplikasi belum di-setup. Jalankan fungsi setupAppEnvironment() di editor Apps Script.');
  _SS = SpreadsheetApp.openById(id);
  return _SS;
}
function sh_(nama) {
  const s = ss_().getSheetByName(nama);
  if (!s) throw new Error('Sheet "' + nama + '" tidak ditemukan. Jalankan setupAppEnvironment() lagi.');
  return s;
}
function normCell_(v) {
  if (v instanceof Date) return v.getTime();
  if (v === null || v === undefined) return '';
  return typeof v === 'number' || typeof v === 'boolean' ? v : String(v);
}
/** Baca tabel lengkap (di-cache berversi). Setiap baris punya _row (nomor baris di sheet). */
function readTable_(nama, fresh) {
  const key = 'tbl_' + nama + '_' + ver_('t_' + nama);
  if (!fresh) { const hit = CacheX.get(key); if (hit) return hit; }
  const v = sh_(nama).getDataRange().getValues();
  const headers = v[0].map(String), rows = [];
  for (let r = 1; r < v.length; r++) {
    if (v[r].join('') === '') continue;
    const o = { _row: r + 1 };
    headers.forEach(function (h, i) { if (h) o[h] = normCell_(v[r][i]); });
    rows.push(o);
  }
  const t = { headers: headers, rows: rows };
  CacheX.put(key, t, 21600);
  return t;
}
function kolom_(nama, field) {
  const i = HEADERS[nama].indexOf(field);
  if (i === -1) throw new Error('Kolom ' + field + ' tidak ada di ' + nama);
  return i + 1;
}
/** Ubah objek → array sesuai urutan header sheet */
function keBaris_(nama, o) {
  const waktu = KOLOM_WAKTU[nama] || [];
  return HEADERS[nama].map(function (h) {
    const v = o[h] === undefined || o[h] === null ? '' : o[h];
    return waktu.indexOf(h) > -1 && typeof v === 'number' && v > 0 ? new Date(v) : v;
  });
}
function tulisBaris_(nama, row, o) {
  const sh = sh_(nama);
  formatTeks_(sh, nama, row, 1);
  sh.getRange(row, 1, 1, HEADERS[nama].length).setValues([keBaris_(nama, o)]);
}
function tambahBaris_(nama, list) {
  if (!list.length) return;
  const sh = sh_(nama), start = sh.getLastRow() + 1;
  formatTeks_(sh, nama, start, list.length);
  sh.getRange(start, 1, list.length, HEADERS[nama].length)
    .setValues(list.map(function (o) { return keBaris_(nama, o); }));
}
function formatTeks_(sh, nama, row, n) {
  (KOLOM_TEKS[nama] || []).forEach(function (f) {
    sh.getRange(row, kolom_(nama, f), n, 1).setNumberFormat('@');
  });
}
function idBaru_(prefix, existing) {
  let id;
  do { id = prefix + '-' + acak_(6, HURUF_KODE); } while (existing && existing[id]);
  return id;
}
function petaId_(rows, field) { const m = {}; rows.forEach(function (r) { m[r[field]] = r; }); return m; }

// ============================================================================
// 6. RESPON, ERROR, LOG AKTIVITAS
// ============================================================================

function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function ok_(data, message) { return { success: true, data: data === undefined ? null : data, message: message || '' }; }
function fail_(message, code, data) { return { success: false, message: message, code: code || 'ERROR', data: data || null }; }
function pesanError_(e) {
  const m = String((e && e.message) || e || 'Terjadi kesalahan.');
  if (/Service invoked too many times|quota/i.test(m)) return 'Server sedang sibuk (kuota Google). Coba lagi sebentar.';
  if (/Lock|lock timeout/i.test(m)) return 'Server sedang memproses permintaan lain. Coba lagi.';
  return m;
}

const _LOGQ = [];
function log_(ctx, aksi, detail) {
  const siapa = ctx && ctx.session ? (ctx.session.nama || ctx.session.id) : (ctx && ctx.nama) || 'sistem';
  _LOGQ.push([new Date(), String(siapa).slice(0, 60), aksi, String(detail || '').slice(0, 300)]);
}
function flushLog_() {
  if (!_LOGQ.length) return;
  try {
    const sh = sh_(SH.LOG);
    _LOGQ.forEach(function (r) { sh.appendRow(r); });
    // simpan 20 aktivitas terakhir di cache untuk dasbor (tanpa membaca sheet)
    const c = CacheService.getScriptCache();
    let tail = [];
    try { tail = JSON.parse(c.get('logtail') || '[]'); } catch (e) { tail = []; }
    const baru = _LOGQ.map(function (r) { return { waktu: r[0].getTime(), pengguna: r[1], aksi: r[2], detail: r[3] }; }).reverse();
    tail = baru.concat(tail).slice(0, 20);
    c.put('logtail', JSON.stringify(tail), 21600);
  } catch (e) { console.error('Gagal menulis log: ' + e.message); }
  _LOGQ.length = 0;
}

function withLock_(fn, waitMs) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(waitMs || 15000)) throw new Error('Server sedang memproses permintaan lain (lock timeout). Coba lagi.');
  try { return fn(); } finally { lock.releaseLock(); }
}

// ============================================================================
// 7. PENGATURAN & STATUS PEMUNGUTAN
// ============================================================================

let _SET = null;
function settings_() {
  if (_SET) return _SET;
  const s = Object.assign({}, DEFAULT_SETTINGS);
  readTable_(SH.PENGATURAN).rows.forEach(function (r) { if (r.kunci) s[r.kunci] = String(r.nilai); });
  _SET = s;
  return s;
}
function saveSettings_(obj, oleh) {
  const sh = sh_(SH.PENGATURAN), t = readTable_(SH.PENGATURAN, true), idx = {};
  t.rows.forEach(function (r) { idx[r.kunci] = r._row; });
  const now = new Date(), tambah = [];
  Object.keys(obj).forEach(function (k) {
    const o = { kunci: k, nilai: String(obj[k]), diperbarui_pada: now, diperbarui_oleh: oleh || '' };
    if (idx[k]) tulisBaris_(SH.PENGATURAN, idx[k], o); else tambah.push(o);
  });
  tambahBaris_(SH.PENGATURAN, tambah);
  bumpTabel_(SH.PENGATURAN);
}

/** Status efektif = status manual + jadwal otomatis (tanpa trigger) */
function statusEfektif_(set) {
  set = set || settings_();
  let s = STATUS_PEMUNGUTAN.indexOf(set.status_pemungutan) > -1 ? set.status_pemungutan : 'Persiapan';
  const now = Date.now();
  const mulai = Number(set.jadwal_mulai) || 0, selesai = Number(set.jadwal_selesai) || 0;
  const manual = Number(set.status_diubah_pada) || 0;
  if (set.jadwal_otomatis === 'ya') {
    if (selesai && now >= selesai && s !== 'Ditutup' && manual < selesai) s = 'Ditutup';
    else if (mulai && now >= mulai && (!selesai || now < selesai) && s === 'Persiapan' && manual < mulai) s = 'Dibuka';
  }
  return {
    status: s,
    mulai: mulai || null,
    selesai: selesai || null,
    otomatis: set.jadwal_otomatis === 'ya',
    sisaMs: s === 'Dibuka' && selesai && now < selesai ? selesai - now : null,
    menujuBukaMs: s === 'Persiapan' && mulai && now < mulai ? mulai - now : null,
    simulasi: set.mode_simulasi === 'ya',
    serverNow: now
  };
}
/** Data calon dikunci bila pemungutan berjalan/selesai atau sudah ada suara asli */
function calonDikunciGlobal_() {
  const st = statusEfektif_().status;
  if (st !== 'Persiapan') return 'Data calon tidak bisa diubah saat pemungutan ' + st.toLowerCase() + '.';
  if (totalSuaraAsli_() > 0) return 'Sudah ada suara masuk. Reset suara dulu bila perlu mengubah data calon.';
  return '';
}
function totalSuaraAsli_() {
  let n = 0;
  readTable_(SH.REKAP).rows.forEach(function (r) { if (r.simulasi !== 'ya') n += Number(r.jumlah_suara) || 0; });
  return n;
}

// ============================================================================
// 8. GAMBAR (Drive → base64, di-cache) — foto calon & logo
// ============================================================================

function fotoData_(fileId) {
  if (!fileId) return '';
  const key = 'img_' + fileId, hit = CacheX.get(key);
  if (hit) return hit;
  try {
    const blob = DriveApp.getFileById(fileId).getBlob();
    const bytes = blob.getBytes();
    if (bytes.length > 700000) return '';
    const data = 'data:' + (blob.getContentType() || 'image/jpeg') + ';base64,' + Utilities.base64Encode(bytes);
    CacheX.put(key, data, 21600);
    return data;
  } catch (e) { return ''; }
}
function simpanGambar_(dataUrl, folderKey, namaFile, idLama) {
  const m = String(dataUrl || '').match(/^data:(image\/(png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!m) throw new Error('Format gambar tidak valid. Gunakan JPG, PNG, atau WEBP.');
  if (m[3].length > 950000) throw new Error('Ukuran gambar terlalu besar (maks ±700 KB setelah dikompres).');
  const folderId = prop_(folderKey);
  if (!folderId) throw new Error('Folder Drive belum tersedia. Jalankan setupAppEnvironment().');
  const ext = m[2] === 'jpeg' ? 'jpg' : m[2];
  const blob = Utilities.newBlob(Utilities.base64Decode(m[3]), m[1], namaFile + '.' + ext);
  const file = DriveApp.getFolderById(folderId).createFile(blob);
  if (idLama) {
    try { DriveApp.getFileById(idLama).setTrashed(true); } catch (e) { /* file lama sudah tidak ada */ }
    CacheX.del('img_' + idLama);
  }
  return file.getId();
}

// ============================================================================
// 9. ENTRY POINTS
// ============================================================================

function doGet(e) {
  const p = (e && e.parameter) || {};
  try {
    if (p.w) {
      const hasil = warmCaches_(p.w === 'admin' ? 'admin' : 'pub');
      return out_({ success: true, warm: hasil, v: APP_VERSION });
    }
    if (p.action === 'publicConfig') return out_(Object.assign(apiPublicConfig_(), { v: APP_VERSION }));
    return out_({ success: true, app: 'E-VOTE SMAPATISPA API', v: APP_VERSION, now: Date.now() });
  } catch (err) {
    return out_(fail_(pesanError_(err)));
  }
}

function doPost(e) {
  const t0 = Date.now();
  let res, action = '';
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    action = String(body.action || '');
    res = dispatch_(action, body.token, body.data || {});
  } catch (err) {
    res = fail_(pesanError_(err));
  }
  flushLog_();
  res.ms = Date.now() - t0;
  res.v = APP_VERSION;
  res.now = Date.now();
  if (res.ms > 6000) console.warn('Lambat: ' + action + ' ' + res.ms + ' ms');
  return out_(res);
}

const A = ['admin'];
const P = ['pencalon'];
const AKUN = ['admin', 'pencalon'];
const ROUTES = {
  // ---- publik
  'ping': { pub: true, fn: function () { return ok_({ pong: true }); } },
  'publicConfig': { pub: true, fn: function () { return apiPublicConfig_(); } },
  'login': { pub: true, fn: apiLogin_ },
  // ---- semua akun
  'me': { roles: AKUN, fn: apiMe_ },
  'changePassword': { roles: AKUN, fn: apiChangePassword_ },
  'logout': { roles: AKUN.concat(['bilik', 'monitor']), fn: function () { return ok_(null, 'Sampai jumpa!'); } },
  'batch': { roles: AKUN.concat(['bilik', 'monitor']), fn: apiBatch_ },
  // ---- admin
  'dashboard': { roles: A, fn: apiDashboard_, baca: true },
  'settings.get': { roles: A, fn: apiSettingsGet_, baca: true },
  'settings.save': { roles: A, fn: apiSettingsSave_ },
  'settings.logo': { roles: A, fn: apiSettingsLogo_ },
  'settings.pin': { roles: A, fn: apiSettingsPin_ },
  'election.get': { roles: A, fn: apiElectionGet_, baca: true },
  'election.savePemilihan': { roles: A, fn: apiElectionSavePemilihan_ },
  'election.schedule': { roles: A, fn: apiElectionSchedule_ },
  'election.status': { roles: A, fn: apiElectionStatus_ },
  'simulasi.toggle': { roles: A, fn: apiSimulasiToggle_ },
  'simulasi.buatKartu': { roles: A, fn: apiSimulasiBuatKartu_ },
  'simulasi.hapus': { roles: A, fn: apiSimulasiHapus_ },
  'votes.reset': { roles: A, fn: apiVotesReset_ },
  'calon.list': { roles: A, fn: apiCalonList_, baca: true },
  'calon.save': { roles: A, fn: apiCalonSave_ },
  'calon.verify': { roles: A, fn: apiCalonVerify_ },
  'calon.lock': { roles: A, fn: apiCalonLock_ },
  'calon.delete': { roles: A, fn: apiCalonDelete_ },
  'akun.list': { roles: A, fn: apiAkunList_, baca: true },
  'akun.create': { roles: A, fn: apiAkunCreate_ },
  'akun.reset': { roles: A, fn: apiAkunReset_ },
  'akun.toggle': { roles: A, fn: apiAkunToggle_ },
  'pemilih.list': { roles: A, fn: apiPemilihList_, baca: true },
  'pemilih.save': { roles: A, fn: apiPemilihSave_ },
  'pemilih.delete': { roles: A, fn: apiPemilihDelete_ },
  'pemilih.import': { roles: A, fn: apiPemilihImport_ },
  'pemilih.gantiKartu': { roles: A, fn: apiPemilihGantiKartu_ },
  'pemilih.tandaiCetak': { roles: A, fn: apiPemilihTandaiCetak_ },
  'migrasi.scan': { roles: A, fn: function (ctx, d) { return apiMigrasi_(ctx, d, true); }, baca: true },
  'migrasi.run': { roles: A, fn: function (ctx, d) { return apiMigrasi_(ctx, d, !!d.dryRun); } },
  'hasil.get': { roles: A, fn: apiHasilGet_, baca: true },
  'hasil.ekspor': { roles: A, fn: apiHasilEkspor_ },
  'log.list': { roles: A, fn: apiLogList_, baca: true },
  'device.start': { roles: A, fn: apiDeviceStart_ },
  // ---- pencalon
  'pencalon.get': { roles: P, fn: apiPencalonGet_, baca: true },
  'pencalon.save': { roles: P, fn: apiPencalonSave_ },
  // ---- perangkat
  'ballot': { roles: ['admin', 'bilik', 'monitor'], fn: apiBallot_, baca: true },
  'live': { roles: ['admin', 'monitor'], fn: apiLive_, baca: true },
  'bilik.validate': { roles: ['bilik'], fn: apiBilikValidate_ },
  'bilik.submit': { roles: ['bilik'], fn: apiBilikSubmit_ },
  'device.pin': { roles: ['bilik', 'monitor'], fn: apiDevicePin_ },
  'device.status': { roles: ['bilik', 'monitor'], fn: apiDeviceStatus_, baca: true }
};

function dispatch_(action, token, data) {
  const route = ROUTES[action];
  if (!route) return fail_('Aksi tidak dikenal: ' + action, 'NOT_FOUND');
  const ctx = { session: null, action: action };
  if (!route.pub) {
    const s = verifyToken_(token);
    if (!s) return fail_('Sesi Anda sudah berakhir. Silakan masuk kembali.', 'AUTH');
    if (route.roles.indexOf(s.peran) === -1) return fail_('Anda tidak punya akses untuk aksi ini.', 'FORBIDDEN');
    // pastikan akun penerbit masih aktif (cache berversi — murah)
    const u = petaId_(readTable_(SH.PENGGUNA).rows, 'id_pengguna')[s.id];
    if (!u || u.status_akun !== 'aktif') return fail_('Akun tidak aktif. Hubungi panitia.', 'AUTH');
    if ((s.peran === 'admin' || s.peran === 'pencalon') && u.peran !== s.peran) return fail_('Peran akun berubah. Silakan masuk kembali.', 'AUTH');
    if ((s.peran === 'bilik' || s.peran === 'monitor') && u.peran !== 'admin') return fail_('Perangkat tidak lagi diizinkan.', 'AUTH');
    ctx.session = s;
    ctx.user = u;
  }
  return route.fn(ctx, data || {});
}

function apiBatch_(ctx, d) {
  const calls = (d.calls || []).slice(0, 10), hasil = [];
  calls.forEach(function (c) {
    const route = ROUTES[c.action];
    if (!route || !route.baca) { hasil.push(fail_('Aksi batch tidak diizinkan: ' + c.action)); return; }
    if (route.roles.indexOf(ctx.session.peran) === -1) { hasil.push(fail_('Tidak punya akses.', 'FORBIDDEN')); return; }
    try { hasil.push(route.fn(ctx, c.data || {})); } catch (e) { hasil.push(fail_(pesanError_(e))); }
  });
  return ok_({ results: hasil });
}

// ============================================================================
// 10. PUBLIK & AUTENTIKASI
// ============================================================================

function apiPublicConfig_() {
  const hit = CacheX.get('pubcfg');
  if (hit) return ok_(hit);
  const s = settings_();
  const d = {
    nama_aplikasi: s.nama_aplikasi, nama_sekolah: s.nama_sekolah, judul_acara: s.judul_acara,
    warna_utama: s.warna_utama, warna_aksen: s.warna_aksen,
    logo: s.logo_file_id ? fotoData_(s.logo_file_id) : ''
  };
  CacheX.put('pubcfg', d, 21600);
  return ok_(d);
}

function profil_(u) {
  return {
    id: u.id_pengguna, username: u.username, nama: u.nama_lengkap, peran: u.peran,
    wajibGantiSandi: u.wajib_ganti_sandi === 'ya'
  };
}

function apiLogin_(ctx, d) {
  const username = String(d.username || '').trim().toLowerCase();
  const pass = String(d.password || '');
  if (!username || !pass) return fail_('Username dan kata sandi wajib diisi.');
  const u = readTable_(SH.PENGGUNA, true).rows.filter(function (r) { return String(r.username).toLowerCase() === username; })[0];
  if (u && Number(u.terkunci_sampai) > Date.now()) {
    const menit = Math.ceil((Number(u.terkunci_sampai) - Date.now()) / 60000);
    return fail_('Akun terkunci sementara karena terlalu banyak percobaan. Coba lagi dalam ' + menit + ' menit.', 'LOCKED');
  }
  const benar = !!u && cekSandi_(u.id_pengguna, pass);
  if (!benar) {
    Utilities.sleep(400);
    if (u) {
      const gagal = (Number(u.gagal_login) || 0) + 1;
      u.gagal_login = gagal >= 5 ? 0 : gagal;
      u.terkunci_sampai = gagal >= 5 ? Date.now() + 10 * 60000 : '';
      tulisBaris_(SH.PENGGUNA, u._row, u);
      bumpTabel_(SH.PENGGUNA);
      log_({ nama: username }, 'LOGIN_GAGAL', 'Percobaan ke-' + gagal);
      if (gagal >= 5) return fail_('Akun terkunci 10 menit karena 5 kali salah kata sandi.', 'LOCKED');
      return fail_('Username atau kata sandi salah (sisa ' + (5 - gagal) + ' percobaan).', 'LOGIN_SALAH');
    }
    return fail_('Username atau kata sandi salah.', 'LOGIN_SALAH');
  }
  if (u.status_akun !== 'aktif') return fail_('Akun Anda dinonaktifkan. Hubungi panitia.', 'NONAKTIF');
  u.gagal_login = 0;
  u.terkunci_sampai = '';
  u.login_terakhir = new Date();
  tulisBaris_(SH.PENGGUNA, u._row, u);
  bumpTabel_(SH.PENGGUNA);
  log_({ nama: u.nama_lengkap }, 'LOGIN', u.peran);
  return ok_({ token: buatSesi_(u), me: profil_(u) }, 'Selamat datang, ' + u.nama_lengkap + '!');
}

function apiMe_(ctx) { return ok_({ me: profil_(ctx.user), status: statusEfektif_() }); }

function apiChangePassword_(ctx, d) {
  const lama = String(d.lama || ''), baru = String(d.baru || '');
  if (!cekSandi_(ctx.user.id_pengguna, lama)) return fail_('Kata sandi lama salah.');
  if (baru.length < 8 || !/[A-Za-z]/.test(baru) || !/\d/.test(baru)) return fail_('Kata sandi baru minimal 8 karakter dan memuat huruf serta angka.');
  if (baru === lama) return fail_('Kata sandi baru harus berbeda dari kata sandi lama.');
  setSandi_(ctx.user.id_pengguna, baru);
  const u = readTable_(SH.PENGGUNA, true).rows.filter(function (r) { return r.id_pengguna === ctx.user.id_pengguna; })[0];
  u.wajib_ganti_sandi = 'tidak';
  tulisBaris_(SH.PENGGUNA, u._row, u);
  bumpTabel_(SH.PENGGUNA);
  revokeAll_(u.id_pengguna);       // keluarkan sesi lain
  Utilities.sleep(5);
  log_(ctx, 'GANTI_SANDI', '');
  return ok_({ token: buatSesi_(u), me: profil_(u) }, 'Kata sandi berhasil diganti.');
}

// ============================================================================
// 11. DASBOR ADMIN
// ============================================================================

function statistikPemilih_(rows) {
  const st = { total: 0, siswa: 0, guru: 0, sudah: 0, belumDicetak: 0, nonaktif: 0, uji: 0, ujiSudah: 0, perKelas: {} };
  rows.forEach(function (p) {
    if (p.simulasi === 'ya') { st.uji++; if (p.status_memilih === 'Sudah') st.ujiSudah++; return; }
    if (p.status_kartu !== 'Aktif') { st.nonaktif++; if (p.status_memilih !== 'Sudah') return; }
    st.total++;
    if (p.jenis === 'Guru') st.guru++; else st.siswa++;
    if (p.status_memilih === 'Sudah') st.sudah++;
    if (!p.dicetak_pada) st.belumDicetak++;
    const k = String(p.kelas || '-');
    if (!st.perKelas[k]) st.perKelas[k] = { kelas: k, total: 0, sudah: 0 };
    st.perKelas[k].total++;
    if (p.status_memilih === 'Sudah') st.perKelas[k].sudah++;
  });
  st.perKelas = Object.keys(st.perKelas).sort(urutKelas_).map(function (k) { return st.perKelas[k]; });
  return st;
}
function urutKelas_(a, b) {
  if (a === 'Guru') return 1;
  if (b === 'Guru') return -1;
  return String(a).localeCompare(String(b), 'id', { numeric: true });
}

function apiDashboard_(ctx) {
  const set = settings_(), st = statusEfektif_(set);
  const pemilih = statistikPemilih_(readTable_(SH.PEMILIH).rows);
  const calon = readTable_(SH.CALON).rows;
  const perStatus = {};
  calon.forEach(function (c) { perStatus[c.status_verifikasi] = (perStatus[c.status_verifikasi] || 0) + 1; });
  const live = liveGet_(false);
  const konsistensi = { sudah: pemilih.sudah, perPemilihan: live.pemilihan.map(function (p) { return { id: p.id, nama: p.nama, total: p.total }; }) };
  konsistensi.sesuai = konsistensi.perPemilihan.every(function (p) { return p.total === pemilih.sudah; });
  let aktivitas = [];
  try { aktivitas = JSON.parse(CacheService.getScriptCache().get('logtail') || 'null'); } catch (e) { aktivitas = null; }
  if (!aktivitas) aktivitas = bacaLogEkor_(8);
  return ok_({
    status: st, settings: { judul_acara: set.judul_acara, mode_simulasi: set.mode_simulasi },
    pemilih: pemilih, calon: { total: calon.length, perStatus: perStatus, disetujui: perStatus['Disetujui'] || 0 },
    live: live, liveSimulasi: set.mode_simulasi === 'ya' ? liveGet_(true) : null,
    konsistensi: konsistensi, aktivitas: aktivitas.slice(0, 8)
  });
}

// ============================================================================
// 12. PENGATURAN (admin)
// ============================================================================

function apiSettingsGet_() {
  const s = settings_();
  const out = {};
  Object.keys(DEFAULT_SETTINGS).forEach(function (k) { out[k] = s[k]; });
  return ok_({ settings: out, logo: s.logo_file_id ? fotoData_(s.logo_file_id) : '', pinAda: !!prop_('PIN_BILIK_HASH') });
}

function apiSettingsSave_(ctx, d) {
  const v = d.settings || {}, simpan = {};
  for (const k in v) {
    const aturan = SETTING_EDITABLE[k];
    if (!aturan) continue; // kunci di luar allowlist diabaikan
    let val = String(v[k] === null || v[k] === undefined ? '' : v[k]).trim();
    if (aturan.wajib && !val) return fail_('Isian "' + k.replace(/_/g, ' ') + '" wajib diisi.');
    if (aturan.maks && val.length > aturan.maks) return fail_('Isian "' + k.replace(/_/g, ' ') + '" maksimal ' + aturan.maks + ' karakter.');
    if (aturan.pola && !aturan.pola.test(val)) return fail_(aturan.pesan);
    if (aturan.pilihan && aturan.pilihan.indexOf(val) === -1) return fail_('Nilai "' + k.replace(/_/g, ' ') + '" tidak valid.');
    if (aturan.angka) {
      const n = Number(val);
      if (!(n >= aturan.angka[0] && n <= aturan.angka[1])) return fail_('Nilai "' + k.replace(/_/g, ' ') + '" harus ' + aturan.angka[0] + '–' + aturan.angka[1] + '.');
      val = String(Math.round(n));
    }
    if (aturan.pola && k.indexOf('warna') === 0) val = val.toUpperCase();
    simpan[k] = val;
  }
  if (!Object.keys(simpan).length) return fail_('Tidak ada perubahan yang disimpan.');
  saveSettings_(simpan, ctx.session.nama);
  clearLive_();
  if ('jeda_monitor_menit' in simpan || 'jeda_monitor_min_suara' in simpan) hapusTayang_();
  log_(ctx, 'UBAH_PENGATURAN', Object.keys(simpan).join(', '));
  return ok_(apiSettingsGet_().data, 'Pengaturan tersimpan.');
}

function apiSettingsLogo_(ctx, d) {
  const s = settings_();
  if (d.hapus) {
    if (s.logo_file_id) { try { DriveApp.getFileById(s.logo_file_id).setTrashed(true); } catch (e) { /* abaikan */ } }
    saveSettings_({ logo_file_id: '' }, ctx.session.nama);
    log_(ctx, 'HAPUS_LOGO', '');
    return ok_({ logo: '' }, 'Logo dihapus. Logo bawaan dipakai kembali.');
  }
  const id = simpanGambar_(d.gambar, 'FOLDER_IDENTITAS_ID', 'logo-' + Date.now(), s.logo_file_id);
  saveSettings_({ logo_file_id: id }, ctx.session.nama);
  log_(ctx, 'UBAH_LOGO', '');
  return ok_({ logo: fotoData_(id) }, 'Logo berhasil diperbarui.');
}

function apiSettingsPin_(ctx, d) {
  const pin = String(d.pin || '').trim();
  if (!/^\d{6}$/.test(pin)) return fail_('PIN petugas harus 6 digit angka.');
  setPin_(pin);
  log_(ctx, 'UBAH_PIN_PETUGAS', '');   // PIN tidak pernah dicatat
  return ok_({ pinAda: true }, 'PIN petugas diperbarui.');
}

// ============================================================================
// 13. PEMILIHAN, JADWAL, STATUS, SIMULASI, RESET
// ============================================================================

function pemilihanAktif_() {
  return readTable_(SH.PEMILIHAN).rows
    .filter(function (p) { return p.aktif === 'ya'; })
    .sort(function (a, b) { return (Number(a.urutan_tampil) || 0) - (Number(b.urutan_tampil) || 0); });
}

function apiElectionGet_() {
  const pem = readTable_(SH.PEMILIHAN).rows.slice().sort(function (a, b) { return (Number(a.urutan_tampil) || 0) - (Number(b.urutan_tampil) || 0); });
  const calon = readTable_(SH.CALON).rows;
  const set = settings_();
  const pemilih = readTable_(SH.PEMILIH).rows;
  return ok_({
    pemilihan: pem.map(function (p) {
      return {
        id: p.id_pemilihan, nama: p.nama_pemilihan, urutan: Number(p.urutan_tampil) || 0, aktif: p.aktif === 'ya',
        disetujui: calon.filter(function (c) { return c.id_pemilihan === p.id_pemilihan && c.status_verifikasi === 'Disetujui'; }).length
      };
    }),
    status: statusEfektif_(set),
    jadwal: { mulai: Number(set.jadwal_mulai) || null, selesai: Number(set.jadwal_selesai) || null, otomatis: set.jadwal_otomatis === 'ya' },
    simulasi: { aktif: set.mode_simulasi === 'ya', kartuUji: pemilih.filter(function (p) { return p.simulasi === 'ya'; }).length },
    pinAda: !!prop_('PIN_BILIK_HASH'),
    totalSuaraAsli: totalSuaraAsli_(),
    sudahMemilih: statistikPemilih_(pemilih).sudah
  });
}

function apiElectionSavePemilihan_(ctx, d) {
  const list = d.pemilihan || [];
  if (!list.length) return fail_('Data pemilihan kosong.');
  return withLock_(function () {
    const t = readTable_(SH.PEMILIHAN, true), peta = petaId_(t.rows, 'id_pemilihan'), ubah = [];
    list.forEach(function (x) {
      const p = peta[x.id];
      if (!p) return;
      const nama = String(x.nama || '').trim();
      if (!nama || nama.length > 40) throw new Error('Nama pemilihan wajib diisi (maks 40 karakter).');
      p.nama_pemilihan = nama;
      p.urutan_tampil = Number(x.urutan) || p.urutan_tampil;
      if (x.aktif !== undefined) p.aktif = x.aktif ? 'ya' : 'tidak';
      ubah.push(p);
    });
    if (!t.rows.some(function (p) { return p.aktif === 'ya'; })) throw new Error('Minimal satu pemilihan harus aktif.');
    if (calonDikunciGlobal_() && ubah.some(function (p) { return p.aktif !== 'ya'; })) throw new Error('Pemilihan tidak bisa dinonaktifkan saat pemungutan berjalan atau sudah ada suara.');
    ubah.forEach(function (p) { tulisBaris_(SH.PEMILIHAN, p._row, p); });
    bumpTabel_(SH.PEMILIHAN);
    clearLive_();
    log_(ctx, 'UBAH_PEMILIHAN', list.map(function (x) { return x.id; }).join(', '));
    return ok_(apiElectionGet_().data, 'Daftar pemilihan tersimpan.');
  });
}

function apiElectionSchedule_(ctx, d) {
  const mulai = Number(d.mulai) || 0, selesai = Number(d.selesai) || 0;
  if (mulai && selesai && selesai <= mulai) return fail_('Jam selesai harus setelah jam mulai.');
  if (d.otomatis && (!mulai || !selesai)) return fail_('Isi tanggal, jam mulai, dan jam selesai untuk mode otomatis.');
  saveSettings_({ jadwal_mulai: mulai ? String(mulai) : '', jadwal_selesai: selesai ? String(selesai) : '', jadwal_otomatis: d.otomatis ? 'ya' : 'tidak' }, ctx.session.nama);
  log_(ctx, 'UBAH_JADWAL', (d.otomatis ? 'otomatis' : 'manual'));
  return ok_(apiElectionGet_().data, 'Jadwal tersimpan.');
}

function apiElectionStatus_(ctx, d) {
  const target = String(d.status || '');
  if (STATUS_PEMUNGUTAN.indexOf(target) === -1) return fail_('Status tidak dikenal.');
  const set = settings_(), now = statusEfektif_(set).status;
  if (target === now) return fail_('Status pemungutan sudah ' + target + '.');
  if (target === 'Dibuka') {
    if (set.mode_simulasi === 'ya') return fail_('Matikan Mode Simulasi terlebih dahulu sebelum membuka pemungutan asli.');
    const pem = pemilihanAktif_(), calon = readTable_(SH.CALON).rows;
    const kurang = pem.filter(function (p) {
      return calon.filter(function (c) { return c.id_pemilihan === p.id_pemilihan && c.status_verifikasi === 'Disetujui'; }).length < 2;
    });
    if (!pem.length) return fail_('Tidak ada pemilihan aktif.');
    if (kurang.length) return fail_('Minimal 2 calon disetujui per pemilihan. Belum terpenuhi: ' + kurang.map(function (p) { return p.nama_pemilihan; }).join(', ') + '.');
    if (now === 'Ditutup' && d.konfirmasi !== 'BUKA ULANG') return fail_('Pemungutan sudah ditutup. Ketik BUKA ULANG untuk membukanya kembali.', 'PERLU_KONFIRMASI');
  }
  if (target === 'Persiapan' && totalSuaraAsli_() > 0) return fail_('Sudah ada suara masuk. Status tidak bisa kembali ke Persiapan tanpa reset suara.');
  saveSettings_({ status_pemungutan: target, status_diubah_pada: String(Date.now()) }, ctx.session.nama);
  clearLive_();
  log_(ctx, target === 'Dibuka' ? 'BUKA_PEMUNGUTAN' : target === 'Dijeda' ? 'JEDA_PEMUNGUTAN' : target === 'Ditutup' ? 'TUTUP_PEMUNGUTAN' : 'STATUS_PERSIAPAN', now + ' → ' + target);
  return ok_(apiElectionGet_().data, 'Status pemungutan: ' + target + '.');
}

function apiSimulasiToggle_(ctx, d) {
  const aktif = !!d.aktif;
  if (aktif && statusEfektif_().status === 'Dibuka') return fail_('Mode simulasi tidak bisa dinyalakan saat pemungutan asli dibuka.');
  saveSettings_({ mode_simulasi: aktif ? 'ya' : 'tidak' }, ctx.session.nama);
  clearLive_();
  log_(ctx, aktif ? 'SIMULASI_AKTIF' : 'SIMULASI_NONAKTIF', '');
  return ok_(apiElectionGet_().data, aktif ? 'Mode simulasi aktif. Monitor menampilkan watermark SIMULASI.' : 'Mode simulasi dimatikan.');
}

function apiSimulasiBuatKartu_(ctx, d) {
  const n = Math.min(20, Math.max(1, Number(d.jumlah) || 10));
  return withLock_(function () {
    const t = readTable_(SH.PEMILIH, true), kode = {}, ids = {};
    t.rows.forEach(function (p) { kode[p.kode_kartu] = 1; ids[p.id_pemilih] = 1; });
    const sudahAda = t.rows.filter(function (p) { return p.simulasi === 'ya'; }).length;
    const baru = [];
    for (let i = 1; i <= n; i++) {
      const k = kodeUnik_(kode), id = idBaru_('UJI', ids);
      ids[id] = 1;
      baru.push({ id_pemilih: id, nomor_induk: '', nama: 'Pemilih Uji ' + (sudahAda + i), kelas: 'UJI', jenis: 'Siswa', kode_kartu: k,
        status_kartu: 'Aktif', status_memilih: 'Belum', waktu_memilih: '', dicetak_pada: '', simulasi: 'ya' });
    }
    tambahBaris_(SH.PEMILIH, baru);
    bumpTabel_(SH.PEMILIH); bump_('kartu'); clearLive_();
    log_(ctx, 'BUAT_KARTU_UJI', n + ' kartu');
    return ok_({ dibuat: n }, n + ' kartu uji dibuat. Cetak dari menu Cetak Kartu (filter: Kartu Uji).');
  });
}

function apiSimulasiHapus_(ctx) {
  return withLock_(function () {
    const sh = sh_(SH.PEMILIH), v = sh.getDataRange().getValues(), si = HEADERS.Pemilih.indexOf('simulasi');
    const sisa = [v[0]].concat(v.slice(1).filter(function (r) { return r[si] !== 'ya' && r.join('') !== ''; }));
    const dihapus = v.length - sisa.length;
    sh.getRange(1, 1, v.length, v[0].length).clearContent();
    formatTeks_(sh, SH.PEMILIH, 2, Math.max(1, sisa.length - 1));
    sh.getRange(1, 1, sisa.length, v[0].length).setValues(sisa);
    // nolkan rekap simulasi
    const rs = sh_(SH.REKAP), rv = rs.getDataRange().getValues();
    for (let r = 1; r < rv.length; r++) if (rv[r][3] === 'ya') rv[r][2] = 0;
    if (rv.length > 1) rs.getRange(1, 1, rv.length, rv[0].length).setValues(rv);
    bumpTabel_(SH.PEMILIH); bumpTabel_(SH.REKAP); bump_('kartu'); clearLive_();
    log_(ctx, 'HAPUS_SIMULASI', dihapus + ' kartu uji dihapus');
    return ok_({ dihapus: dihapus }, 'Data simulasi dihapus (' + dihapus + ' kartu uji, suara simulasi dinolkan).');
  });
}

function apiVotesReset_(ctx, d) {
  if (String(d.konfirmasi || '') !== 'RESET') return fail_('Ketik RESET untuk konfirmasi.');
  if (!cekSandi_(ctx.user.id_pengguna, String(d.password || ''))) return fail_('Kata sandi admin salah.');
  if (statusEfektif_().status !== 'Persiapan' && statusEfektif_().status !== 'Ditutup') return fail_('Reset hanya bisa dilakukan saat status Persiapan atau Ditutup.');
  return withLock_(function () {
    const rs = sh_(SH.REKAP), rv = rs.getDataRange().getValues();
    for (let r = 1; r < rv.length; r++) if (rv[r][3] !== 'ya') rv[r][2] = 0;
    if (rv.length > 1) rs.getRange(1, 1, rv.length, rv[0].length).setValues(rv);
    const sh = sh_(SH.PEMILIH), v = sh.getDataRange().getValues();
    const iS = HEADERS.Pemilih.indexOf('status_memilih'), iW = HEADERS.Pemilih.indexOf('waktu_memilih'), iSim = HEADERS.Pemilih.indexOf('simulasi');
    let n = 0;
    for (let r = 1; r < v.length; r++) {
      if (v[r][iSim] === 'ya') continue;
      if (v[r][iS] === 'Sudah') n++;
      v[r][iS] = v[r][iS] ? 'Belum' : v[r][iS];
      v[r][iW] = '';
    }
    if (v.length > 1) {
      formatTeks_(sh, SH.PEMILIH, 2, v.length - 1);
      sh.getRange(1, 1, v.length, v[0].length).setValues(v);
    }
    saveSettings_({ status_pemungutan: 'Persiapan', status_diubah_pada: String(Date.now()) }, ctx.session.nama);
    bumpTabel_(SH.PEMILIH); bumpTabel_(SH.REKAP); bump_('kartu'); clearLive_();
    log_(ctx, 'RESET_SUARA', n + ' status pemilih dikembalikan ke Belum');
    return ok_(apiElectionGet_().data, 'Semua suara asli direset. Status kembali ke Persiapan.');
  });
}

// ============================================================================
// 14. CALON
// ============================================================================

function calonKeJson_(c, foto) {
  return {
    id: c.id_calon, idPengguna: c.id_pengguna, idPemilihan: c.id_pemilihan, nomor: Number(c.nomor_urut) || null,
    nama: c.nama_calon, kelas: c.kelas, visi: c.visi, misi: c.misi, fotoId: c.foto_file_id,
    foto: foto ? fotoData_(c.foto_file_id) : '', status: c.status_verifikasi, catatan: c.catatan_admin,
    terkunci: c.terkunci === 'ya', diajukan: Number(c.diajukan_pada) || null, diperbarui: Number(c.diperbarui_pada) || null
  };
}

function apiCalonList_() {
  const pengguna = petaId_(readTable_(SH.PENGGUNA).rows, 'id_pengguna');
  const pem = readTable_(SH.PEMILIHAN).rows;
  const list = readTable_(SH.CALON).rows.map(function (c) {
    const j = calonKeJson_(c, true);
    j.akun = pengguna[c.id_pengguna] ? pengguna[c.id_pengguna].username : '';
    return j;
  });
  return ok_({
    calon: list,
    pemilihan: pem.map(function (p) { return { id: p.id_pemilihan, nama: p.nama_pemilihan, aktif: p.aktif === 'ya', urutan: Number(p.urutan_tampil) || 0 }; }),
    dikunci: calonDikunciGlobal_()
  });
}

function validasiCalon_(d) {
  const o = {
    id_pemilihan: String(d.idPemilihan || '').trim(),
    nama_calon: String(d.nama || '').trim().replace(/\s+/g, ' '),
    kelas: String(d.kelas || '').trim(),
    visi: String(d.visi || '').trim(),
    misi: String(d.misi || '').trim()
  };
  if (!petaId_(readTable_(SH.PEMILIHAN).rows, 'id_pemilihan')[o.id_pemilihan]) throw new Error('Pilih jenis pemilihan.');
  if (!o.nama_calon || o.nama_calon.length > 60) throw new Error('Nama calon wajib diisi (maks 60 karakter).');
  if (!o.kelas || o.kelas.length > 20) throw new Error('Kelas wajib diisi (maks 20 karakter).');
  if (!o.visi || o.visi.length > 300) throw new Error('Visi wajib diisi (maks 300 karakter).');
  if (!o.misi || o.misi.length > 1000) throw new Error('Misi wajib diisi (maks 1.000 karakter).');
  return o;
}

function pastikanRekap_(idPemilihan, idCalon) {
  const t = readTable_(SH.REKAP, true), ada = {};
  t.rows.forEach(function (r) { ada[r.id_calon + '|' + r.simulasi] = 1; });
  const baru = [];
  ['tidak', 'ya'].forEach(function (sim) {
    if (!ada[idCalon + '|' + sim]) baru.push({ id_pemilihan: idPemilihan, id_calon: idCalon, jumlah_suara: 0, simulasi: sim });
  });
  if (baru.length) { tambahBaris_(SH.REKAP, baru); bumpTabel_(SH.REKAP); }
}

function apiCalonSave_(ctx, d) {
  const kunci = calonDikunciGlobal_();
  if (kunci) return fail_(kunci);
  return withLock_(function () {
    const o = validasiCalon_(d);
    const t = readTable_(SH.CALON, true), peta = petaId_(t.rows, 'id_calon');
    let c = d.id ? peta[d.id] : null;
    if (d.id && !c) return fail_('Data calon tidak ditemukan.');
    const baru = !c;
    if (baru) c = { id_calon: idBaru_('CLN', peta), id_pengguna: '', status_verifikasi: 'Menunggu Verifikasi', catatan_admin: '', terkunci: 'tidak', diajukan_pada: Date.now() };
    if (c.id_pemilihan && c.id_pemilihan !== o.id_pemilihan && c.status_verifikasi === 'Disetujui') {
      c.status_verifikasi = 'Menunggu Verifikasi'; c.nomor_urut = ''; c.terkunci = 'tidak';
    }
    Object.assign(c, o);
    if (d.foto) c.foto_file_id = simpanGambar_(d.foto, 'FOLDER_FOTO_ID', 'calon-' + c.id_calon + '-' + Date.now(), c.foto_file_id);
    if (d.setujui) {
      const nomor = Number(d.nomor);
      const err = cekNomorUrut_(t.rows, c, nomor);
      if (err) return fail_(err);
      c.nomor_urut = String(nomor); c.status_verifikasi = 'Disetujui'; c.terkunci = 'ya'; c.catatan_admin = '';
    }
    if (c.status_verifikasi === 'Disetujui' && !c.foto_file_id) return fail_('Calon yang disetujui wajib memiliki foto.');
    c.diperbarui_pada = Date.now();
    if (baru) tambahBaris_(SH.CALON, [c]); else tulisBaris_(SH.CALON, c._row, c);
    bumpTabel_(SH.CALON);
    if (c.status_verifikasi === 'Disetujui') pastikanRekap_(c.id_pemilihan, c.id_calon);
    clearLive_();
    log_(ctx, baru ? 'TAMBAH_CALON' : 'UBAH_CALON', c.nama_calon + ' (' + c.id_pemilihan + ')');
    return ok_({ calon: calonKeJson_(c, true) }, baru ? 'Calon ditambahkan.' : 'Data calon diperbarui.');
  });
}

function cekNomorUrut_(rows, c, nomor) {
  if (!(nomor >= 1 && nomor <= 20)) return 'Nomor urut harus 1–20.';
  const bentrok = rows.filter(function (x) {
    return x.id_calon !== c.id_calon && x.id_pemilihan === c.id_pemilihan && x.status_verifikasi === 'Disetujui' && Number(x.nomor_urut) === nomor;
  })[0];
  return bentrok ? 'Nomor urut ' + nomor + ' sudah dipakai oleh ' + bentrok.nama_calon + '.' : '';
}

function apiCalonVerify_(ctx, d) {
  const kunci = calonDikunciGlobal_();
  if (kunci) return fail_(kunci);
  const aksi = String(d.aksi || '');
  if (['setujui', 'perbaikan', 'tolak'].indexOf(aksi) === -1) return fail_('Aksi verifikasi tidak dikenal.');
  return withLock_(function () {
    const t = readTable_(SH.CALON, true), c = petaId_(t.rows, 'id_calon')[d.id];
    if (!c) return fail_('Data calon tidak ditemukan.');
    if (aksi === 'setujui') {
      const nomor = Number(d.nomor), err = cekNomorUrut_(t.rows, c, nomor);
      if (err) return fail_(err);
      if (!c.foto_file_id) return fail_('Calon belum mengunggah foto. Minta perbaikan terlebih dahulu.');
      c.nomor_urut = String(nomor); c.status_verifikasi = 'Disetujui'; c.terkunci = 'ya'; c.catatan_admin = '';
    } else {
      const catatan = String(d.catatan || '').trim();
      if (!catatan) return fail_(aksi === 'tolak' ? 'Alasan penolakan wajib diisi.' : 'Catatan perbaikan wajib diisi.');
      c.status_verifikasi = aksi === 'tolak' ? 'Ditolak' : 'Perlu Perbaikan';
      c.catatan_admin = catatan.slice(0, 300); c.terkunci = 'tidak'; c.nomor_urut = '';
    }
    c.diperbarui_pada = Date.now();
    tulisBaris_(SH.CALON, c._row, c);
    bumpTabel_(SH.CALON);
    if (aksi === 'setujui') pastikanRekap_(c.id_pemilihan, c.id_calon);
    clearLive_();
    log_(ctx, 'VERIFIKASI_CALON', c.nama_calon + ': ' + c.status_verifikasi);
    return ok_({ calon: calonKeJson_(c, true) }, 'Status ' + c.nama_calon + ': ' + c.status_verifikasi + '.');
  });
}

function apiCalonLock_(ctx, d) {
  return withLock_(function () {
    const t = readTable_(SH.CALON, true), c = petaId_(t.rows, 'id_calon')[d.id];
    if (!c) return fail_('Data calon tidak ditemukan.');
    c.terkunci = d.terkunci ? 'ya' : 'tidak';
    tulisBaris_(SH.CALON, c._row, c);
    bumpTabel_(SH.CALON);
    log_(ctx, d.terkunci ? 'KUNCI_CALON' : 'BUKA_KUNCI_CALON', c.nama_calon);
    return ok_({ calon: calonKeJson_(c, true) }, d.terkunci ? 'Data calon dikunci.' : 'Kunci data calon dibuka.');
  });
}

function apiCalonDelete_(ctx, d) {
  const kunci = calonDikunciGlobal_();
  if (kunci) return fail_(kunci);
  return withLock_(function () {
    const t = readTable_(SH.CALON, true), c = petaId_(t.rows, 'id_calon')[d.id];
    if (!c) return fail_('Data calon tidak ditemukan.');
    sh_(SH.CALON).deleteRow(c._row);
    const rs = sh_(SH.REKAP), rv = rs.getDataRange().getValues();
    for (let r = rv.length - 1; r >= 1; r--) if (rv[r][1] === c.id_calon && !(Number(rv[r][2]) > 0)) rs.deleteRow(r + 1);
    bumpTabel_(SH.CALON); bumpTabel_(SH.REKAP); clearLive_();
    log_(ctx, 'HAPUS_CALON', c.nama_calon);
    return ok_(null, 'Data calon ' + c.nama_calon + ' dihapus.');
  });
}

// ============================================================================
// 15. AKUN
// ============================================================================

function apiAkunList_() {
  const calon = readTable_(SH.CALON).rows, perAkun = {};
  calon.forEach(function (c) { if (c.id_pengguna) perAkun[c.id_pengguna] = c; });
  return ok_({
    akun: readTable_(SH.PENGGUNA).rows.map(function (u) {
      const c = perAkun[u.id_pengguna];
      return {
        id: u.id_pengguna, username: u.username, nama: u.nama_lengkap, peran: u.peran, status: u.status_akun,
        wajibGantiSandi: u.wajib_ganti_sandi === 'ya', loginTerakhir: Number(u.login_terakhir) || null,
        terkunci: Number(u.terkunci_sampai) > Date.now(),
        pencalonan: c ? { status: c.status_verifikasi, pemilihan: c.id_pemilihan } : null
      };
    })
  });
}

function apiAkunCreate_(ctx, d) {
  const nama = String(d.nama || '').trim().replace(/\s+/g, ' ');
  const username = String(d.username || '').trim().toLowerCase();
  const peran = d.peran === 'admin' ? 'admin' : 'pencalon';
  if (!nama || nama.length > 60) return fail_('Nama lengkap wajib diisi (maks 60 karakter).');
  if (!/^[a-z0-9._-]{3,30}$/.test(username)) return fail_('Username 3–30 karakter: huruf kecil, angka, titik, garis bawah, atau strip.');
  let sandi = String(d.sandi || '').trim();
  if (sandi && (sandi.length < 8 || !/[A-Za-z]/.test(sandi) || !/\d/.test(sandi))) return fail_('Sandi awal minimal 8 karakter dan memuat huruf serta angka.');
  if (!sandi) sandi = sandiAcak_(10);
  return withLock_(function () {
    const t = readTable_(SH.PENGGUNA, true);
    if (t.rows.some(function (u) { return String(u.username).toLowerCase() === username; })) return fail_('Username "' + username + '" sudah dipakai.');
    const u = { id_pengguna: idBaru_('USR', petaId_(t.rows, 'id_pengguna')), username: username, nama_lengkap: nama, peran: peran,
      wajib_ganti_sandi: 'ya', status_akun: 'aktif', gagal_login: 0, terkunci_sampai: '', login_terakhir: '', dibuat_pada: new Date() };
    setSandi_(u.id_pengguna, sandi);
    tambahBaris_(SH.PENGGUNA, [u]);
    bumpTabel_(SH.PENGGUNA);
    log_(ctx, 'BUAT_AKUN', username + ' (' + peran + ')');
    return ok_({ akun: { id: u.id_pengguna, username: username, nama: nama, peran: peran }, sandiAwal: sandi }, 'Akun dibuat. Berikan slip akun kepada pemiliknya.');
  });
}

function apiAkunReset_(ctx, d) {
  const t = readTable_(SH.PENGGUNA, true), u = petaId_(t.rows, 'id_pengguna')[d.id];
  if (!u) return fail_('Akun tidak ditemukan.');
  const sandi = sandiAcak_(10);
  setSandi_(u.id_pengguna, sandi);
  u.wajib_ganti_sandi = 'ya'; u.gagal_login = 0; u.terkunci_sampai = '';
  tulisBaris_(SH.PENGGUNA, u._row, u);
  bumpTabel_(SH.PENGGUNA);
  revokeAll_(u.id_pengguna);
  log_(ctx, 'RESET_SANDI', u.username);
  return ok_({ akun: { id: u.id_pengguna, username: u.username, nama: u.nama_lengkap, peran: u.peran }, sandiAwal: sandi }, 'Sandi direset. Berikan slip akun baru kepada pemiliknya.');
}

function apiAkunToggle_(ctx, d) {
  const t = readTable_(SH.PENGGUNA, true), u = petaId_(t.rows, 'id_pengguna')[d.id];
  if (!u) return fail_('Akun tidak ditemukan.');
  const aktif = !!d.aktif;
  if (!aktif && u.id_pengguna === ctx.user.id_pengguna) return fail_('Anda tidak bisa menonaktifkan akun sendiri.');
  if (!aktif && u.peran === 'admin' && t.rows.filter(function (x) { return x.peran === 'admin' && x.status_akun === 'aktif'; }).length <= 1) {
    return fail_('Minimal harus ada satu admin aktif.');
  }
  u.status_akun = aktif ? 'aktif' : 'nonaktif';
  tulisBaris_(SH.PENGGUNA, u._row, u);
  bumpTabel_(SH.PENGGUNA);
  if (!aktif) revokeAll_(u.id_pengguna);
  log_(ctx, aktif ? 'AKTIFKAN_AKUN' : 'NONAKTIFKAN_AKUN', u.username);
  return ok_(null, 'Akun ' + u.username + (aktif ? ' diaktifkan.' : ' dinonaktifkan.'));
}

// ============================================================================
// 16. PEMILIH & KARTU SUARA
// ============================================================================

function kodeUnik_(ada) {
  let k;
  do { k = acak_(8, HURUF_KODE); } while (ada[k]);
  ada[k] = 1;
  return k;
}
function normKode_(v) { return String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
function normJenis_(jenis, kelas) {
  return /guru|pendidik|staf|tendik/i.test(String(jenis || '')) || /^guru$/i.test(String(kelas || '').trim()) ? 'Guru' : 'Siswa';
}
function pemilihKeJson_(p) {
  return {
    id: p.id_pemilih, nomorInduk: String(p.nomor_induk || ''), nama: p.nama, kelas: String(p.kelas || ''), jenis: p.jenis,
    kode: p.kode_kartu, statusKartu: p.status_kartu, statusMemilih: p.status_memilih,
    waktuMemilih: Number(p.waktu_memilih) || null, dicetak: Number(p.dicetak_pada) || null, simulasi: p.simulasi === 'ya'
  };
}

function apiPemilihList_() {
  const rows = readTable_(SH.PEMILIH).rows;
  return ok_({ pemilih: rows.map(pemilihKeJson_), statistik: statistikPemilih_(rows) });
}

function apiPemilihSave_(ctx, d) {
  const nama = String(d.nama || '').trim().replace(/\s+/g, ' ');
  const jenis = normJenis_(d.jenis, d.kelas);
  let kelas = String(d.kelas || '').trim();
  if (jenis === 'Guru' && !kelas) kelas = 'Guru';
  const ni = String(d.nomorInduk || '').trim();
  if (!nama || nama.length > 80) return fail_('Nama wajib diisi (maks 80 karakter).');
  if (!kelas || kelas.length > 20) return fail_('Kelas wajib diisi (maks 20 karakter).');
  return withLock_(function () {
    const t = readTable_(SH.PEMILIH, true), peta = petaId_(t.rows, 'id_pemilih');
    if (ni && t.rows.some(function (p) { return String(p.nomor_induk) === ni && p.id_pemilih !== d.id; })) return fail_('Nomor induk ' + ni + ' sudah terdaftar.');
    let p;
    if (d.id) {
      p = peta[d.id];
      if (!p) return fail_('Data pemilih tidak ditemukan.');
      Object.assign(p, { nama: nama, kelas: kelas, jenis: jenis, nomor_induk: ni });
      if (d.statusKartu === 'Aktif' || d.statusKartu === 'Nonaktif') {
        if (p.status_memilih === 'Sudah' && d.statusKartu === 'Nonaktif') return fail_('Pemilih sudah memberikan suara; status kartu tidak perlu diubah.');
        p.status_kartu = d.statusKartu;
      }
      tulisBaris_(SH.PEMILIH, p._row, p);
    } else {
      const kode = {};
      t.rows.forEach(function (x) { kode[x.kode_kartu] = 1; });
      p = { id_pemilih: idBaru_('PML', peta), nomor_induk: ni, nama: nama, kelas: kelas, jenis: jenis, kode_kartu: kodeUnik_(kode),
        status_kartu: 'Aktif', status_memilih: 'Belum', waktu_memilih: '', dicetak_pada: '', simulasi: 'tidak' };
      tambahBaris_(SH.PEMILIH, [p]);
      bump_('kartu');
    }
    bumpTabel_(SH.PEMILIH); clearLive_();
    log_(ctx, d.id ? 'UBAH_PEMILIH' : 'TAMBAH_PEMILIH', nama + ' (' + kelas + ')');
    return ok_({ pemilih: pemilihKeJson_(p) }, d.id ? 'Data pemilih diperbarui.' : 'Pemilih ditambahkan beserta kode kartunya.');
  });
}

function apiPemilihDelete_(ctx, d) {
  const ids = [].concat(d.ids || d.id || []);
  if (!ids.length) return fail_('Pilih data pemilih yang akan dihapus.');
  return withLock_(function () {
    const t = readTable_(SH.PEMILIH, true), set = {};
    ids.forEach(function (id) { set[id] = 1; });
    const target = t.rows.filter(function (p) { return set[p.id_pemilih]; });
    const sudah = target.filter(function (p) { return p.status_memilih === 'Sudah'; });
    if (sudah.length) return fail_(sudah.length + ' pemilih sudah memberikan suara sehingga tidak bisa dihapus.');
    const sh = sh_(SH.PEMILIH);
    target.sort(function (a, b) { return b._row - a._row; }).forEach(function (p) { sh.deleteRow(p._row); });
    bumpTabel_(SH.PEMILIH); bump_('kartu'); clearLive_();
    log_(ctx, 'HAPUS_PEMILIH', target.length + ' data');
    return ok_({ dihapus: target.length }, target.length + ' data pemilih dihapus.');
  });
}

function apiPemilihGantiKartu_(ctx, d) {
  return withLock_(function () {
    const t = readTable_(SH.PEMILIH, true), p = petaId_(t.rows, 'id_pemilih')[d.id];
    if (!p) return fail_('Data pemilih tidak ditemukan.');
    if (p.status_memilih === 'Sudah') return fail_('Pemilih ini sudah memberikan suara. Kartu tidak perlu diganti.');
    const kode = {};
    t.rows.forEach(function (x) { kode[x.kode_kartu] = 1; });
    const lama = p.kode_kartu;
    p.kode_kartu = kodeUnik_(kode);
    p.status_kartu = 'Aktif';
    p.dicetak_pada = '';
    tulisBaris_(SH.PEMILIH, p._row, p);
    bumpTabel_(SH.PEMILIH); bump_('kartu');
    log_(ctx, 'GANTI_KARTU', p.nama + ' (kode lama ' + String(lama).slice(0, 4) + '••••)');
    return ok_({ pemilih: pemilihKeJson_(p) }, 'Kartu lama tidak berlaku lagi. Kode baru siap dicetak.');
  });
}

function apiPemilihTandaiCetak_(ctx, d) {
  const ids = d.ids || [];
  if (!ids.length) return fail_('Tidak ada kartu yang ditandai.');
  return withLock_(function () {
    const sh = sh_(SH.PEMILIH), v = sh.getDataRange().getValues(), set = {};
    ids.forEach(function (id) { set[id] = 1; });
    const iId = HEADERS.Pemilih.indexOf('id_pemilih'), iC = HEADERS.Pemilih.indexOf('dicetak_pada');
    const now = new Date();
    let n = 0, min = Infinity, max = 0;
    for (let r = 1; r < v.length; r++) if (set[v[r][iId]]) { v[r][iC] = now; n++; min = Math.min(min, r); max = Math.max(max, r); }
    if (n) sh.getRange(min + 1, iC + 1, max - min + 1, 1).setValues(v.slice(min, max + 1).map(function (r) { return [r[iC]]; }));
    bumpTabel_(SH.PEMILIH);
    log_(ctx, 'CETAK_KARTU', n + ' kartu');
    return ok_({ ditandai: n }, n + ' kartu ditandai sudah dicetak.');
  });
}

/**
 * Upsert pemilih berdasarkan kunci alami (nomor induk, atau nama+kelas).
 * Dipakai oleh impor file/tempel dan migrasi spreadsheet lama. Idempoten.
 */
function upsertPemilih_(sumber, opsi) {
  const sh = sh_(SH.PEMILIH), values = sh.getDataRange().getValues(), h = values[0].map(String);
  const iNi = h.indexOf('nomor_induk'), iNama = h.indexOf('nama'), iKelas = h.indexOf('kelas'), iJenis = h.indexOf('jenis');
  const iKode = h.indexOf('kode_kartu'), iStat = h.indexOf('status_memilih'), iSim = h.indexOf('simulasi'), iId = h.indexOf('id_pemilih');
  const kunciDari = function (ni, nama, kelas) {
    ni = String(ni || '').trim();
    return ni ? 'ni:' + ni.toLowerCase() : 'nk:' + String(nama).toLowerCase().replace(/\s+/g, ' ').trim() + '|' + String(kelas).toLowerCase().trim();
  };
  const index = {}, kode = {}, ids = {};
  for (let r = 1; r < values.length; r++) {
    if (values[r].join('') === '' || values[r][iSim] === 'ya') continue;
    index[kunciDari(values[r][iNi], values[r][iNama], values[r][iKelas])] = r;
    if (!String(values[r][iNi] || '').trim()) index[kunciDari('', values[r][iNama], values[r][iKelas])] = r;
    kode[values[r][iKode]] = 1; ids[values[r][iId]] = 1;
  }
  const res = { sumber: sumber.length, ditambah: 0, diperbarui: 0, dilewati: 0, bermasalah: [] };
  const baru = [], dilihat = {};
  let berubah = false;
  sumber.forEach(function (s, i) {
    const nama = String(s.nama || '').trim().replace(/\s+/g, ' ');
    const jenis = normJenis_(s.jenis, s.kelas);
    let kelas = String(s.kelas || '').trim();
    if (jenis === 'Guru' && !kelas) kelas = 'Guru';
    const ni = String(s.nomor_induk || '').trim();
    const baris = s._baris || (i + 2);
    if (!nama) { res.bermasalah.push({ baris: baris, alasan: 'Nama kosong' }); return; }
    if (!kelas) { res.bermasalah.push({ baris: baris, alasan: 'Kelas kosong', nama: nama }); return; }
    if (nama.length > 80 || kelas.length > 20) { res.bermasalah.push({ baris: baris, alasan: 'Nama/kelas terlalu panjang', nama: nama }); return; }
    const k = kunciDari(ni, nama, kelas);
    if (dilihat[k]) { res.bermasalah.push({ baris: baris, alasan: ni ? 'Nomor induk ganda di sumber' : 'Data ganda di sumber', nama: nama }); return; }
    dilihat[k] = 1;
    const ada = index[k] !== undefined ? index[k] : (ni ? index[kunciDari('', nama, kelas)] : undefined);
    if (ada !== undefined) {
      const row = values[ada];
      if (opsi.timpa && row[iStat] !== 'Sudah') {
        let ubah = false;
        [[iNama, nama], [iKelas, kelas], [iJenis, jenis], [iNi, ni || row[iNi]]].forEach(function (x) {
          if (String(row[x[0]]) !== String(x[1])) { row[x[0]] = x[1]; ubah = true; }
        });
        if (ubah) { res.diperbarui++; berubah = true; } else res.dilewati++;
      } else res.dilewati++;
      return;
    }
    let kk = normKode_(s.kode_kartu);
    if (!(opsi.pakaiKode && /^[A-Z0-9]{8}$/.test(kk) && !kode[kk])) kk = kodeUnik_(kode); else kode[kk] = 1;
    const id = idBaru_('PML', ids);
    ids[id] = 1;
    baru.push(keBaris_(SH.PEMILIH, {
      id_pemilih: id, nomor_induk: ni, nama: nama, kelas: kelas, jenis: jenis, kode_kartu: kk,
      status_kartu: 'Aktif', status_memilih: 'Belum', waktu_memilih: '', dicetak_pada: '', simulasi: 'tidak'
    }));
    res.ditambah++;
  });
  if (!opsi.dryRun && (berubah || baru.length)) {
    const all = values.concat(baru);
    formatTeks_(sh, SH.PEMILIH, 2, all.length - 1);
    sh.getRange(1, 1, all.length, h.length).setValues(all);   // tulis 1×
    bumpTabel_(SH.PEMILIH); bump_('kartu'); clearLive_();
  }
  return res;
}

function apiPemilihImport_(ctx, d) {
  const rows = (d.rows || []).slice(0, 3000);
  if (!rows.length) return fail_('Tidak ada data untuk diimpor.');
  const jalan = function () { return upsertPemilih_(rows, { dryRun: !!d.dryRun, timpa: !!d.timpa, pakaiKode: false }); };
  const res = d.dryRun ? jalan() : withLock_(jalan, 25000);
  if (!d.dryRun) log_(ctx, 'IMPOR_PEMILIH', '+' + res.ditambah + ' / ~' + res.diperbarui + ' / =' + res.dilewati);
  return ok_(res, d.dryRun ? 'Pratinjau selesai. Belum ada data yang disimpan.' : res.ditambah + ' pemilih ditambahkan, ' + res.diperbarui + ' diperbarui.');
}

// ============================================================================
// 17. MIGRASI DARI SPREADSHEET LAIN (gas-migrasi-database) — sumber hanya DIBACA
// ============================================================================

const SINONIM = {
  nama: ['nama', 'nama siswa', 'nama_siswa', 'nama lengkap', 'nama_lengkap', 'name', 'nama pemilih', 'nama guru'],
  kelas: ['kelas', 'rombel', 'kelas/rombel', 'class', 'rombongan belajar'],
  nomor_induk: ['nomor_induk', 'nomor induk', 'nis', 'nisn', 'nip', 'no induk', 'no. induk', 'nuptk'],
  jenis: ['jenis', 'jenis pemilih', 'status', 'peran', 'kategori'],
  kode_kartu: ['kode_kartu', 'kode kartu', 'kode']
};
function openSource_(idOrUrl) {
  const m = String(idOrUrl || '').match(/\/d\/([A-Za-z0-9_-]{20,})/);
  const id = m ? m[1] : String(idOrUrl || '').trim();
  if (!id) throw new Error('Tempel URL atau ID spreadsheet sumber.');
  if (id === prop_('SPREADSHEET_ID')) throw new Error('Itu adalah database aplikasi ini. Tempel spreadsheet SUMBER (data lama).');
  try { return SpreadsheetApp.openById(id); }
  catch (e) { throw new Error('Spreadsheet tidak bisa dibuka. Pastikan ID benar dan bisa diakses oleh akun Google pemilik aplikasi.'); }
}
function bacaSumber_(sheet) {
  const v = sheet.getDataRange().getValues();
  if (v.length < 2) return { header: v[0] || [], rows: [] };
  const header = v[0].map(function (x) { return String(x).trim(); });
  const rows = [];
  for (let r = 1; r < v.length; r++) {
    if (v[r].join('') === '') continue;
    const o = { _baris: r + 1 };
    header.forEach(function (h, i) { if (h) o[h] = v[r][i] instanceof Date ? v[r][i].getTime() : v[r][i]; });
    rows.push(o);
  }
  return { header: header, rows: rows };
}
function petaKolom_(header) {
  const peta = {}, lower = header.map(function (h) { return h.toLowerCase(); });
  Object.keys(SINONIM).forEach(function (f) {
    const i = lower.findIndex(function (h) { return SINONIM[f].indexOf(h) > -1; });
    if (i > -1) peta[f] = header[i];
  });
  return peta;
}

function apiMigrasi_(ctx, d, dryRun) {
  const src = openSource_(d.source);
  const daftar = src.getSheets().map(function (s) { return { nama: s.getName(), baris: Math.max(0, s.getLastRow() - 1) }; });
  const pilih = d.sheets || ['Pemilih'];
  const report = {}, warnings = [];
  const jalan = function () {
    // --- Pemilih / data siswa
    if (pilih.indexOf('Pemilih') > -1) {
      const nama = d.sheetPemilih || ['Pemilih', 'Data Siswa', 'Siswa', 'DataSiswa', 'Data Pemilih'].filter(function (n) { return src.getSheetByName(n); })[0];
      const sheet = nama ? src.getSheetByName(nama) : null;
      if (!sheet) warnings.push('Sheet data pemilih tidak ditemukan. Pilih nama sheet di kolom "Sheet data pemilih".');
      else {
        const b = bacaSumber_(sheet), peta = petaKolom_(b.header);
        if (!peta.nama) warnings.push('Kolom nama tidak ditemukan di sheet "' + nama + '" (cari: Nama / Nama Siswa).');
        else {
          if (!peta.kelas) warnings.push('Kolom kelas tidak ditemukan — baris tanpa kelas akan dilewati kecuali guru.');
          const rows = b.rows.map(function (r) {
            return { _baris: r._baris, nama: r[peta.nama], kelas: peta.kelas ? r[peta.kelas] : '', nomor_induk: peta.nomor_induk ? r[peta.nomor_induk] : '',
              jenis: peta.jenis ? r[peta.jenis] : '', kode_kartu: peta.kode_kartu ? r[peta.kode_kartu] : '' };
          });
          report.Pemilih = upsertPemilih_(rows, { dryRun: dryRun, timpa: !!d.timpa, pakaiKode: !!d.pakaiKodeLama });
          report.Pemilih.sheet = nama;
          report.Pemilih.kolom = peta;
          if (report.Pemilih.bermasalah.length) warnings.push(report.Pemilih.bermasalah.length + ' baris pemilih bermasalah dilewati (lihat rincian).');
        }
      }
    }
    // --- Calon (dari database E-VOTE lama, akun Google yang sama → ID foto tetap valid)
    if (pilih.indexOf('Calon') > -1) {
      const sheet = src.getSheetByName('Calon');
      if (!sheet) warnings.push('Sheet "Calon" tidak ada di sumber.');
      else {
        const b = bacaSumber_(sheet), t = readTable_(SH.CALON, true), pem = petaId_(readTable_(SH.PEMILIHAN).rows, 'id_pemilihan');
        const ada = {}, ids = petaId_(t.rows, 'id_calon');
        t.rows.forEach(function (c) { ada[c.id_pemilihan + '|' + String(c.nama_calon).toLowerCase()] = c; });
        const res = { sumber: b.rows.length, ditambah: 0, diperbarui: 0, dilewati: 0, bermasalah: [] }, baru = [];
        b.rows.forEach(function (r) {
          const idp = String(r.id_pemilihan || '').trim(), nm = String(r.nama_calon || '').trim();
          if (!pem[idp] || !nm) { res.bermasalah.push({ baris: r._baris, alasan: !nm ? 'Nama calon kosong' : 'Pemilihan "' + idp + '" tidak dikenal', nama: nm }); return; }
          const k = idp + '|' + nm.toLowerCase();
          if (ada[k]) { res.dilewati++; return; }
          ada[k] = 1;
          const id = idBaru_('CLN', ids);
          ids[id] = 1;
          baru.push({ id_calon: id, id_pengguna: '', id_pemilihan: idp, nomor_urut: '', nama_calon: nm.slice(0, 60), kelas: String(r.kelas || '').slice(0, 20),
            visi: String(r.visi || '').slice(0, 300), misi: String(r.misi || '').slice(0, 1000), foto_file_id: String(r.foto_file_id || ''),
            status_verifikasi: 'Menunggu Verifikasi', catatan_admin: 'Diimpor dari data lama', terkunci: 'tidak', diajukan_pada: Date.now(), diperbarui_pada: Date.now() });
          res.ditambah++;
        });
        if (!dryRun && baru.length) { tambahBaris_(SH.CALON, baru); bumpTabel_(SH.CALON); clearLive_(); }
        report.Calon = res;
        if (res.ditambah) warnings.push('Calon hasil impor berstatus "Menunggu Verifikasi" dan tanpa akun. Verifikasi & tetapkan nomor urut di menu Calon.');
      }
    }
    // --- Pengaturan identitas (hanya bila target masih bawaan, kecuali opsi timpa)
    if (pilih.indexOf('Pengaturan') > -1) {
      const sheet = src.getSheetByName('Pengaturan');
      if (!sheet) warnings.push('Sheet "Pengaturan" tidak ada di sumber.');
      else {
        const b = bacaSumber_(sheet), s = settings_(), salin = {};
        const kunci = ['nama_aplikasi', 'nama_sekolah', 'judul_acara', 'warna_utama', 'warna_aksen', 'logo_file_id', 'teks_berjalan_monitor', 'tema_monitor', 'tata_letak_monitor'];
        b.rows.forEach(function (r) {
          const k = String(r.kunci || ''), v = String(r.nilai === undefined ? '' : r.nilai);
          if (kunci.indexOf(k) === -1 || !v) return;
          if (!d.timpa && String(s[k]) !== String(DEFAULT_SETTINGS[k])) return;
          if (SETTING_EDITABLE[k] && SETTING_EDITABLE[k].pola && !SETTING_EDITABLE[k].pola.test(v)) return;
          salin[k] = v;
        });
        report.Pengaturan = { sumber: b.rows.length, ditambah: 0, diperbarui: Object.keys(salin).length, dilewati: b.rows.length - Object.keys(salin).length, bermasalah: [] };
        if (!dryRun && Object.keys(salin).length) saveSettings_(salin, ctx.session.nama);
        if (Object.keys(salin).length) warnings.push('Pengaturan yang ikut disalin: ' + Object.keys(salin).join(', ') + '.');
      }
    }
  };
  if (dryRun) jalan(); else withLock_(jalan, 25000);
  if (!dryRun) log_(ctx, 'IMPORT_RUN', src.getName() + ' → ' + Object.keys(report).join(', '));
  return ok_({ source: { nama: src.getName(), id: src.getId(), sheets: daftar }, dryRun: dryRun, report: report, warnings: warnings },
    dryRun ? 'Pemindaian selesai. Belum ada data yang ditulis.' : 'Impor selesai.');
}

// ============================================================================
// 18. HASIL, LOG, EKSPOR
// ============================================================================

function apiHasilGet_() {
  const live = liveGet_(false), st = statusEfektif_();
  const pemilih = statistikPemilih_(readTable_(SH.PEMILIH).rows);
  return ok_({ hasil: live, status: st, partisipasi: { total: pemilih.total, sudah: pemilih.sudah, persen: pemilih.total ? bulat1_(pemilih.sudah / pemilih.total * 100) : 0 } });
}

function apiHasilEkspor_(ctx) {
  const folderId = prop_('FOLDER_EKSPOR_ID');
  const set = settings_(), live = liveGet_(false), pemilih = statistikPemilih_(readTable_(SH.PEMILIH).rows);
  const nama = 'Rekap Hasil — ' + set.judul_acara + ' — ' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH.mm');
  const ss = SpreadsheetApp.create(nama);
  if (folderId) { try { DriveApp.getFileById(ss.getId()).moveTo(DriveApp.getFolderById(folderId)); } catch (e) { /* biarkan di root */ } }
  const ring = ss.getActiveSheet().setName('Ringkasan');
  ring.getRange(1, 1, 6, 2).setValues([
    ['Acara', set.judul_acara], ['Sekolah', set.nama_sekolah], ['Status', statusEfektif_().status],
    ['Pemilih terdaftar', pemilih.total], ['Sudah memilih', pemilih.sudah],
    ['Partisipasi (%)', pemilih.total ? bulat1_(pemilih.sudah / pemilih.total * 100) : 0]
  ]);
  live.pemilihan.forEach(function (p) {
    const s = ss.insertSheet(p.nama.slice(0, 90));
    const urut = p.calon.slice().sort(function (a, b) { return b.suara - a.suara; });
    s.getRange(1, 1, 1, 6).setValues([['Peringkat', 'Nomor Urut', 'Nama', 'Kelas', 'Suara', 'Persentase (%)']]).setFontWeight('bold');
    if (urut.length) s.getRange(2, 1, urut.length, 6).setValues(urut.map(function (c, i) { return [i + 1, c.nomor, c.nama, c.kelas, c.suara, c.persen]; }));
  });
  log_(ctx, 'EKSPOR_HASIL', nama);
  return ok_({ url: ss.getUrl(), nama: nama }, 'Rekap diekspor ke Google Sheets.');
}

function bacaLogEkor_(n) {
  const sh = sh_(SH.LOG), last = sh.getLastRow();
  if (last < 2) return [];
  const start = Math.max(2, last - n + 1);
  return sh.getRange(start, 1, last - start + 1, 4).getValues().reverse().map(function (r) {
    return { waktu: r[0] instanceof Date ? r[0].getTime() : Number(r[0]) || null, pengguna: String(r[1]), aksi: String(r[2]), detail: String(r[3]) };
  });
}

function apiLogList_(ctx, d) {
  const semua = bacaLogEkor_(3000);
  let list = semua;
  const dari = Number(d.dari) || 0, sampai = Number(d.sampai) || 0, q = String(d.q || '').toLowerCase();
  list = list.filter(function (l) {
    if (dari && l.waktu < dari) return false;
    if (sampai && l.waktu > sampai) return false;
    if (d.pengguna && l.pengguna !== d.pengguna) return false;
    if (d.aksi && l.aksi !== d.aksi) return false;
    if (q && (l.pengguna + ' ' + l.aksi + ' ' + l.detail).toLowerCase().indexOf(q) === -1) return false;
    return true;
  });
  const hal = Math.max(1, Number(d.halaman) || 1), per = 50;
  const pengguna = {}, aksi = {};
  semua.forEach(function (l) { pengguna[l.pengguna] = 1; aksi[l.aksi] = 1; });
  return ok_({ log: list.slice((hal - 1) * per, hal * per), total: list.length, halaman: hal, perHalaman: per,
    opsi: { pengguna: Object.keys(pengguna).sort(), aksi: Object.keys(aksi).sort() } });
}

// ============================================================================
// 19. PORTAL PENCALON
// ============================================================================

function apiPencalonGet_(ctx) {
  const c = readTable_(SH.CALON).rows.filter(function (x) { return x.id_pengguna === ctx.user.id_pengguna; })[0];
  const st = statusEfektif_();
  const pem = readTable_(SH.PEMILIHAN).rows.filter(function (p) { return p.aktif === 'ya'; })
    .map(function (p) { return { id: p.id_pemilihan, nama: p.nama_pemilihan }; });
  const out = { calon: c ? calonKeJson_(c, true) : null, pemilihan: pem, status: st, dikunci: calonDikunciGlobal_() };
  if (st.status === 'Ditutup' && settings_().mode_simulasi !== 'ya') out.hasil = liveGet_(false);
  return ok_(out);
}

function apiPencalonSave_(ctx, d) {
  const kunci = calonDikunciGlobal_();
  if (kunci) return fail_(kunci);
  return withLock_(function () {
    const o = validasiCalon_(d);
    const t = readTable_(SH.CALON, true), ids = petaId_(t.rows, 'id_calon');
    let c = t.rows.filter(function (x) { return x.id_pengguna === ctx.user.id_pengguna; })[0];
    if (c && (c.terkunci === 'ya' || c.status_verifikasi === 'Disetujui')) return fail_('Data sudah disetujui dan dikunci. Hubungi panitia untuk perubahan.');
    if (c && c.status_verifikasi === 'Ditolak') return fail_('Pencalonan Anda ditolak. Hubungi panitia untuk informasi lebih lanjut.');
    const baru = !c;
    if (baru) c = { id_calon: idBaru_('CLN', ids), id_pengguna: ctx.user.id_pengguna, nomor_urut: '', status_verifikasi: 'Draf', catatan_admin: '', terkunci: 'tidak', diajukan_pada: '' };
    Object.assign(c, o);
    if (d.foto) c.foto_file_id = simpanGambar_(d.foto, 'FOLDER_FOTO_ID', 'calon-' + c.id_calon + '-' + Date.now(), c.foto_file_id);
    if (d.ajukan) {
      if (!c.foto_file_id) return fail_('Unggah foto terlebih dahulu sebelum mengajukan.');
      c.status_verifikasi = 'Menunggu Verifikasi';
      c.diajukan_pada = Date.now();
    }
    c.diperbarui_pada = Date.now();
    if (baru) tambahBaris_(SH.CALON, [c]); else tulisBaris_(SH.CALON, c._row, c);
    bumpTabel_(SH.CALON);
    log_(ctx, d.ajukan ? 'AJUKAN_PENCALONAN' : 'SIMPAN_DRAF_PENCALONAN', c.nama_calon + ' (' + c.id_pemilihan + ')');
    return ok_({ calon: calonKeJson_(c, true) }, d.ajukan ? 'Data pencalonan diajukan. Tunggu verifikasi panitia.' : 'Draf tersimpan.');
  });
}

// ============================================================================
// 20. MODE PERANGKAT: BILIK SUARA & MONITOR
// ============================================================================

function apiDeviceStart_(ctx, d) {
  const mode = d.mode === 'monitor' ? 'monitor' : 'bilik';
  const nama = String(d.nama || (mode === 'bilik' ? 'Bilik 1' : 'Monitor')).trim().slice(0, 30) || 'Bilik 1';
  if (mode === 'bilik' && !prop_('PIN_BILIK_HASH')) return fail_('Atur PIN petugas terlebih dahulu di menu Pengaturan.');
  log_(ctx, mode === 'bilik' ? 'MULAI_MODE_BILIK' : 'MULAI_MODE_MONITOR', nama);
  return ok_({ token: buatSesi_(ctx.user, mode, nama), mode: mode, nama: nama, ballot: ballot_(true), live: mode === 'monitor' ? liveRespon_({ session: { peran: 'monitor' } }, {}).data : null },
    mode === 'bilik' ? 'Mode bilik suara aktif.' : 'Mode monitor aktif.');
}

function apiDevicePin_(ctx, d) {
  const c = CacheService.getScriptCache(), kunciKey = 'pinlock_' + ctx.session.nama + ctx.session.terbit;
  if (c.get(kunciKey)) return fail_('Terlalu banyak percobaan PIN. Tunggu 5 menit.', 'LOCKED');
  if (!cekPin_(d.pin)) {
    const n = Number(c.get('pinfail_' + kunciKey) || 0) + 1;
    c.put('pinfail_' + kunciKey, String(n), 600);
    if (n >= 5) { c.put(kunciKey, '1', 300); c.remove('pinfail_' + kunciKey); }
    Utilities.sleep(400);
    log_(ctx, 'PIN_SALAH', ctx.session.nama);
    return fail_('PIN salah.' + (n >= 3 && n < 5 ? ' Sisa ' + (5 - n) + ' percobaan.' : ''), 'PIN_SALAH');
  }
  c.remove('pinfail_' + kunciKey);
  if (d.tujuan !== 'keluar') return ok_({ ok: true });
  // Keluar mode perangkat. Bila diatur 'dasbor', terbitkan sesi admin BARU untuk admin yang mengaktifkan
  // perangkat ini (id ada di token perangkat yang ditandatangani HMAC — tidak bisa dipalsukan).
  // Sesi admin tidak pernah disimpan di perangkat selama mode bilik/monitor berjalan.
  const keDasbor = settings_().keluar_perangkat !== 'login' && ctx.user && ctx.user.peran === 'admin' && ctx.user.status_akun === 'aktif';
  log_(ctx, ctx.session.peran === 'bilik' ? 'KELUAR_MODE_BILIK' : 'KELUAR_MODE_MONITOR', ctx.session.nama + (keDasbor ? ' → dasbor ' + ctx.user.nama_lengkap : ''));
  if (!keDasbor) return ok_({ ok: true, admin: null });
  return ok_({ ok: true, admin: { token: buatSesi_(ctx.user), me: profil_(ctx.user) } });
}

function apiDeviceStatus_(ctx) {
  const set = settings_();
  return ok_({ status: statusEfektif_(set), bip: set.bunyi_bip_bilik === 'ya', idle: Number(set.batas_idle_bilik_detik) || 60,
    ballotVer: ver_('t_' + SH.CALON) + ver_('t_' + SH.PEMILIHAN) });
}

/** Daftar calon disetujui per pemilihan aktif (+ foto), di-cache berversi */
function ballot_(withFoto) {
  const key = 'ballot_' + ver_('t_' + SH.CALON) + '_' + ver_('t_' + SH.PEMILIHAN) + (withFoto ? '_f' : '');
  const hit = CacheX.get(key);
  if (hit) return hit;
  const calon = readTable_(SH.CALON).rows.filter(function (c) { return c.status_verifikasi === 'Disetujui'; });
  const data = {
    versi: ver_('t_' + SH.CALON) + ver_('t_' + SH.PEMILIHAN),
    pemilihan: pemilihanAktif_().map(function (p) {
      return {
        id: p.id_pemilihan, nama: p.nama_pemilihan,
        calon: calon.filter(function (c) { return c.id_pemilihan === p.id_pemilihan; })
          .sort(function (a, b) { return (Number(a.nomor_urut) || 0) - (Number(b.nomor_urut) || 0); })
          .map(function (c) {
            return { id: c.id_calon, nomor: Number(c.nomor_urut) || 0, nama: c.nama_calon, kelas: c.kelas, visi: c.visi, misi: c.misi,
              foto: withFoto ? fotoData_(c.foto_file_id) : '' };
          })
      };
    })
  };
  CacheX.put(key, data, 21600);
  return data;
}

function apiBallot_(ctx) {
  const set = settings_();
  return ok_({ ballot: ballot_(true), status: statusEfektif_(set), bip: set.bunyi_bip_bilik === 'ya', idle: Number(set.batas_idle_bilik_detik) || 60 });
}

/** Cari kartu → {row, p}. Peta kode→baris di-cache (versi 'kartu'), lalu baris dibaca langsung dari sheet. */
function cariKartu_(kode, ulang) {
  const key = 'kartu_' + ver_('kartu');
  let peta = ulang ? null : CacheX.get(key);
  const sh = sh_(SH.PEMILIH);
  if (!peta) {
    peta = {};
    const last = sh.getLastRow();
    if (last >= 2) {
      const col = kolom_(SH.PEMILIH, 'kode_kartu');
      sh.getRange(2, col, last - 1, 1).getValues().forEach(function (r, i) { if (r[0]) peta[String(r[0])] = i + 2; });
    }
    CacheX.put(key, peta, 21600);
  }
  const row = peta[kode];
  if (!row) return null;
  const v = sh.getRange(row, 1, 1, HEADERS.Pemilih.length).getValues()[0];
  const p = {};
  HEADERS.Pemilih.forEach(function (h, i) { p[h] = normCell_(v[i]); });
  if (String(p.kode_kartu) !== kode) {
    if (ulang) return null;
    bump_('kartu');
    return cariKartu_(kode, true);
  }
  return { row: row, p: p };
}

function apiBilikValidate_(ctx, d) {
  const c = CacheService.getScriptCache(), badKey = 'bad_' + ctx.session.nama + ctx.session.terbit;
  const bad = Number(c.get(badKey) || 0);
  if (bad >= 10) return fail_('Terlalu banyak kartu tidak dikenal. Bilik dijeda 1 menit — hubungi petugas.', 'BILIK_DIJEDA');
  const kode = normKode_(d.kode);
  const tolak = function () { c.put(badKey, String(bad + 1), 60); return fail_('Kartu tidak dikenal.', 'KARTU_TIDAK_DIKENAL'); };
  if (!/^[A-Z0-9]{8}$/.test(kode)) return tolak();
  const set = settings_(), st = statusEfektif_(set);
  const ref = cariKartu_(kode);
  if (!ref) return tolak();
  const p = ref.p;
  if (p.simulasi === 'ya') {
    if (set.mode_simulasi !== 'ya') return fail_('Kartu uji hanya berlaku saat Mode Simulasi aktif.', 'KARTU_TIDAK_AKTIF');
  } else {
    if (set.mode_simulasi === 'ya') return fail_('Mode Simulasi sedang aktif. Gunakan kartu uji.', 'PEMUNGUTAN_BELUM_DIBUKA');
    if (st.status === 'Persiapan') return fail_('Pemungutan suara belum dibuka.', 'PEMUNGUTAN_BELUM_DIBUKA');
    if (st.status === 'Dijeda') return fail_('Pemungutan suara sedang dijeda.', 'PEMUNGUTAN_DIJEDA');
    if (st.status === 'Ditutup') return fail_('Pemungutan suara sudah ditutup.', 'PEMUNGUTAN_DITUTUP');
  }
  if (p.status_kartu !== 'Aktif') return fail_('Kartu ini sudah tidak aktif.', 'KARTU_TIDAK_AKTIF');
  if (p.status_memilih === 'Sudah') return fail_('Kartu ini sudah digunakan untuk memilih.', 'KARTU_SUDAH_DIGUNAKAN');
  const sesi = Utilities.getUuid();
  c.put('ss_' + sesi, JSON.stringify({ id: p.id_pemilih, kode: kode, sim: p.simulasi === 'ya', b: ctx.session.nama }), SESI_SUARA_DETIK);
  return ok_({ sesi: sesi, nama: p.nama, kelas: p.kelas, simulasi: p.simulasi === 'ya' });
}

/**
 * KIRIM SUARA — inti sistem.
 * Kerahasiaan: sheet Pemilih hanya mencatat status "Sudah" + waktu. Pilihan hanya menambah
 * penghitung di Rekap_Suara. Tidak ada baris yang menghubungkan pemilih dengan calon.
 */
function apiBilikSubmit_(ctx, d) {
  const c = CacheService.getScriptCache();
  const idem = String(d.idem || '').replace(/[^A-Za-z0-9-]/g, '').slice(0, 64);
  if (idem) { const prev = c.get('idem_' + idem); if (prev) return JSON.parse(prev); }
  const raw = c.get('ss_' + String(d.sesi || ''));
  if (!raw) return fail_('Sesi memilih berakhir. Silakan pindai ulang kartu Anda.', 'SESI_BERAKHIR');
  const s = JSON.parse(raw);
  const ballot = ballot_(false), pilihan = d.pilihan || {};
  if (!ballot.pemilihan.length) return fail_('Tidak ada pemilihan aktif.');
  const dipilih = [];
  for (let i = 0; i < ballot.pemilihan.length; i++) {
    const p = ballot.pemilihan[i], idc = String(pilihan[p.id] || '');
    if (!p.calon.some(function (x) { return x.id === idc; })) return fail_('Pilihan untuk ' + p.nama + ' belum valid. Silakan pilih ulang.', 'PILIHAN_TIDAK_VALID');
    dipilih.push({ idPemilihan: p.id, idCalon: idc });
  }
  const res = withLock_(function () {
    if (idem) { const prev = c.get('idem_' + idem); if (prev) return JSON.parse(prev); }
    if (!c.get('ss_' + d.sesi)) return fail_('Sesi memilih berakhir. Silakan pindai ulang kartu Anda.', 'SESI_BERAKHIR');
    _SET = null;
    const set = settings_(), st = statusEfektif_(set);
    if (!s.sim && st.status !== 'Dibuka') return fail_('Pemungutan suara sedang ' + st.status.toLowerCase() + '. Suara belum terkirim.', 'PEMUNGUTAN_' + st.status.toUpperCase());
    if (s.sim && set.mode_simulasi !== 'ya') return fail_('Mode Simulasi sudah dimatikan.', 'KARTU_TIDAK_AKTIF');
    const ref = cariKartu_(s.kode);
    if (!ref || ref.p.id_pemilih !== s.id) return fail_('Kartu tidak ditemukan.', 'KARTU_TIDAK_DIKENAL');
    if (ref.p.status_kartu !== 'Aktif') return fail_('Kartu ini sudah tidak aktif.', 'KARTU_TIDAK_AKTIF');
    if (ref.p.status_memilih === 'Sudah') return fail_('Kartu ini sudah digunakan untuk memilih.', 'KARTU_SUDAH_DIGUNAKAN');

    // 1) tandai pemilih (hanya status & waktu — tanpa pilihan)
    sh_(SH.PEMILIH).getRange(ref.row, kolom_(SH.PEMILIH, 'status_memilih'), 1, 2).setValues([['Sudah', new Date()]]);
    // 2) tambah penghitung rekap
    const rs = sh_(SH.REKAP), rv = rs.getDataRange().getValues(), sim = s.sim ? 'ya' : 'tidak', tambah = [];
    dipilih.forEach(function (x) {
      let found = false;
      for (let r = 1; r < rv.length; r++) {
        if (rv[r][1] === x.idCalon && rv[r][3] === sim) { rv[r][2] = (Number(rv[r][2]) || 0) + 1; found = true; break; }
      }
      if (!found) tambah.push([x.idPemilihan, x.idCalon, 1, sim]);
    });
    if (rv.length > 1) rs.getRange(2, 3, rv.length - 1, 1).setValues(rv.slice(1).map(function (r) { return [r[2]]; }));
    if (tambah.length) rs.getRange(rs.getLastRow() + 1, 1, tambah.length, 4).setValues(tambah);
    SpreadsheetApp.flush();
    // 3) perbarui hasil live di cache
    liveSetelahSuara_(s.sim, dipilih);
    c.remove('ss_' + d.sesi);
    bumpTabel_(SH.PEMILIH); bumpTabel_(SH.REKAP);
    return ok_({ tercatat: true }, 'Suara tercatat.');
  }, 20000);
  if (res.success) {
    if (idem) c.put('idem_' + idem, JSON.stringify(res), 600);
    log_(ctx, s.sim ? 'SUARA_UJI_MASUK' : 'SUARA_MASUK', 'Suara tercatat');
  }
  return res;
}

// ---------------------------------------------------------------- hasil live
function bulat1_(n) { return Math.round(n * 10) / 10; }

function liveBuild_(sim) {
  const calon = readTable_(SH.CALON).rows.filter(function (c) { return c.status_verifikasi === 'Disetujui'; });
  const rekap = {};
  readTable_(SH.REKAP, true).rows.forEach(function (r) { if ((r.simulasi === 'ya') === sim) rekap[r.id_calon] = Number(r.jumlah_suara) || 0; });
  const pemilih = statistikPemilih_(readTable_(SH.PEMILIH).rows);
  const live = {
    versi: String(Date.now()), simulasi: sim, totalPemilih: sim ? pemilih.uji : pemilih.total,
    pemilihan: pemilihanAktif_().map(function (p) {
      return {
        id: p.id_pemilihan, nama: p.nama_pemilihan,
        calon: calon.filter(function (c) { return c.id_pemilihan === p.id_pemilihan; })
          .sort(function (a, b) { return (Number(a.nomor_urut) || 0) - (Number(b.nomor_urut) || 0); })
          .map(function (c) { return { id: c.id_calon, nomor: Number(c.nomor_urut) || 0, nama: c.nama_calon, kelas: c.kelas, suara: rekap[c.id_calon] || 0 }; })
      };
    })
  };
  hitungLive_(live);
  CacheX.put('live_' + (sim ? 1 : 0), live, 21600);
  return live;
}
function hitungLive_(live) {
  let masuk = 0;
  live.pemilihan.forEach(function (p) {
    p.total = p.calon.reduce(function (a, c) { return a + c.suara; }, 0);
    masuk = Math.max(masuk, p.total);
    let maks = 0, jml = 0;
    p.calon.forEach(function (c) {
      c.persen = p.total ? bulat1_(c.suara / p.total * 100) : 0;
      if (c.suara > maks) { maks = c.suara; jml = 1; } else if (c.suara === maks && maks > 0) jml++;
    });
    p.unggul = maks > 0 && jml === 1 ? p.calon.filter(function (c) { return c.suara === maks; })[0].id : null;
    p.seri = maks > 0 && jml > 1;
  });
  live.suaraMasuk = masuk;
  live.partisipasi = live.totalPemilih ? bulat1_(masuk / live.totalPemilih * 100) : 0;
  return live;
}
function liveGet_(sim) { return CacheX.get('live_' + (sim ? 1 : 0)) || liveBuild_(sim); }
function liveSetelahSuara_(sim, dipilih) {
  const live = CacheX.get('live_' + (sim ? 1 : 0));
  if (!live) { liveBuild_(sim); return; }
  let cocok = true;
  dipilih.forEach(function (x) {
    const p = live.pemilihan.filter(function (q) { return q.id === x.idPemilihan; })[0];
    const cal = p && p.calon.filter(function (q) { return q.id === x.idCalon; })[0];
    if (cal) cal.suara++; else cocok = false;
  });
  if (!cocok) { liveBuild_(sim); return; }
  live.versi = String(Date.now());
  hitungLive_(live);
  CacheX.put('live_' + (sim ? 1 : 0), live, 21600);
}

// ---------------------------------------------------------------- jeda tayang monitor (kerahasiaan)
// Selama pemungutan, layar monitor TIDAK menampilkan angka terkini. Monitor memakai "potret" hasil yang
// baru diganti bila jeda (menit) sudah lewat DAN sudah terkumpul minimal N suara baru. Jadi orang yang
// baru keluar bilik tidak bisa ditebak pilihannya dari angka yang bertambah. Potret disimpan di server
// (sama untuk semua monitor) — angka terkini tidak pernah dikirim ke perangkat monitor.
function kunciTayang_(sim) { return 'tayang_' + (sim ? 1 : 0); }
function hapusTayang_() { [0, 1].forEach(function (i) { CacheX.del(kunciTayang_(i)); try { delProp_('TAYANG_' + i); } catch (e) { /* abaikan */ } }); }
function liveTayang_(live, set, st, sim) {
  const menit = Number(set.jeda_monitor_menit) || 0;
  if (menit <= 0 || st.status === 'Ditutup') return null;   // setelah ditutup: hasil akhir langsung tampil
  const minSuara = Math.max(1, Number(set.jeda_monitor_min_suara) || 1), jeda = menit * 60000, now = Date.now();
  const struktur = live.pemilihan.map(function (p) { return p.id + ':' + p.calon.map(function (c) { return c.id; }).join(','); }).join('|');
  let snap = CacheX.get(kunciTayang_(sim));
  if (!snap) { try { snap = JSON.parse(prop_('TAYANG_' + (sim ? 1 : 0)) || 'null'); } catch (e) { snap = null; } }
  const baru = !snap || snap.struktur !== struktur || live.suaraMasuk < snap.live.suaraMasuk ||
    (now - snap.waktu >= jeda && live.suaraMasuk - snap.live.suaraMasuk >= minSuara);
  if (baru) {
    snap = { waktu: now, struktur: struktur, live: live };
    CacheX.put(kunciTayang_(sim), snap, 21600);
    try { setProp_('TAYANG_' + (sim ? 1 : 0), JSON.stringify(snap)); } catch (e) { /* terlalu besar → cukup cache */ }
  }
  return { live: snap.live, info: { menit: menit, minSuara: minSuara, sisaMs: Math.max(0, snap.waktu + jeda - now), waktu: snap.waktu } };
}

/** Respons monitor: status + hasil. Angka disembunyikan / ditunda di SERVER bila diatur (tidak bocor ke browser). */
function liveRespon_(ctx, d) {
  const set = settings_(), st = statusEfektif_(set), sim = set.mode_simulasi === 'ya';
  let live = JSON.parse(JSON.stringify(liveGet_(sim)));
  const meta = {
    tema: set.tema_monitor, tataLetak: set.tata_letak_monitor, interval: Number(set.interval_monitor_detik) || 5,
    teks: set.teks_berjalan_monitor, judul: set.judul_acara, nama: set.nama_aplikasi,
    sembunyikan: set.sembunyikan_angka_sampai_tutup === 'ya' && st.status !== 'Ditutup', tayang: null
  };
  if (ctx.session.peran === 'monitor') {
    const t = liveTayang_(live, set, st, sim);
    if (t) { live = JSON.parse(JSON.stringify(t.live)); meta.tayang = t.info; }
  }
  const etag = live.versi + '|' + ver_('t_' + SH.PENGATURAN) + '|' + st.status + '|' + ver_('t_' + SH.CALON);
  if (d.etag && d.etag === etag) return ok_({ berubah: false, etag: etag, status: st });
  if (meta.sembunyikan && ctx.session.peran === 'monitor') {
    live.pemilihan.forEach(function (p) {
      p.total = null; p.unggul = null; p.seri = false;
      p.calon.forEach(function (c) { c.suara = null; c.persen = null; });
    });
  }
  return ok_({ berubah: true, etag: etag, status: st, live: live, meta: meta });
}
function apiLive_(ctx, d) { return liveRespon_(ctx, d); }

// ============================================================================
// 21. WARMUP & TRIGGER (gas-scale-turbo)
// ============================================================================

function warmCaches_(scope) {
  const c = CacheService.getScriptCache(), flag = 'warm_' + scope;
  if (scope !== 'setup' && c.get(flag)) return 'skip';
  c.put(flag, '1', scope === 'tick' ? 50 : 60);
  if (!prop_('SPREADSHEET_ID')) return 'belum-setup';
  apiPublicConfig_();
  [SH.PENGATURAN, SH.PENGGUNA, SH.PEMILIHAN, SH.CALON].forEach(function (n) { readTable_(n); });
  ballot_(true);
  cariKartu_('__WARM__');
  liveGet_(settings_().mode_simulasi === 'ya');
  if (scope === 'admin' || scope === 'setup') { readTable_(SH.PEMILIH); readTable_(SH.REKAP); }
  c.put('warm_last', JSON.stringify({ at: new Date().toISOString(), scope: scope }), 21600);
  return 'ok';
}

/** Dipanggil trigger tiap 1 menit — menjaga cache tetap hangat. */
function keepWarm() {
  if (prop_('KEEP_WARM') === 'off') return;
  try { warmCaches_('tick'); } catch (e) { console.error('keepWarm: ' + e.message); }
}

function installTriggers_() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'keepWarm') ScriptApp.deleteTrigger(t); });
  if (prop_('KEEP_WARM') === 'off') return false;
  ScriptApp.newTrigger('keepWarm').timeBased().everyMinutes(1).create();
  return true;
}

// ============================================================================
// 22. SETUP & FUNGSI EDITOR (jalankan dari editor Apps Script)
// ============================================================================

/**
 * Jalankan SEKALI saat pertama memasang. Aman dijalankan ulang (idempoten):
 * folder/spreadsheet yang sudah ada dipakai ulang, rahasia tidak ditimpa, data tidak dihapus.
 */
function setupAppEnvironment() {
  Logger.log('🚀 Memulai setup E-VOTE SMAPATISPA v' + APP_VERSION + '...');
  // 1. Folder Drive
  const ambilFolder = function (key, nama, induk) {
    const id = prop_(key);
    if (id) { try { const f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) { /* buat baru */ } }
    const f = induk ? induk.createFolder(nama) : DriveApp.createFolder(nama);
    setProp_(key, f.getId());
    return f;
  };
  const root = ambilFolder('ROOT_FOLDER_ID', '📁 E-VOTE SMAPATISPA');
  const foto = ambilFolder('FOLDER_FOTO_ID', '📂 Foto Calon', root);
  const ident = ambilFolder('FOLDER_IDENTITAS_ID', '📂 Identitas Aplikasi', root);
  const ekspor = ambilFolder('FOLDER_EKSPOR_ID', '📂 Ekspor Hasil', root);

  // 2. Spreadsheet
  let ss = null;
  if (prop_('SPREADSHEET_ID')) { try { ss = SpreadsheetApp.openById(prop_('SPREADSHEET_ID')); if (DriveApp.getFileById(ss.getId()).isTrashed()) ss = null; } catch (e) { ss = null; } }
  if (!ss) {
    ss = SpreadsheetApp.create('🗃️ DB E-VOTE SMAPATISPA');
    DriveApp.getFileById(ss.getId()).moveTo(root);
    setProp_('SPREADSHEET_ID', ss.getId());
  }
  _SS = ss;

  // 3. Sheet + header (tidak pernah menghapus data)
  Object.keys(HEADERS).forEach(function (nama) {
    let s = ss.getSheetByName(nama);
    if (!s) s = ss.insertSheet(nama);
    const h = HEADERS[nama];
    s.getRange(1, 1, 1, h.length).setValues([h]).setFontWeight('bold').setBackground('#1E1B5E').setFontColor('#FFFFFF');
    s.setFrozenRows(1);
    (KOLOM_TEKS[nama] || []).forEach(function (f) { s.getRange(2, h.indexOf(f) + 1, Math.max(1, s.getMaxRows() - 1), 1).setNumberFormat('@'); });
  });
  const def = ss.getSheetByName('Sheet1') || ss.getSheetByName('Lembar1');
  if (def && ss.getSheets().length > 1 && def.getLastRow() === 0) ss.deleteSheet(def);

  // 4. Data awal (hanya bila kosong)
  const set = readTable_(SH.PENGATURAN, true), ada = {};
  set.rows.forEach(function (r) { ada[r.kunci] = 1; });
  const kurang = {};
  Object.keys(DEFAULT_SETTINGS).forEach(function (k) { if (!ada[k]) kurang[k] = DEFAULT_SETTINGS[k]; });
  if (Object.keys(kurang).length) saveSettings_(kurang, 'setup');
  if (!readTable_(SH.PEMILIHAN, true).rows.length) {
    tambahBaris_(SH.PEMILIHAN, [
      { id_pemilihan: 'OSIS', nama_pemilihan: 'Ketua OSIS', urutan_tampil: 1, aktif: 'ya' },
      { id_pemilihan: 'MPK', nama_pemilihan: 'Ketua MPK', urutan_tampil: 2, aktif: 'ya' }
    ]);
    bumpTabel_(SH.PEMILIHAN);
  }

  // 5. Rahasia (dibangkitkan sekali, tidak ditimpa)
  secret_();
  const pengguna = readTable_(SH.PENGGUNA, true).rows;
  if (!pengguna.some(function (u) { return u.peran === 'admin'; })) {
    const sandi = sandiAcak_(12);
    const u = { id_pengguna: idBaru_('USR', petaId_(pengguna, 'id_pengguna')), username: 'admin', nama_lengkap: 'Panitia Utama', peran: 'admin',
      wajib_ganti_sandi: 'ya', status_akun: 'aktif', gagal_login: 0, terkunci_sampai: '', login_terakhir: '', dibuat_pada: new Date() };
    setSandi_(u.id_pengguna, sandi);
    tambahBaris_(SH.PENGGUNA, [u]);
    bumpTabel_(SH.PENGGUNA);
    Logger.log('🔐 AKUN ADMIN PERTAMA (catat sekarang — hanya tampil sekali, wajib ganti sandi saat login pertama)');
    Logger.log('   Username   : admin');
    Logger.log('   Kata sandi : ' + sandi);
  } else {
    Logger.log('ℹ️ Akun admin sudah ada — tidak dibuat ulang. Lupa sandi? Jalankan resetSandiAdmin().');
  }
  if (!prop_('PIN_BILIK_HASH')) {
    const pin = pinAcak_();
    setPin_(pin);
    Logger.log('🔢 PIN PETUGAS BILIK (catat — bisa diganti di menu Pengaturan): ' + pin);
  }

  // 6. Catatan baca-saja (Kelas B saja — tanpa rahasia)
  const cfg = ss.getSheetByName(SH.APPCONFIG);
  const catatan = [
    ['APP_VERSION', APP_VERSION, 'Versi backend'],
    ['SPREADSHEET_ID', ss.getId(), 'ID database ini (sumber kebenaran: Script Properties)'],
    ['ROOT_FOLDER_ID', root.getId(), 'Folder induk di Drive'],
    ['FOLDER_FOTO_ID', foto.getId(), 'Foto calon'],
    ['FOLDER_IDENTITAS_ID', ident.getId(), 'Logo aplikasi'],
    ['FOLDER_EKSPOR_ID', ekspor.getId(), 'Ekspor rekap hasil'],
    ['DIPERBARUI', new Date().toISOString(), 'Waktu setup terakhir'],
    ['CATATAN', 'Catatan baca-saja', 'Kata sandi, PIN, dan SESSION_SECRET TIDAK disimpan di sini (ada di Script Properties).']
  ];
  cfg.getRange(2, 1, Math.max(1, cfg.getMaxRows() - 1), 3).clearContent();
  cfg.getRange(2, 1, catatan.length, 3).setValues(catatan);
  cfg.autoResizeColumns(1, 3);

  // 7. Trigger keep-warm + panaskan cache
  let trig = false;
  try { trig = installTriggers_(); } catch (e) { Logger.log('⚠️ Trigger keepWarm gagal dibuat: ' + e.message); }
  warmCaches_('setup');

  Logger.log('');
  Logger.log('✅ Setup selesai.');
  Logger.log('   Spreadsheet : ' + ss.getUrl());
  Logger.log('   Folder Drive: ' + root.getUrl());
  Logger.log('   Keep-warm   : ' + (trig ? 'aktif (tiap 1 menit)' : 'nonaktif'));
  Logger.log('➡️ Langkah berikutnya: Deploy → New deployment → Web app (Execute as: Me, Who has access: Anyone).');
}

/** Lupa sandi admin? Jalankan dari editor: membuat sandi acak baru untuk username "admin". */
function resetSandiAdmin() {
  const t = readTable_(SH.PENGGUNA, true);
  let u = t.rows.filter(function (x) { return x.username === 'admin'; })[0];
  const sandi = sandiAcak_(12);
  if (!u) {
    u = { id_pengguna: idBaru_('USR', petaId_(t.rows, 'id_pengguna')), username: 'admin', nama_lengkap: 'Panitia Utama', peran: 'admin',
      wajib_ganti_sandi: 'ya', status_akun: 'aktif', gagal_login: 0, terkunci_sampai: '', login_terakhir: '', dibuat_pada: new Date() };
    tambahBaris_(SH.PENGGUNA, [u]);
  } else {
    Object.assign(u, { peran: 'admin', status_akun: 'aktif', wajib_ganti_sandi: 'ya', gagal_login: 0, terkunci_sampai: '' });
    tulisBaris_(SH.PENGGUNA, u._row, u);
  }
  setSandi_(u.id_pengguna, sandi);
  bumpTabel_(SH.PENGGUNA);
  revokeAll_(u.id_pengguna);
  Logger.log('🔐 Sandi admin baru → username: admin  |  kata sandi: ' + sandi + '  (wajib diganti saat login)');
}

/** Lupa PIN petugas? Membuat PIN acak baru. */
function resetPinBilik() { const pin = pinAcak_(); setPin_(pin); Logger.log('🔢 PIN petugas baru: ' + pin); }

/** Keluarkan SEMUA sesi (admin, pencalon, bilik, monitor). */
function rotasiSecretSesi() { setProp_('SESSION_SECRET', acak_(64)); Logger.log('✅ SESSION_SECRET dirotasi — semua perangkat harus masuk ulang.'); }

function matikanKeepWarm() { setProp_('KEEP_WARM', 'off'); installTriggers_(); Logger.log('⏸️ Keep-warm dimatikan.'); }
function nyalakanKeepWarm() { delProp_('KEEP_WARM'); installTriggers_(); warmCaches_('setup'); Logger.log('▶️ Keep-warm aktif tiap 1 menit.'); }

/** Ringkasan kesehatan sistem di Log editor. */
function cekPerforma() {
  const c = CacheService.getScriptCache();
  const cek = function (k) { return CacheX.get(k) ? 'HANGAT' : 'dingin'; };
  Logger.log('Versi           : ' + APP_VERSION);
  Logger.log('Warm terakhir   : ' + (c.get('warm_last') || '-'));
  Logger.log('Cache pubcfg    : ' + cek('pubcfg'));
  Logger.log('Cache live      : ' + cek('live_0'));
  Logger.log('Cache kartu     : ' + cek('kartu_' + ver_('kartu')));
  Logger.log('Trigger keepWarm: ' + ScriptApp.getProjectTriggers().filter(function (t) { return t.getHandlerFunction() === 'keepWarm'; }).length);
  const p = props_().getProperties();
  Logger.log('Script Props    : ' + Object.keys(p).length + ' kunci, ±' + Math.round(JSON.stringify(p).length / 1024) + ' KB dari 500 KB');
}

;return { doGet: doGet, doPost: doPost };
};

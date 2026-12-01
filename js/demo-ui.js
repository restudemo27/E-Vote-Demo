/* ============================================================================
   E-VOTE SMAPATISPA — VERSI DEMO: panel bantuan pengunjung
   Tab "DEMO" di tepi kanan: masuk cepat, kartu suara contoh (klik = pindai),
   tambah suara acak (agar monitor terlihat bergerak), dan atur ulang data.
   Tidak mengubah kode aplikasi — hanya menempel di atasnya.
   ============================================================================ */
(function () {
  'use strict';
  const D = window.EVDEMO;
  if (!D) return;
  const $ = (s, el) => (el || document).querySelector(s);
  const esc = s => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ic = (n, c) => (window.EV && EV.ui && EV.ui.ic ? EV.ui.ic(n, c) : '');

  const css = `
  .evd-tab{position:fixed;right:0;top:50%;transform:translateY(-50%);z-index:9000;writing-mode:vertical-rl;padding:16px 9px;border:0;border-radius:14px 0 0 14px;
    background:var(--c-accent,#6366E8);color:#fff;font:800 12px/1 var(--f-head,system-ui),sans-serif;letter-spacing:.24em;cursor:pointer;box-shadow:-6px 8px 24px rgba(30,27,94,.28)}
  .evd-tab:hover{padding-right:13px}
  .evd-tab:focus-visible,.evd-panel button:focus-visible,.evd-pill:focus-visible{outline:3px solid #FCD34D;outline-offset:2px}
  .evd-scrim{position:fixed;inset:0;z-index:9001;background:rgba(14,16,48,.35);opacity:0;pointer-events:none;transition:opacity .2s}
  .evd-scrim.on{opacity:1;pointer-events:auto}
  .evd-panel{position:fixed;top:0;right:0;bottom:0;z-index:9002;width:min(380px,100vw);background:#fff;color:#14193A;box-shadow:-20px 0 50px rgba(14,16,48,.25);
    transform:translateX(102%);visibility:hidden;transition:transform .25s cubic-bezier(.2,.8,.2,1),visibility 0s linear .25s;display:flex;flex-direction:column;font:14px/1.5 var(--f-body,system-ui),sans-serif}
  .evd-panel.on{transform:none;visibility:visible;transition:transform .25s cubic-bezier(.2,.8,.2,1)}
  .evd-panel:focus{outline:none}
  .evd-head{padding:20px 22px 16px;background:linear-gradient(135deg,var(--c-primary,#1E1B5E),var(--c-accent,#6366E8));color:#fff;position:relative}
  .evd-head .evd-badge{display:inline-block;font:800 11px/1 var(--f-head,system-ui),sans-serif;letter-spacing:.18em;background:#FCD34D;color:#3B2A05;padding:6px 10px;border-radius:999px}
  .evd-head h2{font:800 20px/1.2 var(--f-head,system-ui),sans-serif;margin:10px 0 4px;color:#fff}
  .evd-head p{margin:0;font-size:13px;opacity:.88}
  .evd-x{position:absolute;top:14px;right:14px;width:34px;height:34px;border-radius:50%;border:0;background:rgba(255,255,255,.16);color:#fff;font-size:20px;line-height:1;cursor:pointer}
  .evd-body{flex:1;overflow-y:auto;padding:6px 22px 22px}
  .evd-sec{padding:16px 0;border-bottom:1px solid #E6E7F3}
  .evd-sec:last-child{border-bottom:0}
  .evd-sec h3{font:700 12px/1 var(--f-body,system-ui),sans-serif;letter-spacing:.1em;text-transform:uppercase;color:#6B6F95;margin:0 0 12px}
  .evd-akun{display:grid;gap:8px}
  .evd-btn{display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%;border:1.5px solid #E1E3F2;background:#F7F7FD;border-radius:14px;padding:11px 14px;cursor:pointer;text-align:left;color:#14193A;font:inherit}
  .evd-btn:hover{border-color:var(--c-accent,#6366E8);background:#EFF0FD}
  .evd-btn b{display:block;font-weight:700}
  .evd-btn small{display:block;color:#6B6F95;font-family:ui-monospace,Consolas,monospace;font-size:12px}
  .evd-btn .evd-go{flex:none;font-weight:700;color:var(--c-accent,#6366E8);font-size:13px}
  .evd-pin{margin-top:10px;font-size:13px;color:#474A6B}
  .evd-pin code,.evd-k code{font-family:ui-monospace,Consolas,monospace;font-weight:700;background:#EFF0FD;color:#1E1B5E;padding:2px 7px;border-radius:7px;letter-spacing:.06em}
  .evd-kartu{display:grid;gap:6px}
  .evd-k{display:flex;align-items:center;gap:10px;padding:8px 10px 8px 12px;border-radius:12px;background:#F7F7FD}
  .evd-k div{flex:1;min-width:0}
  .evd-k b{display:block;font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .evd-k span{font-size:12px;color:#6B6F95}
  .evd-mini{flex:none;border:0;border-radius:999px;background:var(--c-primary,#1E1B5E);color:#fff;font-family:inherit;font-weight:700;font-size:12.5px;line-height:1;padding:9px 13px;cursor:pointer}
  .evd-mini:hover{background:var(--c-accent,#6366E8)}
  .evd-note{font-size:12.5px;color:#6B6F95;margin:10px 0 0}
  .evd-steps{margin:0;padding-left:20px;display:grid;gap:6px;font-size:13.5px;color:#30335A}
  .evd-wide{width:100%;margin-top:12px;border:0;border-radius:999px;padding:12px 16px;font-family:inherit;font-weight:700;font-size:14px;line-height:1;cursor:pointer;background:var(--c-primary,#1E1B5E);color:#fff}
  .evd-wide:disabled{opacity:.6;cursor:wait}
  .evd-wide.alt{background:#EFF0FD;color:#1E1B5E}
  .evd-wide.bahaya{background:#FEF2F2;color:#B91C1C}
  .evd-wide.bahaya.yakin{background:#DC2626;color:#fff}
  .evd-msg{min-height:20px;margin-top:8px;font-size:12.5px;font-weight:600;color:#15803D}
  .evd-msg.bad{color:#B91C1C}
  .evd-pill{position:fixed;left:50%;bottom:calc(64px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);z-index:8000;display:flex;align-items:center;gap:10px;max-width:calc(100vw - 32px);
    border:0;border-radius:999px;padding:10px 18px 10px 12px;background:#14193A;color:#fff;font:600 14px/1.2 var(--f-body,system-ui),sans-serif;cursor:pointer;box-shadow:0 14px 34px rgba(14,16,48,.35)}
  .evd-pill:hover{background:var(--c-primary,#1E1B5E)}
  .evd-pill[hidden]{display:none}
  .evd-pill .evd-pi{flex:none;width:30px;height:30px;border-radius:50%;display:grid;place-items:center;background:#FCD34D;color:#3B2A05}
  .evd-pill .evd-pi .ic{width:17px;height:17px}
  .evd-pill span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .evd-pill small{display:block;font-size:11px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#FCD34D}
  @media (max-width:760px){.evd-pill{bottom:calc(60px + env(safe-area-inset-bottom,0px));font-size:13px}}
  @media (prefers-reduced-motion:reduce){.evd-panel,.evd-scrim{transition:none}}`;

  function pasang() {
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    document.body.insertAdjacentHTML('beforeend', `
      <button class="evd-tab" id="evd-tab" aria-controls="evd-panel" aria-expanded="false">DEMO</button>
      <div class="evd-scrim" id="evd-scrim"></div>
      <aside class="evd-panel" id="evd-panel" aria-label="Panel versi demo" aria-hidden="true" tabindex="-1">
        <div class="evd-head"><span class="evd-badge">VERSI DEMO</span><h2>Coba E-VOTE SMAPATISPA</h2>
          <p>Semua data di sini contoh dan hanya tersimpan di browser Anda. Silakan coba sebebasnya.</p>
          <button class="evd-x" id="evd-x" aria-label="Tutup panel">×</button></div>
        <div class="evd-body">
          <section class="evd-sec"><h3>Masuk cepat</h3>
            <div class="evd-akun">
              <button class="evd-btn" data-masuk="admin"><div><b>Panitia (Admin)</b><small>${esc(D.akun.admin[0])} · ${esc(D.akun.admin[1])}</small></div><span class="evd-go">Masuk →</span></button>
              <button class="evd-btn" data-masuk="pencalon"><div><b>Pencalon (Rina Agustina)</b><small>${esc(D.akun.pencalon[0])} · ${esc(D.akun.pencalon[1])}</small></div><span class="evd-go">Masuk →</span></button>
            </div>
            <div class="evd-pin">PIN petugas bilik &amp; monitor: <code>${esc(D.pin)}</code></div></section>
          <section class="evd-sec"><h3>Kartu suara contoh</h3>
            <div class="evd-kartu" id="evd-kartu"></div>
            <p class="evd-note">Buka <b>Mode Bilik Suara</b> dulu (Dasbor → Mode Bilik Suara), lalu klik <b>Pindai</b>. Di laptop/HP berkamera, kartu dari menu <b>Cetak Kartu</b> juga bisa dipindai dengan kamera.</p>
            <div class="evd-msg" id="evd-msg-kartu" role="status"></div></section>
          <section class="evd-sec"><h3>Lihat monitor bergerak</h3>
            <ol class="evd-steps"><li>Masuk sebagai Admin → <b>Mode Monitor</b>.</li><li>Klik tombol di bawah: 5 pemilih contoh memberikan suara.</li><li>Angka dan lencana "Baru Masuk" muncul di monitor. Untuk layar pemenang: Dasbor → <b>Tutup Pemungutan</b>.</li></ol>
            <button class="evd-wide" id="evd-suara">Tambah 5 suara acak</button>
            <div class="evd-msg" id="evd-msg-suara" role="status"></div></section>
          <section class="evd-sec"><h3>Mulai dari awal</h3>
            <p class="evd-note" style="margin-top:0">Mengembalikan semua data contoh (pemilih, calon, suara, pengaturan) seperti semula.</p>
            <button class="evd-wide bahaya" id="evd-reset">Atur ulang data demo</button></section>
        </div>
      </aside>
      <button class="evd-pill" id="evd-pill" hidden></button>`);
    $('#evd-tab').addEventListener('click', buka);
    $('#evd-x').addEventListener('click', tutup);
    $('#evd-scrim').addEventListener('click', tutup);
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#evd-panel').classList.contains('on')) { e.stopPropagation(); tutup(); } }, true);
    document.querySelectorAll('[data-masuk]').forEach(b => b.addEventListener('click', () => masuk(b.dataset.masuk)));
    $('#evd-suara').addEventListener('click', tambahSuara);
    const rs = $('#evd-reset');
    rs.addEventListener('click', () => {
      if (!rs.classList.contains('yakin')) { rs.classList.add('yakin'); rs.textContent = 'Klik sekali lagi untuk mengatur ulang'; setTimeout(() => { rs.classList.remove('yakin'); rs.textContent = 'Atur ulang data demo'; }, 4000); return; }
      D.reset(); location.hash = '#/login'; location.reload();
    });
    $('#evd-pill').addEventListener('click', () => { const k = $('#evd-pill').dataset.kode; if (k) pindai(k); });
    new MutationObserver(jadwalPill).observe(document.getElementById('app') || document.body, { childList: true, subtree: true });
    window.addEventListener('hashchange', jadwalPill);
    jadwalPill();
    let sudah = false;
    try { sudah = sessionStorage.getItem('evdemo_sambut') === '1'; sessionStorage.setItem('evdemo_sambut', '1'); } catch (e) { /* abaikan */ }
    if (!sudah) tSambut = setTimeout(() => { if (/^#\/?(login)?$/.test(location.hash || '#/login') && $('#f-login')) buka(); }, 700);
  }

  let tSambut = 0;
  function buka() {
    clearTimeout(tSambut);
    isiKartu();
    $('#evd-panel').classList.add('on'); $('#evd-scrim').classList.add('on');
    $('#evd-panel').setAttribute('aria-hidden', 'false'); $('#evd-tab').setAttribute('aria-expanded', 'true');
    setTimeout(() => { const pn = $('#evd-panel'); if (pn) pn.focus({ preventScroll: true }); }, 50);
  }
  function tutup() {
    clearTimeout(tSambut);
    $('#evd-panel').classList.remove('on'); $('#evd-scrim').classList.remove('on');
    $('#evd-panel').setAttribute('aria-hidden', 'true'); $('#evd-tab').setAttribute('aria-expanded', 'false');
  }
  function pesan(id, teks, buruk) { const el = $('#' + id); if (el) { el.textContent = teks; el.classList.toggle('bad', !!buruk); } }

  function isiKartu() {
    const daftar = D.kartuContoh(5);
    $('#evd-kartu').innerHTML = daftar.length ? daftar.map(k => `<div class="evd-k"><div><b>${esc(k.nama)}</b><span>${esc(k.kelas || k.jenis)} · <code>${esc(k.kode)}</code></span></div><button class="evd-mini" data-kode="${esc(k.kode)}">Pindai</button></div>`).join('')
      : '<p class="evd-note">Semua kartu contoh sudah dipakai. Atur ulang data demo untuk memulai lagi.</p>';
    document.querySelectorAll('#evd-kartu [data-kode]').forEach(b => b.addEventListener('click', () => pindai(b.dataset.kode)));
  }

  // ---------------------------------------------------------------- masuk cepat
  function tunggu(sel, ms) {
    return new Promise(res => {
      const t0 = Date.now();
      (function cek() { const el = $(sel); if (el) return res(el); if (Date.now() - t0 > ms) return res(null); setTimeout(cek, 80); })();
    });
  }
  async function masuk(jenis) {
    const [u, p] = D.akun[jenis];
    tutup();
    try { if (document.fullscreenElement) await document.exitFullscreen(); } catch (e) { /* abaikan */ }
    if (window.EV && EV.Sesi) { EV.Sesi.clearPerangkat(); EV.Sesi.clear(); }
    if (location.hash !== '#/login') location.hash = '#/login'; else if (EV.app) EV.app.route();
    const f = await tunggu('#f-login', 6000);
    if (!f) return;
    const iu = $('#u', f), ip = $('#p', f);
    iu.value = u; ip.value = p;
    [iu, ip].forEach(x => x.dispatchEvent(new Event('input', { bubbles: true })));
    if (f.requestSubmit) f.requestSubmit(); else $('[type=submit]', f).click();
  }

  // ---------------------------------------------------------------- pindai kartu contoh (meniru scanner)
  function pindai(kode) {
    if (!/^#\/bilik/.test(location.hash)) { pesan('evd-msg-kartu', 'Buka Mode Bilik Suara dulu: masuk sebagai Admin → Dasbor → Mode Bilik Suara.', true); if (!$('#evd-panel').classList.contains('on')) buka(); return; }
    if (!$('#bb .idle')) { pesan('evd-msg-kartu', 'Bilik sedang dipakai. Selesaikan atau batalkan pemilihan yang berjalan dulu.', true); return; }
    tutup();
    const kirim = key => document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    String(kode).split('').forEach(kirim);
    kirim('Enter');
  }
  let pillRaf = 0;
  function jadwalPill() { cancelAnimationFrame(pillRaf); pillRaf = requestAnimationFrame(aturPill); }
  function aturPill() {
    const pill = $('#evd-pill');
    if (!pill) return;
    const tampil = /^#\/bilik/.test(location.hash) && !!$('#bb .idle');
    if (!tampil) { pill.hidden = true; return; }
    const k = D.kartuContoh(1)[0];
    if (!k) { pill.hidden = true; return; }
    if (pill.dataset.kode !== k.kode || pill.hidden) {
      pill.dataset.kode = k.kode;
      pill.innerHTML = `<span class="evd-pi">${ic('qr')}</span><span><small>Demo · klik untuk memindai</small>Kartu ${esc(k.nama)} (${esc(k.kelas || k.jenis)})</span>`;
      pill.setAttribute('aria-label', 'Pindai kartu contoh milik ' + k.nama);
    }
    pill.hidden = false;
  }

  // ---------------------------------------------------------------- suara acak (simulasi 5 pemilih)
  let tokenAdmin = '';
  async function tambahSuara() {
    const b = $('#evd-suara');
    b.disabled = true; pesan('evd-msg-suara', 'Mengirim suara…');
    try {
      if (!tokenAdmin) { const l = D.post('login', { username: D.akun.admin[0], password: D.akun.admin[1] }); if (!l.success) throw new Error(l.message); tokenAdmin = l.data.token; }
      let dev = D.post('device.start', { mode: 'bilik', nama: 'Bilik Simulasi' }, tokenAdmin);
      if (!dev.success && dev.code === 'AUTH') { tokenAdmin = ''; return tambahSuara(); }
      if (!dev.success) throw new Error(dev.message);
      const pem = dev.data.ballot.pemilihan;
      const kartu = D.kartuContoh(5);
      if (!kartu.length) throw new Error('Kartu contoh habis. Atur ulang data demo.');
      let n = 0, alasan = '';
      kartu.forEach((k, i) => {
        const v = D.post('bilik.validate', { kode: k.kode }, dev.data.token);
        if (!v.success) { alasan = v.message; return; }
        const pilihan = {};
        pem.forEach(p => { pilihan[p.id] = p.calon[Math.floor(Math.random() * p.calon.length)].id; });
        const s = D.post('bilik.submit', { sesi: v.data.sesi, pilihan, idem: 'demo-' + Date.now() + '-' + i }, dev.data.token);
        if (s.success) n++; else alasan = s.message;
      });
      if (!n) throw new Error(alasan || 'Suara tidak terkirim.');
      pesan('evd-msg-suara', n + ' suara contoh masuk. Monitor akan memperbarui dalam beberapa detik.');
      isiKartu();
    } catch (e) {
      pesan('evd-msg-suara', e.message || String(e), true);
    } finally { b.disabled = false; }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', pasang); else pasang();
})();

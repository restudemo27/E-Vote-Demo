# E-VOTE SMAPATISPA — Versi Demo

Versi demo aplikasi pemilihan Ketua OSIS & MPK berbasis kartu suara barcode.
Tampilan dan logika server **sama dengan aplikasi asli**, tetapi servernya disimulasikan di browser:
tidak tersambung ke Google Sheets, dan setiap pengunjung punya data contohnya sendiri (tersimpan di browser masing-masing).

## Akun demo
| Peran | Username | Kata sandi |
|---|---|---|
| Panitia (Admin) | admin | PanitiaOsis2026 |
| Pencalon | rina | Pencalon2026 |

PIN petugas bilik & monitor: **123456**

Klik tab **DEMO** di tepi kanan layar untuk masuk cepat, memindai kartu contoh, menambah suara acak, atau mengatur ulang data.

## Memasang di GitHub Pages
Buat repository baru (misalnya `E-VOTE-DEMO`), unggah **isi** folder ini (index.html beserta folder `css` dan `js`),
lalu aktifkan **Settings → Pages → Deploy from a branch → main / (root)**. Tidak perlu Apps Script dan tidak perlu mengisi apa pun.

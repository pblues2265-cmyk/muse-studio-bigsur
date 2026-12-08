# Muse Studio (macOS 11 Big Sur Edition)

Aplikasi desktop **Multi-Agent Account Manager, Grup Tim `@Mention` & Standby, Studio Produksi (Preview → Revisi → ACC), dan Hub Bisnis Gratis** yang dibangun dari awal khusus untuk **MacBook Pro 2013 (macOS 11 Big Sur, Intel x86_64)** menggunakan **Electron 37 (Chromium 138)**.

## Kenapa Dibangun dari Awal dengan Chromium 138?
- **Login Muse / Meta AI & Google AI Pro 100% Lancar**: Tidak lagi bergantung pada WebKit lawas macOS Big Sur (tombol Continue tidak pernah macet/grey).
- **Sesi Permanen per Akun (`persist:acct-<id>`)**: Setiap akun memiliki penyimpanan cookie & login sendiri di disk. Refresh atau restart aplikasi **tidak akan membuat sesi habis**.
- **Tanpa Layar Macet "Menyingkronkan Data"**: Klik akun langsung membuka halaman web Chromium terisolasi secara instan.
- **Mode Hemat RAM MacBook 2013**: Membatasi tab Chromium aktif (default 2 tab) dan hibernasi tab lain otomatis tanpa logout.
- **100% Gratis, Tanpa API Berbayar, Jumlah Akun Tidak Terbatas**.

## Cara Install di macOS 11 Big Sur
1. Download file `.dmg` terbaru dari halaman **Releases**.
2. Buka `.dmg` dan seret **Muse Studio.app** ke folder **Applications**.
3. Jalankan perintah berikut 1x di Terminal agar macOS Gatekeeper mengizinkan aplikasi:
   ```bash
   sudo xattr -rd com.apple.quarantine "/Applications/Muse Studio.app"
   ```
4. Buka **Muse Studio** dari Applications!

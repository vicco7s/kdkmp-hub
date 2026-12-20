# Desain Fase 2B — AI Vision OCR KTP/KK Berbasis Kredit (ZDR)

**Tanggal:** 2026-12-20  
**Project:** `kdkmp-hub` (Multi-KDKMP SaaS)  
**Branch:** `feat/phase2b`  
**Status:** Disetujui untuk implementasi

---

## 1. Tujuan & Ruang Lingkup

Fase 2B mengaktifkan modul `ai_scan` yang terintegrasi langsung ke modal pendaftaran warga (`BeneficiaryModal`) di `/k/[slug]/subsidi`, dengan kebijakan **Zero Data Retention (ZDR)** ketat dan **pemotongan kredit atomik**:

1. **Grayscale Client-Side Preprocessing (`features/subsidy/vision-client.ts`)**:
   - Foto KTP/KK diubah ke grayscale (hitam-putih) di browser memakai `<canvas>` sebelum diunggah.
   - Menggunakan tangga kompresi adaptif (KK: maks. `1600px`, KTP: maks. `1000px`) agar selalu muat di bawah batas `bodySizeLimit: "2mb"`.
2. **Pemanggilan OpenRouter ZDR (`features/subsidy/vision-actions.ts`)**:
   - Membaca konfigurasi dari `.env.local` (`AI_VISION_PROVIDER`, `AI_VISION_API_KEY`, `AI_VISION_MODEL`, opsional `AI_VISION_KK_MODEL`).
   - Wajib mengirim `provider: { data_collection: "deny", zdr: true }`.
   - **Dilarang keras** menyimpan foto KTP/KK ke database, Object Storage, filesystem, maupun server logs.
3. **Pemotongan Kredit Atomik & Auto-Refund (`db/operations.ts`)**:
   - Menguatkan `adjustAiScanCreditsTx` dengan validasi tanda `delta` per `entryType` (`SCAN_USAGE < 0`, `TOPUP/REFUND > 0`, `ADJUSTMENT != 0`) dan batas rentang `[-1_000_000, 1_000_000]`.
   - Anti-duplikat RAM cache 10 menit per `(koperasiId, scanType, sha256(base64Image))` sehingga pemindaian foto identik tidak memotong kredit ganda.
   - Cooldown 5 detik per `(koperasiId, userId)` untuk mencegah klik beruntun.
   - Memotong `-1` kredit (`SCAN_USAGE`) secara atomik sebelum memanggil AI; otomatis mengembalikan `+1` kredit (`REFUND`) bila panggilan AI gagal, timeout, JSON tidak valid, atau tidak ada data terbaca.
4. **Pemisahan Ketat KTP vs KK & Smart Auto-Upgrade**:
   - KTP wajib mengosongkan `no_kk` dan `family_members`, serta menandai status NIK di KDKMP (`new`, `ktp_only`, `valid_kk`).
   - KK mengekstrak `no_kk` 16 digit dan daftar anggota terurut (`Kepala Keluarga` → `Istri/Suami` → `Anak`), menandai status tiap anggota (`new`, `ktp_only`, `same_kk`, `other_valid_kk`). Anggota yang sudah tercatat di KK resmi lain **tidak dicentang otomatis** untuk mencegah penimpaan data.

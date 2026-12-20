# Desain Fase 2C — Modul Bank Jelantah & Integrasi Poin Publik `/desa/[slug]`

**Tanggal:** 2026-12-20  
**Project:** `kdkmp-hub` (Multi-KDKMP SaaS)  
**Branch:** `feat/phase2c`  
**Status:** Disetujui untuk implementasi

---

## 1. Tujuan & Ruang Lingkup

Fase 2C melengkapi seluruh ruang lingkup **Fase 2** dengan mengaktifkan modul `bank_jelantah` di `/k/[slug]/jelantah` serta menampilkan saldo poin warga di halaman cek kuota publik `/desa/[slug]` bila modul `bank_jelantah` aktif:

1. **Pengaturan Tarif per KDKMP (`jelantah_settings`)**: kurs poin per liter (default `2.500 poin/L`) dan batas minimal penukaran poin (default `20.000 poin`).
2. **Katalog Hadiah (`jelantah_reward_items`)**: daftar barang tukar poin per KDKMP beserta stok dan harga poin.
3. **Buku Besar Mutasi Poin (`jelantah_ledger`)**: mencatat setoran (`DEPOSIT`) dan penukaran hadiah (`REDEEM`) per warga (`beneficiaries`) dengan penguncian `FOR UPDATE` atomik dan soft-void yang melindungi agar poin tidak menjadi negatif.
4. **Penjualan ke Pengepul (`jelantah_collector_sales`)**: mencatat penjualan stok tangki minyak jelantah gudang KDKMP ke pengepul, mencegah penjualan melebihi liter tersedia (mengunci `jelantah_settings FOR UPDATE`).
5. **Integrasi Publik `/desa/[slug]`**: saat `bank_jelantah` aktif, hasil cek NIK menampilkan kartu **Tabungan Bank Jelantah** (hanya saldo poin total, tanpa riwayat setoran).
6. **Otorisasi Ketat**: semua route & Server Action dijaga `requireKoperasiPageAccess`/`requireKoperasiActionAccess` dengan `requiredModule: "bank_jelantah"`. Pengaturan tarif, katalog hadiah, stok, dan penjualan pengepul khusus `ADMIN` & `SUPERADMIN`.

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { SchemaDatabase, Kelas, Mapel, Siswa, Guru, PeriodeAkademik, TujuanPembelajaran, NilaiSiswa, AbsensiDanCatatan } from '../types';
import { sortKelasList } from '../utils/kelasOrder';

const STORAGE_URL_KEY = 'e_raport_supabase_url';
const STORAGE_ANON_KEY = 'e_raport_supabase_anon_key';
const STORAGE_PROVIDER_KEY = 'e_raport_db_provider';

/**
 * Mendapatkan konfigurasi URL dan Anon Key Supabase.
 * Membaca dari localStorage (jika disetel di UI Admin) atau dari variabel environment Vite.
 */
export function getSupabaseConfig(): { url: string; anonKey: string } {
  const localUrl = localStorage.getItem(STORAGE_URL_KEY);
  const localKey = localStorage.getItem(STORAGE_ANON_KEY);

  const envUrl = (import.meta as any).env?.VITE_SUPABASE_URL || '';
  const envKey = (import.meta as any).env?.VITE_SUPABASE_ANON_KEY || '';

  return {
    url: (localUrl || envUrl || '').trim(),
    anonKey: (localKey || envKey || '').trim()
  };
}

/**
 * Menyimpan konfigurasi Supabase ke localStorage
 */
export function saveSupabaseConfig(url: string, anonKey: string): void {
  if (url) localStorage.setItem(STORAGE_URL_KEY, url.trim());
  else localStorage.removeItem(STORAGE_URL_KEY);

  if (anonKey) localStorage.setItem(STORAGE_ANON_KEY, anonKey.trim());
  else localStorage.removeItem(STORAGE_ANON_KEY);

  // Invalidate cached client
  cachedClient = null;
}

/**
 * Mengetahui database provider yang aktif saat ini (Supabase)
 */
export function getActiveDbProvider(): 'supabase' {
  return 'supabase';
}

/**
 * Mengubah database provider yang aktif (Supabase permanen)
 */
export function setActiveDbProvider(_provider: string): void {
  localStorage.setItem(STORAGE_PROVIDER_KEY, 'supabase');
}

/**
 * Cek apakah kredensial Supabase sudah terisi
 */
export function isSupabaseConfigured(): boolean {
  const { url, anonKey } = getSupabaseConfig();
  if (!url || !anonKey || !url.startsWith('http')) return false;
  if (url.includes('your-project-id') || anonKey === 'your-anon-public-key') return false;
  return true;
}

let cachedClient: SupabaseClient | null = null;

/**
 * Mengambil instance Supabase Client
 */
export function getSupabaseClient(): SupabaseClient | null {
  if (cachedClient) return cachedClient;

  const { url, anonKey } = getSupabaseConfig();
  if (!url || !anonKey || !url.startsWith('http')) {
    return null;
  }

  try {
    cachedClient = createClient(url, anonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      }
    });
    return cachedClient;
  } catch (error) {
    console.error('Failed to create Supabase client:', error);
    return null;
  }
}

/**
 * Menguji koneksi ke Supabase dan mengecek keberadaan tabel
 */
export async function testSupabaseConnection(): Promise<{ success: boolean; message: string; details?: any }> {
  const client = getSupabaseClient();
  if (!client) {
    return {
      success: false,
      message: 'URL atau Anon Key Supabase belum diisi atau tidak valid.'
    };
  }

  try {
    const { data, error } = await client.from('config').select('*').limit(1);
    if (error) {
      if (error.code === '42P01') {
        return {
          success: false,
          message: 'Terkoneksi ke Supabase, namun tabel belum dibuat. Harap jalankan file "supabase_schema.sql" di SQL Editor Supabase.'
        };
      }
      return {
        success: false,
        message: `Gagal query Supabase: ${error.message} (Code: ${error.code})`
      };
    }

    return {
      success: true,
      message: 'Koneksi ke Supabase berhasil! Tabel ditemukan.',
      details: data
    };
  } catch (err: any) {
    return {
      success: false,
      message: `Terjadi kendala jaringan saat menghubungi Supabase: ${err.message || String(err)}`
    };
  }
}

// ========================================================================
// MAPPERS: CamelCase (TypeScript) <-> snake_case (Postgres/Supabase)
// ========================================================================

export function mapKelasToSupabase(k: Kelas) {
  return {
    id: k.id,
    nama: k.nama,
    wali_kelas_id: k.waliKelasId || null
  };
}

export function mapKelasFromSupabase(row: any): Kelas {
  return {
    id: row.id,
    nama: row.nama,
    waliKelasId: row.wali_kelas_id || ''
  };
}

export function mapMapelToSupabase(m: Mapel) {
  return {
    id: m.id,
    nama: m.nama,
    urutan: m.urutan || 0,
    kategori: m.kategori || 'umum'
  };
}

export function mapMapelFromSupabase(row: any): Mapel {
  return {
    id: row.id,
    nama: row.nama,
    urutan: row.urutan || 0,
    kategori: row.kategori || 'umum'
  };
}

export function mapSiswaToSupabase(s: Siswa) {
  return {
    id: s.id,
    nisn: s.nisn || '',
    nis: s.nis || '',
    nama: s.nama,
    jenis_kelamin: s.jenisKelamin,
    kelas_id: s.kelasId,
    no_absen: s.noAbsen || null
  };
}

export function mapSiswaFromSupabase(row: any): Siswa {
  return {
    id: row.id,
    nisn: row.nisn || '',
    nis: row.nis || '',
    nama: row.nama,
    jenisKelamin: row.jenis_kelamin || 'L',
    kelasId: row.kelas_id || '',
    noAbsen: row.no_absen || undefined
  };
}

export function mapGuruToSupabase(g: Guru) {
  return {
    id: g.id,
    nama: g.nama,
    username: g.username,
    password_key: g.passwordKey,
    is_wali_kelas: Boolean(g.isWaliKelas),
    wali_kelas_kelas_id: g.waliKelasKelasId || '',
    mapel1_id: g.mapel1Id || '',
    mapel1_kelas_id: g.mapel1KelasId || '',
    mapel1_kelas_ids: g.mapel1KelasIds || [],
    mapel2_id: g.mapel2Id || '',
    mapel2_kelas_id: g.mapel2KelasId || '',
    mapel2_kelas_ids: g.mapel2KelasIds || [],
    mapel3_id: g.mapel3Id || '',
    mapel3_kelas_id: g.mapel3KelasId || '',
    mapel3_kelas_ids: g.mapel3KelasIds || []
  };
}

export function mapGuruFromSupabase(row: any): Guru {
  return {
    id: row.id,
    nama: row.nama,
    username: row.username,
    passwordKey: row.password_key,
    isWaliKelas: Boolean(row.is_wali_kelas),
    waliKelasKelasId: row.wali_kelas_kelas_id || '',
    mapel1Id: row.mapel1_id || '',
    mapel1KelasId: row.mapel1_kelas_id || '',
    mapel1KelasIds: Array.isArray(row.mapel1_kelas_ids) ? row.mapel1_kelas_ids : [],
    mapel2Id: row.mapel2_id || '',
    mapel2KelasId: row.mapel2_kelas_id || '',
    mapel2KelasIds: Array.isArray(row.mapel2_kelas_ids) ? row.mapel2_kelas_ids : [],
    mapel3Id: row.mapel3_id || '',
    mapel3KelasId: row.mapel3_kelas_id || '',
    mapel3KelasIds: Array.isArray(row.mapel3_kelas_ids) ? row.mapel3_kelas_ids : []
  };
}

export function mapPeriodToSupabase(p: PeriodeAkademik) {
  return {
    id: p.id,
    tahun_ajaran: p.tahunAjaran,
    semester: p.semester,
    tipe_ujian: p.tipeUjian,
    is_published: Boolean(p.isPublished),
    published_at: p.publishedAt || null,
    tanggal_raport: p.tanggalRaport || null,
    snapshot_kelas: p.snapshotKelas || [],
    snapshot_siswa: p.snapshotSiswa || [],
    snapshot_guru: p.snapshotGuru || [],
    snapshot_mapel: p.snapshotMapel || []
  };
}

export function mapPeriodFromSupabase(row: any): PeriodeAkademik {
  return {
    id: row.id,
    tahunAjaran: row.tahun_ajaran,
    semester: row.semester,
    tipeUjian: row.tipe_ujian,
    isPublished: Boolean(row.is_published),
    publishedAt: row.published_at || undefined,
    tanggalRaport: row.tanggal_raport || undefined,
    snapshotKelas: sortKelasList(Array.isArray(row.snapshot_kelas) ? row.snapshot_kelas : []),
    snapshotSiswa: Array.isArray(row.snapshot_siswa) ? row.snapshot_siswa : [],
    snapshotGuru: Array.isArray(row.snapshot_guru) ? row.snapshot_guru : [],
    snapshotMapel: Array.isArray(row.snapshot_mapel) ? row.snapshot_mapel : []
  };
}

export function mapTPToSupabase(tp: TujuanPembelajaran) {
  return {
    id: tp.id,
    periode_id: tp.periodeId,
    guru_id: tp.guruId,
    mapel_id: tp.mapelId,
    kelas_id: tp.kelasId,
    tp1: tp.tp1,
    tp2: tp.tp2,
    tp3: tp.tp3 || null,
    tp4: tp.tp4 || null
  };
}

export function mapTPFromSupabase(row: any): TujuanPembelajaran {
  return {
    id: row.id,
    periodeId: row.periode_id,
    guruId: row.guru_id,
    mapelId: row.mapel_id,
    kelasId: row.kelas_id,
    tp1: row.tp1,
    tp2: row.tp2,
    tp3: row.tp3 || undefined,
    tp4: row.tp4 || undefined
  };
}

export function mapNilaiToSupabase(n: NilaiSiswa) {
  return {
    id: n.id,
    periode_id: n.periodeId,
    siswa_id: n.siswaId,
    mapel_id: n.mapelId,
    guru_id: n.guruId,
    tp1_nilai_asli: n.tp1NilaiAsli ?? null,
    tp1_nilai: n.tp1Nilai ?? null,
    tp2_nilai_asli: n.tp2NilaiAsli ?? null,
    tp2_nilai: n.tp2Nilai ?? null,
    tp3_nilai_asli: n.tp3NilaiAsli ?? null,
    tp3_nilai: n.tp3Nilai ?? null,
    tp4_nilai_asli: n.tp4NilaiAsli ?? null,
    tp4_nilai: n.tp4Nilai ?? null,
    nilai_ujian_asli: n.nilaiUjianAsli ?? null,
    nilai_ujian: n.nilaiUjian ?? null,
    nilai_akhir: n.nilaiAkhir ?? 0,
    capaian_kompetensi: n.capaianKompetensi ?? null
  };
}

export function mapNilaiFromSupabase(row: any): NilaiSiswa {
  return {
    id: row.id,
    periodeId: row.periode_id,
    siswaId: row.siswa_id,
    mapelId: row.mapel_id,
    guruId: row.guru_id,
    tp1NilaiAsli: row.tp1_nilai_asli != null ? Number(row.tp1_nilai_asli) : undefined,
    tp1Nilai: row.tp1_nilai != null ? Number(row.tp1_nilai) : undefined,
    tp2NilaiAsli: row.tp2_nilai_asli != null ? Number(row.tp2_nilai_asli) : undefined,
    tp2Nilai: row.tp2_nilai != null ? Number(row.tp2_nilai) : undefined,
    tp3NilaiAsli: row.tp3_nilai_asli != null ? Number(row.tp3_nilai_asli) : undefined,
    tp3Nilai: row.tp3_nilai != null ? Number(row.tp3_nilai) : undefined,
    tp4NilaiAsli: row.tp4_nilai_asli != null ? Number(row.tp4_nilai_asli) : undefined,
    tp4Nilai: row.tp4_nilai != null ? Number(row.tp4_nilai) : undefined,
    nilaiUjianAsli: row.nilai_ujian_asli != null ? Number(row.nilai_ujian_asli) : undefined,
    nilaiUjian: row.nilai_ujian != null ? Number(row.nilai_ujian) : undefined,
    nilaiAkhir: Number(row.nilai_akhir || 0),
    capaianKompetensi: row.capaian_kompetensi || undefined
  };
}

export function mapAbsensiToSupabase(a: AbsensiDanCatatan) {
  return {
    id: a.id,
    periode_id: a.periodeId,
    siswa_id: a.siswaId,
    kelas_id: a.kelasId,
    sakit: a.sakit || 0,
    izin: a.izin || 0,
    alfa: a.alfa || 0,
    catatan_wali_kelas: a.catatanWaliKelas || '',
    kelakuan: a.kelakuan || null,
    kerajinan: a.kerajinan || null,
    kerapihan: a.kerapihan || null,
    ekstrakurikuler: a.ekstrakurikuler || []
  };
}

export function mapAbsensiFromSupabase(row: any): AbsensiDanCatatan {
  return {
    id: row.id,
    periodeId: row.periode_id,
    siswaId: row.siswa_id,
    kelasId: row.kelas_id,
    sakit: row.sakit || 0,
    izin: row.izin || 0,
    alfa: row.alfa || 0,
    catatanWaliKelas: row.catatan_wali_kelas || '',
    kelakuan: row.kelakuan || undefined,
    kerajinan: row.kerajinan || undefined,
    kerapihan: row.kerapihan || undefined,
    ekstrakurikuler: Array.isArray(row.ekstrakurikuler) ? row.ekstrakurikuler : []
  };
}

// Track the timestamp of the last local write to ignore self-triggered realtime echo events
let lastLocalWriteTime = 0;

export function recordLocalDatabaseWrite(): void {
  lastLocalWriteTime = Date.now();
}

// ========================================================================
// FETCH ALL DATA FROM SUPABASE
// ========================================================================

let activeFetchPromise: Promise<SchemaDatabase | null> | null = null;

/**
 * Mengambil seluruh database dari Supabase dengan proteksi batas waktu (timeout),
 * deduplikasi permintaan paralel, paginasi otomatis (>1000 baris), serta retry 1x
 * untuk mengantisipasi cold-start server.
 */
export async function fetchEntireDatabaseFromSupabase(timeoutMs = 30000): Promise<SchemaDatabase | null> {
  if (activeFetchPromise) {
    return activeFetchPromise;
  }

  const client = getSupabaseClient();
  if (!client || !isSupabaseConfigured()) return null;

  const fetchAllRows = async (
    table: string,
    signal: AbortSignal,
    orderCol?: string
  ): Promise<{ data: any[]; error: any }> => {
    const PAGE_SIZE = 1000;
    const allRows: any[] = [];
    let from = 0;

    while (true) {
      let query = client.from(table).select('*').range(from, from + PAGE_SIZE - 1);
      if (orderCol) {
        query = query.order(orderCol, { ascending: true });
      }
      const res = await query.abortSignal(signal);
      if (res.error) {
        return { data: allRows, error: res.error };
      }
      const batch = res.data || [];
      allRows.push(...batch);
      if (batch.length < PAGE_SIZE) {
        break;
      }
      from += PAGE_SIZE;
    }

    return { data: allRows, error: null };
  };

  const executeSingleAttempt = async (attemptTimeoutMs: number): Promise<SchemaDatabase | null> => {
    const controller = new AbortController();
    let timeoutId: ReturnType<typeof setTimeout> | undefined;

    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutId = setTimeout(() => {
        controller.abort();
        reject(new Error('Batas waktu koneksi Supabase terlampaui (timeout)'));
      }, attemptTimeoutMs);
    });

    const fetchPromise = async (): Promise<SchemaDatabase | null> => {
      // Tahap 1: Tabel ringan & metadata
      const [configRes, kelasRes, mapelRes, guruRes] = await Promise.all([
        client.from('config').select('*').limit(1).abortSignal(controller.signal).maybeSingle(),
        client.from('kelas').select('*').abortSignal(controller.signal),
        client.from('mapel').select('*').order('urutan', { ascending: true }).abortSignal(controller.signal),
        client.from('guru').select('*').abortSignal(controller.signal),
      ]);

      if (configRes.error?.code === '42P01' || kelasRes.error?.code === '42P01') {
        console.warn('Supabase tables have not been created yet. Please execute supabase_schema.sql');
        return null;
      }

      if (configRes.error) throw new Error(configRes.error.message);
      if (kelasRes.error) throw new Error(kelasRes.error.message);
      if (mapelRes.error) throw new Error(mapelRes.error.message);
      if (guruRes.error) throw new Error(guruRes.error.message);

      // Tahap 2: Tabel berukuran sedang hingga besar (dengan paginasi aman >1000 baris)
      const [periodRes, tpRes, siswaRes, nilaiRes, absensiRes] = await Promise.all([
        fetchAllRows('period_list', controller.signal),
        fetchAllRows('tujuan_pembelajaran', controller.signal),
        fetchAllRows('siswa', controller.signal, 'no_absen'),
        fetchAllRows('nilai_siswa', controller.signal),
        fetchAllRows('absensi_dan_catatan', controller.signal),
      ]);

      if (periodRes.error) throw new Error(periodRes.error.message);
      if (tpRes.error) throw new Error(tpRes.error.message);
      if (siswaRes.error) throw new Error(siswaRes.error.message);
      if (nilaiRes.error) throw new Error(nilaiRes.error.message);
      if (absensiRes.error) throw new Error(absensiRes.error.message);

      const configData = configRes.data || {};

      // Sort students consistently client-side by no_absen then nama
      const mappedSiswa = siswaRes.data.map(mapSiswaFromSupabase).sort((a, b) => {
        const noA = a.noAbsen !== undefined && a.noAbsen !== null ? a.noAbsen : 999999;
        const noB = b.noAbsen !== undefined && b.noAbsen !== null ? b.noAbsen : 999999;
        if (noA !== noB) return noA - noB;
        return a.nama.localeCompare(b.nama);
      });

      return {
        adminUsername: configData.admin_username || 'admin',
        adminPasswordKey: configData.admin_password_key || 'alirsyadsolo',
        activePeriodId: configData.active_period_id || 'p1',
        kelas: sortKelasList((kelasRes.data || []).map(mapKelasFromSupabase)),
        mapel: (mapelRes.data || []).map(mapMapelFromSupabase),
        siswa: mappedSiswa,
        guru: (guruRes.data || []).map(mapGuruFromSupabase),
        periodList: periodRes.data.map(mapPeriodFromSupabase),
        tujuanPembelajaran: tpRes.data.map(mapTPFromSupabase),
        nilaiSiswa: nilaiRes.data.map(mapNilaiFromSupabase),
        absensiDanCatatan: absensiRes.data.map(mapAbsensiFromSupabase)
      };
    };

    try {
      return await Promise.race([fetchPromise(), timeoutPromise]);
    } finally {
      if (timeoutId !== undefined) clearTimeout(timeoutId);
    }
  };

  activeFetchPromise = (async () => {
    const maxAttempts = 2;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        return await executeSingleAttempt(timeoutMs);
      } catch (err: any) {
        const isLastAttempt = attempt === maxAttempts;
        if (isLastAttempt) {
          console.warn('Supabase fetch fallback ke data lokal:', err?.message || err);
          return null;
        }
        // Beri jeda singkat sebelum retry (membantu saat proyek Supabase baru bangun dari idle)
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
    }
    return null;
  })().finally(() => {
    activeFetchPromise = null;
  });

  return activeFetchPromise;
}

// ========================================================================
// SYNC LOCAL DATABASE CHANGES TO SUPABASE & RESILIENT OUTBOX QUEUE
// ========================================================================

export interface SyncResult {
  success: boolean;
  syncedToCloud: boolean;
  queuedForSync: boolean;
  error?: string;
  totalUpserted?: number;
}

interface PendingQueueItem {
  id: string;
  tableName: string;
  operation: 'upsert' | 'delete';
  payload: any;
  timestamp: number;
}

const STORAGE_SYNC_QUEUE_KEY = 'e_raport_sync_outbox_queue';

function getPendingQueue(): PendingQueueItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_SYNC_QUEUE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function savePendingQueue(queue: PendingQueueItem[]): void {
  try {
    if (queue.length === 0) {
      localStorage.removeItem(STORAGE_SYNC_QUEUE_KEY);
    } else {
      localStorage.setItem(STORAGE_SYNC_QUEUE_KEY, JSON.stringify(queue));
    }
  } catch (err) {
    console.warn('Gagal menyimpan antrean pending sync ke localStorage:', err);
  }
}

function enqueuePendingSync(tableName: string, operation: 'upsert' | 'delete', payload: any): void {
  const queue = getPendingQueue();
  queue.push({
    id: `${tableName}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    tableName,
    operation,
    payload,
    timestamp: Date.now()
  });
  savePendingQueue(queue);
}

/**
 * Memproses dan mengosongkan antrean sinkronisasi tertunda (Outbox Queue)
 * Berjalan otomatis saat koneksi internet pulih atau saat aplikasi dibuka
 */
export async function processPendingSyncQueue(): Promise<{ processed: number; remaining: number }> {
  const client = getSupabaseClient();
  if (!client) return { processed: 0, remaining: 0 };

  const queue = getPendingQueue();
  if (queue.length === 0) return { processed: 0, remaining: 0 };

  const remaining: PendingQueueItem[] = [];
  let processedCount = 0;

  for (const item of queue) {
    try {
      if (item.operation === 'upsert') {
        const { error } = await client.from(item.tableName).upsert(item.payload);
        if (error) {
          remaining.push(item);
        } else {
          processedCount++;
        }
      } else if (item.operation === 'delete') {
        const { error } = await client.from(item.tableName).delete().in('id', item.payload);
        if (error) {
          remaining.push(item);
        } else {
          processedCount++;
        }
      }
    } catch {
      remaining.push(item);
    }
  }

  savePendingQueue(remaining);
  return { processed: processedCount, remaining: remaining.length };
}

export async function syncDatabaseChangeToSupabase(
  oldDb: SchemaDatabase,
  newDb: SchemaDatabase,
  userRole?: string | null,
  userId?: string | null
): Promise<SyncResult> {
  const client = getSupabaseClient();
  if (!client) {
    return {
      success: true,
      syncedToCloud: false,
      queuedForSync: false,
      message: 'Mode offline: Tersimpan lokal'
    } as any;
  }

  // Mark that a local save is underway to prevent self-echoing in realtime
  recordLocalDatabaseWrite();

  let hadNetworkError = false;
  let totalItemsUpserted = 0;

  try {
    // 1. Sync config if admin modified it
    if (userRole === 'admin') {
      if (
        oldDb.adminUsername !== newDb.adminUsername ||
        oldDb.adminPasswordKey !== newDb.adminPasswordKey ||
        oldDb.activePeriodId !== newDb.activePeriodId
      ) {
        try {
          await client.from('config').upsert({
            id: 'main',
            admin_username: newDb.adminUsername,
            admin_password_key: newDb.adminPasswordKey,
            active_period_id: newDb.activePeriodId,
            is_seed_initialized: true,
            updated_at: new Date().toISOString()
          });
        } catch (err) {
          console.warn('Config upsert warning:', err);
        }
      }
    }

    // Generic collection helper with diffing, retry backoff, and outbox queue fallback
    const syncTable = async <T extends { id: string }>(
      tableName: string,
      oldArr: T[],
      newArr: T[],
      toSupabase: (item: T) => any
    ) => {
      // Find modified or added
      const toUpsert: any[] = [];
      for (const item of newArr) {
        const old = oldArr.find(x => x.id === item.id);
        if (!old || JSON.stringify(old) !== JSON.stringify(item)) {
          toUpsert.push(toSupabase(item));
        }
      }

      if (toUpsert.length > 0) {
        totalItemsUpserted += toUpsert.length;
        // Chunk by 100 for maximum reliability under high concurrent load
        for (let i = 0; i < toUpsert.length; i += 100) {
          const chunk = toUpsert.slice(i, i + 100);
          let success = false;
          let delay = 350;

          // Retry up to 3 times with exponential backoff
          for (let attempt = 1; attempt <= 3; attempt++) {
            try {
              const { error } = await client.from(tableName).upsert(chunk);
              if (!error) {
                success = true;
                break;
              }
              console.warn(`Supabase upsert attempt ${attempt} warning on ${tableName}:`, error.message);
            } catch (netErr) {
              console.warn(`Supabase network error attempt ${attempt} on ${tableName}:`, netErr);
            }
            if (attempt < 3) {
              await new Promise(r => setTimeout(r, delay));
              delay *= 2;
            }
          }

          // If all retries failed, store safely in offline queue so data is NEVER lost!
          if (!success) {
            hadNetworkError = true;
            enqueuePendingSync(tableName, 'upsert', chunk);
          }
        }
      }

      // Find deleted
      const toDeleteIds: string[] = [];
      for (const item of oldArr) {
        if (!newArr.some(x => x.id === item.id)) {
          if (userRole === 'guru' && tableName === 'nilai_siswa' && (item as any).guruId && (item as any).guruId !== userId) {
            continue;
          }
          toDeleteIds.push(item.id);
        }
      }

      if (toDeleteIds.length > 0) {
        for (let i = 0; i < toDeleteIds.length; i += 100) {
          const chunk = toDeleteIds.slice(i, i + 100);
          let success = false;
          let delay = 350;

          for (let attempt = 1; attempt <= 3; attempt++) {
            try {
              const { error } = await client.from(tableName).delete().in('id', chunk);
              if (!error) {
                success = true;
                break;
              }
            } catch (netErr) {
              console.warn(`Supabase delete network error attempt ${attempt}:`, netErr);
            }
            if (attempt < 3) {
              await new Promise(r => setTimeout(r, delay));
              delay *= 2;
            }
          }

          if (!success) {
            hadNetworkError = true;
            enqueuePendingSync(tableName, 'delete', chunk);
          }
        }
      }
    };

    const promises: Promise<any>[] = [];

    if (userRole === 'admin') {
      promises.push(syncTable('kelas', oldDb.kelas || [], newDb.kelas || [], mapKelasToSupabase));
      promises.push(syncTable('mapel', oldDb.mapel || [], newDb.mapel || [], mapMapelToSupabase));
      promises.push(syncTable('siswa', oldDb.siswa || [], newDb.siswa || [], mapSiswaToSupabase));
      promises.push(syncTable('guru', oldDb.guru || [], newDb.guru || [], mapGuruToSupabase));
      promises.push(syncTable('period_list', oldDb.periodList || [], newDb.periodList || [], mapPeriodToSupabase));
      promises.push(syncTable('tujuan_pembelajaran', oldDb.tujuanPembelajaran || [], newDb.tujuanPembelajaran || [], mapTPToSupabase));
      promises.push(syncTable('nilai_siswa', oldDb.nilaiSiswa || [], newDb.nilaiSiswa || [], mapNilaiToSupabase));
      promises.push(syncTable('absensi_dan_catatan', oldDb.absensiDanCatatan || [], newDb.absensiDanCatatan || [], mapAbsensiToSupabase));
    } else if (userRole === 'guru' && userId) {
      promises.push(syncTable('guru', oldDb.guru || [], newDb.guru || [], mapGuruToSupabase));
      promises.push(syncTable('tujuan_pembelajaran', oldDb.tujuanPembelajaran || [], newDb.tujuanPembelajaran || [], mapTPToSupabase));
      promises.push(syncTable('nilai_siswa', oldDb.nilaiSiswa || [], newDb.nilaiSiswa || [], mapNilaiToSupabase));
      promises.push(syncTable('absensi_dan_catatan', oldDb.absensiDanCatatan || [], newDb.absensiDanCatatan || [], mapAbsensiToSupabase));
    }

    await Promise.all(promises);

    // Also attempt to flush any previously queued items
    processPendingSyncQueue().catch(() => {});

    return {
      success: true,
      syncedToCloud: !hadNetworkError,
      queuedForSync: hadNetworkError,
      totalUpserted: totalItemsUpserted
    };
  } catch (err: any) {
    console.error('Supabase sync failure:', err);
    return {
      success: true,
      syncedToCloud: false,
      queuedForSync: true,
      error: err?.message || 'Kendala jaringan'
    };
  }
}

// ========================================================================
// MIGRATE DATA FROM CURRENT DATABASE TO SUPABASE
// ========================================================================

export async function migrateDataToSupabase(currentDb: SchemaDatabase): Promise<{ success: boolean; message: string; counts?: any }> {
  const client = getSupabaseClient();
  if (!client) {
    return {
      success: false,
      message: 'Supabase client belum terkonfigurasi. Masukkan URL dan Anon Key terlebih dahulu.'
    };
  }

  try {
    // 1. Config
    const { error: cfgErr } = await client.from('config').upsert({
      id: 'main',
      admin_username: currentDb.adminUsername || 'admin',
      admin_password_key: currentDb.adminPasswordKey || 'alirsyadsolo',
      active_period_id: currentDb.activePeriodId || 'p1',
      is_seed_initialized: true,
      updated_at: new Date().toISOString()
    });
    if (cfgErr) throw new Error(`Gagal migrasi config: ${cfgErr.message}`);

    // Helper batch upsert
    const batchUpsert = async (tableName: string, items: any[]) => {
      if (!items || items.length === 0) return 0;
      for (let i = 0; i < items.length; i += 200) {
        const chunk = items.slice(i, i + 200);
        const { error } = await client.from(tableName).upsert(chunk);
        if (error) {
          throw new Error(`Gagal migrasi tabel ${tableName}: ${error.message}`);
        }
      }
      return items.length;
    };

    const counts = {
      kelas: await batchUpsert('kelas', (currentDb.kelas || []).map(mapKelasToSupabase)),
      mapel: await batchUpsert('mapel', (currentDb.mapel || []).map(mapMapelToSupabase)),
      siswa: await batchUpsert('siswa', (currentDb.siswa || []).map(mapSiswaToSupabase)),
      guru: await batchUpsert('guru', (currentDb.guru || []).map(mapGuruToSupabase)),
      periodList: await batchUpsert('period_list', (currentDb.periodList || []).map(mapPeriodToSupabase)),
      tujuanPembelajaran: await batchUpsert('tujuan_pembelajaran', (currentDb.tujuanPembelajaran || []).map(mapTPToSupabase)),
      nilaiSiswa: await batchUpsert('nilai_siswa', (currentDb.nilaiSiswa || []).map(mapNilaiToSupabase)),
      absensiDanCatatan: await batchUpsert('absensi_dan_catatan', (currentDb.absensiDanCatatan || []).map(mapAbsensiToSupabase)),
    };

    return {
      success: true,
      message: 'Seluruh data berhasil dimigrasikan ke Supabase!',
      counts
    };
  } catch (err: any) {
    console.error('Migration to Supabase failed:', err);
    return {
      success: false,
      message: err.message || 'Terjadi kesalahan saat memigrasikan data ke Supabase.'
    };
  }
}

// ========================================================================
// REALTIME SUBSCRIPTION & REVALIDATION FOR SUPABASE (CLIENT-SIDE FETCHING)
// ========================================================================

export type SyncStatusType = 'idle' | 'syncing' | 'synced' | 'error' | 'offline';

let realtimeDebounceTimer: any = null;

export function subscribeToSupabaseDatabase(
  onData: (db: SchemaDatabase) => void,
  onSyncStatus?: (status: SyncStatusType, message?: string) => void,
  getCurrentDb?: () => SchemaDatabase
): () => void {
  const client = getSupabaseClient();
  if (!client) {
    onSyncStatus?.('offline', 'Kredensial Supabase belum diisi');
    return () => {};
  }

  let isSubscribed = true;
  onSyncStatus?.('syncing', 'Mengambil data dari Supabase Cloud...');

  // Fetch immediately on subscription
  fetchEntireDatabaseFromSupabase().then((data) => {
    if (!isSubscribed) return;
    if (data) {
      onData(data);
      onSyncStatus?.('synced', 'Terkoneksi ke Supabase');
    } else {
      onSyncStatus?.('offline', 'Menggunakan data lokal');
    }
  }).catch((err) => {
    if (!isSubscribed) return;
    console.error('Error fetching Supabase data on subscription start:', err);
    onSyncStatus?.('error', err?.message || 'Gagal terhubung ke Supabase');
  });

  // Realtime subscription via Supabase Channel with Incremental Patching & Debounced Echo Suppression
  const channel = client
    .channel('e-raport-db-changes')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public' },
      (payload: any) => {
        // Abaikan sinyal perubahan jika berasal dari operasi penyimpanan lokal kita sendiri dalam 2.5 detik terakhir
        if (Date.now() - lastLocalWriteTime < 2500) {
          return;
        }

        // OPTIMISASI KONKURENSI TINGGI:
        // Jika event adalah update/insert/delete pada tabel nilai_siswa, tujuan_pembelajaran, atau absensi_dan_catatan,
        // lakukan penggabungan inkremental langsung di memori tanpa membebani database Supabase dengan query 9 tabel!
        if (getCurrentDb && payload?.table && payload?.eventType) {
          const current = getCurrentDb();
          if (current) {
            let patched = false;
            let updatedDb = { ...current };

            if (payload.table === 'nilai_siswa') {
              if ((payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') && payload.new) {
                const mapped = mapNilaiFromSupabase(payload.new);
                const exists = current.nilaiSiswa.some(n => n.id === mapped.id);
                updatedDb.nilaiSiswa = exists
                  ? current.nilaiSiswa.map(n => n.id === mapped.id ? mapped : n)
                  : [...current.nilaiSiswa, mapped];
                patched = true;
              } else if (payload.eventType === 'DELETE' && payload.old?.id) {
                updatedDb.nilaiSiswa = current.nilaiSiswa.filter(n => n.id !== payload.old.id);
                patched = true;
              }
            } else if (payload.table === 'tujuan_pembelajaran') {
              if ((payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') && payload.new) {
                const mapped = mapTPFromSupabase(payload.new);
                const exists = current.tujuanPembelajaran.some(t => t.id === mapped.id);
                updatedDb.tujuanPembelajaran = exists
                  ? current.tujuanPembelajaran.map(t => t.id === mapped.id ? mapped : t)
                  : [...current.tujuanPembelajaran, mapped];
                patched = true;
              } else if (payload.eventType === 'DELETE' && payload.old?.id) {
                updatedDb.tujuanPembelajaran = current.tujuanPembelajaran.filter(t => t.id !== payload.old.id);
                patched = true;
              }
            } else if (payload.table === 'absensi_dan_catatan') {
              if ((payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') && payload.new) {
                const mapped = mapAbsensiFromSupabase(payload.new);
                const exists = current.absensiDanCatatan.some(a => a.id === mapped.id);
                updatedDb.absensiDanCatatan = exists
                  ? current.absensiDanCatatan.map(a => a.id === mapped.id ? mapped : a)
                  : [...current.absensiDanCatatan, mapped];
                patched = true;
              } else if (payload.eventType === 'DELETE' && payload.old?.id) {
                updatedDb.absensiDanCatatan = current.absensiDanCatatan.filter(a => a.id !== payload.old.id);
                patched = true;
              }
            }

            if (patched) {
              onData(updatedDb);
              onSyncStatus?.('synced', 'Pembaruan realtime sinkron');
              return;
            }
          }
        }

        // Debounce incoming events (1500ms) untuk perubahan struktur master (config, kelas, mapel, siswa, dsb)
        if (realtimeDebounceTimer) {
          clearTimeout(realtimeDebounceTimer);
        }

        realtimeDebounceTimer = setTimeout(async () => {
          if (!isSubscribed) return;
          try {
            onSyncStatus?.('syncing', 'Memperbarui data dari cloud...');
            const fresh = await fetchEntireDatabaseFromSupabase();
            if (fresh && isSubscribed) {
              onData(fresh);
              onSyncStatus?.('synced', 'Pembaruan realtime diterapkan');
            }
          } catch (e: any) {
            console.warn('Realtime fetch failed:', e);
            onSyncStatus?.('error', e?.message || 'Gagal memuat realtime data');
          }
        }, 1500);
      }
    )
    .subscribe();

  return () => {
    isSubscribed = false;
    if (realtimeDebounceTimer) {
      clearTimeout(realtimeDebounceTimer);
    }
    try {
      client.removeChannel(channel);
    } catch (e) {
      console.warn('Error removing Supabase channel:', e);
    }
  };
}

/**
 * Pemicu manual untuk menarik data paling baru dari Supabase Cloud ke frontend
 */
export async function refreshDatabaseFromSupabase(
  onData: (db: SchemaDatabase) => void,
  onSyncStatus?: (status: SyncStatusType, message?: string) => void
): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client) {
    onSyncStatus?.('offline', 'Kredensial Supabase belum diatur');
    return false;
  }

  try {
    onSyncStatus?.('syncing', 'Menyinkronkan data dari cloud...');
    const fresh = await fetchEntireDatabaseFromSupabase();
    if (fresh) {
      onData(fresh);
      onSyncStatus?.('synced', 'Data cloud berhasil diperbarui');
      return true;
    } else {
      onSyncStatus?.('error', 'Gagal mengambil data dari Supabase');
      return false;
    }
  } catch (err: any) {
    onSyncStatus?.('error', err?.message || 'Kendala koneksi ke server');
    return false;
  }
}

// ========================================================================
// RESET SUPABASE TO ZERO
// ========================================================================

export async function resetSupabaseToZero(): Promise<void> {
  const client = getSupabaseClient();
  
  if (client) {
    const tables = [
      'nilai_siswa',
      'absensi_dan_catatan',
      'tujuan_pembelajaran',
      'period_list',
      'siswa',
      'guru',
      'mapel',
      'kelas'
    ];

    for (const table of tables) {
      try {
        await client.from(table).delete().neq('id', '___non_existent___');
      } catch (e) {
        console.error(`Error deleting from ${table}:`, e);
      }
    }

    try {
      await client.from('config').upsert({
        id: 'main',
        admin_username: 'admin',
        admin_password_key: 'alirsyadsolo',
        active_period_id: '',
        is_seed_initialized: true,
        updated_at: new Date().toISOString()
      });
    } catch (e) {
      console.error('Error resetting config:', e);
    }
  }

  // Also clear localStorage database
  const resetDb: SchemaDatabase = {
    adminUsername: 'admin',
    adminPasswordKey: 'alirsyadsolo',
    activePeriodId: '',
    kelas: [],
    mapel: [],
    siswa: [],
    guru: [],
    periodList: [],
    tujuanPembelajaran: [],
    nilaiSiswa: [],
    absensiDanCatatan: []
  };
  localStorage.setItem('e_raport_db_v1', JSON.stringify(resetDb));
}

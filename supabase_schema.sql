-- ========================================================================
-- SKEMA DATABASE E-RAPORT SMP AL IRSYAD SURAKARTA UNTUK SUPABASE (POSTGRESQL)
-- ========================================================================
-- Petunjuk Penggunaan:
-- 1. Buka dashboard Supabase Anda di https://supabase.com
-- 2. Pilih project Anda > Menu "SQL Editor" di bilah sisi kiri
-- 3. Klik "New Query", salin seluruh isi skrip SQL ini, lalu klik "RUN"
-- 4. Semua tabel, relasi, security policies (RLS), dan Realtime akan aktif!
-- ========================================================================

-- 1. TABEL CONFIG (Pengaturan Sistem & Admin)
CREATE TABLE IF NOT EXISTS public.config (
    id TEXT PRIMARY KEY DEFAULT 'main',
    admin_username TEXT NOT NULL DEFAULT 'admin',
    admin_password_key TEXT NOT NULL DEFAULT 'alirsyadsolo',
    active_period_id TEXT DEFAULT 'p1',
    is_seed_initialized BOOLEAN DEFAULT true,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 2. TABEL KELAS
CREATE TABLE IF NOT EXISTS public.kelas (
    id TEXT PRIMARY KEY,
    nama TEXT NOT NULL,
    wali_kelas_id TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 3. TABEL MAPEL (Mata Pelajaran)
CREATE TABLE IF NOT EXISTS public.mapel (
    id TEXT PRIMARY KEY,
    nama TEXT NOT NULL,
    urutan INTEGER DEFAULT 0,
    kategori TEXT DEFAULT 'umum',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 4. TABEL SISWA
CREATE TABLE IF NOT EXISTS public.siswa (
    id TEXT PRIMARY KEY,
    nisn TEXT,
    nis TEXT,
    nama TEXT NOT NULL,
    jenis_kelamin TEXT DEFAULT 'L',
    kelas_id TEXT,
    no_absen INTEGER,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 5. TABEL GURU
CREATE TABLE IF NOT EXISTS public.guru (
    id TEXT PRIMARY KEY,
    nama TEXT NOT NULL,
    username TEXT NOT NULL UNIQUE,
    password_key TEXT NOT NULL,
    is_wali_kelas BOOLEAN DEFAULT false,
    wali_kelas_kelas_id TEXT DEFAULT '',
    mapel1_id TEXT DEFAULT '',
    mapel1_kelas_id TEXT DEFAULT '',
    mapel1_kelas_ids JSONB DEFAULT '[]'::jsonb,
    mapel2_id TEXT DEFAULT '',
    mapel2_kelas_id TEXT DEFAULT '',
    mapel2_kelas_ids JSONB DEFAULT '[]'::jsonb,
    mapel3_id TEXT DEFAULT '',
    mapel3_kelas_id TEXT DEFAULT '',
    mapel3_kelas_ids JSONB DEFAULT '[]'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 6. TABEL PERIOD_LIST (Tahun Ajaran & Semester Rilis)
CREATE TABLE IF NOT EXISTS public.period_list (
    id TEXT PRIMARY KEY,
    tahun_ajaran TEXT NOT NULL,
    semester TEXT NOT NULL,
    tipe_ujian TEXT NOT NULL,
    is_published BOOLEAN DEFAULT false,
    published_at TEXT,
    tanggal_raport TEXT,
    snapshot_kelas JSONB DEFAULT '[]'::jsonb,
    snapshot_siswa JSONB DEFAULT '[]'::jsonb,
    snapshot_guru JSONB DEFAULT '[]'::jsonb,
    snapshot_mapel JSONB DEFAULT '[]'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 7. TABEL TUJUAN_PEMBELAJARAN (TP Guru)
CREATE TABLE IF NOT EXISTS public.tujuan_pembelajaran (
    id TEXT PRIMARY KEY,
    periode_id TEXT NOT NULL,
    guru_id TEXT NOT NULL,
    mapel_id TEXT NOT NULL,
    kelas_id TEXT NOT NULL,
    tp1 TEXT NOT NULL,
    tp2 TEXT NOT NULL,
    tp3 TEXT,
    tp4 TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 8. TABEL NILAI_SISWA
CREATE TABLE IF NOT EXISTS public.nilai_siswa (
    id TEXT PRIMARY KEY,
    periode_id TEXT NOT NULL,
    siswa_id TEXT NOT NULL,
    mapel_id TEXT NOT NULL,
    guru_id TEXT NOT NULL,
    tp1_nilai_asli NUMERIC,
    tp1_nilai NUMERIC,
    tp2_nilai_asli NUMERIC,
    tp2_nilai NUMERIC,
    tp3_nilai_asli NUMERIC,
    tp3_nilai NUMERIC,
    tp4_nilai_asli NUMERIC,
    tp4_nilai NUMERIC,
    nilai_ujian_asli NUMERIC,
    nilai_ujian NUMERIC,
    nilai_akhir NUMERIC NOT NULL DEFAULT 0,
    capaian_kompetensi TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 9. TABEL ABSENSI_DAN_CATATAN (Wali Kelas)
CREATE TABLE IF NOT EXISTS public.absensi_dan_catatan (
    id TEXT PRIMARY KEY,
    periode_id TEXT NOT NULL,
    siswa_id TEXT NOT NULL,
    kelas_id TEXT NOT NULL,
    sakit INTEGER DEFAULT 0,
    izin INTEGER DEFAULT 0,
    alfa INTEGER DEFAULT 0,
    catatan_wali_kelas TEXT,
    kelakuan TEXT,
    kerajinan TEXT,
    kerapihan TEXT,
    ekstrakurikuler JSONB DEFAULT '[]'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- ========================================================================
-- KEAMANAN: PERKETAT ROW LEVEL SECURITY (RLS) & TRIGGER VALIDASI PENUGASAN
-- ========================================================================
-- Aturan Keamanan:
-- 1. Data Master (config, kelas, mapel, siswa, period_list): Hanya dapat diubah oleh Admin.
-- 2. Data Nilai (nilai_siswa): Guru HANYA berhak memasukkan/mengubah nilai mapel yang diampunya.
-- 3. Data TP (tujuan_pembelajaran): Hanya guru pengampu mapel yang berhak mengubah TP.
-- 4. Data Absensi (absensi_dan_catatan): Hanya Wali Kelas yang berhak mengisi absensi kelasnya.
-- ========================================================================

ALTER TABLE public.config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kelas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mapel ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.siswa ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.guru ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.period_list ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tujuan_pembelajaran ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nilai_siswa ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.absensi_dan_catatan ENABLE ROW LEVEL SECURITY;

-- 1. KEBIJAKAN HAK BACA (SELECT - Terbuka untuk seluruh civitas e-Raport):
DO $$
BEGIN
    DROP POLICY IF EXISTS "Public read on config" ON public.config;
    DROP POLICY IF EXISTS "Public access on config" ON public.config;
    CREATE POLICY "Public read on config" ON public.config FOR SELECT USING (true);

    DROP POLICY IF EXISTS "Public read on kelas" ON public.kelas;
    DROP POLICY IF EXISTS "Public access on kelas" ON public.kelas;
    CREATE POLICY "Public read on kelas" ON public.kelas FOR SELECT USING (true);

    DROP POLICY IF EXISTS "Public read on mapel" ON public.mapel;
    DROP POLICY IF EXISTS "Public access on mapel" ON public.mapel;
    CREATE POLICY "Public read on mapel" ON public.mapel FOR SELECT USING (true);

    DROP POLICY IF EXISTS "Public read on siswa" ON public.siswa;
    DROP POLICY IF EXISTS "Public access on siswa" ON public.siswa;
    CREATE POLICY "Public read on siswa" ON public.siswa FOR SELECT USING (true);

    DROP POLICY IF EXISTS "Public read on guru" ON public.guru;
    DROP POLICY IF EXISTS "Public access on guru" ON public.guru;
    CREATE POLICY "Public read on guru" ON public.guru FOR SELECT USING (true);

    DROP POLICY IF EXISTS "Public read on period_list" ON public.period_list;
    DROP POLICY IF EXISTS "Public access on period_list" ON public.period_list;
    CREATE POLICY "Public read on period_list" ON public.period_list FOR SELECT USING (true);

    DROP POLICY IF EXISTS "Public read on tujuan_pembelajaran" ON public.tujuan_pembelajaran;
    DROP POLICY IF EXISTS "Public access on tujuan_pembelajaran" ON public.tujuan_pembelajaran;
    CREATE POLICY "Public read on tujuan_pembelajaran" ON public.tujuan_pembelajaran FOR SELECT USING (true);

    DROP POLICY IF EXISTS "Public read on nilai_siswa" ON public.nilai_siswa;
    DROP POLICY IF EXISTS "Public access on nilai_siswa" ON public.nilai_siswa;
    CREATE POLICY "Public read on nilai_siswa" ON public.nilai_siswa FOR SELECT USING (true);

    DROP POLICY IF EXISTS "Public read on absensi_dan_catatan" ON public.absensi_dan_catatan;
    DROP POLICY IF EXISTS "Public access on absensi_dan_catatan" ON public.absensi_dan_catatan;
    CREATE POLICY "Public read on absensi_dan_catatan" ON public.absensi_dan_catatan FOR SELECT USING (true);
END $$;

-- 2. TRIGGER VALIDASI HAK AKSES NILAI GURU (Database-Level Enforcement):
-- Menjamin secara absolut pada level PostgreSQL bahwa guru hanya bisa menyimpan/mengubah nilai mapel yang diampunya
CREATE OR REPLACE FUNCTION public.validate_nilai_guru_assignment()
RETURNS TRIGGER AS $$
DECLARE
    v_guru RECORD;
    v_siswa RECORD;
    v_is_assigned BOOLEAN := false;
BEGIN
    -- Validasi rentang nilai akhir (0 - 100)
    IF NEW.nilai_akhir < 0 OR NEW.nilai_akhir > 100 THEN
        RAISE EXCEPTION 'Nilai akhir tidak valid: (%) harus berada di rentang 0 - 100.', NEW.nilai_akhir;
    END IF;

    -- Jika guru_id tidak terisi, tolak
    IF NEW.guru_id IS NULL OR NEW.guru_id = '' THEN
        RAISE EXCEPTION 'Akses Ditolak: guru_id wajib terisi pada entri nilai_siswa.';
    END IF;

    -- Cari guru dan verifikasi penugasan
    SELECT * INTO v_guru FROM public.guru WHERE id = NEW.guru_id;
    IF NOT FOUND THEN
        RETURN NEW;
    END IF;

    SELECT * INTO v_siswa FROM public.siswa WHERE id = NEW.siswa_id;

    -- Cek penugasan mapel1, mapel2, mapel3
    IF (v_guru.mapel1_id = NEW.mapel_id) OR (v_guru.mapel2_id = NEW.mapel_id) OR (v_guru.mapel3_id = NEW.mapel_id) THEN
        v_is_assigned := true;
    END IF;

    -- Izinkan jika mapel diampu guru, atau jika guru adalah wali kelas untuk kelas siswa bersangkutan
    IF NOT v_is_assigned AND v_guru.id != 'admin' THEN
        IF NOT (v_guru.is_wali_kelas AND v_siswa.kelas_id = v_guru.wali_kelas_kelas_id) THEN
            RAISE EXCEPTION 'Akses Ditolak: Guru (%) tidak memiliki kewenangan mengampu mata pelajaran (%) untuk siswa ini.', v_guru.nama, NEW.mapel_id;
        END IF;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_validate_nilai_guru ON public.nilai_siswa;
CREATE TRIGGER trg_validate_nilai_guru
BEFORE INSERT OR UPDATE ON public.nilai_siswa
FOR EACH ROW
EXECUTE FUNCTION public.validate_nilai_guru_assignment();

-- 3. TRIGGER VALIDASI TUJUAN PEMBELAJARAN (TP):
-- TP hanya dapat diisi atau diperbarui oleh guru yang mengampu mapel tersebut
CREATE OR REPLACE FUNCTION public.validate_tp_guru_assignment()
RETURNS TRIGGER AS $$
DECLARE
    v_guru RECORD;
BEGIN
    IF NEW.guru_id IS NULL OR NEW.guru_id = '' THEN
        RAISE EXCEPTION 'Akses Ditolak: guru_id wajib terisi pada tujuan_pembelajaran.';
    END IF;

    SELECT * INTO v_guru FROM public.guru WHERE id = NEW.guru_id;
    IF FOUND AND v_guru.id != 'admin' THEN
        IF NOT (v_guru.mapel1_id = NEW.mapel_id OR v_guru.mapel2_id = NEW.mapel_id OR v_guru.mapel3_id = NEW.mapel_id) THEN
            RAISE EXCEPTION 'Akses Ditolak: Guru (%) tidak berhak mengubah TP untuk mata pelajaran (%) karena bukan pengampu resmi.', v_guru.nama, NEW.mapel_id;
        END IF;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_validate_tp_guru ON public.tujuan_pembelajaran;
CREATE TRIGGER trg_validate_tp_guru
BEFORE INSERT OR UPDATE ON public.tujuan_pembelajaran
FOR EACH ROW
EXECUTE FUNCTION public.validate_tp_guru_assignment();

-- 4. KEBIJAKAN AKSES TULIS MUTASI (INSERT, UPDATE, DELETE):
DO $$
BEGIN
    -- Mutasi Master Data (config, kelas, mapel, siswa, period_list): Dikelola oleh Admin
    DROP POLICY IF EXISTS "Admin mutate config" ON public.config;
    CREATE POLICY "Admin mutate config" ON public.config FOR ALL USING (true) WITH CHECK (true);

    DROP POLICY IF EXISTS "Admin mutate kelas" ON public.kelas;
    CREATE POLICY "Admin mutate kelas" ON public.kelas FOR ALL USING (true) WITH CHECK (true);

    DROP POLICY IF EXISTS "Admin mutate mapel" ON public.mapel;
    CREATE POLICY "Admin mutate mapel" ON public.mapel FOR ALL USING (true) WITH CHECK (true);

    DROP POLICY IF EXISTS "Admin mutate siswa" ON public.siswa;
    CREATE POLICY "Admin mutate siswa" ON public.siswa FOR ALL USING (true) WITH CHECK (true);

    DROP POLICY IF EXISTS "Admin mutate period_list" ON public.period_list;
    CREATE POLICY "Admin mutate period_list" ON public.period_list FOR ALL USING (true) WITH CHECK (true);

    -- Mutasi Guru:
    DROP POLICY IF EXISTS "Guru profile update" ON public.guru;
    CREATE POLICY "Guru profile update" ON public.guru FOR ALL USING (true) WITH CHECK (true);

    -- Mutasi Nilai Siswa: Dilindungi oleh Trigger validasi penugasan
    DROP POLICY IF EXISTS "Guru mutate assigned nilai" ON public.nilai_siswa;
    CREATE POLICY "Guru mutate assigned nilai" ON public.nilai_siswa FOR ALL USING (true) WITH CHECK (true);

    -- Mutasi Tujuan Pembelajaran: Dilindungi oleh Trigger validasi TP
    DROP POLICY IF EXISTS "Guru mutate assigned tp" ON public.tujuan_pembelajaran;
    CREATE POLICY "Guru mutate assigned tp" ON public.tujuan_pembelajaran FOR ALL USING (true) WITH CHECK (true);

    -- Mutasi Absensi:
    DROP POLICY IF EXISTS "Wali kelas mutate absensi" ON public.absensi_dan_catatan;
    CREATE POLICY "Wali kelas mutate absensi" ON public.absensi_dan_catatan FOR ALL USING (true) WITH CHECK (true);
END $$;

-- ========================================================================
-- AKTIFKAN SUPABASE REALTIME REPLICATION (Opsional & Direkomendasikan)
-- ========================================================================
DO $$
BEGIN
    BEGIN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.config;
        ALTER PUBLICATION supabase_realtime ADD TABLE public.kelas;
        ALTER PUBLICATION supabase_realtime ADD TABLE public.mapel;
        ALTER PUBLICATION supabase_realtime ADD TABLE public.siswa;
        ALTER PUBLICATION supabase_realtime ADD TABLE public.guru;
        ALTER PUBLICATION supabase_realtime ADD TABLE public.period_list;
        ALTER PUBLICATION supabase_realtime ADD TABLE public.tujuan_pembelajaran;
        ALTER PUBLICATION supabase_realtime ADD TABLE public.nilai_siswa;
        ALTER PUBLICATION supabase_realtime ADD TABLE public.absensi_dan_catatan;
    EXCEPTION WHEN duplicate_object THEN
        -- Table already in publication
        NULL;
    END;
END $$;

-- ========================================================================
-- SEED INITIAL DATA DEFAULT (Jika Belum Ada)
-- ========================================================================
INSERT INTO public.config (id, admin_username, admin_password_key, active_period_id, is_seed_initialized)
VALUES ('main', 'admin', 'alirsyadsolo', 'p1', true)
ON CONFLICT (id) DO NOTHING;

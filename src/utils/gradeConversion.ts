/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Guru, Kelas, Mapel, NilaiSiswa, PeriodeAkademik, SchemaDatabase, TujuanPembelajaran } from '../types';
import { compareKelasNama, parseKelasInfo } from './kelasOrder';

export interface LocalNilaiGradeInput {
  siswaId: string;
  siswaNama: string;
  tp1NilaiAsli: number | '';
  tp1Nilai: number | '';
  tp2NilaiAsli: number | '';
  tp2Nilai: number | '';
  tp3NilaiAsli?: number | '';
  tp3Nilai?: number | '';
  tp4NilaiAsli?: number | '';
  tp4Nilai?: number | '';
  nilaiUjianAsli: number | '';
  nilaiUjian: number | '';
  nilaiPsts?: number | '';
  nilaiRaportManual?: number | '';
  capaianKompetensi: string;
}

export interface JenjangClassProgress {
  kelasId: string;
  kelasNama: string;
  teacherId: string;
  teacherName: string;
  totalStudents: number;
  completedStudents: number;
  missingStudents: number;
  isComplete: boolean;
  isActiveClass: boolean;
}

export interface JenjangColumnStats {
  key: 'tp1' | 'tp2' | 'tp3' | 'tp4' | 'ujian';
  label: string;
  validCount: number;
  minAsli: number | null;
  maxAsli: number | null;
  isConverted: boolean; // true only if valid.some(v => v < 80) && max > min
}

export interface JenjangEvaluationResult {
  jenjangStr: string;
  totalClasses: number;
  completedClasses: number;
  totalStudents: number;
  completedStudents: number;
  incompleteStudents: number;
  isJenjangComplete: boolean;
  classBreakdown: JenjangClassProgress[];
  columnPools: {
    tp1: (number | '')[];
    tp2: (number | '')[];
    tp3: (number | '')[];
    tp4: (number | '')[];
    ujian: (number | '')[];
  };
  columnStats: JenjangColumnStats[];
  hasTpInJenjang: boolean;
  hasTp3InJenjang: boolean;
  hasTp4InJenjang: boolean;
}

/**
 * Konversi / interpolasi nilai per kolom dari rentang nilai asli [minVal..maxVal] ke [80..95].
 * Hanya mengkatrol jika terdapat minimal 1 nilai valid (> 0) yang < 80 pada pool jenjang.
 * Nilai >= 95 atau <= 0 / '' tidak diubah.
 */
export function getInterpolatedValueForColumn(
  valAsli: number | '',
  allAsliValues: (number | '')[]
): number | '' {
  if (valAsli === '' || valAsli <= 0) return valAsli;
  if (valAsli >= 95) return valAsli;

  const valid = allAsliValues.filter((v): v is number => typeof v === 'number' && v > 0);
  if (valid.length === 0) return valAsli;

  // Apabila tidak ada nilai asli yang dibawah 80 dalam satu jenjang maka jangan dikonversi/dikatrol
  const hasBelow80 = valid.some(v => v < 80);
  if (!hasBelow80) {
    return valAsli;
  }

  const minVal = Math.min(...valid);
  const maxVal = Math.max(...valid);

  if (maxVal === minVal) {
    return valAsli;
  }

  const result = (((valAsli - minVal) * (95 - 80)) / (maxVal - minVal)) + 80;
  return Math.round(result);
}

/**
 * Mencari guru pengampu untuk pasangan kelas + mapel tertentu pada periode aktif.
 */
export function findAssignedTeacherForClassMapel(
  gurus: Guru[],
  kelasId: string,
  mapelId: string,
  isSameMapel: (idA: string, idB: string) => boolean
): Guru | undefined {
  return gurus.find(g => {
    const c1 = g.mapel1KelasIds && g.mapel1KelasIds.length > 0
      ? g.mapel1KelasIds
      : (g.mapel1KelasId ? [g.mapel1KelasId] : []);
    if (g.mapel1Id && isSameMapel(g.mapel1Id, mapelId) && c1.includes(kelasId)) return true;

    const c2 = g.mapel2KelasIds && g.mapel2KelasIds.length > 0
      ? g.mapel2KelasIds
      : (g.mapel2KelasId ? [g.mapel2KelasId] : []);
    if (g.mapel2Id && isSameMapel(g.mapel2Id, mapelId) && c2.includes(kelasId)) return true;

    const c3 = g.mapel3KelasIds && g.mapel3KelasIds.length > 0
      ? g.mapel3KelasIds
      : (g.mapel3KelasId ? [g.mapel3KelasId] : []);
    if (g.mapel3Id && isSameMapel(g.mapel3Id, mapelId) && c3.includes(kelasId)) return true;

    return false;
  });
}

function getRawScoreFromRecord(asli?: number, converted?: number): number | '' {
  if (asli !== undefined && asli !== null) return asli > 0 ? asli : '';
  if (converted !== undefined && converted !== null) return converted > 0 ? converted : '';
  return '';
}

function computeColumnStats(
  key: 'tp1' | 'tp2' | 'tp3' | 'tp4' | 'ujian',
  label: string,
  values: (number | '')[]
): JenjangColumnStats {
  const valid = values.filter((v): v is number => typeof v === 'number' && v > 0);
  if (valid.length === 0) {
    return { key, label, validCount: 0, minAsli: null, maxAsli: null, isConverted: false };
  }
  const minAsli = Math.min(...valid);
  const maxAsli = Math.max(...valid);
  const hasBelow80 = valid.some(v => v < 80);
  return {
    key,
    label,
    validCount: valid.length,
    minAsli,
    maxAsli,
    isConverted: hasBelow80 && maxAsli > minAsli
  };
}

/**
 * Mengumpulkan seluruh nilai asli se-jenjang (menggabungkan state form live kelas aktif
 * dan database tersimpan kelas lain di jenjang yang sama) serta mengevaluasi kelengkapan
 * input nilai untuk 1 mapel 1 jenjang.
 */
export function evaluateJenjangGrades(params: {
  db: SchemaDatabase;
  activePeriod: PeriodeAkademik;
  activeMapelId: string;
  activeKelasId: string;
  activeKelasNama: string;
  activeGrades: LocalNilaiGradeInput[];
  activeTPs: TujuanPembelajaran | null;
}): JenjangEvaluationResult {
  const { db, activePeriod, activeMapelId, activeKelasId, activeKelasNama, activeGrades, activeTPs } = params;

  const allKelas: Kelas[] = (activePeriod.snapshotKelas?.length ? activePeriod.snapshotKelas : db.kelas) || [];
  const allSiswa = (activePeriod.snapshotSiswa?.length ? activePeriod.snapshotSiswa : db.siswa) || [];
  const allGuru = (activePeriod.snapshotGuru?.length ? activePeriod.snapshotGuru : db.guru) || [];
  const allMapel: Mapel[] = (activePeriod.snapshotMapel?.length ? activePeriod.snapshotMapel : db.mapel) || [];

  const activeInfo = parseKelasInfo(activeKelasNama);
  const jenjangStr = activeInfo.jenjangStr;

  const isSameMapel = (idA: string, idB: string): boolean => {
    if (!idA || !idB) return false;
    if (idA === idB) return true;
    const mA = allMapel.find(m => m.id === idA) || db.mapel.find(m => m.id === idA);
    const mB = allMapel.find(m => m.id === idB) || db.mapel.find(m => m.id === idB);
    return Boolean(mA && mB && mA.nama.trim().toLowerCase() === mB.nama.trim().toLowerCase());
  };

  // Semua kelas dalam 1 jenjang yang sama
  const sameJenjangClasses = allKelas
    .filter(k => {
      const kInfo = parseKelasInfo(k.nama);
      if (activeInfo.jenjangNum !== 999) {
        return kInfo.jenjangNum === activeInfo.jenjangNum;
      }
      return k.id === activeKelasId;
    })
    .sort((a, b) => compareKelasNama(a.nama, b.nama));

  // Filter nilai pada periode aktif & mapel ini (lookup map untuk efisiensi)
  const periodMapelGrades = new Map<string, NilaiSiswa>();
  for (const n of db.nilaiSiswa) {
    if (n.periodeId === activePeriod.id && isSameMapel(n.mapelId, activeMapelId)) {
      // Prefer exact mapelId match if somehow duplicates exist
      const existing = periodMapelGrades.get(n.siswaId);
      if (!existing || n.mapelId === activeMapelId) {
        periodMapelGrades.set(n.siswaId, n);
      }
    }
  }

  // Lookup live grades map untuk kelas aktif
  const activeGradeBySiswa = new Map<string, LocalNilaiGradeInput>();
  for (const g of activeGrades) {
    activeGradeBySiswa.set(g.siswaId, g);
  }

  // Helper mencari TP kelas/jenjang
  const findClassTP = (kelasObj: Kelas, assignedTeacherId?: string): TujuanPembelajaran | null => {
    if (kelasObj.id === activeKelasId && activeTPs) {
      return activeTPs;
    }
    const candidates = db.tujuanPembelajaran.filter(t => {
      if (t.periodeId && t.periodeId !== activePeriod.id) return false;
      if (!isSameMapel(t.mapelId, activeMapelId)) return false;

      const tKelasInfo = parseKelasInfo(t.kelasId);
      const tKelasObj = allKelas.find(k => k.id === t.kelasId);
      const matchesJenjang =
        t.kelasId === jenjangStr ||
        t.kelasId === kelasObj.id ||
        (activeInfo.jenjangNum !== 999 && tKelasInfo.jenjangNum === activeInfo.jenjangNum) ||
        (tKelasObj && activeInfo.jenjangNum !== 999 && parseKelasInfo(tKelasObj.nama).jenjangNum === activeInfo.jenjangNum);

      return matchesJenjang && Boolean(t.tp1?.trim() || t.tp2?.trim());
    });

    if (candidates.length === 0) return null;
    if (assignedTeacherId) {
      const byTeacher = candidates.find(t => t.guruId === assignedTeacherId && t.kelasId === kelasObj.id)
        || candidates.find(t => t.guruId === assignedTeacherId);
      if (byTeacher) return byTeacher;
    }
    return candidates.find(t => t.kelasId === kelasObj.id) || candidates[0];
  };

  const tp1Pool: (number | '')[] = [];
  const tp2Pool: (number | '')[] = [];
  const tp3Pool: (number | '')[] = [];
  const tp4Pool: (number | '')[] = [];
  const ujianPool: (number | '')[] = [];

  const classBreakdown: JenjangClassProgress[] = [];
  let hasTpInJenjang = Boolean(activeTPs);
  let hasTp3InJenjang = Boolean(activeTPs?.tp3);
  let hasTp4InJenjang = Boolean(activeTPs?.tp4);

  for (const kelasObj of sameJenjangClasses) {
    const studentsInClass = allSiswa.filter(s => s.kelasId === kelasObj.id);
    if (studentsInClass.length === 0) continue;

    const assignedTeacher = findAssignedTeacherForClassMapel(allGuru, kelasObj.id, activeMapelId, isSameMapel);
    const classTP = findClassTP(kelasObj, assignedTeacher?.id);

    if (classTP) {
      hasTpInJenjang = true;
      if (classTP.tp3?.trim()) hasTp3InJenjang = true;
      if (classTP.tp4?.trim()) hasTp4InJenjang = true;
    }

    let completedInClass = 0;
    const isActiveClass = kelasObj.id === activeKelasId;

    for (const student of studentsInClass) {
      let tp1: number | '' = '';
      let tp2: number | '' = '';
      let tp3: number | '' = '';
      let tp4: number | '' = '';
      let ujian: number | '' = '';
      let nilaiAkhir = 0;
      let nilaiRaportManual: number | '' = '';

      if (isActiveClass && activeGradeBySiswa.has(student.id)) {
        const g = activeGradeBySiswa.get(student.id)!;
        tp1 = typeof g.tp1NilaiAsli === 'number' && g.tp1NilaiAsli > 0 ? g.tp1NilaiAsli : '';
        tp2 = typeof g.tp2NilaiAsli === 'number' && g.tp2NilaiAsli > 0 ? g.tp2NilaiAsli : '';
        tp3 = typeof g.tp3NilaiAsli === 'number' && g.tp3NilaiAsli > 0 ? g.tp3NilaiAsli : '';
        tp4 = typeof g.tp4NilaiAsli === 'number' && g.tp4NilaiAsli > 0 ? g.tp4NilaiAsli : '';
        ujian = typeof g.nilaiUjianAsli === 'number' && g.nilaiUjianAsli > 0 ? g.nilaiUjianAsli : '';
        nilaiRaportManual = typeof g.nilaiRaportManual === 'number' && g.nilaiRaportManual > 0 ? g.nilaiRaportManual : '';
      } else {
        const rec = periodMapelGrades.get(student.id);
        if (rec) {
          tp1 = getRawScoreFromRecord(rec.tp1NilaiAsli, rec.tp1Nilai);
          tp2 = getRawScoreFromRecord(rec.tp2NilaiAsli, rec.tp2Nilai);
          tp3 = getRawScoreFromRecord(rec.tp3NilaiAsli, rec.tp3Nilai);
          tp4 = getRawScoreFromRecord(rec.tp4NilaiAsli, rec.tp4Nilai);
          ujian = getRawScoreFromRecord(rec.nilaiUjianAsli, rec.nilaiUjian);
          nilaiAkhir = typeof rec.nilaiAkhir === 'number' ? rec.nilaiAkhir : 0;
        }
      }

      tp1Pool.push(tp1);
      tp2Pool.push(tp2);
      tp3Pool.push(tp3);
      tp4Pool.push(tp4);
      ujianPool.push(ujian);

      // Cek kelengkapan nilai siswa ini
      let isStudentComplete = false;
      if (classTP) {
        const hasTp1 = typeof tp1 === 'number' && tp1 > 0;
        const hasTp2 = typeof tp2 === 'number' && tp2 > 0;
        const hasTp3 = !classTP.tp3?.trim() || (typeof tp3 === 'number' && tp3 > 0);
        const hasTp4 = !classTP.tp4?.trim() || (typeof tp4 === 'number' && tp4 > 0);
        const hasUjian = typeof ujian === 'number' && ujian > 0;
        isStudentComplete = hasTp1 && hasTp2 && hasTp3 && hasTp4 && hasUjian;
      } else {
        isStudentComplete =
          (typeof ujian === 'number' && ujian > 0) ||
          (typeof nilaiRaportManual === 'number' && nilaiRaportManual > 0) ||
          nilaiAkhir > 0;
      }

      if (isStudentComplete) {
        completedInClass++;
      }
    }

    classBreakdown.push({
      kelasId: kelasObj.id,
      kelasNama: kelasObj.nama,
      teacherId: assignedTeacher?.id || '',
      teacherName: assignedTeacher?.nama || 'Belum ditentukan',
      totalStudents: studentsInClass.length,
      completedStudents: completedInClass,
      missingStudents: studentsInClass.length - completedInClass,
      isComplete: completedInClass === studentsInClass.length,
      isActiveClass
    });
  }

  const totalClasses = classBreakdown.length;
  const completedClasses = classBreakdown.filter(c => c.isComplete).length;
  const totalStudents = classBreakdown.reduce((sum, c) => sum + c.totalStudents, 0);
  const completedStudents = classBreakdown.reduce((sum, c) => sum + c.completedStudents, 0);
  const incompleteStudents = totalStudents - completedStudents;
  const isJenjangComplete = totalStudents > 0 && incompleteStudents === 0;

  const columnStats: JenjangColumnStats[] = [
    computeColumnStats('tp1', 'TP 1', tp1Pool),
    computeColumnStats('tp2', 'TP 2', tp2Pool),
  ];
  if (hasTp3InJenjang) {
    columnStats.push(computeColumnStats('tp3', 'TP 3', tp3Pool));
  }
  if (hasTp4InJenjang) {
    columnStats.push(computeColumnStats('tp4', 'TP 4', tp4Pool));
  }
  columnStats.push(computeColumnStats('ujian', 'Ujian', ujianPool));

  return {
    jenjangStr,
    totalClasses,
    completedClasses,
    totalStudents,
    completedStudents,
    incompleteStudents,
    isJenjangComplete,
    classBreakdown,
    columnPools: {
      tp1: tp1Pool,
      tp2: tp2Pool,
      tp3: tp3Pool,
      tp4: tp4Pool,
      ujian: ujianPool,
    },
    columnStats,
    hasTpInJenjang,
    hasTp3InJenjang,
    hasTp4InJenjang
  };
}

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

export interface ClassColumnStats {
  key: 'tp1' | 'tp2' | 'tp3' | 'tp4' | 'ujian';
  label: string;
  validCount: number;
  minAsli: number | null;
  maxAsli: number | null;
  isConverted: boolean; // true only if valid.some(v => v < 80) && max > min
}

export interface ClassEvaluationResult {
  kelasId: string;
  kelasNama: string;
  totalStudents: number;
  completedStudents: number;
  columnPools: {
    tp1: (number | '')[];
    tp2: (number | '')[];
    tp3: (number | '')[];
    tp4: (number | '')[];
    ujian: (number | '')[];
  };
  columnStats: ClassColumnStats[];
}

export interface ColumnConversionDiffItem {
  key: 'tp1' | 'tp2' | 'tp3' | 'tp4' | 'ujian';
  label: string;
  asli: number;
  storedConverted: number;
  classConverted: number;
}

export interface StudentPerClassDiff {
  siswaId: string;
  siswaNama: string;
  nis: string;
  storedNilaiAkhir: number;
  classNilaiAkhir: number;
  columns: ColumnConversionDiffItem[];
}

export interface ClassPerJenjangConversionDiff {
  kelasId: string;
  kelasNama: string;
  jenjangStr: string;
  mapelId: string;
  mapelNama: string;
  teacherId: string;
  teacherName: string;
  totalStudentsInClass: number;
  affectedStudents: StudentPerClassDiff[];
  classStats: ClassColumnStats[];
  updatedRecords: NilaiSiswa[];
}

/**
 * Konversi / interpolasi nilai per kolom dari rentang nilai asli [minVal..maxVal] ke [80..95]
 * dalam lingkup 1 kelas.
 * Hanya mengkatrol jika terdapat minimal 1 nilai valid (> 0) yang < 80 pada pool kelas tersebut.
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

  // Apabila tidak ada nilai asli yang di bawah 80 dalam kelas tersebut maka jangan dikonversi/dikatrol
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

function computeColumnStats(
  key: 'tp1' | 'tp2' | 'tp3' | 'tp4' | 'ujian',
  label: string,
  values: (number | '')[]
): ClassColumnStats {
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
 * Menghitung statistik & pool nilai asli khusus untuk 1 kelas aktif.
 */
export function evaluateClassGrades(params: {
  kelasId: string;
  kelasNama: string;
  activeGrades: LocalNilaiGradeInput[];
  activeTPs: TujuanPembelajaran | null;
}): ClassEvaluationResult {
  const { kelasId, kelasNama, activeGrades, activeTPs } = params;

  const tp1Pool = activeGrades.map(g => (typeof g.tp1NilaiAsli === 'number' && g.tp1NilaiAsli > 0 ? g.tp1NilaiAsli : ''));
  const tp2Pool = activeGrades.map(g => (typeof g.tp2NilaiAsli === 'number' && g.tp2NilaiAsli > 0 ? g.tp2NilaiAsli : ''));
  const tp3Pool = activeGrades.map(g => (typeof g.tp3NilaiAsli === 'number' && g.tp3NilaiAsli > 0 ? g.tp3NilaiAsli : ''));
  const tp4Pool = activeGrades.map(g => (typeof g.tp4NilaiAsli === 'number' && g.tp4NilaiAsli > 0 ? g.tp4NilaiAsli : ''));
  const ujianPool = activeGrades.map(g => (typeof g.nilaiUjianAsli === 'number' && g.nilaiUjianAsli > 0 ? g.nilaiUjianAsli : ''));

  let completedStudents = 0;
  for (const g of activeGrades) {
    const hasTp1 = typeof g.tp1NilaiAsli === 'number' && g.tp1NilaiAsli > 0;
    const hasTp2 = typeof g.tp2NilaiAsli === 'number' && g.tp2NilaiAsli > 0;
    const hasTp3 = !activeTPs?.tp3?.trim() || (typeof g.tp3NilaiAsli === 'number' && g.tp3NilaiAsli > 0);
    const hasTp4 = !activeTPs?.tp4?.trim() || (typeof g.tp4NilaiAsli === 'number' && g.tp4NilaiAsli > 0);
    const hasUjian = typeof g.nilaiUjianAsli === 'number' && g.nilaiUjianAsli > 0;
    const hasManual = typeof g.nilaiRaportManual === 'number' && g.nilaiRaportManual > 0;

    if (activeTPs) {
      if (hasTp1 && hasTp2 && hasTp3 && hasTp4 && hasUjian) completedStudents++;
    } else if (hasUjian || hasManual) {
      completedStudents++;
    }
  }

  const columnStats: ClassColumnStats[] = [
    computeColumnStats('tp1', 'TP 1', tp1Pool),
    computeColumnStats('tp2', 'TP 2', tp2Pool),
  ];
  if (activeTPs?.tp3 || tp3Pool.some(v => typeof v === 'number' && v > 0)) {
    columnStats.push(computeColumnStats('tp3', 'TP 3', tp3Pool));
  }
  if (activeTPs?.tp4 || tp4Pool.some(v => typeof v === 'number' && v > 0)) {
    columnStats.push(computeColumnStats('tp4', 'TP 4', tp4Pool));
  }
  columnStats.push(computeColumnStats('ujian', 'Ujian', ujianPool));

  return {
    kelasId,
    kelasNama,
    totalStudents: activeGrades.length,
    completedStudents,
    columnPools: {
      tp1: tp1Pool,
      tp2: tp2Pool,
      tp3: tp3Pool,
      tp4: tp4Pool,
      ujian: ujianPool,
    },
    columnStats,
  };
}

/**
 * Menerapkan konversi nilai berbasis min–max lingkup kelas ke seluruh baris siswa di kelas aktif.
 */
export function applyClassConversionToGrades(baseGrades: LocalNilaiGradeInput[]): LocalNilaiGradeInput[] {
  const tp1Pool = baseGrades.map(g => (typeof g.tp1NilaiAsli === 'number' && g.tp1NilaiAsli > 0 ? g.tp1NilaiAsli : ''));
  const tp2Pool = baseGrades.map(g => (typeof g.tp2NilaiAsli === 'number' && g.tp2NilaiAsli > 0 ? g.tp2NilaiAsli : ''));
  const tp3Pool = baseGrades.map(g => (typeof g.tp3NilaiAsli === 'number' && g.tp3NilaiAsli > 0 ? g.tp3NilaiAsli : ''));
  const tp4Pool = baseGrades.map(g => (typeof g.tp4NilaiAsli === 'number' && g.tp4NilaiAsli > 0 ? g.tp4NilaiAsli : ''));
  const ujianPool = baseGrades.map(g => (typeof g.nilaiUjianAsli === 'number' && g.nilaiUjianAsli > 0 ? g.nilaiUjianAsli : ''));

  return baseGrades.map(g => ({
    ...g,
    tp1Nilai: getInterpolatedValueForColumn(g.tp1NilaiAsli, tp1Pool),
    tp2Nilai: getInterpolatedValueForColumn(g.tp2NilaiAsli, tp2Pool),
    tp3Nilai: g.tp3NilaiAsli !== undefined ? getInterpolatedValueForColumn(g.tp3NilaiAsli, tp3Pool) : undefined,
    tp4Nilai: g.tp4NilaiAsli !== undefined ? getInterpolatedValueForColumn(g.tp4NilaiAsli, tp4Pool) : undefined,
    nilaiUjian: getInterpolatedValueForColumn(g.nilaiUjianAsli, ujianPool),
  }));
}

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

/**
 * Mendeteksi apakah nilai tersimpan di database untuk 1 kelas & 1 mapel
 * berbeda dari hasil konversi per kelas (misalnya karena sebelumnya disimpan menggunakan
 * konversi per jenjang), sehingga membutuhkan persetujuan guru/admin untuk disesuaikan ke konversi per kelas.
 */
export function detectClassPerJenjangConversionDiff(params: {
  db: SchemaDatabase;
  activePeriod: PeriodeAkademik;
  mapelId: string;
  kelasId: string;
  kelasNama: string;
  activeTPs?: TujuanPembelajaran | null;
}): ClassPerJenjangConversionDiff | null {
  const { db, activePeriod, mapelId, kelasId, kelasNama, activeTPs } = params;

  const allSiswa = (activePeriod.snapshotSiswa?.length ? activePeriod.snapshotSiswa : db.siswa) || [];
  const allMapel: Mapel[] = (activePeriod.snapshotMapel?.length ? activePeriod.snapshotMapel : db.mapel) || [];
  const allGuru: Guru[] = (activePeriod.snapshotGuru?.length ? activePeriod.snapshotGuru : db.guru) || [];
  const allKelas: Kelas[] = (activePeriod.snapshotKelas?.length ? activePeriod.snapshotKelas : db.kelas) || [];

  const isSameMapel = (idA: string, idB: string): boolean => {
    if (!idA || !idB) return false;
    if (idA === idB) return true;
    const mA = allMapel.find(m => m.id === idA) || db.mapel.find(m => m.id === idA);
    const mB = allMapel.find(m => m.id === idB) || db.mapel.find(m => m.id === idB);
    return Boolean(mA && mB && mA.nama.trim().toLowerCase() === mB.nama.trim().toLowerCase());
  };

  const studentsInClass = allSiswa
    .filter(s => s.kelasId === kelasId)
    .sort((a, b) => {
      const noA = a.noAbsen !== undefined && a.noAbsen !== null ? a.noAbsen : 999999;
      const noB = b.noAbsen !== undefined && b.noAbsen !== null ? b.noAbsen : 999999;
      if (noA !== noB) return noA - noB;
      return a.nama.localeCompare(b.nama);
    });

  if (studentsInClass.length === 0) return null;

  const savedByStudent = new Map<string, NilaiSiswa>();
  for (const student of studentsInClass) {
    const exactId = `${activePeriod.id}_${student.id}_${mapelId}`;
    const exactRec = db.nilaiSiswa.find(n => n.id === exactId);
    if (exactRec) {
      savedByStudent.set(student.id, exactRec);
      continue;
    }
    const fallbackRec = db.nilaiSiswa.find(
      n => n.siswaId === student.id && n.periodeId === activePeriod.id && isSameMapel(n.mapelId, mapelId)
    );
    if (fallbackRec) {
      savedByStudent.set(student.id, fallbackRec);
    }
  }

  if (savedByStudent.size === 0) return null;

  // Lookup PSTS period if PSAS1/PSAT
  let pstsPeriodId: string | null = null;
  if (activePeriod.tipeUjian === 'PSAS1' || activePeriod.tipeUjian === 'PSAT') {
    const targetTipe = activePeriod.tipeUjian === 'PSAS1' ? 'PSTS1' : 'PSTS2';
    const targetPeriod = db.periodList.find(
      p => p.tahunAjaran === activePeriod.tahunAjaran && p.semester === activePeriod.semester && p.tipeUjian === targetTipe
    );
    if (targetPeriod) pstsPeriodId = targetPeriod.id;
  }

  const jenjangStr = parseKelasInfo(kelasNama).jenjangStr;

  // Resolve TP for this class/mapel if not provided
  let resolvedTP = activeTPs ?? null;
  if (!resolvedTP) {
    const assignedTeacher = findAssignedTeacherForClassMapel(allGuru, kelasId, mapelId, isSameMapel);
    resolvedTP =
      db.tujuanPembelajaran.find(t => {
        if (t.periodeId && t.periodeId !== activePeriod.id) return false;
        if (!isSameMapel(t.mapelId, mapelId)) return false;
        const tKelasObj = allKelas.find(k => k.id === t.kelasId);
        const matchesClassOrJenjang =
          t.kelasId === kelasId ||
          t.kelasId === jenjangStr ||
          parseKelasInfo(t.kelasId).jenjangStr === jenjangStr ||
          (tKelasObj ? parseKelasInfo(tKelasObj.nama).jenjangStr === jenjangStr : false);
        if (!matchesClassOrJenjang) return false;
        return assignedTeacher ? t.guruId === assignedTeacher.id : true;
      }) || null;
  }

  // Build raw pools ONLY from this class's saved Asli scores
  const tp1Pool: (number | '')[] = [];
  const tp2Pool: (number | '')[] = [];
  const tp3Pool: (number | '')[] = [];
  const tp4Pool: (number | '')[] = [];
  const ujianPool: (number | '')[] = [];

  for (const student of studentsInClass) {
    const rec = savedByStudent.get(student.id);
    if (!rec) continue;
    tp1Pool.push(typeof rec.tp1NilaiAsli === 'number' && rec.tp1NilaiAsli > 0 ? rec.tp1NilaiAsli : '');
    tp2Pool.push(typeof rec.tp2NilaiAsli === 'number' && rec.tp2NilaiAsli > 0 ? rec.tp2NilaiAsli : '');
    tp3Pool.push(typeof rec.tp3NilaiAsli === 'number' && rec.tp3NilaiAsli > 0 ? rec.tp3NilaiAsli : '');
    tp4Pool.push(typeof rec.tp4NilaiAsli === 'number' && rec.tp4NilaiAsli > 0 ? rec.tp4NilaiAsli : '');
    ujianPool.push(typeof rec.nilaiUjianAsli === 'number' && rec.nilaiUjianAsli > 0 ? rec.nilaiUjianAsli : '');
  }

  const affectedStudents: StudentPerClassDiff[] = [];
  const updatedRecords: NilaiSiswa[] = [];

  for (const student of studentsInClass) {
    const rec = savedByStudent.get(student.id);
    if (!rec) continue;

    const rawTp1 = typeof rec.tp1NilaiAsli === 'number' && rec.tp1NilaiAsli > 0 ? rec.tp1NilaiAsli : '';
    const rawTp2 = typeof rec.tp2NilaiAsli === 'number' && rec.tp2NilaiAsli > 0 ? rec.tp2NilaiAsli : '';
    const rawTp3 = typeof rec.tp3NilaiAsli === 'number' && rec.tp3NilaiAsli > 0 ? rec.tp3NilaiAsli : '';
    const rawTp4 = typeof rec.tp4NilaiAsli === 'number' && rec.tp4NilaiAsli > 0 ? rec.tp4NilaiAsli : '';
    const rawUjian = typeof rec.nilaiUjianAsli === 'number' && rec.nilaiUjianAsli > 0 ? rec.nilaiUjianAsli : '';

    const classTp1 = rawTp1 !== '' ? getInterpolatedValueForColumn(rawTp1, tp1Pool) : '';
    const classTp2 = rawTp2 !== '' ? getInterpolatedValueForColumn(rawTp2, tp2Pool) : '';
    const classTp3 = rawTp3 !== '' ? getInterpolatedValueForColumn(rawTp3, tp3Pool) : '';
    const classTp4 = rawTp4 !== '' ? getInterpolatedValueForColumn(rawTp4, tp4Pool) : '';
    const classUjian = rawUjian !== '' ? getInterpolatedValueForColumn(rawUjian, ujianPool) : '';

    const colsDiff: ColumnConversionDiffItem[] = [];

    if (typeof rawTp1 === 'number' && typeof classTp1 === 'number') {
      const stored = typeof rec.tp1Nilai === 'number' ? rec.tp1Nilai : 0;
      if (stored !== classTp1) {
        colsDiff.push({ key: 'tp1', label: 'TP 1', asli: rawTp1, storedConverted: stored, classConverted: classTp1 });
      }
    }
    if (typeof rawTp2 === 'number' && typeof classTp2 === 'number') {
      const stored = typeof rec.tp2Nilai === 'number' ? rec.tp2Nilai : 0;
      if (stored !== classTp2) {
        colsDiff.push({ key: 'tp2', label: 'TP 2', asli: rawTp2, storedConverted: stored, classConverted: classTp2 });
      }
    }
    if (typeof rawTp3 === 'number' && typeof classTp3 === 'number') {
      const stored = typeof rec.tp3Nilai === 'number' ? rec.tp3Nilai : 0;
      if (stored !== classTp3) {
        colsDiff.push({ key: 'tp3', label: 'TP 3', asli: rawTp3, storedConverted: stored, classConverted: classTp3 });
      }
    }
    if (typeof rawTp4 === 'number' && typeof classTp4 === 'number') {
      const stored = typeof rec.tp4Nilai === 'number' ? rec.tp4Nilai : 0;
      if (stored !== classTp4) {
        colsDiff.push({ key: 'tp4', label: 'TP 4', asli: rawTp4, storedConverted: stored, classConverted: classTp4 });
      }
    }
    if (typeof rawUjian === 'number' && typeof classUjian === 'number') {
      const stored = typeof rec.nilaiUjian === 'number' ? rec.nilaiUjian : 0;
      if (stored !== classUjian) {
        colsDiff.push({ key: 'ujian', label: 'Ujian', asli: rawUjian, storedConverted: stored, classConverted: classUjian });
      }
    }

    if (colsDiff.length === 0) continue;

    // Recalculate Nilai Akhir with per-class converted values
    const nextTp1 = typeof classTp1 === 'number' ? classTp1 : (rec.tp1Nilai ?? 0);
    const nextTp2 = typeof classTp2 === 'number' ? classTp2 : (rec.tp2Nilai ?? 0);
    const nextTp3 = rec.tp3NilaiAsli !== undefined || rec.tp3Nilai !== undefined
      ? (typeof classTp3 === 'number' ? classTp3 : (rec.tp3Nilai ?? 0))
      : undefined;
    const nextTp4 = rec.tp4NilaiAsli !== undefined || rec.tp4Nilai !== undefined
      ? (typeof classTp4 === 'number' ? classTp4 : (rec.tp4Nilai ?? 0))
      : undefined;
    const nextUjian = typeof classUjian === 'number' ? classUjian : (rec.nilaiUjian ?? 0);

    const validScores: number[] = [];
    if (nextTp1 > 0) validScores.push(nextTp1);
    if (nextTp2 > 0) validScores.push(nextTp2);
    if ((resolvedTP?.tp3 || (typeof rec.tp3NilaiAsli === 'number' && rec.tp3NilaiAsli > 0)) && typeof nextTp3 === 'number' && nextTp3 > 0) {
      validScores.push(nextTp3);
    }
    if ((resolvedTP?.tp4 || (typeof rec.tp4NilaiAsli === 'number' && rec.tp4NilaiAsli > 0)) && typeof nextTp4 === 'number' && nextTp4 > 0) {
      validScores.push(nextTp4);
    }
    if (pstsPeriodId) {
      const pstsRec = db.nilaiSiswa.find(n => n.id === `${pstsPeriodId}_${student.id}_${mapelId}`);
      if (pstsRec && typeof pstsRec.nilaiAkhir === 'number' && pstsRec.nilaiAkhir > 0) {
        validScores.push(pstsRec.nilaiAkhir);
      }
    }
    if (nextUjian > 0) validScores.push(nextUjian);

    const nextAkhir = validScores.length > 0
      ? Math.round(validScores.reduce((a, b) => a + b, 0) / validScores.length)
      : rec.nilaiAkhir;

    affectedStudents.push({
      siswaId: student.id,
      siswaNama: student.nama,
      nis: student.nis || '-',
      storedNilaiAkhir: rec.nilaiAkhir,
      classNilaiAkhir: nextAkhir,
      columns: colsDiff,
    });

    updatedRecords.push({
      ...rec,
      tp1Nilai: nextTp1,
      tp2Nilai: nextTp2,
      tp3Nilai: nextTp3,
      tp4Nilai: nextTp4,
      nilaiUjian: nextUjian,
      nilaiAkhir: nextAkhir,
    });
  }

  if (affectedStudents.length === 0) return null;

  const mapelObj = allMapel.find(m => m.id === mapelId) || db.mapel.find(m => m.id === mapelId);
  const teacher = findAssignedTeacherForClassMapel(allGuru, kelasId, mapelId, isSameMapel);

  const classStats: ClassColumnStats[] = [
    computeColumnStats('tp1', 'TP 1', tp1Pool),
    computeColumnStats('tp2', 'TP 2', tp2Pool),
  ];
  if (tp3Pool.some(v => typeof v === 'number' && v > 0)) {
    classStats.push(computeColumnStats('tp3', 'TP 3', tp3Pool));
  }
  if (tp4Pool.some(v => typeof v === 'number' && v > 0)) {
    classStats.push(computeColumnStats('tp4', 'TP 4', tp4Pool));
  }
  classStats.push(computeColumnStats('ujian', 'Ujian', ujianPool));

  return {
    kelasId,
    kelasNama,
    jenjangStr,
    mapelId,
    mapelNama: mapelObj?.nama || '-',
    teacherId: teacher?.id || '',
    teacherName: teacher?.nama || 'Belum ditentukan',
    totalStudentsInClass: studentsInClass.length,
    affectedStudents,
    classStats,
    updatedRecords,
  };
}

/**
 * Mendeteksi seluruh pasangan kelas & mapel di periode aktif yang masih menyimpan
 * nilai hasil konversi per jenjang dan berbeda dari konversi per kelas.
 */
export function detectAllPerJenjangConversionDiffs(
  db: SchemaDatabase,
  activePeriod: PeriodeAkademik | undefined
): ClassPerJenjangConversionDiff[] {
  if (!activePeriod) return [];

  const allKelas: Kelas[] = [...((activePeriod.snapshotKelas?.length ? activePeriod.snapshotKelas : db.kelas) || [])]
    .sort((a, b) => compareKelasNama(a.nama, b.nama));
  const allMapel: Mapel[] = (activePeriod.snapshotMapel?.length ? activePeriod.snapshotMapel : db.mapel) || [];

  const results: ClassPerJenjangConversionDiff[] = [];

  for (const kelas of allKelas) {
    for (const mapel of allMapel) {
      const diff = detectClassPerJenjangConversionDiff({
        db,
        activePeriod,
        mapelId: mapel.id,
        kelasId: kelas.id,
        kelasNama: kelas.nama,
      });
      if (diff) {
        results.push(diff);
      }
    }
  }

  return results;
}

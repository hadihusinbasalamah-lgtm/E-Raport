/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo } from 'react';
import * as XLSX from 'xlsx';
import { SchemaDatabase, NilaiSiswa, formatTipeUjian, Siswa, Kelas, Mapel, Guru } from '../types';
import { compareKelasNama, sortKelasList, parseKelasInfo } from '../utils/kelasOrder';
import { getSubjectPriority, sortAndDistributeMapel } from '../utils/mapelOrder';
import { detectAllPerJenjangConversionDiffs, ClassPerJenjangConversionDiff } from '../utils/gradeConversion';
import { 
  CheckSquare, FileSpreadsheet, Download, Printer, Search, Filter, 
  Users, BookOpen, GraduationCap, CheckCircle2, AlertTriangle, Clock, 
  ChevronDown, ChevronUp, Eye, EyeOff, Sparkles, ArrowRight, Info, 
  Layers, RefreshCw, BarChart2, ShieldCheck, ArrowUpDown, Award, X, Loader2, Check, Trash2
} from 'lucide-react';

interface AdminCekNilaiProps {
  db: SchemaDatabase;
  onUpdate?: (updatedDb: SchemaDatabase) => void | Promise<any>;
  onNavigateToTab?: (tabId: string) => void;
}

export function AdminCekNilai({ db, onUpdate, onNavigateToTab }: AdminCekNilaiProps) {
  const activePeriod = db.periodList.find(p => p.id === db.activePeriodId);

  // Data resolution with fallback to master
  const currentKelas: Kelas[] = useMemo(() => {
    const list = activePeriod?.snapshotKelas || db.kelas || [];
    return sortKelasList([...list]);
  }, [activePeriod, db.kelas]);

  const currentMapels: Mapel[] = useMemo(() => {
    return activePeriod?.snapshotMapel || db.mapel || [];
  }, [activePeriod, db.mapel]);

  const currentSiswa: Siswa[] = useMemo(() => {
    return activePeriod?.snapshotSiswa || db.siswa || [];
  }, [activePeriod, db.siswa]);

  const currentGurus: Guru[] = useMemo(() => {
    return activePeriod?.snapshotGuru || db.guru || [];
  }, [activePeriod, db.guru]);

  const allNilai: NilaiSiswa[] = db.nilaiSiswa || [];
  const allTPs = db.tujuanPembelajaran || [];

  // Filter States
  const [selectedTingkat, setSelectedTingkat] = useState<string>('ALL'); // ALL, 7, 8, 9
  const [selectedKelasId, setSelectedKelasId] = useState<string>(() => {
    return currentKelas.length > 0 ? currentKelas[0].id : '';
  });
  const [selectedMapelId, setSelectedMapelId] = useState<string>(() => {
    return currentMapels.length > 0 ? currentMapels[0].id : '';
  });
  const [viewMode, setViewMode] = useState<'both' | 'asli' | 'konversi'>('both');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'GRADED' | 'UNGRADED'>('ALL');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [activeTabSubView, setActiveTabSubView] = useState<'detail' | 'matriks' | 'paralel'>('detail');

  // Parallel Jenjang Report States
  const availableJenjangList = useMemo(() => {
    const map = new Map<string, { num: number; str: string }>();
    currentKelas.forEach(k => {
      const info = parseKelasInfo(k.nama);
      if (info.jenjangNum !== 999) {
        map.set(String(info.jenjangNum), { num: info.jenjangNum, str: info.jenjangStr });
      }
    });
    if (map.size === 0) {
      return [
        { num: 7, str: 'VII' },
        { num: 8, str: 'VIII' },
        { num: 9, str: 'IX' }
      ];
    }
    return Array.from(map.values()).sort((a, b) => a.num - b.num);
  }, [currentKelas]);

  const [paralelJenjangNum, setParalelJenjangNum] = useState<string>(() => {
    const firstKelas = currentKelas[0];
    if (firstKelas) {
      const parsed = parseKelasInfo(firstKelas.nama);
      if (parsed.jenjangNum !== 999) return String(parsed.jenjangNum);
    }
    return '7';
  });
  const [paralelMode, setParalelMode] = useState<'mapel' | 'semua_mapel'>('mapel');
  const [paralelSortByRank, setParalelSortByRank] = useState<boolean>(false);
  const [paralelExcludePaiTahfidz, setParalelExcludePaiTahfidz] = useState<boolean>(false);

  // Sync paralelJenjangNum when user clicks Tingkat filter 7/8/9
  React.useEffect(() => {
    if (selectedTingkat !== 'ALL') {
      setParalelJenjangNum(selectedTingkat);
    }
  }, [selectedTingkat]);

  // Filtered classes according to selected tingkat (7, 8, 9)
  const filteredKelasList = useMemo(() => {
    if (selectedTingkat === 'ALL') return currentKelas;
    return currentKelas.filter(k => {
      const parsed = parseKelasInfo(k.nama);
      return String(parsed.jenjangNum) === selectedTingkat;
    });
  }, [currentKelas, selectedTingkat]);

  // Ensure selected class is valid when tingkat changes
  React.useEffect(() => {
    if (filteredKelasList.length > 0 && !filteredKelasList.some(k => k.id === selectedKelasId)) {
      setSelectedKelasId(filteredKelasList[0].id);
    }
  }, [filteredKelasList, selectedKelasId]);

  const activeKelas = currentKelas.find(k => k.id === selectedKelasId);
  const activeMapel = currentMapels.find(m => m.id === selectedMapelId);

  // Find the assigned teacher for this class & subject
  const assignedTeacher = useMemo(() => {
    if (!selectedKelasId || !selectedMapelId) return null;
    return currentGurus.find(g => {
      const c1 = g.mapel1KelasIds && g.mapel1KelasIds.length > 0
        ? g.mapel1KelasIds
        : (g.mapel1KelasId ? [g.mapel1KelasId] : []);
      if (g.mapel1Id === selectedMapelId && c1.includes(selectedKelasId)) return true;

      const c2 = g.mapel2KelasIds && g.mapel2KelasIds.length > 0
        ? g.mapel2KelasIds
        : (g.mapel2KelasId ? [g.mapel2KelasId] : []);
      if (g.mapel2Id === selectedMapelId && c2.includes(selectedKelasId)) return true;

      const c3 = g.mapel3KelasIds && g.mapel3KelasIds.length > 0
        ? g.mapel3KelasIds
        : (g.mapel3KelasId ? [g.mapel3KelasId] : []);
      if (g.mapel3Id === selectedMapelId && c3.includes(selectedKelasId)) return true;

      return false;
    });
  }, [selectedKelasId, selectedMapelId, currentGurus]);

  // Find TP defined for this subject and jenjang (matching GuruNilai lookup priority)
  const activeTP = useMemo(() => {
    if (!activeKelas || !activeMapel || !activePeriod) return null;
    const targetJenjang = parseKelasInfo(activeKelas.nama).jenjangStr;
    return (
      allTPs.find(tp =>
        tp.periodeId === activePeriod.id &&
        tp.mapelId === activeMapel.id &&
        (assignedTeacher ? tp.guruId === assignedTeacher.id : true) &&
        (tp.kelasId === targetJenjang || tp.kelasId === activeKelas.id)
      ) ||
      allTPs.find(tp =>
        tp.periodeId === activePeriod.id &&
        tp.mapelId === activeMapel.id &&
        (tp.kelasId === targetJenjang || tp.kelasId === activeKelas.id)
      ) ||
      allTPs.find(tp =>
        tp.periodeId === activePeriod.id &&
        tp.mapelId === activeMapel.id &&
        (assignedTeacher ? tp.guruId === assignedTeacher.id : true)
      ) ||
      allTPs.find(tp => tp.mapelId === activeMapel.id && tp.periodeId === activePeriod.id) ||
      null
    );
  }, [activeKelas, activeMapel, activePeriod, allTPs, assignedTeacher]);

  // PSTS lookup configuration (for PSAS 1 -> PSTS 1, PSAT -> PSTS 2)
  const isPstsPeriod = activePeriod?.tipeUjian === 'PSAS1' || activePeriod?.tipeUjian === 'PSAT';
  const pstsLabel = activePeriod?.tipeUjian === 'PSAS1' ? 'Nilai PSTS 1' : 'Nilai PSTS 2';
  const pstsTargetPeriod = useMemo(() => {
    if (!activePeriod || !isPstsPeriod) return null;
    const targetTipe = activePeriod.tipeUjian === 'PSAS1' ? 'PSTS1' : 'PSTS2';
    return db.periodList.find(p =>
      p.tahunAjaran === activePeriod.tahunAjaran &&
      p.semester === activePeriod.semester &&
      p.tipeUjian === targetTipe
    ) || null;
  }, [activePeriod, isPstsPeriod, db.periodList]);

  const getPstsValue = (studentId: string, mapelId: string): number | '' => {
    if (!pstsTargetPeriod) return '';
    const exactKey = `${pstsTargetPeriod.id}_${studentId}_${mapelId}`;
    let pstsRecord = allNilai.find(n => n.id === exactKey);
    if (!pstsRecord) {
      const targetMapelName = (currentMapels.find(m => m.id === mapelId) || db.mapel.find(m => m.id === mapelId))?.nama.trim().toLowerCase();
      pstsRecord = allNilai.find(n => {
        if (n.periodeId !== pstsTargetPeriod.id || n.siswaId !== studentId) return false;
        if (n.mapelId === mapelId) return true;
        if (targetMapelName) {
          const m = currentMapels.find(mp => mp.id === n.mapelId) || db.mapel.find(mp => mp.id === n.mapelId);
          return Boolean(m && m.nama.trim().toLowerCase() === targetMapelName);
        }
        return false;
      });
    }
    return pstsRecord && typeof pstsRecord.nilaiAkhir === 'number' && pstsRecord.nilaiAkhir > 0
      ? pstsRecord.nilaiAkhir
      : '';
  };

  // Students in selected class, sorted by noAbsen then nama
  const studentsInKelas = useMemo(() => {
    if (!selectedKelasId) return [];
    return currentSiswa
      .filter(s => s.kelasId === selectedKelasId)
      .sort((a, b) => {
        const noA = a.noAbsen !== undefined && a.noAbsen !== null ? a.noAbsen : 999999;
        const noB = b.noAbsen !== undefined && b.noAbsen !== null ? b.noAbsen : 999999;
        if (noA !== noB) return noA - noB;
        return a.nama.localeCompare(b.nama);
      });
  }, [currentSiswa, selectedKelasId]);

  // Combined rows for the selected class & subject
  const detailedRows = useMemo(() => {
    if (!selectedMapelId || !activePeriod) return [];

    return studentsInKelas.map((student, idx) => {
      const record = allNilai.find(n => 
        n.siswaId === student.id && 
        n.mapelId === selectedMapelId && 
        (n.periodeId === activePeriod.id || !n.periodeId)
      );

      const nilaiPsts = getPstsValue(student.id, selectedMapelId);

      const hasAnyGrade = record && (
        record.tp1Nilai !== undefined || 
        record.tp1NilaiAsli !== undefined || 
        record.tp2Nilai !== undefined || 
        record.tp2NilaiAsli !== undefined || 
        record.nilaiAkhir !== undefined
      );

      const isComplete = record && 
        (record.tp1Nilai !== undefined || record.tp1NilaiAsli !== undefined) &&
        (record.tp2Nilai !== undefined || record.tp2NilaiAsli !== undefined) &&
        (record.nilaiUjian !== undefined || record.nilaiUjianAsli !== undefined) &&
        typeof record.nilaiAkhir === 'number';

      const tp1Asli = record?.tp1NilaiAsli ?? (record?.tp1Nilai !== undefined ? record.tp1Nilai : '');
      const tp1Konversi = record?.tp1Nilai ?? (record?.tp1NilaiAsli !== undefined ? record.tp1NilaiAsli : '');
      const tp2Asli = record?.tp2NilaiAsli ?? (record?.tp2Nilai !== undefined ? record.tp2Nilai : '');
      const tp2Konversi = record?.tp2Nilai ?? (record?.tp2NilaiAsli !== undefined ? record.tp2NilaiAsli : '');
      const tp3Asli = record?.tp3NilaiAsli ?? (record?.tp3Nilai !== undefined ? record.tp3Nilai : '');
      const tp3Konversi = record?.tp3Nilai ?? (record?.tp3NilaiAsli !== undefined ? record.tp3NilaiAsli : '');
      const tp4Asli = record?.tp4NilaiAsli ?? (record?.tp4Nilai !== undefined ? record.tp4Nilai : '');
      const tp4Konversi = record?.tp4Nilai ?? (record?.tp4NilaiAsli !== undefined ? record.tp4NilaiAsli : '');
      const ujianAsli = record?.nilaiUjianAsli ?? (record?.nilaiUjian !== undefined ? record.nilaiUjian : '');
      const ujianKonversi = record?.nilaiUjian ?? (record?.nilaiUjianAsli !== undefined ? record.nilaiUjianAsli : '');

      // Samakan perhitungan Nilai Akhir dengan dashboard GuruNilai.tsx saat TP/Ujian terisi
      let nilaiAkhir: number | '' = typeof record?.nilaiAkhir === 'number' ? record.nilaiAkhir : '';
      if (record) {
        const validScores: number[] = [];
        if (typeof tp1Konversi === 'number' && tp1Konversi > 0) validScores.push(tp1Konversi);
        if (typeof tp2Konversi === 'number' && tp2Konversi > 0) validScores.push(tp2Konversi);
        if (activeTP?.tp3 && typeof tp3Konversi === 'number' && tp3Konversi > 0) validScores.push(tp3Konversi);
        if (activeTP?.tp4 && typeof tp4Konversi === 'number' && tp4Konversi > 0) validScores.push(tp4Konversi);
        if (isPstsPeriod && typeof nilaiPsts === 'number' && nilaiPsts > 0) validScores.push(nilaiPsts);
        if (typeof ujianKonversi === 'number' && ujianKonversi > 0) validScores.push(ujianKonversi);

        const hasComponentInput =
          (typeof tp1Konversi === 'number' && tp1Konversi > 0) ||
          (typeof tp2Konversi === 'number' && tp2Konversi > 0) ||
          (activeTP?.tp3 && typeof tp3Konversi === 'number' && tp3Konversi > 0) ||
          (activeTP?.tp4 && typeof tp4Konversi === 'number' && tp4Konversi > 0) ||
          (typeof ujianKonversi === 'number' && ujianKonversi > 0);

        if (hasComponentInput && validScores.length > 0) {
          nilaiAkhir = Math.round(validScores.reduce((a, b) => a + b, 0) / validScores.length);
        }
      }

      return {
        idx: idx + 1,
        noAbsen: student.noAbsen ?? (idx + 1),
        student,
        record,
        hasAnyGrade,
        isComplete,
        // TP 1
        tp1Asli,
        tp1Konversi,
        // TP 2
        tp2Asli,
        tp2Konversi,
        // TP 3
        tp3Asli,
        tp3Konversi,
        // TP 4
        tp4Asli,
        tp4Konversi,
        // PSTS
        nilaiPsts,
        // Ujian
        ujianAsli,
        ujianKonversi,
        // Final
        nilaiAkhir,
        capaian: record?.capaianKompetensi || ''
      };
    }).filter(row => {
      // Search filter
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const matchesName = row.student.nama.toLowerCase().includes(q);
        const matchesNis = (row.student.nis || '').toLowerCase().includes(q);
        if (!matchesName && !matchesNis) return false;
      }
      // Status filter
      if (statusFilter === 'GRADED') return row.hasAnyGrade;
      if (statusFilter === 'UNGRADED') return !row.hasAnyGrade;
      return true;
    });
  }, [studentsInKelas, allNilai, selectedMapelId, activePeriod, activeTP, isPstsPeriod, pstsTargetPeriod, currentMapels, db.mapel, searchTerm, statusFilter]);

  // Statistics for current selected class & mapel
  const classStats = useMemo(() => {
    const validRows = detailedRows.filter(r => typeof r.nilaiAkhir === 'number');
    const totalSiswa = studentsInKelas.length;
    const totalGraded = validRows.length;
    const progressPct = totalSiswa > 0 ? Math.round((totalGraded / totalSiswa) * 100) : 0;

    // Averages calculation
    const calcAvg = (getter: (r: typeof detailedRows[0]) => number | '') => {
      const numbers = detailedRows
        .map(getter)
        .filter((v): v is number => typeof v === 'number' && !isNaN(v));
      if (numbers.length === 0) return 0;
      const sum = numbers.reduce((a, b) => a + b, 0);
      return Number((sum / numbers.length).toFixed(1));
    };

    const calcMinMax = (getter: (r: typeof detailedRows[0]) => number | '') => {
      const numbers = detailedRows
        .map(getter)
        .filter((v): v is number => typeof v === 'number' && !isNaN(v));
      if (numbers.length === 0) return { min: 0, max: 0 };
      return { min: Math.min(...numbers), max: Math.max(...numbers) };
    };

    const avgTp1Asli = calcAvg(r => r.tp1Asli);
    const avgTp1Konv = calcAvg(r => r.tp1Konversi);
    const avgTp2Asli = calcAvg(r => r.tp2Asli);
    const avgTp2Konv = calcAvg(r => r.tp2Konversi);
    const avgTp3Asli = calcAvg(r => r.tp3Asli);
    const avgTp3Konv = calcAvg(r => r.tp3Konversi);
    const avgTp4Asli = calcAvg(r => r.tp4Asli);
    const avgTp4Konv = calcAvg(r => r.tp4Konversi);
    const avgPsts = calcAvg(r => r.nilaiPsts);
    const avgUjianAsli = calcAvg(r => r.ujianAsli);
    const avgUjianKonv = calcAvg(r => r.ujianKonversi);
    const avgNilaiAkhir = calcAvg(r => r.nilaiAkhir);

    // Overall Asli average (combining all valid raw components)
    const allRawScores: number[] = [];
    detailedRows.forEach(r => {
      [r.tp1Asli, r.tp2Asli, r.tp3Asli, r.tp4Asli, r.ujianAsli].forEach(v => {
        if (typeof v === 'number' && !isNaN(v)) allRawScores.push(v);
      });
    });
    const avgOverallAsli = allRawScores.length > 0 
      ? Number((allRawScores.reduce((a, b) => a + b, 0) / allRawScores.length).toFixed(1)) 
      : 0;

    const minMaxAkhir = calcMinMax(r => r.nilaiAkhir);

    return {
      totalSiswa,
      totalGraded,
      progressPct,
      avgTp1Asli,
      avgTp1Konv,
      avgTp2Asli,
      avgTp2Konv,
      avgTp3Asli,
      avgTp3Konv,
      avgTp4Asli,
      avgTp4Konv,
      avgPsts,
      avgUjianAsli,
      avgUjianKonv,
      avgNilaiAkhir,
      avgOverallAsli,
      minAkhir: minMaxAkhir.min,
      maxAkhir: minMaxAkhir.max,
      katrolDiff: Number((avgNilaiAkhir - avgOverallAsli).toFixed(1))
    };
  }, [detailedRows, studentsInKelas]);

  // Overall Global Matrix (All classes & all subjects overview)
  const allClassSubjectMatrix = useMemo(() => {
    if (!activePeriod) return [];

    const matrix: {
      kelasId: string;
      kelasNama: string;
      mapelId: string;
      mapelNama: string;
      teacherNama: string;
      totalSiswa: number;
      gradedCount: number;
      percentage: number;
      avgAsli: number;
      avgKonversi: number;
    }[] = [];

    currentKelas.forEach(kls => {
      const students = currentSiswa.filter(s => s.kelasId === kls.id);
      if (students.length === 0) return;

      currentMapels.forEach(mpl => {
        // Teacher
        const t = currentGurus.find(g => {
          const c1 = g.mapel1KelasIds && g.mapel1KelasIds.length > 0 ? g.mapel1KelasIds : (g.mapel1KelasId ? [g.mapel1KelasId] : []);
          if (g.mapel1Id === mpl.id && c1.includes(kls.id)) return true;
          const c2 = g.mapel2KelasIds && g.mapel2KelasIds.length > 0 ? g.mapel2KelasIds : (g.mapel2KelasId ? [g.mapel2KelasId] : []);
          if (g.mapel2Id === mpl.id && c2.includes(kls.id)) return true;
          const c3 = g.mapel3KelasIds && g.mapel3KelasIds.length > 0 ? g.mapel3KelasIds : (g.mapel3KelasId ? [g.mapel3KelasId] : []);
          if (g.mapel3Id === mpl.id && c3.includes(kls.id)) return true;
          return false;
        });

        // Grades count
        let graded = 0;
        let sumFinal = 0;
        let sumRaw = 0;
        let rawCount = 0;

        students.forEach(st => {
          const rec = allNilai.find(n => n.siswaId === st.id && n.mapelId === mpl.id && (n.periodeId === activePeriod.id || !n.periodeId));
          if (rec && typeof rec.nilaiAkhir === 'number') {
            graded++;
            sumFinal += rec.nilaiAkhir;
            [rec.tp1NilaiAsli, rec.tp2NilaiAsli, rec.tp3NilaiAsli, rec.tp4NilaiAsli, rec.nilaiUjianAsli].forEach(v => {
              if (typeof v === 'number') {
                sumRaw += v;
                rawCount++;
              }
            });
          }
        });

        // Filter by tingkat if selected
        if (selectedTingkat !== 'ALL') {
          const parsed = parseKelasInfo(kls.nama);
          if (String(parsed.jenjangNum) !== selectedTingkat) return;
        }

        matrix.push({
          kelasId: kls.id,
          kelasNama: kls.nama,
          mapelId: mpl.id,
          mapelNama: mpl.nama,
          teacherNama: t?.nama || 'Belum Ditugaskan',
          totalSiswa: students.length,
          gradedCount: graded,
          percentage: students.length > 0 ? Math.round((graded / students.length) * 100) : 0,
          avgAsli: rawCount > 0 ? Number((sumRaw / rawCount).toFixed(1)) : 0,
          avgKonversi: graded > 0 ? Number((sumFinal / graded).toFixed(1)) : 0
        });
      });
    });

    return matrix;
  }, [activePeriod, currentKelas, currentMapels, currentSiswa, currentGurus, allNilai, selectedTingkat]);

  // =========================================================================
  // PARALEL PER JENJANG DATA COMPUTATIONS
  // =========================================================================
  const paralelJenjangStr = useMemo(() => {
    const found = availableJenjangList.find(j => String(j.num) === paralelJenjangNum);
    if (found) return found.str;
    if (paralelJenjangNum === '7') return 'VII';
    if (paralelJenjangNum === '8') return 'VIII';
    if (paralelJenjangNum === '9') return 'IX';
    return paralelJenjangNum;
  }, [availableJenjangList, paralelJenjangNum]);

  const paralelClasses = useMemo(() => {
    return currentKelas.filter(k => String(parseKelasInfo(k.nama).jenjangNum) === paralelJenjangNum);
  }, [currentKelas, paralelJenjangNum]);

  const paralelStudents = useMemo(() => {
    const list: { student: Siswa; kelas: Kelas }[] = [];
    paralelClasses.forEach(kls => {
      const classStudents = currentSiswa
        .filter(s => s.kelasId === kls.id)
        .sort((a, b) => {
          const noA = a.noAbsen !== undefined && a.noAbsen !== null ? a.noAbsen : 999999;
          const noB = b.noAbsen !== undefined && b.noAbsen !== null ? b.noAbsen : 999999;
          if (noA !== noB) return noA - noB;
          return a.nama.localeCompare(b.nama);
        });
      classStudents.forEach(student => list.push({ student, kelas: kls }));
    });
    return list;
  }, [paralelClasses, currentSiswa]);

  const findTeacherForKelasMapel = (kelasId: string, mapelId: string): Guru | undefined => {
    return currentGurus.find(g => {
      const c1 = g.mapel1KelasIds && g.mapel1KelasIds.length > 0 ? g.mapel1KelasIds : (g.mapel1KelasId ? [g.mapel1KelasId] : []);
      if (g.mapel1Id === mapelId && c1.includes(kelasId)) return true;
      const c2 = g.mapel2KelasIds && g.mapel2KelasIds.length > 0 ? g.mapel2KelasIds : (g.mapel2KelasId ? [g.mapel2KelasId] : []);
      if (g.mapel2Id === mapelId && c2.includes(kelasId)) return true;
      const c3 = g.mapel3KelasIds && g.mapel3KelasIds.length > 0 ? g.mapel3KelasIds : (g.mapel3KelasId ? [g.mapel3KelasId] : []);
      if (g.mapel3Id === mapelId && c3.includes(kelasId)) return true;
      return false;
    });
  };

  // Mode A: Paralel per Mata Pelajaran dalam 1 Jenjang
  const paralelPerMapelData = useMemo(() => {
    if (!activePeriod || !selectedMapelId) {
      return {
        rows: [] as any[],
        classSummaries: [] as any[],
        hasTp3: false,
        hasTp4: false,
        overallStats: { totalSiswa: 0, gradedCount: 0, avgAsli: 0, avgAkhir: 0, minAkhir: 0, maxAkhir: 0 }
      };
    }

    const activeMapelObj = currentMapels.find(m => m.id === selectedMapelId);
    const activeMapelNameLower = activeMapelObj?.nama.trim().toLowerCase() || '';

    const findGradeRecord = (studentId: string): NilaiSiswa | undefined => {
      return allNilai.find(n => {
        if (n.siswaId !== studentId) return false;
        if (activePeriod.id && n.periodeId && n.periodeId !== activePeriod.id) return false;
        if (n.mapelId === selectedMapelId) return true;
        if (activeMapelNameLower) {
          const m = currentMapels.find(mp => mp.id === n.mapelId) || db.mapel.find(mp => mp.id === n.mapelId);
          return Boolean(m && m.nama.trim().toLowerCase() === activeMapelNameLower);
        }
        return false;
      });
    };

    const rawRows = paralelStudents.map(({ student, kelas }, idx) => {
      const record = findGradeRecord(student.id);
      const tp1Asli = record?.tp1NilaiAsli ?? (record?.tp1Nilai !== undefined ? record.tp1Nilai : '');
      const tp1Konversi = record?.tp1Nilai ?? (record?.tp1NilaiAsli !== undefined ? record.tp1NilaiAsli : '');
      const tp2Asli = record?.tp2NilaiAsli ?? (record?.tp2Nilai !== undefined ? record.tp2Nilai : '');
      const tp2Konversi = record?.tp2Nilai ?? (record?.tp2NilaiAsli !== undefined ? record.tp2NilaiAsli : '');
      const tp3Asli = record?.tp3NilaiAsli ?? (record?.tp3Nilai !== undefined ? record.tp3Nilai : '');
      const tp3Konversi = record?.tp3Nilai ?? (record?.tp3NilaiAsli !== undefined ? record.tp3NilaiAsli : '');
      const tp4Asli = record?.tp4NilaiAsli ?? (record?.tp4Nilai !== undefined ? record.tp4Nilai : '');
      const tp4Konversi = record?.tp4Nilai ?? (record?.tp4NilaiAsli !== undefined ? record.tp4NilaiAsli : '');
      const nilaiPsts = getPstsValue(student.id, selectedMapelId);
      const ujianAsli = record?.nilaiUjianAsli ?? (record?.nilaiUjian !== undefined ? record.nilaiUjian : '');
      const ujianKonversi = record?.nilaiUjian ?? (record?.nilaiUjianAsli !== undefined ? record.nilaiUjianAsli : '');
      const nilaiAkhir = typeof record?.nilaiAkhir === 'number' && record.nilaiAkhir > 0 ? record.nilaiAkhir : '';

      return {
        seqNo: idx + 1,
        noAbsen: student.noAbsen ?? '-',
        student,
        kelas,
        tp1Asli,
        tp1Konversi,
        tp2Asli,
        tp2Konversi,
        tp3Asli,
        tp3Konversi,
        tp4Asli,
        tp4Konversi,
        nilaiPsts,
        ujianAsli,
        ujianKonversi,
        nilaiAkhir,
        capaian: record?.capaianKompetensi || '',
        rank: 0
      };
    });

    // Compute parallel rank for this subject
    const gradedSorted = [...rawRows]
      .filter(r => typeof r.nilaiAkhir === 'number' && r.nilaiAkhir > 0)
      .sort((a, b) => (b.nilaiAkhir as number) - (a.nilaiAkhir as number));
    const rankByStudentId: Record<string, number> = {};
    let currentRank = 1;
    gradedSorted.forEach((r, i) => {
      if (i > 0 && r.nilaiAkhir !== gradedSorted[i - 1].nilaiAkhir) {
        currentRank = i + 1;
      }
      rankByStudentId[r.student.id] = currentRank;
    });
    rawRows.forEach(r => {
      r.rank = rankByStudentId[r.student.id] || 0;
    });

    const hasTp3 = rawRows.some(r => (typeof r.tp3Asli === 'number' && r.tp3Asli > 0) || (typeof r.tp3Konversi === 'number' && r.tp3Konversi > 0));
    const hasTp4 = rawRows.some(r => (typeof r.tp4Asli === 'number' && r.tp4Asli > 0) || (typeof r.tp4Konversi === 'number' && r.tp4Konversi > 0));

    // Per-class summaries
    const classSummaries = paralelClasses.map(kls => {
      const klsRows = rawRows.filter(r => r.kelas.id === kls.id);
      const teacher = findTeacherForKelasMapel(kls.id, selectedMapelId);
      const akhirList = klsRows.map(r => r.nilaiAkhir).filter((v): v is number => typeof v === 'number' && v > 0);
      const rawList: number[] = [];
      klsRows.forEach(r => {
        [r.tp1Asli, r.tp2Asli, r.tp3Asli, r.tp4Asli, r.ujianAsli].forEach(v => {
          if (typeof v === 'number' && v > 0) rawList.push(v);
        });
      });

      return {
        kelas: kls,
        teacherName: teacher?.nama || '-',
        totalSiswa: klsRows.length,
        gradedCount: akhirList.length,
        avgAsli: rawList.length > 0 ? Number((rawList.reduce((a, b) => a + b, 0) / rawList.length).toFixed(1)) : 0,
        avgAkhir: akhirList.length > 0 ? Number((akhirList.reduce((a, b) => a + b, 0) / akhirList.length).toFixed(1)) : 0,
        minAkhir: akhirList.length > 0 ? Math.min(...akhirList) : 0,
        maxAkhir: akhirList.length > 0 ? Math.max(...akhirList) : 0
      };
    });

    // Overall jenjang stats
    const allAkhir = rawRows.map(r => r.nilaiAkhir).filter((v): v is number => typeof v === 'number' && v > 0);
    const allRaw: number[] = [];
    rawRows.forEach(r => {
      [r.tp1Asli, r.tp2Asli, r.tp3Asli, r.tp4Asli, r.ujianAsli].forEach(v => {
        if (typeof v === 'number' && v > 0) allRaw.push(v);
      });
    });

    const filteredRows = rawRows.filter(r => {
      if (!searchTerm.trim()) return true;
      const q = searchTerm.toLowerCase();
      return (
        r.student.nama.toLowerCase().includes(q) ||
        (r.student.nis || '').toLowerCase().includes(q) ||
        r.kelas.nama.toLowerCase().includes(q)
      );
    });

    const displayRows = paralelSortByRank
      ? [...filteredRows].sort((a, b) => {
          const valA = typeof a.nilaiAkhir === 'number' ? a.nilaiAkhir : -1;
          const valB = typeof b.nilaiAkhir === 'number' ? b.nilaiAkhir : -1;
          if (valB !== valA) return valB - valA;
          const kComp = compareKelasNama(a.kelas.nama, b.kelas.nama);
          if (kComp !== 0) return kComp;
          return a.student.nama.localeCompare(b.student.nama);
        })
      : filteredRows;

    return {
      rows: displayRows,
      classSummaries,
      hasTp3,
      hasTp4,
      overallStats: {
        totalSiswa: rawRows.length,
        gradedCount: allAkhir.length,
        avgAsli: allRaw.length > 0 ? Number((allRaw.reduce((a, b) => a + b, 0) / allRaw.length).toFixed(1)) : 0,
        avgAkhir: allAkhir.length > 0 ? Number((allAkhir.reduce((a, b) => a + b, 0) / allAkhir.length).toFixed(1)) : 0,
        minAkhir: allAkhir.length > 0 ? Math.min(...allAkhir) : 0,
        maxAkhir: allAkhir.length > 0 ? Math.max(...allAkhir) : 0
      }
    };
  }, [activePeriod, selectedMapelId, currentMapels, db.mapel, allNilai, paralelStudents, paralelClasses, currentGurus, searchTerm, paralelSortByRank, pstsTargetPeriod]);

  // Mode B: Leger & Peringkat Paralel Semua Mapel dalam 1 Jenjang
  const paralelSubjects = useMemo(() => {
    const raw: Mapel[] = [];
    const seen = new Set<string>();
    (currentMapels || []).forEach(m => {
      if (!seen.has(m.id)) {
        seen.add(m.id);
        raw.push(m);
      }
    });
    (db.mapel || []).forEach(m => {
      if (!seen.has(m.id)) {
        seen.add(m.id);
        raw.push(m);
      }
    });

    if (paralelExcludePaiTahfidz) {
      return raw
        .filter(mapel => {
          const l = mapel.nama.toLowerCase();
          const isPai = l.includes('pai') || l.includes('pendidikan agama islam') || l.includes('agama islam') || l.startsWith('pai');
          const isTahfidz = l.includes('tahfidz') || l.includes('tahfidh') || l.includes('alqur') || l.includes('qur\'an') || l.includes('quran');
          return !isPai && !isTahfidz;
        })
        .sort((a, b) => {
          const pA = getSubjectPriority(a, false, db.mapel);
          const pB = getSubjectPriority(b, false, db.mapel);
          if (pA !== pB) return pA - pB;
          return a.nama.localeCompare(b.nama);
        });
    }

    const { sortedUmum, sortedYayasan } = sortAndDistributeMapel(raw, db.mapel);
    return [...sortedUmum, ...sortedYayasan];
  }, [currentMapels, db.mapel, paralelExcludePaiTahfidz]);

  const paralelLegerData = useMemo(() => {
    if (!activePeriod) {
      return {
        rows: [] as any[],
        subjectAverages: {} as Record<string, number>,
        overallAverage: 0,
        classSummaries: [] as any[]
      };
    }

    const getStudentMapelGrade = (student: Siswa, mapel: Mapel): number | undefined => {
      const gradeId = `${activePeriod.id}_${student.id}_${mapel.id}`;
      const mapelNameLower = mapel.nama.trim().toLowerCase();
      const rec = allNilai.find(n =>
        n.id === gradeId ||
        (n.siswaId === student.id &&
          (!n.periodeId || n.periodeId === activePeriod.id) &&
          (n.mapelId === mapel.id ||
            currentMapels.find(m => m.id === n.mapelId)?.nama.trim().toLowerCase() === mapelNameLower ||
            db.mapel.find(m => m.id === n.mapelId)?.nama.trim().toLowerCase() === mapelNameLower))
      );

      let resolved: number | undefined;
      if (rec) {
        if (typeof rec.nilaiAkhir === 'number' && rec.nilaiAkhir > 0) resolved = rec.nilaiAkhir;
        else if (typeof rec.nilaiUjian === 'number' && rec.nilaiUjian > 0) resolved = rec.nilaiUjian;
        else if (typeof rec.nilaiUjianAsli === 'number' && rec.nilaiUjianAsli > 0) resolved = rec.nilaiUjianAsli;
        else if (typeof rec.nilaiAkhir === 'number') resolved = rec.nilaiAkhir;
      }

      if (resolved === undefined) {
        const isTahfidz = mapelNameLower.includes('tahfidz') || mapelNameLower.includes('qur\'an') || mapelNameLower.includes('quran');
        if (isTahfidz) {
          const att = (db.absensiDanCatatan || []).find(a => a.periodeId === activePeriod.id && a.siswaId === student.id);
          const extra = att?.ekstrakurikuler?.find(e => e.nama.toLowerCase().includes('tahfidz') || e.nama.toLowerCase().includes('qur\'an'));
          if (extra) {
            if (extra.nilai === 'A') resolved = 90;
            else if (extra.nilai === 'B') resolved = 82;
            else if (extra.nilai === 'C') resolved = 75;
          }
        }
      }
      return resolved;
    };

    const baseRows = paralelStudents.map(({ student, kelas }) => {
      const grades: Record<string, number> = {};
      let totalScore = 0;
      let gradedCount = 0;

      paralelSubjects.forEach(m => {
        const val = getStudentMapelGrade(student, m);
        if (typeof val === 'number') {
          grades[m.id] = val;
          totalScore += val;
          gradedCount++;
        }
      });

      const averageScore = gradedCount > 0 ? Number((totalScore / gradedCount).toFixed(2)) : 0;
      return {
        student,
        kelas,
        grades,
        totalScore,
        averageScore,
        gradedCount,
        rank: 0
      };
    });

    // Rank across entire jenjang by totalScore
    const ranked = [...baseRows].sort((a, b) => {
      if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
      return b.averageScore - a.averageScore;
    });
    const rankMap: Record<string, number> = {};
    let curRank = 1;
    ranked.forEach((r, i) => {
      if (i > 0 && r.totalScore < ranked[i - 1].totalScore) {
        curRank = i + 1;
      }
      rankMap[r.student.id] = r.gradedCount > 0 ? curRank : 0;
    });
    baseRows.forEach(r => {
      r.rank = rankMap[r.student.id] || 0;
    });

    // Subject averages across entire jenjang
    const subjectAverages: Record<string, number> = {};
    paralelSubjects.forEach(m => {
      const vals = baseRows.map(r => r.grades[m.id]).filter((v): v is number => typeof v === 'number');
      subjectAverages[m.id] = vals.length > 0 ? Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1)) : 0;
    });

    const gradedStudents = baseRows.filter(r => r.gradedCount > 0);
    const overallAverage = gradedStudents.length > 0
      ? Number((gradedStudents.reduce((a, b) => a + b.averageScore, 0) / gradedStudents.length).toFixed(2))
      : 0;

    // Class summaries within jenjang
    const classSummaries = paralelClasses.map(kls => {
      const kRows = baseRows.filter(r => r.kelas.id === kls.id && r.gradedCount > 0);
      const avg = kRows.length > 0
        ? Number((kRows.reduce((a, b) => a + b.averageScore, 0) / kRows.length).toFixed(2))
        : 0;
      const top = [...kRows].sort((a, b) => b.totalScore - a.totalScore)[0];
      return {
        kelas: kls,
        totalSiswa: baseRows.filter(r => r.kelas.id === kls.id).length,
        gradedCount: kRows.length,
        average: avg,
        topStudentName: top?.student.nama || '-',
        topScore: top?.totalScore || 0
      };
    });

    const filtered = baseRows.filter(r => {
      if (!searchTerm.trim()) return true;
      const q = searchTerm.toLowerCase();
      return (
        r.student.nama.toLowerCase().includes(q) ||
        (r.student.nis || '').toLowerCase().includes(q) ||
        r.kelas.nama.toLowerCase().includes(q)
      );
    });

    const displayRows = paralelSortByRank
      ? [...filtered].sort((a, b) => {
          if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
          if (b.averageScore !== a.averageScore) return b.averageScore - a.averageScore;
          return compareKelasNama(a.kelas.nama, b.kelas.nama);
        })
      : filtered;

    return {
      rows: displayRows,
      subjectAverages,
      overallAverage,
      classSummaries
    };
  }, [activePeriod, allNilai, currentMapels, db.mapel, db.absensiDanCatatan, paralelStudents, paralelSubjects, paralelClasses, searchTerm, paralelSortByRank]);

  // Export Table to Excel (.xlsx)
  const handleExportExcel = () => {
    if (!activeKelas || !activeMapel || detailedRows.length === 0) {
      return;
    }

    const showTp3 = Boolean(activeTP?.tp3 || detailedRows.some(r => r.tp3Asli !== '' || r.tp3Konversi !== ''));
    const showTp4 = Boolean(activeTP?.tp4 || detailedRows.some(r => r.tp4Asli !== '' || r.tp4Konversi !== ''));

    const headers: string[] = [
      "No",
      "NIS",
      "Nama Siswa",
      "Asli TP1",
      "Nilai TP1",
      "Asli TP2",
      "Nilai TP2"
    ];
    if (showTp3) headers.push("Asli TP3", "Nilai TP3");
    if (showTp4) headers.push("Asli TP4", "Nilai TP4");
    if (isPstsPeriod) headers.push(pstsLabel);
    headers.push("Asli Ujian", "Nilai Ujian", "Nilai Akhir", "Capaian Kompetensi");

    const dataRows = detailedRows.map((r) => {
      const row: (string | number)[] = [
        r.noAbsen,
        r.student.nis || '-',
        r.student.nama,
        r.tp1Asli !== '' ? r.tp1Asli : '-',
        r.tp1Konversi !== '' ? r.tp1Konversi : '-',
        r.tp2Asli !== '' ? r.tp2Asli : '-',
        r.tp2Konversi !== '' ? r.tp2Konversi : '-'
      ];
      if (showTp3) {
        row.push(r.tp3Asli !== '' ? r.tp3Asli : '-', r.tp3Konversi !== '' ? r.tp3Konversi : '-');
      }
      if (showTp4) {
        row.push(r.tp4Asli !== '' ? r.tp4Asli : '-', r.tp4Konversi !== '' ? r.tp4Konversi : '-');
      }
      if (isPstsPeriod) {
        row.push(r.nilaiPsts !== '' ? r.nilaiPsts : '-');
      }
      row.push(
        r.ujianAsli !== '' ? r.ujianAsli : '-',
        r.ujianKonversi !== '' ? r.ujianKonversi : '-',
        r.nilaiAkhir !== '' ? r.nilaiAkhir : '-',
        r.capaian || '-'
      );
      return row;
    });

    const titleBlock = [
      ["SMP AL IRSYAD SURAKARTA - REKAPITULASI NILAI SISWA"],
      [`Kelas: ${activeKelas.nama}`, `Mata Pelajaran: ${activeMapel.nama}`],
      [`Guru Pengampu: ${assignedTeacher?.nama || '-'}`, `Tahun Ajaran: ${activePeriod?.tahunAjaran || '-'} (${activePeriod?.semester || '-'})`],
      []
    ];

    const aoa = [...titleBlock, headers, ...dataRows];
    const ws = XLSX.utils.aoa_to_sheet(aoa);

    const cols: { wch: number }[] = [
      { wch: 6 },
      { wch: 14 },
      { wch: 28 },
      { wch: 12 },
      { wch: 12 },
      { wch: 12 },
      { wch: 12 }
    ];
    if (showTp3) cols.push({ wch: 12 }, { wch: 12 });
    if (showTp4) cols.push({ wch: 12 }, { wch: 12 });
    if (isPstsPeriod) cols.push({ wch: 14 });
    cols.push({ wch: 12 }, { wch: 12 }, { wch: 14 }, { wch: 50 });
    ws['!cols'] = cols;

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, `Nilai_${activeKelas.nama}`);
    const safeKelas = activeKelas.nama.replace(/[^a-zA-Z0-9]/g, '_');
    const safeMapel = activeMapel.nama.replace(/[^a-zA-Z0-9]/g, '_');
    XLSX.writeFile(wb, `Rekap_Nilai_${safeKelas}_${safeMapel}.xlsx`);
  };

  // Export Paralel Jenjang to Excel (.xlsx)
  const handleExportParalelExcel = () => {
    if (paralelMode === 'mapel') {
      if (!activeMapel || paralelPerMapelData.rows.length === 0) {
        return;
      }

      const headers: string[] = ["No", "Peringkat", "Kelas", "NIS", "Nama Siswa"];
      if (viewMode === 'both' || viewMode === 'asli') headers.push("Asli TP1");
      if (viewMode === 'both' || viewMode === 'konversi') headers.push("Nilai TP1");
      if (viewMode === 'both' || viewMode === 'asli') headers.push("Asli TP2");
      if (viewMode === 'both' || viewMode === 'konversi') headers.push("Nilai TP2");
      if (paralelPerMapelData.hasTp3) {
        if (viewMode === 'both' || viewMode === 'asli') headers.push("Asli TP3");
        if (viewMode === 'both' || viewMode === 'konversi') headers.push("Nilai TP3");
      }
      if (paralelPerMapelData.hasTp4) {
        if (viewMode === 'both' || viewMode === 'asli') headers.push("Asli TP4");
        if (viewMode === 'both' || viewMode === 'konversi') headers.push("Nilai TP4");
      }
      if (isPstsPeriod) {
        headers.push(pstsLabel);
      }
      if (viewMode === 'both' || viewMode === 'asli') headers.push("Asli Ujian");
      if (viewMode === 'both' || viewMode === 'konversi') headers.push("Nilai Ujian");
      headers.push("Nilai Akhir");

      const dataRows = paralelPerMapelData.rows.map((r, idx) => {
        const row: (string | number)[] = [
          idx + 1,
          r.rank > 0 ? r.rank : '-',
          r.kelas.nama,
          r.student.nis || '-',
          r.student.nama
        ];
        if (viewMode === 'both' || viewMode === 'asli') row.push(r.tp1Asli !== '' ? r.tp1Asli : '-');
        if (viewMode === 'both' || viewMode === 'konversi') row.push(r.tp1Konversi !== '' ? r.tp1Konversi : '-');
        if (viewMode === 'both' || viewMode === 'asli') row.push(r.tp2Asli !== '' ? r.tp2Asli : '-');
        if (viewMode === 'both' || viewMode === 'konversi') row.push(r.tp2Konversi !== '' ? r.tp2Konversi : '-');
        if (paralelPerMapelData.hasTp3) {
          if (viewMode === 'both' || viewMode === 'asli') row.push(r.tp3Asli !== '' ? r.tp3Asli : '-');
          if (viewMode === 'both' || viewMode === 'konversi') row.push(r.tp3Konversi !== '' ? r.tp3Konversi : '-');
        }
        if (paralelPerMapelData.hasTp4) {
          if (viewMode === 'both' || viewMode === 'asli') row.push(r.tp4Asli !== '' ? r.tp4Asli : '-');
          if (viewMode === 'both' || viewMode === 'konversi') row.push(r.tp4Konversi !== '' ? r.tp4Konversi : '-');
        }
        if (isPstsPeriod) {
          row.push(r.nilaiPsts !== '' ? r.nilaiPsts : '-');
        }
        if (viewMode === 'both' || viewMode === 'asli') row.push(r.ujianAsli !== '' ? r.ujianAsli : '-');
        if (viewMode === 'both' || viewMode === 'konversi') row.push(r.ujianKonversi !== '' ? r.ujianKonversi : '-');
        row.push(r.nilaiAkhir !== '' ? r.nilaiAkhir : '-');
        return row;
      });

      const titleBlock = [
        [`SMP AL IRSYAD SURAKARTA - HASIL NILAI PARALEL JENJANG ${paralelJenjangStr}`],
        [`Mata Pelajaran: ${activeMapel.nama}`, `Tahun Ajaran: ${activePeriod?.tahunAjaran || '-'} (${activePeriod?.semester || '-'})`],
        [`Jenis Penilaian: ${formatTipeUjian(activePeriod?.tipeUjian) || '-'}`, `Total Siswa Jenjang: ${paralelPerMapelData.overallStats.totalSiswa}`],
        []
      ];

      const sheetAoa = [...titleBlock, headers, ...dataRows];
      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.aoa_to_sheet(sheetAoa);

      const cols: { wch: number }[] = [
        { wch: 6 },
        { wch: 11 },
        { wch: 12 },
        { wch: 15 },
        { wch: 34 }
      ];
      if (viewMode === 'both' || viewMode === 'asli') cols.push({ wch: 13 });
      if (viewMode === 'both' || viewMode === 'konversi') cols.push({ wch: 13 });
      if (viewMode === 'both' || viewMode === 'asli') cols.push({ wch: 13 });
      if (viewMode === 'both' || viewMode === 'konversi') cols.push({ wch: 13 });
      if (paralelPerMapelData.hasTp3) {
        if (viewMode === 'both' || viewMode === 'asli') cols.push({ wch: 13 });
        if (viewMode === 'both' || viewMode === 'konversi') cols.push({ wch: 13 });
      }
      if (paralelPerMapelData.hasTp4) {
        if (viewMode === 'both' || viewMode === 'asli') cols.push({ wch: 13 });
        if (viewMode === 'both' || viewMode === 'konversi') cols.push({ wch: 13 });
      }
      if (isPstsPeriod) cols.push({ wch: 15 });
      if (viewMode === 'both' || viewMode === 'asli') cols.push({ wch: 13 });
      if (viewMode === 'both' || viewMode === 'konversi') cols.push({ wch: 13 });
      cols.push({ wch: 14 });
      ws['!cols'] = cols;
      ws['!rows'] = sheetAoa.map((_, idx) => ({
        hpt: idx === titleBlock.length ? 26 : 22
      }));

      XLSX.utils.book_append_sheet(wb, ws, `Paralel_${paralelJenjangStr}`);

      const summaryHeaders = ["Kelas", "Guru Pengampu", "Jumlah Siswa", "Terisi", "Rerata Asli", "Rerata Rapor", "Min", "Max"];
      const summaryRows = [
        ...paralelPerMapelData.classSummaries.map(cs => [
          cs.kelas.nama,
          cs.teacherName,
          cs.totalSiswa,
          cs.gradedCount,
          cs.avgAsli || '-',
          cs.avgAkhir || '-',
          cs.minAkhir || '-',
          cs.maxAkhir || '-'
        ]),
        [
          `Total Jenjang ${paralelJenjangStr}`,
          '-',
          paralelPerMapelData.overallStats.totalSiswa,
          paralelPerMapelData.overallStats.gradedCount,
          paralelPerMapelData.overallStats.avgAsli || '-',
          paralelPerMapelData.overallStats.avgAkhir || '-',
          paralelPerMapelData.overallStats.minAkhir || '-',
          paralelPerMapelData.overallStats.maxAkhir || '-'
        ]
      ];
      const summaryAoa = [summaryHeaders, ...summaryRows];
      const wsSummary = XLSX.utils.aoa_to_sheet(summaryAoa);
      wsSummary['!cols'] = [
        { wch: 18 },
        { wch: 30 },
        { wch: 14 },
        { wch: 12 },
        { wch: 14 },
        { wch: 14 },
        { wch: 10 },
        { wch: 10 }
      ];
      wsSummary['!rows'] = summaryAoa.map((_, idx) => ({ hpt: idx === 0 ? 26 : 22 }));
      XLSX.utils.book_append_sheet(wb, wsSummary, `Ringkasan_Kelas_${paralelJenjangStr}`);

      const safeMapel = activeMapel.nama.replace(/[^a-zA-Z0-9]/g, '_');
      XLSX.writeFile(wb, `Paralel_Jenjang_${paralelJenjangStr}_${safeMapel}.xlsx`);
    } else {
      if (paralelLegerData.rows.length === 0) {
        return;
      }

      const headers = [
        "No",
        "Peringkat Paralel",
        "Kelas",
        "NIS",
        "Nama Siswa",
        ...paralelSubjects.map(m => m.nama),
        "Total Nilai",
        "Rata-Rata"
      ];

      const dataRows = paralelLegerData.rows.map((r, idx) => [
        idx + 1,
        r.rank > 0 ? r.rank : '-',
        r.kelas.nama,
        r.student.nis || '-',
        r.student.nama,
        ...paralelSubjects.map(m => r.grades[m.id] ?? '-'),
        r.totalScore,
        r.averageScore
      ]);

      const avgRow = [
        '',
        '',
        '',
        '',
        `Rerata Jenjang ${paralelJenjangStr}`,
        ...paralelSubjects.map(m => paralelLegerData.subjectAverages[m.id] || '-'),
        '-',
        paralelLegerData.overallAverage || '-'
      ];

      const titleBlock = [
        [`SMP AL IRSYAD SURAKARTA - LEGER & PERINGKAT PARALEL JENJANG ${paralelJenjangStr}`],
        [`Tahun Ajaran: ${activePeriod?.tahunAjaran || '-'} (${activePeriod?.semester || '-'})`, `Penilaian: ${formatTipeUjian(activePeriod?.tipeUjian) || '-'}`],
        []
      ];

      const sheetAoa = [...titleBlock, headers, ...dataRows, avgRow];
      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.aoa_to_sheet(sheetAoa);
      ws['!cols'] = [
        { wch: 6 },
        { wch: 16 },
        { wch: 12 },
        { wch: 15 },
        { wch: 34 },
        ...paralelSubjects.map(m => ({ wch: Math.max(14, Math.min(24, m.nama.length + 4)) })),
        { wch: 13 },
        { wch: 13 }
      ];
      ws['!rows'] = sheetAoa.map((_, idx) => ({
        hpt: idx === titleBlock.length ? 28 : 22
      }));

      XLSX.utils.book_append_sheet(wb, ws, `Peringkat_Paralel_${paralelJenjangStr}`);
      XLSX.writeFile(wb, `Hasil_Paralel_Semua_Mapel_Jenjang_${paralelJenjangStr}.xlsx`);
    }
  };

  // Print execution method (single class OR parallel jenjang)
  const executePrintElement = (elementId: string) => {
    const printArea = document.getElementById(elementId);
    if (!printArea) return;

    const existingHelper = document.getElementById('print-helper-area');
    if (existingHelper) existingHelper.remove();

    const printHelper = document.createElement('div');
    printHelper.id = 'print-helper-area';
    printHelper.innerHTML = printArea.innerHTML;

    const helperStyle = document.createElement('style');
    helperStyle.id = 'print-helper-styles';
    helperStyle.innerHTML = `
      @media print {
        body {
          background: #ffffff !important;
          color: #000000 !important;
          -webkit-print-color-adjust: exact !important;
          print-color-adjust: exact !important;
        }
        body > *:not(#print-helper-area) {
          display: none !important;
          height: 0 !important;
          overflow: hidden !important;
          visibility: hidden !important;
        }
        #print-helper-area, #print-helper-area * {
          visibility: visible !important;
        }
        #print-helper-area {
          display: block !important;
          width: 100% !important;
          box-sizing: border-box !important;
          background: #ffffff !important;
          color: #000000 !important;
          font-family: "Times New Roman", Times, serif !important;
          padding: 0 !important;
          margin: 0 !important;
        }
        @page {
          size: landscape !important;
          margin: 10mm 10mm 10mm 10mm !important;
        }
        table {
          border-collapse: collapse !important;
          width: 100% !important;
        }
        table, th, td {
          border: 1px solid #000000 !important;
        }
        th, td {
          padding: 3.5px 4px !important;
          font-size: 8.5px !important;
          color: #000000 !important;
        }
        th {
          background-color: #f1f5f9 !important;
          font-weight: bold !important;
          text-align: center !important;
        }
        .table-no-border, .table-no-border tr, .table-no-border td {
          border: none !important;
        }
        .print-no-break {
          break-inside: avoid !important;
        }
      }
    `;

    document.head.appendChild(helperStyle);
    document.body.appendChild(printHelper);

    setTimeout(() => {
      window.print();
      setTimeout(() => {
        printHelper.remove();
        helperStyle.remove();
      }, 500);
    }, 100);
  };

  // Per-jenjang -> per-kelas migration detection for Admin
  const pendingPerClassDiffs = useMemo(() => {
    return detectAllPerJenjangConversionDiffs(db, activePeriod);
  }, [db, activePeriod]);

  const [isAdminApprovalOpen, setIsAdminApprovalOpen] = useState(false);
  const [hasDismissedAdminApproval, setHasDismissedAdminApproval] = useState(false);
  const [isApplyingAdminApproval, setIsApplyingAdminApproval] = useState(false);
  const [adminApprovalMessage, setAdminApprovalMessage] = useState('');
  const [isCleaningOrphanedTp, setIsCleaningOrphanedTp] = useState(false);

  const hasOrphanedTp3 = useMemo(() => {
    if (activeTP?.tp3?.trim()) return false;
    return studentsInKelas.some(student => {
      const rec = allNilai.find(
        n => n.siswaId === student.id && n.mapelId === selectedMapelId && (n.periodeId === activePeriod?.id || !n.periodeId)
      );
      return Boolean(rec && (rec.tp3NilaiAsli !== undefined || rec.tp3Nilai !== undefined));
    });
  }, [activeTP, studentsInKelas, allNilai, selectedMapelId, activePeriod]);

  const hasOrphanedTp4 = useMemo(() => {
    if (activeTP?.tp4?.trim()) return false;
    return studentsInKelas.some(student => {
      const rec = allNilai.find(
        n => n.siswaId === student.id && n.mapelId === selectedMapelId && (n.periodeId === activePeriod?.id || !n.periodeId)
      );
      return Boolean(rec && (rec.tp4NilaiAsli !== undefined || rec.tp4Nilai !== undefined));
    });
  }, [activeTP, studentsInKelas, allNilai, selectedMapelId, activePeriod]);

  const hasOrphanedTp = hasOrphanedTp3 || hasOrphanedTp4;

  const handleCleanupOrphanedTp = async () => {
    if (!onUpdate || !activePeriod || !selectedMapelId || !hasOrphanedTp || isCleaningOrphanedTp) return;
    setIsCleaningOrphanedTp(true);
    try {
      const clearTp3 = !activeTP?.tp3?.trim();
      const clearTp4 = !activeTP?.tp4?.trim();
      const updatedMap = new Map<string, NilaiSiswa>();

      for (const student of studentsInKelas) {
        const rec = allNilai.find(
          n => n.siswaId === student.id && n.mapelId === selectedMapelId && (n.periodeId === activePeriod.id || !n.periodeId)
        );
        if (!rec) continue;

        const needsTp3Clear = clearTp3 && (rec.tp3NilaiAsli !== undefined || rec.tp3Nilai !== undefined);
        const needsTp4Clear = clearTp4 && (rec.tp4NilaiAsli !== undefined || rec.tp4Nilai !== undefined);
        if (!needsTp3Clear && !needsTp4Clear) continue;

        const nextTp3Asli = clearTp3 ? undefined : rec.tp3NilaiAsli;
        const nextTp3Nilai = clearTp3 ? undefined : rec.tp3Nilai;
        const nextTp4Asli = clearTp4 ? undefined : rec.tp4NilaiAsli;
        const nextTp4Nilai = clearTp4 ? undefined : rec.tp4Nilai;

        const validScores: number[] = [];
        if (typeof rec.tp1Nilai === 'number' && rec.tp1Nilai > 0) validScores.push(rec.tp1Nilai);
        if (typeof rec.tp2Nilai === 'number' && rec.tp2Nilai > 0) validScores.push(rec.tp2Nilai);
        if (!clearTp3 && typeof nextTp3Nilai === 'number' && nextTp3Nilai > 0) validScores.push(nextTp3Nilai);
        if (!clearTp4 && typeof nextTp4Nilai === 'number' && nextTp4Nilai > 0) validScores.push(nextTp4Nilai);
        if (isPstsPeriod) {
          const pstsVal = getPstsValue(student.id, selectedMapelId);
          if (typeof pstsVal === 'number' && pstsVal > 0) validScores.push(pstsVal);
        }
        if (typeof rec.nilaiUjian === 'number' && rec.nilaiUjian > 0) validScores.push(rec.nilaiUjian);

        const hasComponentInput =
          (typeof rec.tp1Nilai === 'number' && rec.tp1Nilai > 0) ||
          (typeof rec.tp2Nilai === 'number' && rec.tp2Nilai > 0) ||
          (!clearTp3 && typeof nextTp3Nilai === 'number' && nextTp3Nilai > 0) ||
          (!clearTp4 && typeof nextTp4Nilai === 'number' && nextTp4Nilai > 0) ||
          (typeof rec.nilaiUjian === 'number' && rec.nilaiUjian > 0);

        const nextNilaiAkhir = hasComponentInput && validScores.length > 0
          ? Math.round(validScores.reduce((a, b) => a + b, 0) / validScores.length)
          : rec.nilaiAkhir;

        updatedMap.set(rec.id, {
          ...rec,
          tp3NilaiAsli: nextTp3Asli,
          tp3Nilai: nextTp3Nilai,
          tp4NilaiAsli: nextTp4Asli,
          tp4Nilai: nextTp4Nilai,
          nilaiAkhir: nextNilaiAkhir
        });
      }

      if (updatedMap.size === 0) return;

      const mergedNilai = (db.nilaiSiswa || []).map(n => updatedMap.get(n.id) || n);
      await onUpdate({
        ...db,
        nilaiSiswa: mergedNilai
      });

      const removedLabels = [clearTp3 && hasOrphanedTp3 ? 'TP 3' : '', clearTp4 && hasOrphanedTp4 ? 'TP 4' : ''].filter(Boolean).join(' & ');
      setAdminApprovalMessage(
        `Berhasil menghapus nilai ${removedLabels} yang tersisa untuk ${updatedMap.size} siswa di Kelas ${activeKelas?.nama || ''} (${activeMapel?.nama || ''}) dan memperbarui Nilai Akhir.`
      );
    } catch (err) {
      console.error('Gagal menghapus nilai TP3/TP4 tersisa:', err);
      setAdminApprovalMessage('Gagal menghapus nilai TP 3 / TP 4 tersisa. Silakan coba kembali.');
    } finally {
      setIsCleaningOrphanedTp(false);
    }
  };

  React.useEffect(() => {
    if (pendingPerClassDiffs.length > 0 && !hasDismissedAdminApproval) {
      setIsAdminApprovalOpen(true);
    } else if (pendingPerClassDiffs.length === 0) {
      setIsAdminApprovalOpen(false);
    }
  }, [pendingPerClassDiffs.length, hasDismissedAdminApproval]);

  const handleApprovePerClassDiffs = async (targetDiffs: ClassPerJenjangConversionDiff[]) => {
    if (!onUpdate || targetDiffs.length === 0 || isApplyingAdminApproval) return;
    setIsApplyingAdminApproval(true);
    try {
      const updatedRecords: NilaiSiswa[] = targetDiffs.flatMap(d => d.updatedRecords);
      const updatedMap = new Map<string, NilaiSiswa>();
      updatedRecords.forEach(r => updatedMap.set(r.id, r));

      const mergedNilai = [
        ...(db.nilaiSiswa || []).filter(n => !updatedMap.has(n.id)),
        ...Array.from(updatedMap.values())
      ];

      await onUpdate({
        ...db,
        nilaiSiswa: mergedNilai
      });

      const totalStudentsUpdated = updatedMap.size;
      setAdminApprovalMessage(
        `Konversi nilai per kelas disetujui & diterapkan untuk ${targetDiffs.length} kelas/mapel (${totalStudentsUpdated} data nilai siswa).`
      );
      if (targetDiffs.length === pendingPerClassDiffs.length) {
        setIsAdminApprovalOpen(false);
      }
    } catch (err) {
      console.error('Admin approve per-class error:', err);
      setAdminApprovalMessage('Gagal menyimpan persetujuan konversi per kelas. Silakan coba kembali.');
    } finally {
      setIsApplyingAdminApproval(false);
    }
  };

  const handlePrint = () => executePrintElement('admin-print-nilai-area');
  const handlePrintParalel = () => executePrintElement('admin-print-paralel-area');

  return (
    <div className="space-y-6">

      {adminApprovalMessage && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-2xl text-xs font-semibold flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{adminApprovalMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setAdminApprovalMessage('')}
            className="p-1 text-emerald-600 hover:bg-emerald-100 rounded-lg cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {pendingPerClassDiffs.length > 0 && (
        <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5 sm:mt-0" />
            <div className="text-xs text-amber-950 leading-snug">
              <span className="font-bold">Terdeteksi Nilai Tersimpan Memakai Konversi Per Jenjang:</span>{' '}
              <span>
                Terdapat <strong>{pendingPerClassDiffs.length} kelas/mapel</strong> yang masih memakai konversi per jenjang. Setujui untuk menyesuaikan ke konversi lingkup kelas.
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsAdminApprovalOpen(true)}
            className="px-3.5 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold rounded-xl inline-flex items-center gap-1.5 shadow-2xs shrink-0 cursor-pointer self-start sm:self-auto"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Tinjau &amp; Setujui ({pendingPerClassDiffs.length})</span>
          </button>
        </div>
      )}
      
      {/* Top Banner Card */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6">
        <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="p-2 bg-emerald-50 text-emerald-700 rounded-xl">
                <CheckSquare className="w-5 h-5" />
              </span>
              <h2 className="text-lg font-black text-slate-800 tracking-tight font-sans">
                Monitoring & Cek Input Nilai Semua Kelas
              </h2>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed max-w-2xl">
              Pemeriksaan komprehensif input nilai siswa — tinjau perbandingan <strong>Nilai Asli</strong> (skor murni guru) vs <strong>Nilai Konversi</strong> (katrol/skala rapor), nilai akhir, serta cetak hasil paralel berdasarkan jenjang.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
            {/* View Mode Switcher: Detail vs Matriks vs Paralel Jenjang */}
            <div className="bg-slate-100 p-1 rounded-xl flex items-center flex-wrap text-xs font-bold text-slate-600">
              <button
                type="button"
                onClick={() => setActiveTabSubView('detail')}
                className={`px-3 py-1.5 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
                  activeTabSubView === 'detail'
                    ? 'bg-white text-emerald-900 shadow-2xs font-extrabold'
                    : 'hover:text-slate-900'
                }`}
              >
                <Layers className="w-3.5 h-3.5 text-emerald-600" />
                <span>Detail Kelas & Mapel</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTabSubView('matriks')}
                className={`px-3 py-1.5 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
                  activeTabSubView === 'matriks'
                    ? 'bg-white text-emerald-900 shadow-2xs font-extrabold'
                    : 'hover:text-slate-900'
                }`}
              >
                <BarChart2 className="w-3.5 h-3.5 text-blue-600" />
                <span>Matriks Rekap</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTabSubView('paralel')}
                className={`px-3 py-1.5 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
                  activeTabSubView === 'paralel'
                    ? 'bg-white text-indigo-900 shadow-2xs font-extrabold'
                    : 'hover:text-slate-900'
                }`}
              >
                <Award className="w-3.5 h-3.5 text-indigo-600" />
                <span>Hasil Paralel Jenjang</span>
              </button>
            </div>

            {activeTabSubView === 'detail' && (
              <>
                <button
                  type="button"
                  onClick={handleExportExcel}
                  className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 shadow-2xs transition active:scale-95 cursor-pointer"
                  title="Unduh data nilai asli dan konversi ke Excel"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Ekspor Excel</span>
                </button>
                <button
                  type="button"
                  onClick={handlePrint}
                  className="px-3.5 py-2 bg-slate-800 hover:bg-slate-900 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 shadow-2xs transition active:scale-95 cursor-pointer"
                  title="Cetak format cetak resmi per kelas"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Cetak Rekap</span>
                </button>
              </>
            )}

            {activeTabSubView === 'paralel' && (
              <>
                <button
                  type="button"
                  onClick={handleExportParalelExcel}
                  disabled={paralelMode === 'mapel' ? paralelPerMapelData.rows.length === 0 : paralelLegerData.rows.length === 0}
                  className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold rounded-xl text-xs flex items-center gap-1.5 shadow-2xs transition active:scale-95 cursor-pointer"
                  title="Unduh file Excel hasil nilai paralel jenjang agar mudah diedit"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Cetak / Unduh Excel</span>
                </button>
                <button
                  type="button"
                  onClick={handlePrintParalel}
                  disabled={paralelMode === 'mapel' ? paralelPerMapelData.rows.length === 0 : paralelLegerData.rows.length === 0}
                  className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold rounded-xl text-xs flex items-center gap-1.5 shadow-2xs transition active:scale-95 cursor-pointer"
                  title="Cetak hasil paralel nilai jenjang terpilih"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Cetak Paralel Jenjang {paralelJenjangStr}</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Global Summary Metric Cards */}
        {activeTabSubView === 'paralel' ? (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-6 pt-5 border-t border-slate-100">
            <div className="p-3.5 bg-slate-50 border border-slate-150 rounded-xl">
              <span className="text-[10px] uppercase font-bold text-slate-400 font-mono tracking-wider flex items-center gap-1">
                <Users className="w-3.5 h-3.5 text-slate-400" /> Siswa Jenjang {paralelJenjangStr}
              </span>
              <div className="text-xl font-black text-slate-800 mt-1">
                {paralelStudents.length} <span className="text-xs text-slate-400 font-normal">Siswa</span>
              </div>
              <p className="text-[10px] text-slate-500 mt-0.5">{paralelClasses.length} kelas paralel</p>
            </div>

            {paralelMode === 'mapel' ? (
              <>
                <div className="p-3.5 bg-amber-50/60 border border-amber-100 rounded-xl">
                  <span className="text-[10px] uppercase font-bold text-amber-800 font-mono tracking-wider flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5 text-amber-600" /> Rerata Asli Jenjang
                  </span>
                  <div className="text-xl font-black text-amber-950 mt-1">
                    {paralelPerMapelData.overallStats.avgAsli > 0 ? paralelPerMapelData.overallStats.avgAsli : '-'}
                  </div>
                  <p className="text-[10px] text-amber-700/80 mt-0.5">{activeMapel?.nama || 'Mapel terpilih'}</p>
                </div>

                <div className="p-3.5 bg-emerald-50/70 border border-emerald-100 rounded-xl">
                  <span className="text-[10px] uppercase font-bold text-emerald-800 font-mono tracking-wider flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Rerata Rapor Jenjang
                  </span>
                  <div className="text-xl font-black text-emerald-950 mt-1">
                    {paralelPerMapelData.overallStats.avgAkhir > 0 ? paralelPerMapelData.overallStats.avgAkhir : '-'}
                  </div>
                  <p className="text-[10px] text-emerald-700/80 mt-0.5">
                    Min {paralelPerMapelData.overallStats.minAkhir || '-'} • Max {paralelPerMapelData.overallStats.maxAkhir || '-'}
                  </p>
                </div>

                <div className="p-3.5 bg-indigo-50/60 border border-indigo-100 rounded-xl">
                  <span className="text-[10px] uppercase font-bold text-indigo-800 font-mono tracking-wider flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-indigo-600" /> Progres Jenjang {paralelJenjangStr}
                  </span>
                  <div className="text-xl font-black text-indigo-950 mt-1">
                    {paralelPerMapelData.overallStats.totalSiswa > 0
                      ? Math.round((paralelPerMapelData.overallStats.gradedCount / paralelPerMapelData.overallStats.totalSiswa) * 100)
                      : 0}%
                  </div>
                  <p className="text-[10px] text-indigo-700/80 mt-0.5">
                    {paralelPerMapelData.overallStats.gradedCount} / {paralelPerMapelData.overallStats.totalSiswa} siswa dinilai
                  </p>
                </div>
              </>
            ) : (
              <>
                <div className="p-3.5 bg-indigo-50/60 border border-indigo-100 rounded-xl">
                  <span className="text-[10px] uppercase font-bold text-indigo-800 font-mono tracking-wider flex items-center gap-1">
                    <BookOpen className="w-3.5 h-3.5 text-indigo-600" /> Cakupan Mapel
                  </span>
                  <div className="text-xl font-black text-indigo-950 mt-1">
                    {paralelSubjects.length} <span className="text-xs font-normal text-indigo-600">Mapel</span>
                  </div>
                  <p className="text-[10px] text-indigo-700/80 mt-0.5">
                    {paralelExcludePaiTahfidz ? 'Mode Peringkat (Tanpa PAI & Tahfidz)' : 'Semua Mapel + Tahfidz'}
                  </p>
                </div>

                <div className="p-3.5 bg-emerald-50/70 border border-emerald-100 rounded-xl">
                  <span className="text-[10px] uppercase font-bold text-emerald-800 font-mono tracking-wider flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Rerata Jenjang {paralelJenjangStr}
                  </span>
                  <div className="text-xl font-black text-emerald-950 mt-1">
                    {paralelLegerData.overallAverage > 0 ? paralelLegerData.overallAverage : '-'}
                  </div>
                  <p className="text-[10px] text-emerald-700/80 mt-0.5">Rata-rata nilai seluruh siswa</p>
                </div>

                <div className="p-3.5 bg-amber-50/60 border border-amber-100 rounded-xl">
                  <span className="text-[10px] uppercase font-bold text-amber-800 font-mono tracking-wider flex items-center gap-1">
                    <Award className="w-3.5 h-3.5 text-amber-600" /> Peringkat 1 Jenjang
                  </span>
                  <div className="text-sm font-black text-amber-950 mt-1 truncate">
                    {paralelLegerData.rows.find(r => r.rank === 1)?.student.nama || '-'}
                  </div>
                  <p className="text-[10px] text-amber-700/80 mt-0.5">
                    {paralelLegerData.rows.find(r => r.rank === 1)
                      ? `Kelas ${paralelLegerData.rows.find(r => r.rank === 1)?.kelas.nama} • Total ${paralelLegerData.rows.find(r => r.rank === 1)?.totalScore}`
                      : 'Belum ada nilai'}
                  </p>
                </div>
              </>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-6 pt-5 border-t border-slate-100">
            <div className="p-3.5 bg-slate-50 border border-slate-150 rounded-xl">
              <span className="text-[10px] uppercase font-bold text-slate-400 font-mono tracking-wider flex items-center gap-1">
                <Users className="w-3.5 h-3.5 text-slate-400" /> Total Siswa Kelas
              </span>
              <div className="text-xl font-black text-slate-800 mt-1">
                {classStats.totalSiswa} <span className="text-xs text-slate-400 font-normal">Siswa</span>
              </div>
              <p className="text-[10px] text-slate-500 mt-0.5">{classStats.totalGraded} siswa telah dinilai</p>
            </div>

            <div className="p-3.5 bg-amber-50/60 border border-amber-100 rounded-xl">
              <span className="text-[10px] uppercase font-bold text-amber-800 font-mono tracking-wider flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5 text-amber-600" /> Rerata Nilai Asli
              </span>
              <div className="text-xl font-black text-amber-950 mt-1">
                {classStats.avgOverallAsli > 0 ? classStats.avgOverallAsli : '-'}
              </div>
              <p className="text-[10px] text-amber-700/80 mt-0.5">Skor murni sebelum konversi</p>
            </div>

            <div className="p-3.5 bg-emerald-50/70 border border-emerald-100 rounded-xl">
              <span className="text-[10px] uppercase font-bold text-emerald-800 font-mono tracking-wider flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Rerata Nilai Rapor
              </span>
              <div className="text-xl font-black text-emerald-950 mt-1">
                {classStats.avgNilaiAkhir > 0 ? classStats.avgNilaiAkhir : '-'}
              </div>
              <p className="text-[10px] text-emerald-700/80 mt-0.5">
                {classStats.katrolDiff > 0 ? `+${classStats.katrolDiff} poin katrol/skala` : 'Sesuai nilai murni'}
              </p>
            </div>

            <div className="p-3.5 bg-blue-50/60 border border-blue-100 rounded-xl">
              <span className="text-[10px] uppercase font-bold text-blue-800 font-mono tracking-wider flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-blue-600" /> Progres Pengisian
              </span>
              <div className="text-xl font-black text-blue-950 mt-1">
                {classStats.progressPct}%
              </div>
              <div className="w-full bg-blue-100 h-1.5 rounded-full mt-1.5 overflow-hidden">
                <div 
                  className="bg-blue-600 h-full rounded-full transition-all duration-300"
                  style={{ width: `${classStats.progressPct}%` }}
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* FILTER & SELECTION CONTROLS */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 space-y-4">
        
        {/* Row 1: Tingkat & Search */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
          {activeTabSubView === 'paralel' ? (
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-xs font-bold text-slate-500 mr-1 flex items-center gap-1">
                <GraduationCap className="w-3.5 h-3.5" /> Pilih Jenjang:
              </span>
              {availableJenjangList.map(lvl => (
                <button
                  key={lvl.num}
                  type="button"
                  onClick={() => setParalelJenjangNum(String(lvl.num))}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    paralelJenjangNum === String(lvl.num)
                      ? 'bg-indigo-600 text-white shadow-2xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  Jenjang {lvl.str} (Kelas {lvl.num})
                </button>
              ))}
            </div>
          ) : (
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-xs font-bold text-slate-500 mr-1 flex items-center gap-1">
                <Filter className="w-3.5 h-3.5" /> Tingkat:
              </span>
              {['ALL', '7', '8', '9'].map(lvl => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setSelectedTingkat(lvl)}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    selectedTingkat === lvl
                      ? 'bg-slate-900 text-white shadow-2xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {lvl === 'ALL' ? 'Semua Tingkat' : `Kelas ${lvl}`}
                </button>
              ))}
            </div>
          )}

          {/* Search bar */}
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              placeholder={activeTabSubView === 'paralel' ? 'Cari siswa, NIS, atau kelas...' : 'Cari nama atau NIS siswa...'}
              className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
            />
          </div>
        </div>

        {/* Row 2 for Paralel View */}
        {activeTabSubView === 'paralel' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-3 border-t border-slate-100 items-end">
            {/* Jenis Rekap Paralel */}
            <div>
              <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                Jenis Rekap Paralel
              </label>
              <div className="grid grid-cols-2 bg-slate-100 p-0.5 rounded-xl text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setParalelMode('mapel')}
                  className={`py-1.5 rounded-lg transition-all cursor-pointer ${
                    paralelMode === 'mapel' ? 'bg-white text-indigo-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Per Mapel
                </button>
                <button
                  type="button"
                  onClick={() => setParalelMode('semua_mapel')}
                  className={`py-1.5 rounded-lg transition-all cursor-pointer ${
                    paralelMode === 'semua_mapel' ? 'bg-white text-indigo-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Semua Mapel
                </button>
              </div>
            </div>

            {paralelMode === 'mapel' ? (
              <>
                {/* Pilih Mapel */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Mata Pelajaran
                  </label>
                  <select
                    value={selectedMapelId}
                    onChange={e => setSelectedMapelId(e.target.value)}
                    className="w-full text-xs font-bold bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 cursor-pointer"
                  >
                    {currentMapels.map(m => (
                      <option key={m.id} value={m.id}>
                        {m.nama}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Mode Kolom */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Tampilan Kolom Nilai
                  </label>
                  <div className="grid grid-cols-3 bg-slate-100 p-0.5 rounded-xl text-[11px] font-bold">
                    <button
                      type="button"
                      onClick={() => setViewMode('both')}
                      className={`py-1.5 rounded-lg transition-all cursor-pointer ${
                        viewMode === 'both' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Semua
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('asli')}
                      className={`py-1.5 rounded-lg transition-all cursor-pointer ${
                        viewMode === 'asli' ? 'bg-amber-100 text-amber-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Asli
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('konversi')}
                      className={`py-1.5 rounded-lg transition-all cursor-pointer ${
                        viewMode === 'konversi' ? 'bg-emerald-100 text-emerald-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Konversi
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                  Cakupan Mata Pelajaran
                </label>
                <div className="grid grid-cols-2 bg-slate-100 p-0.5 rounded-xl text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => setParalelExcludePaiTahfidz(false)}
                    className={`py-1.5 rounded-lg transition-all cursor-pointer ${
                      !paralelExcludePaiTahfidz ? 'bg-white text-emerald-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Semua Mapel + Tahfidz ({paralelSubjects.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setParalelExcludePaiTahfidz(true)}
                    className={`py-1.5 rounded-lg transition-all cursor-pointer ${
                      paralelExcludePaiTahfidz ? 'bg-white text-indigo-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Mode Peringkat (Tanpa PAI & Tahfidz)
                  </button>
                </div>
              </div>
            )}

            {/* Urutan Paralel */}
            <div>
              <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                Urutan Daftar Siswa
              </label>
              <button
                type="button"
                onClick={() => setParalelSortByRank(prev => !prev)}
                className={`w-full px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border transition cursor-pointer ${
                  paralelSortByRank
                    ? 'bg-indigo-600 text-white border-indigo-700'
                    : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                }`}
              >
                <ArrowUpDown className="w-3.5 h-3.5" />
                <span>{paralelSortByRank ? 'Urut Peringkat Paralel' : 'Urut Per Kelas & Absen'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Row 2: Kelas Dropdown, Mapel Dropdown, and View Mode */}
        {activeTabSubView === 'detail' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-3 border-t border-slate-100">
            
            {/* Kelas Selector */}
            <div>
              <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                Pilih Kelas
              </label>
              <select
                value={selectedKelasId}
                onChange={e => setSelectedKelasId(e.target.value)}
                className="w-full text-xs font-bold bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 cursor-pointer"
              >
                {filteredKelasList.map(k => (
                  <option key={k.id} value={k.id}>
                    Kelas {k.nama} ({currentSiswa.filter(s => s.kelasId === k.id).length} Siswa)
                  </option>
                ))}
              </select>
            </div>

            {/* Mapel Selector */}
            <div>
              <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                Pilih Mata Pelajaran
              </label>
              <select
                value={selectedMapelId}
                onChange={e => setSelectedMapelId(e.target.value)}
                className="w-full text-xs font-bold bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 cursor-pointer"
              >
                {currentMapels.map(m => (
                  <option key={m.id} value={m.id}>
                    {m.nama}
                  </option>
                ))}
              </select>
            </div>

            {/* Mode Kolom: Asli & Konversi */}
            <div>
              <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                Tampilan Kolom Nilai
              </label>
              <div className="grid grid-cols-3 bg-slate-100 p-0.5 rounded-xl text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setViewMode('both')}
                  className={`py-1.5 rounded-lg transition-all cursor-pointer ${
                    viewMode === 'both' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                  title="Tampilkan Nilai Asli dan Konversi berdampingan"
                >
                  Semua
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('asli')}
                  className={`py-1.5 rounded-lg transition-all cursor-pointer ${
                    viewMode === 'asli' ? 'bg-amber-100 text-amber-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                  title="Hanya Nilai Asli (Murni)"
                >
                  Asli
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('konversi')}
                  className={`py-1.5 rounded-lg transition-all cursor-pointer ${
                    viewMode === 'konversi' ? 'bg-emerald-100 text-emerald-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                  title="Hanya Nilai Konversi / Rapor"
                >
                  Konversi
                </button>
              </div>
            </div>

            {/* Status Filter */}
            <div>
              <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                Status Pengisian Siswa
              </label>
              <select
                value={statusFilter}
                onChange={e => setStatusFilter(e.target.value as any)}
                className="w-full text-xs font-bold bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 cursor-pointer"
              >
                <option value="ALL">Semua Siswa ({studentsInKelas.length})</option>
                <option value="GRADED">Sudah Ada Nilai ({detailedRows.filter(r => r.hasAnyGrade).length})</option>
                <option value="UNGRADED">Belum Diisi ({detailedRows.filter(r => !r.hasAnyGrade).length})</option>
              </select>
            </div>

          </div>
        )}

      </div>

      {/* DETAIL VIEW: PER KELAS & MAPEL */}
      {activeTabSubView === 'detail' && (
        <div className="space-y-4">
          
          {/* Active Teacher & TP Indicator Card */}
          <div className="p-4 bg-gradient-to-r from-emerald-50/70 via-slate-50 to-amber-50/40 rounded-2xl border border-emerald-100 flex flex-col md:flex-row justify-between items-start md:items-center gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-emerald-950 uppercase tracking-wide">
                  Kelas {activeKelas?.nama} • {activeMapel?.nama}
                </span>
                <span className="text-[10px] px-2 py-0.5 rounded-md font-bold bg-emerald-100 text-emerald-800">
                  {activePeriod?.tahunAjaran} ({activePeriod?.semester})
                </span>
              </div>
              <p className="text-xs text-slate-600 flex items-center gap-1.5">
                <GraduationCap className="w-3.5 h-3.5 text-emerald-700" />
                <span>Guru Pengampu: <strong>{assignedTeacher?.nama || 'Belum Ditugaskan di Data Guru'}</strong></span>
                {assignedTeacher?.username && (
                  <span className="text-[10px] text-slate-400 font-mono">({assignedTeacher.username})</span>
                )}
              </p>
            </div>

            {/* TP defined info */}
            <div className="text-right text-[11px] text-slate-500">
              {activeTP ? (
                <div className="flex items-center gap-1 text-emerald-800 font-medium">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  <span>TP Terdefinisi: <strong>{[activeTP.tp1, activeTP.tp2, activeTP.tp3, activeTP.tp4].filter(Boolean).length} TP</strong></span>
                </div>
              ) : (
                <div className="flex items-center gap-1 text-amber-700 font-medium">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                  <span>Guru belum menyusun TP untuk mapel & jenjang ini</span>
                </div>
              )}
            </div>
          </div>

          {hasOrphanedTp && onUpdate && (
            <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start sm:items-center gap-2.5">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5 sm:mt-0" />
                <div className="text-xs text-rose-950 leading-snug">
                  <span className="font-bold">
                    Terdeteksi Nilai {[hasOrphanedTp3 ? 'TP 3' : '', hasOrphanedTp4 ? 'TP 4' : ''].filter(Boolean).join(' & ')} Tersisa di Database:
                  </span>{' '}
                  <span>
                    Deskripsi {[hasOrphanedTp3 ? 'TP 3' : '', hasOrphanedTp4 ? 'TP 4' : ''].filter(Boolean).join(' & ')} sudah tidak aktif/dihapus oleh guru, namun angka nilainya masih tersimpan di database. Klik tombol di samping untuk menghapusnya.
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCleanupOrphanedTp}
                disabled={isCleaningOrphanedTp}
                className="px-3.5 py-2 bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-xs font-bold rounded-xl inline-flex items-center gap-1.5 shadow-2xs shrink-0 cursor-pointer self-start sm:self-auto"
              >
                {isCleaningOrphanedTp ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Menghapus...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Hapus Nilai {[hasOrphanedTp3 ? 'TP 3' : '', hasOrphanedTp4 ? 'TP 4' : ''].filter(Boolean).join(' & ')}</span>
                  </>
                )}
              </button>
            </div>
          )}

          {/* MAIN DATA TABLE */}
          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[950px]">
                <thead>
                  <tr className="bg-slate-50/90 border-b border-slate-200 text-slate-600 text-[10px] font-bold tracking-wider uppercase">
                    <th className="py-3 px-3 text-center w-12 border-r border-slate-100">No</th>
                    <th className="py-3 px-3 text-center w-24 border-r border-slate-100">NIS</th>
                    <th className="py-3 px-4 min-w-[180px] border-r border-slate-100">Nama Siswa</th>
                    
                    {/* TP 1 */}
                    {(viewMode === 'both' || viewMode === 'asli') && (
                      <th className="py-3 px-2 text-center w-14 font-mono text-amber-900 bg-amber-50/60 border-r border-amber-100" title="Nilai Asli / Murni TP 1">
                        Asli TP1
                      </th>
                    )}
                    {(viewMode === 'both' || viewMode === 'konversi') && (
                      <th className="py-3 px-2 text-center w-14 font-mono text-emerald-900 bg-emerald-50/50 border-r border-emerald-100" title="Nilai Konversi / Rapor TP 1">
                        Nilai TP1
                      </th>
                    )}

                    {/* TP 2 */}
                    {(viewMode === 'both' || viewMode === 'asli') && (
                      <th className="py-3 px-2 text-center w-14 font-mono text-amber-900 bg-amber-50/60 border-r border-amber-100" title="Nilai Asli / Murni TP 2">
                        Asli TP2
                      </th>
                    )}
                    {(viewMode === 'both' || viewMode === 'konversi') && (
                      <th className="py-3 px-2 text-center w-14 font-mono text-emerald-900 bg-emerald-50/50 border-r border-emerald-100" title="Nilai Konversi / Rapor TP 2">
                        Nilai TP2
                      </th>
                    )}

                    {/* TP 3 */}
                    {(activeTP?.tp3 || detailedRows.some(r => r.tp3Asli !== '' || r.tp3Konversi !== '')) && (
                      <>
                        {(viewMode === 'both' || viewMode === 'asli') && (
                          <th className="py-3 px-2 text-center w-14 font-mono text-amber-900 bg-amber-50/60 border-r border-amber-100" title="Nilai Asli / Murni TP 3">
                            Asli TP3
                          </th>
                        )}
                        {(viewMode === 'both' || viewMode === 'konversi') && (
                          <th className="py-3 px-2 text-center w-14 font-mono text-emerald-900 bg-emerald-50/50 border-r border-emerald-100" title="Nilai Konversi / Rapor TP 3">
                            Nilai TP3
                          </th>
                        )}
                      </>
                    )}

                    {/* TP 4 */}
                    {(activeTP?.tp4 || detailedRows.some(r => r.tp4Asli !== '' || r.tp4Konversi !== '')) && (
                      <>
                        {(viewMode === 'both' || viewMode === 'asli') && (
                          <th className="py-3 px-2 text-center w-14 font-mono text-amber-900 bg-amber-50/60 border-r border-amber-100" title="Nilai Asli / Murni TP 4">
                            Asli TP4
                          </th>
                        )}
                        {(viewMode === 'both' || viewMode === 'konversi') && (
                          <th className="py-3 px-2 text-center w-14 font-mono text-emerald-900 bg-emerald-50/50 border-r border-emerald-100" title="Nilai Konversi / Rapor TP 4">
                            Nilai TP4
                          </th>
                        )}
                      </>
                    )}

                    {/* Nilai PSTS (for PSAS1 / PSAT) */}
                    {isPstsPeriod && (
                      <th className="py-3 px-2 text-center w-16 font-mono text-emerald-900 bg-emerald-50/45 border-r border-emerald-100" title="Nilai Raport PSTS sebelumnya yang ikut dirata-rata">
                        {pstsLabel}
                      </th>
                    )}

                    {/* Ujian */}
                    {(viewMode === 'both' || viewMode === 'asli') && (
                      <th className="py-3 px-2 text-center w-14 font-mono text-amber-900 bg-amber-50/60 border-r border-amber-100" title="Nilai Asli / Murni Ujian">
                        Asli Ujian
                      </th>
                    )}
                    {(viewMode === 'both' || viewMode === 'konversi') && (
                      <th className="py-3 px-2 text-center w-14 font-mono text-emerald-900 bg-emerald-50/50 border-r border-emerald-100" title="Nilai Konversi / Rapor Ujian">
                        Nilai Ujian
                      </th>
                    )}

                    {/* Nilai Akhir */}
                    <th className="py-3 px-3 text-center w-16 font-bold text-slate-900 bg-slate-100 border-r border-slate-200">
                      Nilai Akhir
                    </th>

                    {/* Deskripsi Capaian */}
                    <th className="py-3 px-4 min-w-[240px]">
                      Deskripsi Capaian (Kurikulum Merdeka)
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs text-slate-700">
                  {detailedRows.length === 0 ? (
                    <tr>
                      <td colSpan={20} className="py-12 text-center text-slate-400 italic">
                        Tidak ada data siswa ditemukan untuk kriteria filter yang dipilih.
                      </td>
                    </tr>
                  ) : (
                    detailedRows.map((row) => {
                      const isGraded = typeof row.nilaiAkhir === 'number';
                      const isPassed = isGraded && (row.nilaiAkhir as number) >= 75;

                      return (
                        <tr key={row.student.id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-2.5 px-3 text-center font-mono text-slate-400 border-r border-slate-100">
                            {row.noAbsen}
                          </td>
                          <td className="py-2.5 px-3 text-center font-mono text-slate-500 border-r border-slate-100">
                            {row.student.nis || '-'}
                          </td>
                          <td className="py-2.5 px-4 font-semibold text-slate-900 border-r border-slate-100">
                            {row.student.nama}
                          </td>

                          {/* TP 1 */}
                          {(viewMode === 'both' || viewMode === 'asli') && (
                            <td className="py-2.5 px-2 text-center font-mono font-medium text-amber-900 bg-amber-50/20 border-r border-amber-50">
                              {row.tp1Asli !== '' ? row.tp1Asli : <span className="text-slate-300">-</span>}
                            </td>
                          )}
                          {(viewMode === 'both' || viewMode === 'konversi') && (
                            <td className="py-2.5 px-2 text-center font-mono font-bold text-emerald-800 bg-emerald-50/20 border-r border-emerald-50">
                              {row.tp1Konversi !== '' ? row.tp1Konversi : <span className="text-slate-300">-</span>}
                            </td>
                          )}

                          {/* TP 2 */}
                          {(viewMode === 'both' || viewMode === 'asli') && (
                            <td className="py-2.5 px-2 text-center font-mono font-medium text-amber-900 bg-amber-50/20 border-r border-amber-50">
                              {row.tp2Asli !== '' ? row.tp2Asli : <span className="text-slate-300">-</span>}
                            </td>
                          )}
                          {(viewMode === 'both' || viewMode === 'konversi') && (
                            <td className="py-2.5 px-2 text-center font-mono font-bold text-emerald-800 bg-emerald-50/20 border-r border-emerald-50">
                              {row.tp2Konversi !== '' ? row.tp2Konversi : <span className="text-slate-300">-</span>}
                            </td>
                          )}

                          {/* TP 3 */}
                          {(activeTP?.tp3 || detailedRows.some(r => r.tp3Asli !== '' || r.tp3Konversi !== '')) && (
                            <>
                              {(viewMode === 'both' || viewMode === 'asli') && (
                                <td className="py-2.5 px-2 text-center font-mono font-medium text-amber-900 bg-amber-50/20 border-r border-amber-50">
                                  {row.tp3Asli !== '' ? row.tp3Asli : <span className="text-slate-300">-</span>}
                                </td>
                              )}
                              {(viewMode === 'both' || viewMode === 'konversi') && (
                                <td className="py-2.5 px-2 text-center font-mono font-bold text-emerald-800 bg-emerald-50/20 border-r border-emerald-50">
                                  {row.tp3Konversi !== '' ? row.tp3Konversi : <span className="text-slate-300">-</span>}
                                </td>
                              )}
                            </>
                          )}

                          {/* TP 4 */}
                          {(activeTP?.tp4 || detailedRows.some(r => r.tp4Asli !== '' || r.tp4Konversi !== '')) && (
                            <>
                              {(viewMode === 'both' || viewMode === 'asli') && (
                                <td className="py-2.5 px-2 text-center font-mono font-medium text-amber-900 bg-amber-50/20 border-r border-amber-50">
                                  {row.tp4Asli !== '' ? row.tp4Asli : <span className="text-slate-300">-</span>}
                                </td>
                              )}
                              {(viewMode === 'both' || viewMode === 'konversi') && (
                                <td className="py-2.5 px-2 text-center font-mono font-bold text-emerald-800 bg-emerald-50/20 border-r border-emerald-50">
                                  {row.tp4Konversi !== '' ? row.tp4Konversi : <span className="text-slate-300">-</span>}
                                </td>
                              )}
                            </>
                          )}

                          {/* Nilai PSTS */}
                          {isPstsPeriod && (
                            <td className="py-2.5 px-2 text-center font-mono font-bold text-emerald-950 bg-emerald-50/25 border-r border-emerald-100">
                              {row.nilaiPsts !== '' ? row.nilaiPsts : <span className="text-slate-300">-</span>}
                            </td>
                          )}

                          {/* Ujian */}
                          {(viewMode === 'both' || viewMode === 'asli') && (
                            <td className="py-2.5 px-2 text-center font-mono font-medium text-amber-900 bg-amber-50/20 border-r border-amber-50">
                              {row.ujianAsli !== '' ? row.ujianAsli : <span className="text-slate-300">-</span>}
                            </td>
                          )}
                          {(viewMode === 'both' || viewMode === 'konversi') && (
                            <td className="py-2.5 px-2 text-center font-mono font-bold text-emerald-800 bg-emerald-50/20 border-r border-emerald-50">
                              {row.ujianKonversi !== '' ? row.ujianKonversi : <span className="text-slate-300">-</span>}
                            </td>
                          )}

                          {/* Nilai Akhir */}
                          <td className="py-2.5 px-3 text-center border-r border-slate-200 bg-slate-50/60 font-mono">
                            {isGraded ? (
                              <span className={`inline-block px-2 py-0.5 rounded font-black text-xs ${
                                isPassed ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                              }`}>
                                {row.nilaiAkhir}
                              </span>
                            ) : (
                              <span className="text-slate-300 font-bold">-</span>
                            )}
                          </td>

                          {/* Deskripsi Capaian */}
                          <td className="py-2.5 px-4 text-slate-600 text-[11px] leading-relaxed">
                            {row.capaian ? (
                              <span>{row.capaian}</span>
                            ) : (
                              <span className="text-slate-400 italic">Belum di-generate</span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}

                  {/* Summary / Averages Row */}
                  {detailedRows.length > 0 && (
                    <tr className="bg-slate-100/90 font-extrabold text-slate-800 text-[11px] border-t-2 border-slate-300">
                      <td colSpan={3} className="py-3 px-4 text-right pr-6 uppercase tracking-wider text-[10px] text-slate-600">
                        Rata-Rata Kelas:
                      </td>

                      {/* TP 1 Averages */}
                      {(viewMode === 'both' || viewMode === 'asli') && (
                        <td className="py-3 px-2 text-center font-mono text-amber-900 bg-amber-100/50">
                          {classStats.avgTp1Asli > 0 ? classStats.avgTp1Asli : '-'}
                        </td>
                      )}
                      {(viewMode === 'both' || viewMode === 'konversi') && (
                        <td className="py-3 px-2 text-center font-mono text-emerald-900 bg-emerald-100/50">
                          {classStats.avgTp1Konv > 0 ? classStats.avgTp1Konv : '-'}
                        </td>
                      )}

                      {/* TP 2 Averages */}
                      {(viewMode === 'both' || viewMode === 'asli') && (
                        <td className="py-3 px-2 text-center font-mono text-amber-900 bg-amber-100/50">
                          {classStats.avgTp2Asli > 0 ? classStats.avgTp2Asli : '-'}
                        </td>
                      )}
                      {(viewMode === 'both' || viewMode === 'konversi') && (
                        <td className="py-3 px-2 text-center font-mono text-emerald-900 bg-emerald-100/50">
                          {classStats.avgTp2Konv > 0 ? classStats.avgTp2Konv : '-'}
                        </td>
                      )}

                      {/* TP 3 Averages */}
                      {(activeTP?.tp3 || detailedRows.some(r => r.tp3Asli !== '' || r.tp3Konversi !== '')) && (
                        <>
                          {(viewMode === 'both' || viewMode === 'asli') && (
                            <td className="py-3 px-2 text-center font-mono text-amber-900 bg-amber-100/50">
                              {classStats.avgTp3Asli > 0 ? classStats.avgTp3Asli : '-'}
                            </td>
                          )}
                          {(viewMode === 'both' || viewMode === 'konversi') && (
                            <td className="py-3 px-2 text-center font-mono text-emerald-900 bg-emerald-100/50">
                              {classStats.avgTp3Konv > 0 ? classStats.avgTp3Konv : '-'}
                            </td>
                          )}
                        </>
                      )}

                      {/* TP 4 Averages */}
                      {(activeTP?.tp4 || detailedRows.some(r => r.tp4Asli !== '' || r.tp4Konversi !== '')) && (
                        <>
                          {(viewMode === 'both' || viewMode === 'asli') && (
                            <td className="py-3 px-2 text-center font-mono text-amber-900 bg-amber-100/50">
                              {classStats.avgTp4Asli > 0 ? classStats.avgTp4Asli : '-'}
                            </td>
                          )}
                          {(viewMode === 'both' || viewMode === 'konversi') && (
                            <td className="py-3 px-2 text-center font-mono text-emerald-900 bg-emerald-100/50">
                              {classStats.avgTp4Konv > 0 ? classStats.avgTp4Konv : '-'}
                            </td>
                          )}
                        </>
                      )}

                      {/* Nilai PSTS Average */}
                      {isPstsPeriod && (
                        <td className="py-3 px-2 text-center font-mono text-emerald-950 bg-emerald-100/60">
                          {classStats.avgPsts > 0 ? classStats.avgPsts : '-'}
                        </td>
                      )}

                      {/* Ujian Averages */}
                      {(viewMode === 'both' || viewMode === 'asli') && (
                        <td className="py-3 px-2 text-center font-mono text-amber-900 bg-amber-100/50">
                          {classStats.avgUjianAsli > 0 ? classStats.avgUjianAsli : '-'}
                        </td>
                      )}
                      {(viewMode === 'both' || viewMode === 'konversi') && (
                        <td className="py-3 px-2 text-center font-mono text-emerald-900 bg-emerald-100/50">
                          {classStats.avgUjianKonv > 0 ? classStats.avgUjianKonv : '-'}
                        </td>
                      )}

                      {/* Nilai Akhir Average */}
                      <td className="py-3 px-2 text-center font-mono text-slate-900 bg-slate-200">
                        {classStats.avgNilaiAkhir > 0 ? classStats.avgNilaiAkhir : '-'}
                      </td>

                      <td className="py-3 px-4 text-[10px] text-slate-500 font-normal">
                        Nilai Min: {classStats.minAkhir} • Nilai Max: {classStats.maxAkhir}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SUBVIEW: MATRIKS REKAP SEMUA KELAS */}
      {activeTabSubView === 'matriks' && (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
          <div className="p-4 bg-slate-50 border-b border-slate-100 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Rekapitulasi Seluruh Kelas & Mata Pelajaran</h3>
              <p className="text-xs text-slate-500 mt-0.5">Ringkasan status input dan perbandingan rerata nilai asli vs konversi.</p>
            </div>
            <div className="text-xs text-slate-500 font-semibold">
              Total {allClassSubjectMatrix.length} kombinasi Kelas & Mapel
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/60 border-b border-slate-200 text-slate-600 text-[10px] font-bold tracking-wider uppercase">
                  <th className="py-3 px-4">Kelas</th>
                  <th className="py-3 px-4">Mata Pelajaran</th>
                  <th className="py-3 px-4">Guru Pengampu</th>
                  <th className="py-3 px-3 text-center">Siswa Terisi</th>
                  <th className="py-3 px-4 text-center min-w-[130px]">Progres</th>
                  <th className="py-3 px-3 text-center font-mono text-amber-900 bg-amber-50/40">Rerata Asli</th>
                  <th className="py-3 px-3 text-center font-mono text-emerald-900 bg-emerald-50/40">Rerata Rapor</th>
                  <th className="py-3 px-4 text-center">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs text-slate-700">
                {allClassSubjectMatrix.map((item, idx) => (
                  <tr key={`${item.kelasId}_${item.mapelId}`} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-4 font-bold text-slate-900">
                      Kelas {item.kelasNama}
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-800">
                      {item.mapelNama}
                    </td>
                    <td className="py-3 px-4 text-slate-600">
                      {item.teacherNama}
                    </td>
                    <td className="py-3 px-3 text-center font-mono">
                      <span className="font-bold text-slate-800">{item.gradedCount}</span>
                      <span className="text-slate-400"> / {item.totalSiswa}</span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2">
                        <div className="flex-1 bg-slate-100 h-2 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              item.percentage === 100 
                                ? 'bg-emerald-500' 
                                : item.percentage > 0 
                                ? 'bg-amber-500' 
                                : 'bg-slate-300'
                            }`}
                            style={{ width: `${item.percentage}%` }}
                          />
                        </div>
                        <span className="text-[10px] font-bold text-slate-600 w-8 text-right font-mono">
                          {item.percentage}%
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-3 text-center font-mono font-medium text-amber-950 bg-amber-50/15">
                      {item.avgAsli > 0 ? item.avgAsli : '-'}
                    </td>
                    <td className="py-3 px-3 text-center font-mono font-bold text-emerald-950 bg-emerald-50/15">
                      {item.avgKonversi > 0 ? item.avgKonversi : '-'}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedKelasId(item.kelasId);
                          setSelectedMapelId(item.mapelId);
                          setActiveTabSubView('detail');
                        }}
                        className="px-2.5 py-1 bg-slate-100 hover:bg-emerald-50 hover:text-emerald-700 text-slate-700 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 transition cursor-pointer"
                      >
                        <span>Cek Nilai</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUBVIEW: HASIL PARALEL BERDASARKAN JENJANG */}
      {activeTabSubView === 'paralel' && (
        <div className="space-y-5">
          {/* Header Info & Ringkasan Antar Kelas Se-Jenjang */}
          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 space-y-4">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-3 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                  <Award className="w-4 h-4 text-indigo-600" />
                  <span>
                    {paralelMode === 'mapel'
                      ? `Hasil Nilai Paralel Jenjang ${paralelJenjangStr} — ${activeMapel?.nama || '-'}`
                      : `Rekap & Peringkat Paralel Semua Mapel — Jenjang ${paralelJenjangStr}`}
                  </span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Mencakup {paralelClasses.length} kelas paralel ({paralelClasses.map(k => k.nama).join(', ') || '-'}) • Total {paralelStudents.length} siswa • Periode {activePeriod?.tahunAjaran} ({activePeriod?.semester} / {formatTipeUjian(activePeriod?.tipeUjian)})
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleExportParalelExcel}
                  disabled={paralelMode === 'mapel' ? paralelPerMapelData.rows.length === 0 : paralelLegerData.rows.length === 0}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold rounded-xl inline-flex items-center gap-1.5 shadow-xs active:scale-95 transition cursor-pointer"
                  title="Unduh file Excel hasil nilai paralel agar baris dan kolom mudah disesuaikan/diedit"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Cetak File Excel Paralel</span>
                </button>
                <button
                  type="button"
                  onClick={handlePrintParalel}
                  disabled={paralelMode === 'mapel' ? paralelPerMapelData.rows.length === 0 : paralelLegerData.rows.length === 0}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold rounded-xl inline-flex items-center gap-1.5 shadow-xs active:scale-95 transition cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Cetak Hasil Paralel Jenjang {paralelJenjangStr}</span>
                </button>
              </div>
            </div>

            {/* Ringkasan Komparasi Kelas dalam Jenjang */}
            {paralelMode === 'mapel' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {paralelPerMapelData.classSummaries.map(cs => (
                  <div key={cs.kelas.id} className="p-3 rounded-xl border border-slate-200/80 bg-slate-50/70 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black text-slate-900">Kelas {cs.kelas.nama}</span>
                      <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-700">
                        {cs.gradedCount}/{cs.totalSiswa}
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-500 truncate">Guru: {cs.teacherName}</div>
                    <div className="flex items-center justify-between pt-1 text-[11px] font-mono">
                      <span className="text-amber-800">Asli: <strong>{cs.avgAsli || '-'}</strong></span>
                      <span className="text-emerald-800">Rapor: <strong>{cs.avgAkhir || '-'}</strong></span>
                      <span className="text-slate-500 text-[10px]">{cs.minAkhir || '-'}–{cs.maxAkhir || '-'}</span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {paralelLegerData.classSummaries.map(cs => (
                  <div key={cs.kelas.id} className="p-3 rounded-xl border border-slate-200/80 bg-slate-50/70 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black text-slate-900">Kelas {cs.kelas.nama}</span>
                      <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800">
                        Rerata: {cs.average || '-'}
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-600 truncate">
                      Tertinggi: <strong>{cs.topStudentName}</strong> ({cs.topScore || '-'})
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Tabel Pratinjau Hasil Paralel */}
          {paralelMode === 'mapel' ? (
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
              <div className="overflow-x-auto max-h-[580px]">
                <table className="w-full text-left border-collapse min-w-[900px]">
                  <thead className="sticky top-0 z-10">
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 text-[10px] font-bold tracking-wider uppercase">
                      <th className="py-3 px-3 text-center w-12 border-r border-slate-100">No</th>
                      <th className="py-3 px-2 text-center w-14 border-r border-slate-100 bg-indigo-50/70 text-indigo-900">Rank</th>
                      <th className="py-3 px-3 text-center w-24 border-r border-slate-100">Kelas</th>
                      <th className="py-3 px-3 text-center w-24 border-r border-slate-100">NIS</th>
                      <th className="py-3 px-4 min-w-[180px] border-r border-slate-100">Nama Siswa</th>
                      {(viewMode === 'both' || viewMode === 'asli') && (
                        <th className="py-3 px-2 text-center w-14 font-mono text-amber-900 bg-amber-50/60 border-r border-amber-100">Asli TP1</th>
                      )}
                      {(viewMode === 'both' || viewMode === 'konversi') && (
                        <th className="py-3 px-2 text-center w-14 font-mono text-emerald-900 bg-emerald-50/50 border-r border-emerald-100">Nilai TP1</th>
                      )}
                      {(viewMode === 'both' || viewMode === 'asli') && (
                        <th className="py-3 px-2 text-center w-14 font-mono text-amber-900 bg-amber-50/60 border-r border-amber-100">Asli TP2</th>
                      )}
                      {(viewMode === 'both' || viewMode === 'konversi') && (
                        <th className="py-3 px-2 text-center w-14 font-mono text-emerald-900 bg-emerald-50/50 border-r border-emerald-100">Nilai TP2</th>
                      )}
                      {paralelPerMapelData.hasTp3 && (
                        <>
                          {(viewMode === 'both' || viewMode === 'asli') && (
                            <th className="py-3 px-2 text-center w-14 font-mono text-amber-900 bg-amber-50/60 border-r border-amber-100">Asli TP3</th>
                          )}
                          {(viewMode === 'both' || viewMode === 'konversi') && (
                            <th className="py-3 px-2 text-center w-14 font-mono text-emerald-900 bg-emerald-50/50 border-r border-emerald-100">Nilai TP3</th>
                          )}
                        </>
                      )}
                      {paralelPerMapelData.hasTp4 && (
                        <>
                          {(viewMode === 'both' || viewMode === 'asli') && (
                            <th className="py-3 px-2 text-center w-14 font-mono text-amber-900 bg-amber-50/60 border-r border-amber-100">Asli TP4</th>
                          )}
                          {(viewMode === 'both' || viewMode === 'konversi') && (
                            <th className="py-3 px-2 text-center w-14 font-mono text-emerald-900 bg-emerald-50/50 border-r border-emerald-100">Nilai TP4</th>
                          )}
                        </>
                      )}
                      {isPstsPeriod && (
                        <th className="py-3 px-2 text-center w-16 font-mono text-emerald-900 bg-emerald-50/45 border-r border-emerald-100">{pstsLabel}</th>
                      )}
                      {(viewMode === 'both' || viewMode === 'asli') && (
                        <th className="py-3 px-2 text-center w-14 font-mono text-amber-900 bg-amber-50/60 border-r border-amber-100">Asli Ujian</th>
                      )}
                      {(viewMode === 'both' || viewMode === 'konversi') && (
                        <th className="py-3 px-2 text-center w-14 font-mono text-emerald-900 bg-emerald-50/50 border-r border-emerald-100">Nilai Ujian</th>
                      )}
                      <th className="py-3 px-3 text-center w-16 font-bold text-slate-900 bg-slate-100">Nilai Akhir</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs text-slate-700">
                    {paralelPerMapelData.rows.length === 0 ? (
                      <tr>
                        <td colSpan={18} className="py-12 text-center text-slate-400 italic">
                          Tidak ada data siswa pada Jenjang {paralelJenjangStr}.
                        </td>
                      </tr>
                    ) : (
                      paralelPerMapelData.rows.map((row, idx) => (
                        <tr key={row.student.id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-2.5 px-3 text-center font-mono text-slate-400 border-r border-slate-100">{idx + 1}</td>
                          <td className="py-2.5 px-2 text-center font-mono font-bold border-r border-slate-100 bg-indigo-50/20 text-indigo-800">
                            {row.rank > 0 ? `#${row.rank}` : '-'}
                          </td>
                          <td className="py-2.5 px-3 text-center font-bold text-slate-700 border-r border-slate-100">{row.kelas.nama}</td>
                          <td className="py-2.5 px-3 text-center font-mono text-slate-500 border-r border-slate-100">{row.student.nis || '-'}</td>
                          <td className="py-2.5 px-4 font-semibold text-slate-900 border-r border-slate-100">{row.student.nama}</td>
                          {(viewMode === 'both' || viewMode === 'asli') && (
                            <td className="py-2.5 px-2 text-center font-mono text-amber-900 bg-amber-50/15 border-r border-amber-50">{row.tp1Asli !== '' ? row.tp1Asli : '-'}</td>
                          )}
                          {(viewMode === 'both' || viewMode === 'konversi') && (
                            <td className="py-2.5 px-2 text-center font-mono font-bold text-emerald-800 bg-emerald-50/15 border-r border-emerald-50">{row.tp1Konversi !== '' ? row.tp1Konversi : '-'}</td>
                          )}
                          {(viewMode === 'both' || viewMode === 'asli') && (
                            <td className="py-2.5 px-2 text-center font-mono text-amber-900 bg-amber-50/15 border-r border-amber-50">{row.tp2Asli !== '' ? row.tp2Asli : '-'}</td>
                          )}
                          {(viewMode === 'both' || viewMode === 'konversi') && (
                            <td className="py-2.5 px-2 text-center font-mono font-bold text-emerald-800 bg-emerald-50/15 border-r border-emerald-50">{row.tp2Konversi !== '' ? row.tp2Konversi : '-'}</td>
                          )}
                          {paralelPerMapelData.hasTp3 && (
                            <>
                              {(viewMode === 'both' || viewMode === 'asli') && (
                                <td className="py-2.5 px-2 text-center font-mono text-amber-900 bg-amber-50/15 border-r border-amber-50">{row.tp3Asli !== '' ? row.tp3Asli : '-'}</td>
                              )}
                              {(viewMode === 'both' || viewMode === 'konversi') && (
                                <td className="py-2.5 px-2 text-center font-mono font-bold text-emerald-800 bg-emerald-50/15 border-r border-emerald-50">{row.tp3Konversi !== '' ? row.tp3Konversi : '-'}</td>
                              )}
                            </>
                          )}
                          {paralelPerMapelData.hasTp4 && (
                            <>
                              {(viewMode === 'both' || viewMode === 'asli') && (
                                <td className="py-2.5 px-2 text-center font-mono text-amber-900 bg-amber-50/15 border-r border-amber-50">{row.tp4Asli !== '' ? row.tp4Asli : '-'}</td>
                              )}
                              {(viewMode === 'both' || viewMode === 'konversi') && (
                                <td className="py-2.5 px-2 text-center font-mono font-bold text-emerald-800 bg-emerald-50/15 border-r border-emerald-50">{row.tp4Konversi !== '' ? row.tp4Konversi : '-'}</td>
                              )}
                            </>
                          )}
                          {isPstsPeriod && (
                            <td className="py-2.5 px-2 text-center font-mono font-bold text-emerald-950 bg-emerald-50/20 border-r border-emerald-100">
                              {row.nilaiPsts !== '' ? row.nilaiPsts : '-'}
                            </td>
                          )}
                          {(viewMode === 'both' || viewMode === 'asli') && (
                            <td className="py-2.5 px-2 text-center font-mono text-amber-900 bg-amber-50/15 border-r border-amber-50">{row.ujianAsli !== '' ? row.ujianAsli : '-'}</td>
                          )}
                          {(viewMode === 'both' || viewMode === 'konversi') && (
                            <td className="py-2.5 px-2 text-center font-mono font-bold text-emerald-800 bg-emerald-50/15 border-r border-emerald-50">{row.ujianKonversi !== '' ? row.ujianKonversi : '-'}</td>
                          )}
                          <td className="py-2.5 px-3 text-center font-mono font-black bg-slate-50">
                            {row.nilaiAkhir !== '' ? (
                              <span className={`inline-block px-2 py-0.5 rounded ${row.nilaiAkhir >= 75 ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>
                                {row.nilaiAkhir}
                              </span>
                            ) : '-'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
              <div className="overflow-x-auto max-h-[580px]">
                <table className="w-full text-left border-collapse">
                  <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-slate-600 text-[10px] font-bold uppercase">
                    <tr>
                      <th className="py-3 px-2.5 text-center border-r border-slate-200 w-10">No</th>
                      <th className="py-3 px-2.5 text-center border-r border-slate-200 bg-indigo-50 text-indigo-900 w-14">Rank</th>
                      <th className="py-3 px-2.5 text-center border-r border-slate-200 w-20">Kelas</th>
                      <th className="py-3 px-2.5 text-center border-r border-slate-200 w-20">NIS</th>
                      <th className="py-3 px-3 border-r border-slate-200 min-w-[180px]">Nama Siswa</th>
                      {paralelSubjects.map(m => (
                        <th key={m.id} className="py-2 px-2 text-center border-r border-slate-200 min-w-[60px] max-w-[88px]" title={m.nama}>
                          <div className="truncate text-[9.5px]">{m.nama}</div>
                        </th>
                      ))}
                      <th className="py-3 px-3 text-center border-r border-slate-200 bg-indigo-50/70 text-indigo-900 min-w-[65px]">Total</th>
                      <th className="py-3 px-3 text-center bg-emerald-50/70 text-emerald-900 min-w-[70px]">Rerata</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs text-slate-700">
                    {paralelLegerData.rows.length === 0 ? (
                      <tr>
                        <td colSpan={paralelSubjects.length + 7} className="py-12 text-center text-slate-400 italic">
                          Tidak ada data siswa pada Jenjang {paralelJenjangStr}.
                        </td>
                      </tr>
                    ) : (
                      <>
                        {paralelLegerData.rows.map((row, idx) => (
                          <tr key={row.student.id} className="hover:bg-slate-50/70 transition-colors">
                            <td className="py-2 px-2.5 text-center font-mono text-slate-400 border-r border-slate-100">{idx + 1}</td>
                            <td className="py-2 px-2.5 text-center font-mono font-black border-r border-slate-100 bg-indigo-50/20 text-indigo-800">
                              {row.rank > 0 ? `#${row.rank}` : '-'}
                            </td>
                            <td className="py-2 px-2.5 text-center font-bold text-slate-700 border-r border-slate-100">{row.kelas.nama}</td>
                            <td className="py-2 px-2.5 text-center font-mono text-slate-500 border-r border-slate-100">{row.student.nis || '-'}</td>
                            <td className="py-2 px-3 font-semibold text-slate-900 border-r border-slate-100">{row.student.nama}</td>
                            {paralelSubjects.map(m => {
                              const val = row.grades[m.id];
                              return (
                                <td key={m.id} className="py-2 px-2 text-center font-mono font-bold border-r border-slate-100">
                                  {val !== undefined ? (
                                    <span className={val < 75 ? 'text-rose-600' : 'text-slate-800'}>{val}</span>
                                  ) : (
                                    <span className="text-slate-300">-</span>
                                  )}
                                </td>
                              );
                            })}
                            <td className="py-2 px-3 text-center font-mono font-bold text-indigo-950 bg-indigo-50/30 border-r border-slate-100">
                              {row.totalScore}
                            </td>
                            <td className="py-2 px-3 text-center font-mono font-bold text-emerald-900 bg-emerald-50/30">
                              {row.averageScore}
                            </td>
                          </tr>
                        ))}
                        <tr className="bg-slate-100 font-extrabold text-[11px] border-t-2 border-slate-300">
                          <td colSpan={5} className="py-2.5 px-4 text-right uppercase tracking-wider text-[10px] text-slate-600 border-r border-slate-200">
                            Rerata Jenjang {paralelJenjangStr}:
                          </td>
                          {paralelSubjects.map(m => (
                            <td key={m.id} className="py-2.5 px-2 text-center font-mono border-r border-slate-200">
                              {paralelLegerData.subjectAverages[m.id] || '-'}
                            </td>
                          ))}
                          <td className="py-2.5 px-3 text-center bg-slate-200/70 border-r border-slate-200">-</td>
                          <td className="py-2.5 px-3 text-center font-black text-emerald-900 bg-emerald-100/70">
                            {paralelLegerData.overallAverage || '-'}
                          </td>
                        </tr>
                      </>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* HIDDEN PRINT PREVIEW BLOCK: SINGLE CLASS */}
      <div className="hidden">
        <div id="admin-print-nilai-area">
          <div style={{ textAlign: 'center', marginBottom: '15px' }}>
            <h2 style={{ margin: '0 0 4px 0', fontSize: '15px', fontWeight: 'bold', textTransform: 'uppercase' }}>
              REKAPITULASI INPUT NILAI SISWA (ASLI & KONVERSI)
            </h2>
            <h3 style={{ margin: '0 0 10px 0', fontSize: '13px', fontWeight: 'bold' }}>
              SMP AL IRSYAD SURAKARTA
            </h3>
            
            <table className="table-no-border" style={{ width: '100%', margin: '10px 0 14px 0', fontSize: '11px', textAlign: 'left' }}>
              <tbody>
                <tr>
                  <td style={{ width: '15%', fontWeight: 'bold', padding: '2px 0' }}>Kelas</td>
                  <td style={{ width: '2%', padding: '2px 0' }}>:</td>
                  <td style={{ width: '33%', padding: '2px 0' }}>{activeKelas?.nama || '-'}</td>
                  <td style={{ width: '15%', fontWeight: 'bold', padding: '2px 0' }}>Tahun Pelajaran</td>
                  <td style={{ width: '2%', padding: '2px 0' }}>:</td>
                  <td style={{ padding: '2px 0' }}>{activePeriod?.tahunAjaran || '-'} ({activePeriod?.semester || '-'})</td>
                </tr>
                <tr>
                  <td style={{ fontWeight: 'bold', padding: '2px 0' }}>Mata Pelajaran</td>
                  <td style={{ padding: '2px 0' }}>:</td>
                  <td style={{ padding: '2px 0' }}>{activeMapel?.nama || '-'}</td>
                  <td style={{ fontWeight: 'bold', padding: '2px 0' }}>Guru Pengampu</td>
                  <td style={{ padding: '2px 0' }}>:</td>
                  <td style={{ padding: '2px 0' }}>{assignedTeacher?.nama || '-'}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '9px' }}>
            <thead>
              <tr style={{ backgroundColor: '#f1f5f9' }}>
                <th style={{ width: '3%' }}>No</th>
                <th style={{ width: '8%' }}>NIS</th>
                <th style={{ width: '18%', textAlign: 'left' }}>Nama Siswa</th>
                <th style={{ width: '5%' }}>Asli TP1</th>
                <th style={{ width: '5%' }}>Nilai TP1</th>
                <th style={{ width: '5%' }}>Asli TP2</th>
                <th style={{ width: '5%' }}>Nilai TP2</th>
                {(activeTP?.tp3 || detailedRows.some(r => r.tp3Asli !== '' || r.tp3Konversi !== '')) && (
                  <>
                    <th style={{ width: '5%' }}>Asli TP3</th>
                    <th style={{ width: '5%' }}>Nilai TP3</th>
                  </>
                )}
                {(activeTP?.tp4 || detailedRows.some(r => r.tp4Asli !== '' || r.tp4Konversi !== '')) && (
                  <>
                    <th style={{ width: '5%' }}>Asli TP4</th>
                    <th style={{ width: '5%' }}>Nilai TP4</th>
                  </>
                )}
                {isPstsPeriod && <th style={{ width: '6%' }}>{pstsLabel}</th>}
                <th style={{ width: '5%' }}>Asli Ujian</th>
                <th style={{ width: '5%' }}>Nilai Ujian</th>
                <th style={{ width: '6%' }}>Nilai Akhir</th>
                <th style={{ textAlign: 'left' }}>Deskripsi Capaian</th>
              </tr>
            </thead>
            <tbody>
              {detailedRows.map(row => (
                <tr key={row.student.id}>
                  <td style={{ textAlign: 'center' }}>{row.noAbsen}</td>
                  <td style={{ textAlign: 'center' }}>{row.student.nis || '-'}</td>
                  <td style={{ fontWeight: 'bold' }}>{row.student.nama}</td>
                  <td style={{ textAlign: 'center' }}>{row.tp1Asli !== '' ? row.tp1Asli : '-'}</td>
                  <td style={{ textAlign: 'center', fontWeight: 'bold' }}>{row.tp1Konversi !== '' ? row.tp1Konversi : '-'}</td>
                  <td style={{ textAlign: 'center' }}>{row.tp2Asli !== '' ? row.tp2Asli : '-'}</td>
                  <td style={{ textAlign: 'center', fontWeight: 'bold' }}>{row.tp2Konversi !== '' ? row.tp2Konversi : '-'}</td>
                  {(activeTP?.tp3 || detailedRows.some(r => r.tp3Asli !== '' || r.tp3Konversi !== '')) && (
                    <>
                      <td style={{ textAlign: 'center' }}>{row.tp3Asli !== '' ? row.tp3Asli : '-'}</td>
                      <td style={{ textAlign: 'center', fontWeight: 'bold' }}>{row.tp3Konversi !== '' ? row.tp3Konversi : '-'}</td>
                    </>
                  )}
                  {(activeTP?.tp4 || detailedRows.some(r => r.tp4Asli !== '' || r.tp4Konversi !== '')) && (
                    <>
                      <td style={{ textAlign: 'center' }}>{row.tp4Asli !== '' ? row.tp4Asli : '-'}</td>
                      <td style={{ textAlign: 'center', fontWeight: 'bold' }}>{row.tp4Konversi !== '' ? row.tp4Konversi : '-'}</td>
                    </>
                  )}
                  {isPstsPeriod && (
                    <td style={{ textAlign: 'center', fontWeight: 'bold' }}>{row.nilaiPsts !== '' ? row.nilaiPsts : '-'}</td>
                  )}
                  <td style={{ textAlign: 'center' }}>{row.ujianAsli !== '' ? row.ujianAsli : '-'}</td>
                  <td style={{ textAlign: 'center', fontWeight: 'bold' }}>{row.ujianKonversi !== '' ? row.ujianKonversi : '-'}</td>
                  <td style={{ textAlign: 'center', fontWeight: 'bold' }}>{row.nilaiAkhir !== '' ? row.nilaiAkhir : '-'}</td>
                  <td>{row.capaian || '-'}</td>
                </tr>
              ))}
              <tr style={{ backgroundColor: '#f8fafc', fontWeight: 'bold' }}>
                <td colSpan={3} style={{ textAlign: 'right' }}>Rata-rata:</td>
                <td style={{ textAlign: 'center' }}>{classStats.avgTp1Asli || '-'}</td>
                <td style={{ textAlign: 'center' }}>{classStats.avgTp1Konv || '-'}</td>
                <td style={{ textAlign: 'center' }}>{classStats.avgTp2Asli || '-'}</td>
                <td style={{ textAlign: 'center' }}>{classStats.avgTp2Konv || '-'}</td>
                {(activeTP?.tp3 || detailedRows.some(r => r.tp3Asli !== '' || r.tp3Konversi !== '')) && (
                  <>
                    <td style={{ textAlign: 'center' }}>{classStats.avgTp3Asli || '-'}</td>
                    <td style={{ textAlign: 'center' }}>{classStats.avgTp3Konv || '-'}</td>
                  </>
                )}
                {(activeTP?.tp4 || detailedRows.some(r => r.tp4Asli !== '' || r.tp4Konversi !== '')) && (
                  <>
                    <td style={{ textAlign: 'center' }}>{classStats.avgTp4Asli || '-'}</td>
                    <td style={{ textAlign: 'center' }}>{classStats.avgTp4Konv || '-'}</td>
                  </>
                )}
                {isPstsPeriod && (
                  <td style={{ textAlign: 'center' }}>{classStats.avgPsts || '-'}</td>
                )}
                <td style={{ textAlign: 'center' }}>{classStats.avgUjianAsli || '-'}</td>
                <td style={{ textAlign: 'center' }}>{classStats.avgUjianKonv || '-'}</td>
                <td style={{ textAlign: 'center' }}>{classStats.avgNilaiAkhir || '-'}</td>
                <td></td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* HIDDEN PRINT PREVIEW BLOCK: PARALEL PER JENJANG */}
        <div id="admin-print-paralel-area">
          <div style={{ textAlign: 'center', marginBottom: '12px' }}>
            <h2 style={{ margin: '0 0 3px 0', fontSize: '14px', fontWeight: 'bold', textTransform: 'uppercase' }}>
              {paralelMode === 'mapel'
                ? `REKAPITULASI HASIL PARALEL NILAI JENJANG ${paralelJenjangStr}`
                : `REKAPITULASI LEGER & PERINGKAT PARALEL JENJANG ${paralelJenjangStr}`}
            </h2>
            <h3 style={{ margin: '0 0 8px 0', fontSize: '12px', fontWeight: 'bold', textTransform: 'uppercase' }}>
              SMP AL IRSYAD SURAKARTA
            </h3>

            <table className="table-no-border" style={{ width: '100%', margin: '6px 0 10px 0', fontSize: '10px', textAlign: 'left' }}>
              <tbody>
                <tr>
                  <td style={{ width: '16%', fontWeight: 'bold', padding: '1.5px 0' }}>Jenjang / Kelas Paralel</td>
                  <td style={{ width: '2%', padding: '1.5px 0' }}>:</td>
                  <td style={{ width: '36%', padding: '1.5px 0' }}>Jenjang {paralelJenjangStr} ({paralelClasses.map(k => k.nama).join(', ') || '-'})</td>
                  <td style={{ width: '16%', fontWeight: 'bold', padding: '1.5px 0' }}>Tahun Pelajaran</td>
                  <td style={{ width: '2%', padding: '1.5px 0' }}>:</td>
                  <td style={{ padding: '1.5px 0' }}>{activePeriod?.tahunAjaran || '-'} ({activePeriod?.semester || '-'})</td>
                </tr>
                <tr>
                  <td style={{ fontWeight: 'bold', padding: '1.5px 0' }}>
                    {paralelMode === 'mapel' ? 'Mata Pelajaran' : 'Cakupan Mapel'}
                  </td>
                  <td style={{ padding: '1.5px 0' }}>:</td>
                  <td style={{ padding: '1.5px 0' }}>
                    {paralelMode === 'mapel'
                      ? (activeMapel?.nama || '-')
                      : (paralelExcludePaiTahfidz ? `Peringkat Paralel (${paralelSubjects.length} Mapel, Tanpa PAI & Tahfidz)` : `Semua Mapel + Tahfidz (${paralelSubjects.length} Mapel)`)}
                  </td>
                  <td style={{ fontWeight: 'bold', padding: '1.5px 0' }}>Jenis Penilaian</td>
                  <td style={{ padding: '1.5px 0' }}>:</td>
                  <td style={{ padding: '1.5px 0' }}>{formatTipeUjian(activePeriod?.tipeUjian) || '-'} • Total {paralelStudents.length} Siswa</td>
                </tr>
              </tbody>
            </table>
          </div>

          {paralelMode === 'mapel' ? (
            <>
              {/* Tabel Ringkasan Komparasi Kelas Paralel */}
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '8.5px', marginBottom: '10px' }}>
                <thead>
                  <tr style={{ backgroundColor: '#f1f5f9' }}>
                    <th style={{ width: '12%' }}>Kelas</th>
                    <th style={{ width: '28%', textAlign: 'left' }}>Guru Pengampu</th>
                    <th style={{ width: '10%' }}>Jumlah Siswa</th>
                    <th style={{ width: '10%' }}>Sudah Dinilai</th>
                    <th style={{ width: '10%' }}>Rerata Asli</th>
                    <th style={{ width: '10%' }}>Rerata Rapor</th>
                    <th style={{ width: '10%' }}>Nilai Min</th>
                    <th style={{ width: '10%' }}>Nilai Max</th>
                  </tr>
                </thead>
                <tbody>
                  {paralelPerMapelData.classSummaries.map(cs => (
                    <tr key={cs.kelas.id}>
                      <td style={{ textAlign: 'center', fontWeight: 'bold' }}>{cs.kelas.nama}</td>
                      <td>{cs.teacherName}</td>
                      <td style={{ textAlign: 'center' }}>{cs.totalSiswa}</td>
                      <td style={{ textAlign: 'center' }}>{cs.gradedCount}</td>
                      <td style={{ textAlign: 'center' }}>{cs.avgAsli || '-'}</td>
                      <td style={{ textAlign: 'center', fontWeight: 'bold' }}>{cs.avgAkhir || '-'}</td>
                      <td style={{ textAlign: 'center' }}>{cs.minAkhir || '-'}</td>
                      <td style={{ textAlign: 'center' }}>{cs.maxAkhir || '-'}</td>
                    </tr>
                  ))}
                  <tr style={{ backgroundColor: '#f8fafc', fontWeight: 'bold' }}>
                    <td colSpan={2} style={{ textAlign: 'right' }}>Ringkasan Paralel Jenjang {paralelJenjangStr}:</td>
                    <td style={{ textAlign: 'center' }}>{paralelPerMapelData.overallStats.totalSiswa}</td>
                    <td style={{ textAlign: 'center' }}>{paralelPerMapelData.overallStats.gradedCount}</td>
                    <td style={{ textAlign: 'center' }}>{paralelPerMapelData.overallStats.avgAsli || '-'}</td>
                    <td style={{ textAlign: 'center' }}>{paralelPerMapelData.overallStats.avgAkhir || '-'}</td>
                    <td style={{ textAlign: 'center' }}>{paralelPerMapelData.overallStats.minAkhir || '-'}</td>
                    <td style={{ textAlign: 'center' }}>{paralelPerMapelData.overallStats.maxAkhir || '-'}</td>
                  </tr>
                </tbody>
              </table>

              {/* Tabel Detail Seluruh Siswa Se-Jenjang */}
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '8.5px' }}>
                <thead>
                  <tr style={{ backgroundColor: '#f1f5f9' }}>
                    <th style={{ width: '4%' }}>No</th>
                    <th style={{ width: '5%' }}>Rank</th>
                    <th style={{ width: '8%' }}>Kelas</th>
                    <th style={{ width: '9%' }}>NIS</th>
                    <th style={{ textAlign: 'left' }}>Nama Siswa</th>
                    {(viewMode === 'both' || viewMode === 'asli') && <th style={{ width: '6%' }}>Asli TP1</th>}
                    {(viewMode === 'both' || viewMode === 'konversi') && <th style={{ width: '6%' }}>Nilai TP1</th>}
                    {(viewMode === 'both' || viewMode === 'asli') && <th style={{ width: '6%' }}>Asli TP2</th>}
                    {(viewMode === 'both' || viewMode === 'konversi') && <th style={{ width: '6%' }}>Nilai TP2</th>}
                    {paralelPerMapelData.hasTp3 && (
                      <>
                        {(viewMode === 'both' || viewMode === 'asli') && <th style={{ width: '6%' }}>Asli TP3</th>}
                        {(viewMode === 'both' || viewMode === 'konversi') && <th style={{ width: '6%' }}>Nilai TP3</th>}
                      </>
                    )}
                    {paralelPerMapelData.hasTp4 && (
                      <>
                        {(viewMode === 'both' || viewMode === 'asli') && <th style={{ width: '6%' }}>Asli TP4</th>}
                        {(viewMode === 'both' || viewMode === 'konversi') && <th style={{ width: '6%' }}>Nilai TP4</th>}
                      </>
                    )}
                    {isPstsPeriod && <th style={{ width: '6%' }}>{pstsLabel}</th>}
                    {(viewMode === 'both' || viewMode === 'asli') && <th style={{ width: '6%' }}>Asli Ujian</th>}
                    {(viewMode === 'both' || viewMode === 'konversi') && <th style={{ width: '6%' }}>Nilai Ujian</th>}
                    <th style={{ width: '7%' }}>Nilai Akhir</th>
                  </tr>
                </thead>
                <tbody>
                  {paralelPerMapelData.rows.map((row, idx) => (
                    <tr key={row.student.id}>
                      <td style={{ textAlign: 'center' }}>{idx + 1}</td>
                      <td style={{ textAlign: 'center', fontWeight: 'bold' }}>{row.rank > 0 ? row.rank : '-'}</td>
                      <td style={{ textAlign: 'center', fontWeight: 'bold' }}>{row.kelas.nama}</td>
                      <td style={{ textAlign: 'center' }}>{row.student.nis || '-'}</td>
                      <td style={{ fontWeight: 'bold' }}>{row.student.nama}</td>
                      {(viewMode === 'both' || viewMode === 'asli') && <td style={{ textAlign: 'center' }}>{row.tp1Asli !== '' ? row.tp1Asli : '-'}</td>}
                      {(viewMode === 'both' || viewMode === 'konversi') && <td style={{ textAlign: 'center', fontWeight: 'bold' }}>{row.tp1Konversi !== '' ? row.tp1Konversi : '-'}</td>}
                      {(viewMode === 'both' || viewMode === 'asli') && <td style={{ textAlign: 'center' }}>{row.tp2Asli !== '' ? row.tp2Asli : '-'}</td>}
                      {(viewMode === 'both' || viewMode === 'konversi') && <td style={{ textAlign: 'center', fontWeight: 'bold' }}>{row.tp2Konversi !== '' ? row.tp2Konversi : '-'}</td>}
                      {paralelPerMapelData.hasTp3 && (
                        <>
                          {(viewMode === 'both' || viewMode === 'asli') && <td style={{ textAlign: 'center' }}>{row.tp3Asli !== '' ? row.tp3Asli : '-'}</td>}
                          {(viewMode === 'both' || viewMode === 'konversi') && <td style={{ textAlign: 'center', fontWeight: 'bold' }}>{row.tp3Konversi !== '' ? row.tp3Konversi : '-'}</td>}
                        </>
                      )}
                      {paralelPerMapelData.hasTp4 && (
                        <>
                          {(viewMode === 'both' || viewMode === 'asli') && <td style={{ textAlign: 'center' }}>{row.tp4Asli !== '' ? row.tp4Asli : '-'}</td>}
                          {(viewMode === 'both' || viewMode === 'konversi') && <td style={{ textAlign: 'center', fontWeight: 'bold' }}>{row.tp4Konversi !== '' ? row.tp4Konversi : '-'}</td>}
                        </>
                      )}
                      {isPstsPeriod && <td style={{ textAlign: 'center', fontWeight: 'bold' }}>{row.nilaiPsts !== '' ? row.nilaiPsts : '-'}</td>}
                      {(viewMode === 'both' || viewMode === 'asli') && <td style={{ textAlign: 'center' }}>{row.ujianAsli !== '' ? row.ujianAsli : '-'}</td>}
                      {(viewMode === 'both' || viewMode === 'konversi') && <td style={{ textAlign: 'center', fontWeight: 'bold' }}>{row.ujianKonversi !== '' ? row.ujianKonversi : '-'}</td>}
                      <td style={{ textAlign: 'center', fontWeight: 'bold' }}>{row.nilaiAkhir !== '' ? row.nilaiAkhir : '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '8px' }}>
              <thead>
                <tr style={{ backgroundColor: '#f1f5f9' }}>
                  <th style={{ width: '3%' }}>No</th>
                  <th style={{ width: '4%' }}>Rank</th>
                  <th style={{ width: '6%' }}>Kelas</th>
                  <th style={{ width: '7%' }}>NIS</th>
                  <th style={{ width: '16%', textAlign: 'left' }}>Nama Siswa</th>
                  {paralelSubjects.map(m => (
                    <th key={m.id} style={{ fontSize: '7.5px' }}>{m.nama}</th>
                  ))}
                  <th style={{ width: '5%' }}>Total</th>
                  <th style={{ width: '5%' }}>Rerata</th>
                </tr>
              </thead>
              <tbody>
                {paralelLegerData.rows.map((row, idx) => (
                  <tr key={row.student.id}>
                    <td style={{ textAlign: 'center' }}>{idx + 1}</td>
                    <td style={{ textAlign: 'center', fontWeight: 'bold' }}>{row.rank > 0 ? row.rank : '-'}</td>
                    <td style={{ textAlign: 'center', fontWeight: 'bold' }}>{row.kelas.nama}</td>
                    <td style={{ textAlign: 'center' }}>{row.student.nis || '-'}</td>
                    <td style={{ fontWeight: 'bold' }}>{row.student.nama}</td>
                    {paralelSubjects.map(m => (
                      <td key={m.id} style={{ textAlign: 'center' }}>
                        {row.grades[m.id] !== undefined ? row.grades[m.id] : '-'}
                      </td>
                    ))}
                    <td style={{ textAlign: 'center', fontWeight: 'bold' }}>{row.totalScore}</td>
                    <td style={{ textAlign: 'center', fontWeight: 'bold' }}>{row.averageScore}</td>
                  </tr>
                ))}
                <tr style={{ backgroundColor: '#f8fafc', fontWeight: 'bold' }}>
                  <td colSpan={5} style={{ textAlign: 'right' }}>Rerata Jenjang {paralelJenjangStr}:</td>
                  {paralelSubjects.map(m => (
                    <td key={m.id} style={{ textAlign: 'center' }}>{paralelLegerData.subjectAverages[m.id] || '-'}</td>
                  ))}
                  <td style={{ textAlign: 'center' }}>-</td>
                  <td style={{ textAlign: 'center' }}>{paralelLegerData.overallAverage || '-'}</td>
                </tr>
              </tbody>
            </table>
          )}

          {/* Footer Tanggal & Penandatangan */}
          <div className="print-no-break" style={{ marginTop: '16px', display: 'flex', justifyContent: 'flex-end', fontSize: '10px', paddingRight: '24px' }}>
            <div style={{ textAlign: 'center', width: '210px' }}>
              <div>Surakarta, {new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}</div>
              <div style={{ fontWeight: 'bold', marginTop: '2px' }}>Waka Kurikulum / Administrator</div>
              <div style={{ height: '42px' }} />
              <div style={{ fontWeight: 'bold', textDecoration: 'underline' }}>SMP Al Irsyad Surakarta</div>
            </div>
          </div>
        </div>
      </div>

      {/* Modal Persetujuan Konversi Per Kelas untuk Admin */}
      {isAdminApprovalOpen && pendingPerClassDiffs.length > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-3xl w-full shadow-2xl my-6 flex flex-col max-h-[90vh] overflow-hidden border border-slate-100">
            <div className="p-4 sm:p-5 border-b border-slate-100 flex justify-between items-start gap-3 bg-amber-50/70 shrink-0">
              <div className="flex items-start gap-3">
                <div className="p-2.5 bg-amber-500 text-white rounded-xl shadow-xs shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800 block">
                    Penyesuaian Konversi Nilai
                  </span>
                  <h3 className="font-bold text-sm sm:text-base text-slate-900 mt-0.5">
                    Persetujuan Konversi Nilai Per Kelas
                  </h3>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                    Sistem konversi nilai terendah &amp; tertinggi kini dikembalikan ke <strong>lingkup kelas saja</strong> (bukan per jenjang). Ditemukan <strong>{pendingPerClassDiffs.length} kelas/mapel</strong> yang sebelumnya sudah diinput dengan konversi per jenjang.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setHasDismissedAdminApproval(true);
                  setIsAdminApprovalOpen(false);
                }}
                disabled={isApplyingAdminApproval}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer shrink-0"
                title="Tutup"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto space-y-3 flex-1">
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase text-slate-600">
                    <tr>
                      <th className="py-2.5 px-3">Kelas</th>
                      <th className="py-2.5 px-3">Mata Pelajaran</th>
                      <th className="py-2.5 px-3">Guru Pengampu</th>
                      <th className="py-2.5 px-3 text-center">Siswa Terdampak</th>
                      <th className="py-2.5 px-3 text-center">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pendingPerClassDiffs.map(diff => (
                      <tr key={`${diff.kelasId}_${diff.mapelId}`} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-3 font-bold text-slate-900">Kelas {diff.kelasNama}</td>
                        <td className="py-2.5 px-3 font-semibold text-slate-800">{diff.mapelNama}</td>
                        <td className="py-2.5 px-3 text-slate-600">{diff.teacherName}</td>
                        <td className="py-2.5 px-3 text-center font-mono">
                          <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-bold text-[11px]">
                            {diff.affectedStudents.length} / {diff.totalStudentsInClass}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <button
                            type="button"
                            disabled={isApplyingAdminApproval}
                            onClick={() => handleApprovePerClassDiffs([diff])}
                            className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-400 text-white text-[11px] font-bold rounded-lg inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Check className="w-3 h-3" />
                            Setujui
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="p-4 sm:p-5 border-t border-slate-100 flex items-center justify-between bg-slate-50 shrink-0 flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setHasDismissedAdminApproval(true);
                  setIsAdminApprovalOpen(false);
                }}
                disabled={isApplyingAdminApproval}
                className="px-4 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold rounded-xl transition-all cursor-pointer"
              >
                Tinjau Nanti
              </button>

              <button
                type="button"
                onClick={() => handleApprovePerClassDiffs(pendingPerClassDiffs)}
                disabled={isApplyingAdminApproval}
                className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-400 text-white text-xs font-bold rounded-xl flex items-center gap-2 shadow-sm hover:shadow-md active:scale-95 transition-all cursor-pointer"
              >
                {isApplyingAdminApproval ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Menyimpan...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    Setujui Semua ({pendingPerClassDiffs.length} Kelas/Mapel)
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

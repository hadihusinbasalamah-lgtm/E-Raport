/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { SchemaDatabase, TujuanPembelajaran, Guru } from '../types';
import { BookOpen, Check, Copy, ListChecks, Save, Users, HelpCircle, Loader2 } from 'lucide-react';
import { compareKelasNama, parseKelasInfo } from '../utils/kelasOrder';

interface GuruTPProps {
  db: SchemaDatabase;
  guruId: string;
  onUpdate: (updatedDb: SchemaDatabase) => void | Promise<any>;
}

export function GuruTP({ db, guruId, onUpdate }: GuruTPProps) {
  const [isSaving, setIsSaving] = useState(false);
  const activePeriod = db.periodList.find(p => p.id === db.activePeriodId);
  const teacher = db.guru.find(g => g.id === guruId);

  // Determine which options (Mapel + Kelas combinations) are available based on the ACTIVE snapshot
  // It's safest to find from the activePeriod's snapshotted guru data if exists, otherwise master
  const activeTeacher = activePeriod?.snapshotGuru.find(g => g.id === guruId) || teacher;

  // Build the list of active assignments
  interface RawAssignment {
    mapelId: string;
    mapelNama: string;
    kelasId: string;
    kelasNama: string;
  }
  const rawAssignments: RawAssignment[] = [];

  const mapel1Obj = activePeriod?.snapshotMapel?.find(m => m.id === activeTeacher?.mapel1Id);
  if (mapel1Obj && activePeriod && activeTeacher) {
    const classIds1 = activeTeacher.mapel1KelasIds && activeTeacher.mapel1KelasIds.length > 0
      ? activeTeacher.mapel1KelasIds
      : (activeTeacher.mapel1KelasId ? [activeTeacher.mapel1KelasId] : []);
    
    classIds1.forEach(cid => {
      const kelasObj = activePeriod.snapshotKelas?.find(k => k.id === cid);
      if (kelasObj && activeTeacher.mapel1Id) {
        rawAssignments.push({
          mapelId: activeTeacher.mapel1Id,
          mapelNama: mapel1Obj.nama,
          kelasId: cid,
          kelasNama: kelasObj.nama
        });
      }
    });
  }

  const mapel2Obj = activePeriod?.snapshotMapel?.find(m => m.id === activeTeacher?.mapel2Id);
  if (mapel2Obj && activePeriod && activeTeacher) {
    const classIds2 = activeTeacher.mapel2KelasIds && activeTeacher.mapel2KelasIds.length > 0
      ? activeTeacher.mapel2KelasIds
      : (activeTeacher.mapel2KelasId ? [activeTeacher.mapel2KelasId] : []);
    
    classIds2.forEach(cid => {
      const kelasObj = activePeriod.snapshotKelas?.find(k => k.id === cid);
      if (kelasObj && activeTeacher.mapel2Id) {
        rawAssignments.push({
          mapelId: activeTeacher.mapel2Id,
          mapelNama: mapel2Obj.nama,
          kelasId: cid,
          kelasNama: kelasObj.nama
        });
      }
    });
  }

  const mapel3Obj = activePeriod?.snapshotMapel?.find(m => m.id === activeTeacher?.mapel3Id);
  if (mapel3Obj && activePeriod && activeTeacher) {
    const classIds3 = activeTeacher.mapel3KelasIds && activeTeacher.mapel3KelasIds.length > 0
      ? activeTeacher.mapel3KelasIds
      : (activeTeacher.mapel3KelasId ? [activeTeacher.mapel3KelasId] : []);
    
    classIds3.forEach(cid => {
      const kelasObj = activePeriod.snapshotKelas?.find(k => k.id === cid);
      if (kelasObj && activeTeacher.mapel3Id) {
        rawAssignments.push({
          mapelId: activeTeacher.mapel3Id,
          mapelNama: mapel3Obj.nama,
          kelasId: cid,
          kelasNama: kelasObj.nama
        });
      }
    });
  }

  // Sort raw assignments strictly VII A -> IX C
  rawAssignments.sort((a, b) => {
    const comp = compareKelasNama(a.kelasNama, b.kelasNama);
    if (comp !== 0) return comp;
    return a.mapelNama.localeCompare(b.mapelNama);
  });

  // Parse Jenjang/level of classes (e.g., VII A -> VII, VIII B -> VIII, etc.)
  const getJenjang = (kelasNama: string): string => {
    return parseKelasInfo(kelasNama).jenjangStr;
  };

  // Group by Mapel + Jenjang
  interface GroupedAssignment {
    key: string;
    mapelId: string;
    mapelNama: string;
    jenjang: string;
    kelasIds: string[];
    kelasNames: string[];
  }

  const groupedAssignments: GroupedAssignment[] = [];
  rawAssignments.forEach(raw => {
    const jen = getJenjang(raw.kelasNama);
    const existing = groupedAssignments.find(
      g => g.mapelId === raw.mapelId && g.jenjang === jen
    );
    if (existing) {
      if (!existing.kelasIds.includes(raw.kelasId)) {
        existing.kelasIds.push(raw.kelasId);
        existing.kelasNames.push(raw.kelasNama);
      }
    } else {
      groupedAssignments.push({
        key: `${raw.mapelId}_${jen}`,
        mapelId: raw.mapelId,
        mapelNama: raw.mapelNama,
        jenjang: jen,
        kelasIds: [raw.kelasId],
        kelasNames: [raw.kelasNama]
      });
    }
  });

  // Sort each jenjang's classroom names strictly: VII A, VII B, VII C...
  groupedAssignments.forEach(g => {
    g.kelasNames.sort(compareKelasNama);
  });

  // Sort grouped assignments strictly by Jenjang: VII -> VIII -> IX
  groupedAssignments.sort((a, b) => {
    const infoA = parseKelasInfo(a.jenjang);
    const infoB = parseKelasInfo(b.jenjang);
    if (infoA.jenjangNum !== infoB.jenjangNum) {
      return infoA.jenjangNum - infoB.jenjangNum;
    }
    return a.mapelNama.localeCompare(b.mapelNama);
  });

  const [selectedIdx, setSelectedIdx] = useState(0);

  // Form Fields
  const [tp1, setTp1] = useState('');
  const [tp2, setTp2] = useState('');
  const [tp3, setTp3] = useState('');
  const [tp4, setTp4] = useState('');
  const [message, setMessage] = useState('');

  const activeAssignment = groupedAssignments[selectedIdx];

  // Check if any peer teacher has already input TP for this same mapel & jenjang in the active period
  const peerTpCandidates = activeAssignment
    ? db.tujuanPembelajaran.filter(t => {
        if (activePeriod?.id && t.periodeId && t.periodeId !== activePeriod.id) return false;
        if (t.guruId === guruId) return false;
        
        // Subject match by ID or by Name
        const isSameMapel = t.mapelId === activeAssignment.mapelId || (() => {
          const m1 = activePeriod?.snapshotMapel?.find(m => m.id === t.mapelId) || db.mapel.find(m => m.id === t.mapelId);
          const m2 = activePeriod?.snapshotMapel?.find(m => m.id === activeAssignment.mapelId) || db.mapel.find(m => m.id === activeAssignment.mapelId);
          return Boolean(m1 && m2 && m1.nama.trim().toLowerCase() === m2.nama.trim().toLowerCase());
        })();
        if (!isSameMapel) return false;
        
        const isSameJenjang = t.kelasId === activeAssignment.jenjang || getJenjang(t.kelasId) === activeAssignment.jenjang || (() => {
          const kl = activePeriod?.snapshotKelas?.find(k => k.id === t.kelasId) || db.kelas.find(k => k.id === t.kelasId);
          return kl ? getJenjang(kl.nama) === activeAssignment.jenjang : false;
        })();
        if (!isSameJenjang) return false;

        return Boolean((t.tp1 && t.tp1.trim().length > 0) || (t.tp2 && t.tp2.trim().length > 0));
      })
    : [];

  const peerTp = peerTpCandidates.length > 0 ? peerTpCandidates[0] : null;
  const peerTeacher = peerTp 
    ? (db.guru.find(g => g.id === peerTp.guruId) || activePeriod?.snapshotGuru?.find(g => g.id === peerTp.guruId))
    : null;
  const peerTeacherName = peerTeacher?.nama || 'Guru Rekan Sejawat';

  const isAlreadyCopiedFromPeer = peerTp
    ? tp1.trim() === (peerTp.tp1 || '').trim() &&
      tp2.trim() === (peerTp.tp2 || '').trim() &&
      tp3.trim() === (peerTp.tp3 || '').trim() &&
      tp4.trim() === (peerTp.tp4 || '').trim()
    : false;

  const handleCopyPeerTp = () => {
    if (!peerTp) return;
    setTp1(peerTp.tp1 || '');
    setTp2(peerTp.tp2 || '');
    setTp3(peerTp.tp3 || '');
    setTp4(peerTp.tp4 || '');
    setMessage(`Tujuan Pembelajaran berhasil disalin dari ${peerTeacherName}! Periksa kembali rumusan di atas dan klik tombol "Simpan Pembaharuan TP" di bawah untuk menerapkan.`);
  };

  const existing = activeAssignment
    ? db.tujuanPembelajaran.find(
        t => t.periodeId === activePeriod.id &&
             t.guruId === guruId &&
             t.mapelId === activeAssignment.mapelId &&
             (t.kelasId === activeAssignment.jenjang || activeAssignment.kelasIds.includes(t.kelasId))
      )
    : undefined;

  const hasChanges = (() => {
    if (!activeAssignment) return false;
    if (!existing) {
      return tp1.trim().length > 0 || tp2.trim().length > 0 || tp3.trim().length > 0 || tp4.trim().length > 0;
    }
    const currentTp1 = tp1.trim();
    const currentTp2 = tp2.trim();
    const currentTp3 = tp3.trim();
    const currentTp4 = tp4.trim();
    
    const origTp1 = existing.tp1 || '';
    const origTp2 = existing.tp2 || '';
    const origTp3 = existing.tp3 || '';
    const origTp4 = existing.tp4 || '';
    
    return currentTp1 !== origTp1 ||
           currentTp2 !== origTp2 ||
           currentTp3 !== origTp3 ||
           currentTp4 !== origTp4;
  })();

  // Load existing TP when assignment or activePeriod Changes
  useEffect(() => {
    if (!activeAssignment || !activePeriod) return;
    
    const existing = db.tujuanPembelajaran.find(
      t => t.periodeId === activePeriod.id &&
           t.guruId === guruId &&
           t.mapelId === activeAssignment.mapelId &&
           (t.kelasId === activeAssignment.jenjang || activeAssignment.kelasIds.includes(t.kelasId))
    );

    if (existing) {
      setTp1(existing.tp1);
      setTp2(existing.tp2);
      setTp3(existing.tp3 || '');
      setTp4(existing.tp4 || '');
    } else {
      setTp1('');
      setTp2('');
      setTp3('');
      setTp4('');
    }
    setMessage('');
  }, [selectedIdx, activePeriod?.id, guruId, activeAssignment?.mapelId, activeAssignment?.jenjang]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeAssignment || !activePeriod) return;

    if (!tp1.trim() || !tp2.trim()) {
      alert("Sesuai instruksi: Tujuan Pembelajaran minimal harus diisi 2 TP (TP 1 & TP 2 wajib)!");
      return;
    }

    const tpKey = `${activePeriod.id}_${guruId}_${activeAssignment.mapelId}_${activeAssignment.jenjang}`;

    const newTpEntry: TujuanPembelajaran = {
      id: tpKey,
      periodeId: activePeriod.id,
      guruId: guruId,
      mapelId: activeAssignment.mapelId,
      kelasId: activeAssignment.jenjang, // Save per level/jenjang
      tp1: tp1.trim(),
      tp2: tp2.trim(),
      tp3: tp3.trim() || undefined,
      tp4: tp4.trim() || undefined
    };

    // Filter out old records for either this exact key or any specific classes in this group
    const filteredTp = db.tujuanPembelajaran.filter(
      t => !(
        t.periodeId === activePeriod.id &&
        t.guruId === guruId &&
        t.mapelId === activeAssignment.mapelId &&
        (t.kelasId === activeAssignment.jenjang || activeAssignment.kelasIds.includes(t.kelasId))
      )
    );
    const updatedTpList = [...filteredTp, newTpEntry];

    // Jika TP3 atau TP4 dikosongkan/dihapus, bersihkan nilai TP3/TP4 yang sudah terlanjur tersimpan pada kelas & mapel ini
    const clearTp3 = !newTpEntry.tp3;
    const clearTp4 = !newTpEntry.tp4;
    let cleanedGradesCount = 0;

    let updatedNilaiList = db.nilaiSiswa;
    if (clearTp3 || clearTp4) {
      const targetStudentIds = new Set(
        (activePeriod.snapshotSiswa || db.siswa)
          .filter(s => activeAssignment.kelasIds.includes(s.kelasId))
          .map(s => s.id)
      );

      let pstsPeriodId: string | null = null;
      if (activePeriod.tipeUjian === 'PSAS1' || activePeriod.tipeUjian === 'PSAT') {
        const targetTipe = activePeriod.tipeUjian === 'PSAS1' ? 'PSTS1' : 'PSTS2';
        pstsPeriodId = db.periodList.find(
          p => p.tahunAjaran === activePeriod.tahunAjaran && p.semester === activePeriod.semester && p.tipeUjian === targetTipe
        )?.id || null;
      }

      updatedNilaiList = db.nilaiSiswa.map(n => {
        if (n.periodeId !== activePeriod.id || n.mapelId !== activeAssignment.mapelId || !targetStudentIds.has(n.siswaId)) {
          return n;
        }
        const needsTp3Clear = clearTp3 && (n.tp3NilaiAsli !== undefined || n.tp3Nilai !== undefined);
        const needsTp4Clear = clearTp4 && (n.tp4NilaiAsli !== undefined || n.tp4Nilai !== undefined);
        if (!needsTp3Clear && !needsTp4Clear) return n;

        cleanedGradesCount++;
        const nextTp3Asli = clearTp3 ? undefined : n.tp3NilaiAsli;
        const nextTp3Nilai = clearTp3 ? undefined : n.tp3Nilai;
        const nextTp4Asli = clearTp4 ? undefined : n.tp4NilaiAsli;
        const nextTp4Nilai = clearTp4 ? undefined : n.tp4Nilai;

        const validScores: number[] = [];
        if (typeof n.tp1Nilai === 'number' && n.tp1Nilai > 0) validScores.push(n.tp1Nilai);
        if (typeof n.tp2Nilai === 'number' && n.tp2Nilai > 0) validScores.push(n.tp2Nilai);
        if (!clearTp3 && typeof nextTp3Nilai === 'number' && nextTp3Nilai > 0) validScores.push(nextTp3Nilai);
        if (!clearTp4 && typeof nextTp4Nilai === 'number' && nextTp4Nilai > 0) validScores.push(nextTp4Nilai);
        if (pstsPeriodId) {
          const pstsRec = db.nilaiSiswa.find(p => p.id === `${pstsPeriodId}_${n.siswaId}_${activeAssignment.mapelId}`);
          if (pstsRec && typeof pstsRec.nilaiAkhir === 'number' && pstsRec.nilaiAkhir > 0) {
            validScores.push(pstsRec.nilaiAkhir);
          }
        }
        if (typeof n.nilaiUjian === 'number' && n.nilaiUjian > 0) validScores.push(n.nilaiUjian);

        const hasComponentInput =
          (typeof n.tp1Nilai === 'number' && n.tp1Nilai > 0) ||
          (typeof n.tp2Nilai === 'number' && n.tp2Nilai > 0) ||
          (!clearTp3 && typeof nextTp3Nilai === 'number' && nextTp3Nilai > 0) ||
          (!clearTp4 && typeof nextTp4Nilai === 'number' && nextTp4Nilai > 0) ||
          (typeof n.nilaiUjian === 'number' && n.nilaiUjian > 0);

        const nextNilaiAkhir = hasComponentInput && validScores.length > 0
          ? Math.round(validScores.reduce((a, b) => a + b, 0) / validScores.length)
          : n.nilaiAkhir;

        return {
          ...n,
          tp3NilaiAsli: nextTp3Asli,
          tp3Nilai: nextTp3Nilai,
          tp4NilaiAsli: nextTp4Asli,
          tp4Nilai: nextTp4Nilai,
          nilaiAkhir: nextNilaiAkhir
        };
      });
    }

    setIsSaving(true);
    setMessage("Sedang menyimpan Tujuan Pembelajaran ke database...");

    try {
      const res: any = await onUpdate({
        ...db,
        tujuanPembelajaran: updatedTpList,
        nilaiSiswa: updatedNilaiList
      });

      const cleanupNote = cleanedGradesCount > 0
        ? ` Sekaligus menghapus sisa nilai TP yang dinonaktifkan pada ${cleanedGradesCount} data siswa.`
        : '';

      if (res?.queuedForSync) {
        setMessage(`Tujuan Pembelajaran berhasil disimpan lokal & antrean cloud aktif!${cleanupNote}`);
      } else {
        setMessage(`Tujuan Pembelajaran berhasil disimpan & disinkronkan ke Cloud!${cleanupNote}`);
      }
    } catch (err: any) {
      console.error("Gagal simpan TP:", err);
      setMessage("Terjadi kendala saat menyimpan. Sila coba kembali.");
    } finally {
      setIsSaving(false);
    }
  };

  if (!activePeriod) {
    return (
      <div className="p-8 text-center bg-amber-50 rounded-2xl border border-amber-200 text-amber-900">
        <h3 className="text-sm font-bold">Periode Akademik Aktif Belum Dirilis oleh Admin</h3>
        <p className="text-xs text-slate-500 mt-1">Lembaga Administrasi Akademik harus merilis Tahun Ajaran sebelum Guru dapat melakukan entri TP.</p>
      </div>
    );
  }

  if (!activeTeacher) {
    return (
      <div className="p-4 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs font-semibold">
        Profil Pengajar tidak terdeteksi dalam database rilis ini.
      </div>
    );
  }

  if (groupedAssignments.length === 0) {
    return (
      <div className="p-8 text-center bg-amber-50 rounded-2xl text-slate-500">
        Anda belum mengampu kelas pengajaran apapun pada Semester Aktif ini. Hubungi Admin jika ada kesalahan pemetaan guru.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-100 pb-2">
        <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
          <ListChecks className="w-5 h-5 text-emerald-600" />
          Input Tujuan Pembelajaran (TP)
        </h2>
        <p className="text-xs text-slate-500 mt-1">
          Definisikan deskripsi kompetensi atau Tujuan Pembelajaran (TP) kurikulum kelas mengajar Anda.
        </p>
      </div>

      {/* Selector Classes & Mapel */}
      <div className="flex gap-2 bg-slate-100/60 p-1.5 rounded-xl border border-slate-200/50 max-w-fit overflow-x-auto">
        {groupedAssignments.map((as, idx) => (
          <button
            key={as.key}
            type="button"
            onClick={() => setSelectedIdx(idx)}
            className={`px-4 py-2 text-xs font-bold rounded-lg transition-all shadow-sm whitespace-nowrap ${
              selectedIdx === idx
                ? 'bg-emerald-600 text-white font-bold'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
            }`}
          >
            {as.mapelNama} - Jenjang {as.jenjang}
          </button>
        ))}
      </div>

      {activeAssignment && (
        <div className="bg-white rounded-2xl border border-slate-150 shadow-sm p-6 space-y-4">
          <div className="flex justify-between items-start border-b border-slate-100 pb-3 gap-4 flex-wrap">
            <div>
              <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block">Mata Pelajaran & Jenjang Terpilih</span>
              <strong className="text-base text-slate-800 font-sans mt-0.5 inline-block">
                {activeAssignment.mapelNama} • Jenjang {activeAssignment.jenjang}
              </strong>
              <span className="text-[11px] text-slate-500 block mt-1">
                Berlaku otomatis untuk semua kelas yang Anda ampu di jenjang ini: <span className="font-semibold text-emerald-700">{activeAssignment.kelasNames.join(', ')}</span>
              </span>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {peerTp && (
                <button
                  type="button"
                  id="btn-header-salin-tp-rekan"
                  onClick={handleCopyPeerTp}
                  className="px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 hover:text-blue-800 border border-blue-200 text-xs font-bold rounded-xl flex items-center gap-1.5 shadow-2xs cursor-pointer transition-all active:scale-95"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Salin / Gunakan TP Rekan Sejawat
                </button>
              )}
              <span className="text-[10px] font-mono text-emerald-700 font-bold bg-emerald-50 px-2 py-0.5 rounded border border-emerald-100 shrink-0">
                Periode: {activePeriod.id}
              </span>
            </div>
          </div>

          <form onSubmit={handleSave} className="space-y-4">
            {/* Peer Teacher TP Banner - shown only when peer teacher has already input TP */}
            {peerTp && (
              <div className="p-4 bg-gradient-to-r from-blue-50 via-indigo-50/60 to-blue-50/40 border-2 border-blue-200/90 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-sm">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 mt-0.5 shadow-sm">
                    <Users className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="text-xs font-bold text-slate-900">
                        Tersedia TP dari Rekan Sejawat: <span className="text-blue-700 font-bold">{peerTeacherName}</span>
                      </h4>
                      <span className="px-2 py-0.5 bg-blue-100 text-blue-800 text-[10px] font-bold rounded-md">
                        Jenjang {activeAssignment.jenjang}
                      </span>
                      {isAlreadyCopiedFromPeer && (
                        <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 text-[10px] font-bold rounded-md flex items-center gap-1">
                          <Check className="w-3 h-3" /> Sudah Sama
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">
                      {peerTeacherName} telah menyusun Tujuan Pembelajaran untuk mata pelajaran ini. Klik tombol di samping untuk menyalin rumusan agar capaian kompetensi siswa seragam dan selaras.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  id="btn-salin-tp-rekan"
                  onClick={handleCopyPeerTp}
                  className={`px-4 py-2.5 text-xs font-bold rounded-xl flex items-center gap-2 shadow-sm active:scale-95 transition-all shrink-0 cursor-pointer ${
                    isAlreadyCopiedFromPeer
                      ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-200'
                      : 'bg-blue-600 hover:bg-blue-700 text-white shadow-blue-200 hover:shadow-md'
                  }`}
                  title="Salin TP dari rekan sejawat ke form Anda"
                >
                  <Copy className="w-4 h-4" />
                  {isAlreadyCopiedFromPeer ? 'Salin Ulang TP Rekan' : 'Salin / Gunakan TP Rekan Sejawat'}
                </button>
              </div>
            )}

            {message && (
              <div className="p-3 bg-emerald-50 text-emerald-800 border-emerald-250 text-xs font-semibold rounded-xl flex items-center gap-1.5">
                <Check className="w-4 h-4 text-emerald-600" />
                {message}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Tujuan Pembelajaran 1 <span className="text-rose-500">*</span>
                </label>
                <textarea
                  required
                  rows={2}
                  value={tp1}
                  onChange={e => {
                    setTp1(e.target.value);
                    if (message) setMessage('');
                  }}
                  placeholder="e.g. Memahami konsep persamaan kuadrat dan cara menyelesaikannya"
                  className="w-full px-3 py-2 border border-slate-200 bg-white rounded-xl text-xs focus:ring-1 focus:ring-emerald-500 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Tujuan Pembelajaran 2 <span className="text-rose-500">*</span>
                </label>
                <textarea
                  required
                  rows={2}
                  value={tp2}
                  onChange={e => {
                    setTp2(e.target.value);
                    if (message) setMessage('');
                  }}
                  placeholder="e.g. Menerapkan logaritma dalam pemecahan masalah kehidupan sehari-hari"
                  className="w-full px-3 py-2 border border-slate-200 bg-white rounded-xl text-xs focus:ring-1 focus:ring-emerald-500 focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Tujuan Pembelajaran 3 (Opsional)</label>
                <textarea
                  rows={2}
                  value={tp3}
                  onChange={e => {
                    setTp3(e.target.value);
                    if (message) setMessage('');
                  }}
                  placeholder="Deskripsi TP 3..."
                  className="w-full px-3 py-2 border border-slate-200 bg-white rounded-xl text-xs focus:ring-1 focus:ring-emerald-500 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Tujuan Pembelajaran 4 (Opsional)</label>
                <textarea
                  rows={2}
                  value={tp4}
                  onChange={e => {
                    setTp4(e.target.value);
                    if (message) setMessage('');
                  }}
                  placeholder="Deskripsi TP 4..."
                  className="w-full px-3 py-2 border border-slate-200 bg-white rounded-xl text-xs focus:ring-1 focus:ring-emerald-500 focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <div className="bg-slate-50 p-4 border border-slate-100 rounded-xl space-y-1">
              <span className="text-[11px] font-bold text-slate-500 block">Informasi Kurikulum Merdeka:</span>
              <p className="text-[10px] text-slate-400 leading-relaxed">
                Deskripsi kompetensi (TP) ini akan dijadikan dasar pemetaan nilai raport siswa. Guru disarankan memasukkan deskripsi ringkas, diawali kata kerja operasional (cth: "Memahami...", "Mengidentifikasi...", "Menganalisis...").
              </p>
            </div>

            {hasChanges && (
              <div className="text-[11px] bg-amber-50 text-amber-800 border border-amber-250 p-3 rounded-xl flex items-center gap-1.5 leading-relaxed font-semibold">
                <span className="text-sm">⚠️</span>
                <span>Terdapat pembaharuan TP yang belum disimpan. Klik tombol <strong>Simpan Pembaharuan TP</strong> di bawah untuk menerapkan perubahan Anda ke database.</span>
              </div>
            )}

            <button
              type="submit"
              disabled={!hasChanges || isSaving}
              className={`px-5 py-2.5 text-xs font-bold rounded-xl flex items-center gap-2 transition-all mt-4 shadow-sm active:scale-95 ${
                hasChanges && !isSaving
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-md shadow-emerald-100 cursor-pointer hover:-translate-y-0.5'
                  : 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed'
              }`}
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
                  <span>Menyimpan ke Cloud...</span>
                </>
              ) : hasChanges ? (
                <>
                  <Save className="w-4 h-4" />
                  <span>Simpan Pembaharuan TP</span>
                </>
              ) : (
                <>
                  <Check className="w-4 h-4 text-emerald-500" />
                  <span>Tujuan Pembelajaran Tersimpan</span>
                </>
              )}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

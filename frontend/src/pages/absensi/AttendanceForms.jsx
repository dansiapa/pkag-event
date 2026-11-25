import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, Button, Modal, Input, Textarea, Loading, toast } from '../../components/ui';
import {
  FileTextIcon, PlusIcon, TrashIcon, RefreshIcon, CheckCircleIcon,
  XCircleIcon, CopyIcon, BarChartIcon, ExternalLinkIcon, QrCodeIcon, DownloadIcon,
} from '../../components/icons';
import absensiApi from '../../utils/absensiApi';
import { formatWib } from '../../utils/wib';
import { makeZip, dataUrlToBytes, extFromDataUrl } from '../../utils/zip';

// Halaman staff: kelola Form Absensi (buat, buka/tutup, lihat rekap, reset jawaban,
// dan cetak barcode konsumsi yang dibuat otomatis bersama form).
export default function AbsensiAttendanceForms() {
  const navigate = useNavigate();
  const [forms, setForms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [detail, setDetail] = useState(null); // { form, responses }
  const [detailLoading, setDetailLoading] = useState(false);
  const [downloading, setDownloading] = useState(false); // unduh ZIP (CSV + gambar)
  // Modal barcode konsumsi milik 1 form (mengambil QR dari API)
  const [qrOpen, setQrOpen] = useState(false);
  const [qrData, setQrData] = useState(null); // { form, point, qr_image }
  const [qrLoading, setQrLoading] = useState(false);

  const emptyDraft = { title: '', description: '', open_at: '', close_at: '', is_active: true, generate_consumption_barcode: false };
  const [draft, setDraft] = useState(emptyDraft);

  const fetchForms = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setRefreshing(true);
    try {
      const res = await absensiApi.get('/attendance-forms');
      setForms(res.data.data || []);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal memuat form absensi');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { fetchForms(); }, [fetchForms]);

  const openDetail = async (id) => {
    setDetailLoading(true);
    setDetail({ form: null, responses: [] });
    try {
      const res = await absensiApi.get(`/attendance-forms/${id}`);
      setDetail(res.data.data);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal memuat rekap');
      setDetail(null);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!draft.title.trim()) { toast.error('Judul form wajib diisi'); return; }
    setSaving(true);
    try {
      const res = await absensiApi.post('/attendance-forms', {
        title: draft.title.trim(),
        description: draft.description.trim() || null,
        open_at: draft.open_at ? draft.open_at.replace('T', ' ') + ':00' : null,
        close_at: draft.close_at ? draft.close_at.replace('T', ' ') + ':00' : null,
        is_active: draft.is_active,
        generate_consumption_barcode: draft.generate_consumption_barcode ? 1 : 0,
      });
      const created = res.data?.data;
      toast.success(res.data?.message || 'Form absensi dibuat');
      setShowCreate(false);
      setDraft(emptyDraft);
      await fetchForms(true);
      // Langsung buka barcode bila tadi dicentang → admin tinggal cetak
      if (draft.generate_consumption_barcode && created?.consumption_point) {
        openQr(created);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal membuat form');
    } finally {
      setSaving(false);
    }
  };

  /** Buka modal barcode konsumsi milik sebuah form (ambil QR terbaru). */
  const openQr = async (form) => {
    if (!form?.consumption_point) {
      toast.error('Form ini tidak punya barcode konsumsi. Edit form & centang "Langsung buatkan barcode".');
      return;
    }
    setQrOpen(true);
    setQrLoading(true);
    setQrData({ form, point: form.consumption_point, qr_image: form.qr_image || null });
    try {
      const res = await absensiApi.get(`/consumption/points/${form.consumption_point.id}/qr`);
      setQrData({
        form,
        point: res.data?.data?.point || form.consumption_point,
        qr_image: res.data?.data?.qr_image || form.qr_image || null,
      });
    } catch (err) {
      // Pertahankan qr_image dari response list bila endpoint QR gagal
      if (!form.qr_image) {
        toast.error(err.response?.data?.message || 'Gagal memuat gambar barcode');
      }
    } finally {
      setQrLoading(false);
    }
  };

  const handleToggle = async (f) => {
    try {
      const res = await absensiApi.post(`/attendance-forms/${f.id}/toggle`);
      toast.success(res.data.message);
      fetchForms(true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal mengubah status');
    }
  };

  const handleDelete = async (f) => {
    if (!confirm(`Hapus form "${f.title}" beserta semua jawabannya? Tindakan ini permanen.`)) return;
    try {
      await absensiApi.delete(`/attendance-forms/${f.id}`);
      toast.success('Form dihapus');
      fetchForms(true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal menghapus form');
    }
  };

  const copyLink = (id) => {
    const url = `${window.location.origin}/absensi/form/${id}`;
    navigator.clipboard?.writeText(url).then(
      () => toast.success('Link form disalin'),
      () => toast.error('Gagal menyalin link')
    );
  };

  const csvEsc = (v) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };

  /** Bangun teks CSV rekap. fileNameByUser (opsional) mengisi kolom file gambar untuk mode ZIP. */
  const buildRekapCsv = (rows, fileNameByUser = null) => {
    const yn = (v) => (Number(v) ? 'Ya' : 'Tidak');
    // No. telp ditulis ="0812…" agar Excel memperlakukannya sebagai teks (angka 0 di depan tidak hilang)
    const phoneCell = (p) => {
      const s = String(p || '').trim();
      return /^\+?[\d\s-]+$/.test(s) ? `="${s}"` : s;
    };
    const header = [
      'Nama', 'Username', 'No. Telp', 'Tipe Anggota', 'Divisi', 'Status', 'Catatan',
      'Butuh Dijemput', 'Titik Penjemputan', 'Waktu Penjemputan (WIB)', 'Link Maps Penjemputan',
      'Butuh Diantar Pulang', 'Titik Pengantaran', 'Link Maps Pengantaran',
      'Go Corp', 'Profil Go Corp', 'Waktu Isi (WIB)',
    ];
    const lines = [header.map(csvEsc).join(',')];
    for (const r of rows) {
      const gocorpCell = Number(r.use_gocorp)
        ? (Number(r.has_gocorp_image) ? (fileNameByUser?.[r.user_id] || 'Terlampir') : 'Tidak ada')
        : '';
      lines.push([
        r.full_name, r.username, phoneCell(r.phone), r.member_type || '', r.division || '',
        r.attendance_status === 'hadir' ? 'Hadir' : 'Tidak Hadir',
        r.note || '',
        Number(r.transport) ? yn(r.need_pickup) : '',
        Number(r.need_pickup) ? (r.transport_pickup || '') : '',
        Number(r.need_pickup) ? (r.pickup_time || '') : '',
        Number(r.need_pickup) ? (r.pickup_maps_url || '') : '',
        Number(r.transport) ? yn(r.need_dropoff) : '',
        Number(r.need_dropoff) ? (r.transport_dropoff || '') : '',
        Number(r.need_dropoff) ? (r.dropoff_maps_url || '') : '',
        Number(r.transport) ? yn(r.use_gocorp) : '',
        gocorpCell,
        r.submitted_at ? formatWib(r.submitted_at, 'full') : '',
      ].map(csvEsc).join(','));
    }
    return '﻿' + lines.join('\r\n');
  };

  const saveBlob = (blob, filename) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(a.href);
  };

  const rekapBaseName = () => {
    const safeTitle = String(detail?.form?.title || 'form').replace(/[^\w-]+/g, '_').slice(0, 60);
    return `rekap-absensi-${safeTitle}-${new Date().toISOString().slice(0, 10)}`;
  };

  /**
   * Unduh rekap. withImages=false → CSV saja. withImages=true → ZIP berisi CSV +
   * gambar profil Go Corp (diambil satu per satu dari endpoint admin).
   */
  const downloadRekap = async (withImages) => {
    const rows = detail?.responses || [];
    if (!rows.length) { toast.error('Belum ada data untuk diunduh'); return; }

    if (!withImages) {
      saveBlob(new Blob([buildRekapCsv(rows)], { type: 'text/csv;charset=utf-8;' }), `${rekapBaseName()}.csv`);
      toast.success('Rekap diunduh (CSV)');
      return;
    }

    setDownloading(true);
    try {
      const withImg = rows.filter((r) => Number(r.use_gocorp) && Number(r.has_gocorp_image));
      const files = [];
      const fileNameByUser = {};
      for (const r of withImg) {
        try {
          const res = await absensiApi.get(`/attendance-forms/${detail.form.id}/response/${r.user_id}/gocorp-image`);
          const img = res.data?.data?.gocorp_image;
          if (!img) continue;
          const safeU = String(r.username || `user${r.user_id}`).replace(/[^\w-]+/g, '_');
          const name = `gocorp/${safeU}.${extFromDataUrl(img)}`;
          files.push({ name, data: dataUrlToBytes(img) });
          fileNameByUser[r.user_id] = name;
        } catch { /* lewati gambar yang gagal diambil */ }
      }
      const csv = buildRekapCsv(rows, fileNameByUser);
      files.unshift({ name: `${rekapBaseName()}.csv`, data: new TextEncoder().encode(csv) });
      saveBlob(makeZip(files), `${rekapBaseName()}.zip`);
      toast.success(`Rekap + ${files.length - 1} gambar diunduh (ZIP)`);
    } catch {
      toast.error('Gagal membuat arsip ZIP');
    } finally {
      setDownloading(false);
    }
  };

  const viewGocorp = async (formId, userId, name) => {
    try {
      const res = await absensiApi.get(`/attendance-forms/${formId}/response/${userId}/gocorp-image`);
      const img = res.data?.data?.gocorp_image;
      if (!img) { toast.error('Lampiran tidak ditemukan'); return; }
      const w = window.open('', '_blank');
      if (!w) { toast.error('Popup diblokir browser'); return; }
      w.document.write(`<!doctype html><title>Profil Go Corp — ${name}</title><body style="margin:0;background:#111;display:flex;align-items:center;justify-content:center;min-height:100vh"><img src="${img}" style="max-width:100%;max-height:100vh" /></body>`);
      w.document.close();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal memuat lampiran Go Corp');
    }
  };

  const handleReset = async (formId, userId, name) => {
    if (!confirm(`Reset jawaban ${name}? Anggota bisa mengisi ulang.`)) return;
    try {
      await absensiApi.post(`/attendance-forms/${formId}/reset/${userId}`);
      toast.success('Jawaban direset');
      openDetail(formId);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal mereset');
    }
  };

  if (loading) return <div className="flex justify-center py-20"><Loading size="lg" /></div>;

  return (
    <div className="animate-in">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 inline-flex items-center gap-2">
            <FileTextIcon className="w-6 h-6 text-[#002B5C]" />Form Absensi
          </h1>
          <p className="text-sm text-gray-500 mt-1">Buat form konfirmasi kehadiran, bagikan link, lalu tarik data yang hadir.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => fetchForms(true)} loading={refreshing}>
            <RefreshIcon className="w-4 h-4 mr-2" />Muat Ulang
          </Button>
          <Button onClick={() => setShowCreate(true)}>
            <PlusIcon className="w-4 h-4 mr-2" />Buat Form
          </Button>
        </div>
      </div>

      {forms.length === 0 ? (
        <Card className="p-10 text-center">
          <FileTextIcon className="w-12 h-12 text-gray-300 mx-auto mb-3" />
          <p className="text-gray-500 text-sm">Belum ada form absensi</p>
          <p className="text-xs text-gray-400 mt-1">Klik \"Buat Form\" untuk memulai.</p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {forms.map((f) => (
            <Card key={f.id} className="p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="font-semibold text-gray-900 break-words">{f.title}</h3>
                  {f.description && <p className="text-xs text-gray-500 mt-1 whitespace-pre-wrap break-words">{f.description}</p>}
                </div>
                <span className={`shrink-0 text-[10px] px-2 py-0.5 rounded-full font-bold ${f.is_active ? 'bg-green-100 text-green-700' : 'bg-gray-200 text-gray-500'}`}>
                  {f.is_active ? (f.is_open ? 'DIBUKA' : 'AKTIF') : 'DITUTUP'}
                </span>
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                <div className="bg-green-50 rounded-lg py-2">
                  <p className="text-lg font-bold text-green-700">{f.summary?.hadir || 0}</p>
                  <p className="text-[10px] text-green-600">Hadir</p>
                </div>
                <div className="bg-red-50 rounded-lg py-2">
                  <p className="text-lg font-bold text-red-700">{f.summary?.tidak_hadir || 0}</p>
                  <p className="text-[10px] text-red-600">Tidak Hadir</p>
                </div>
                <div className="bg-gray-50 rounded-lg py-2">
                  <p className="text-lg font-bold text-gray-700">{f.summary?.total || 0}</p>
                  <p className="text-[10px] text-gray-500">Total Isi</p>
                </div>
              </div>

              <div className="mt-3 text-[11px] text-gray-500 space-y-0.5">
                <p>Buka: {f.open_at ? formatWib(f.open_at, 'full') : '—'}</p>
                <p>Tutup: {f.close_at ? formatWib(f.close_at, 'full') : '—'}</p>
              </div>

              {/* Barcode konsumsi otomatis — satu form satu titik (jika dicentang) */}
              {f.consumption_point ? (
                <div className="mt-3 p-2.5 bg-indigo-50 border border-indigo-200 rounded-lg flex items-center gap-3">
                  <div className="w-10 h-10 bg-white border border-indigo-200 rounded flex items-center justify-center flex-shrink-0">
                    <QrCodeIcon className="w-6 h-6 text-indigo-600" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-semibold text-indigo-800">Barcode Konsumsi (otomatis)</p>
                    <p className="text-xs text-indigo-700 font-mono truncate">{f.consumption_point.code}</p>
                    <p className="text-[10px] text-indigo-500 truncate">{f.consumption_point.name}</p>
                  </div>
                  <Button size="sm" variant="secondary" onClick={() => openQr(f)}>
                    <QrCodeIcon className="w-4 h-4 mr-1" />Lihat
                  </Button>
                </div>
              ) : (
                <div className="mt-3 p-2 bg-gray-50 border border-gray-200 rounded-lg flex items-center gap-2">
                  <QrCodeIcon className="w-4 h-4 text-gray-400" />
                  <p className="text-[11px] text-gray-500">Belum ada barcode — edit form & centang "Langsung buatkan barcode"</p>
                </div>
              )}

              <div className="mt-4 flex flex-wrap gap-2">
                <Button size="sm" onClick={() => openDetail(f.id)}><BarChartIcon className="w-4 h-4 mr-1" />Rekap</Button>
                <Button size="sm" variant="secondary" onClick={() => copyLink(f.id)}><CopyIcon className="w-4 h-4 mr-1" />Salin Link</Button>
                <Button size="sm" variant="secondary" onClick={() => navigate(`/absensi/form/${f.id}`)}><ExternalLinkIcon className="w-4 h-4 mr-1" />Buka</Button>
                <Button size="sm" variant="secondary" onClick={() => handleToggle(f)}>{f.is_active ? 'Tutup' : 'Buka'}</Button>
                <Button size="sm" variant="danger" onClick={() => handleDelete(f)}><TrashIcon className="w-4 h-4" /></Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Modal buat form */}
      <Modal isOpen={showCreate} onClose={() => setShowCreate(false)} title="Buat Form Absensi" size="lg">
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Judul / Agenda *</label>
            <Input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder="cth. Rapat Koordinasi Bulanan" maxLength={200} />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Deskripsi (opsional)</label>
            <Textarea rows={3} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} placeholder="Detail acara, lokasi, catatan..." maxLength={2000} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Buka (WIB)</label>
              <Input type="datetime-local" value={draft.open_at} onChange={(e) => setDraft({ ...draft, open_at: e.target.value })} />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Tutup (WIB)</label>
              <Input type="datetime-local" value={draft.close_at} onChange={(e) => setDraft({ ...draft, close_at: e.target.value })} />
            </div>
          </div>
          <p className="text-xs text-gray-400">Kosongkan jadwal agar form langsung terbuka tanpa batas waktu.</p>
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input type="checkbox" checked={draft.is_active} onChange={(e) => setDraft({ ...draft, is_active: e.target.checked })} />
            Aktifkan form sekarang
          </label>
          <label className="flex items-center gap-2 text-sm text-gray-700 mt-2">
            <input type="checkbox" checked={draft.generate_consumption_barcode} onChange={(e) => setDraft({ ...draft, generate_consumption_barcode: e.target.checked })} />
            Langsung buatkan barcode konsumsi untuk form ini (peserta yang Hadir bisa scan konsumsi)
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setShowCreate(false)}>Batal</Button>
            <Button type="submit" loading={saving}>Simpan Form</Button>
          </div>
        </form>
      </Modal>

      {/* Modal rekap */}
      <Modal isOpen={!!detail} onClose={() => setDetail(null)} title={detail?.form ? `Rekap: ${detail.form.title}` : 'Rekap'} size="6xl">
        {detailLoading || !detail?.form ? (
          <div className="flex justify-center py-10"><Loading /></div>
        ) : (
          <div>
            <div className="grid grid-cols-3 gap-2 mb-4 text-center">
              <div className="bg-green-50 rounded-lg py-2"><p className="text-xl font-bold text-green-700">{detail.form.summary?.hadir || 0}</p><p className="text-[11px] text-green-600">Hadir</p></div>
              <div className="bg-red-50 rounded-lg py-2"><p className="text-xl font-bold text-red-700">{detail.form.summary?.tidak_hadir || 0}</p><p className="text-[11px] text-red-600">Tidak Hadir</p></div>
              <div className="bg-gray-50 rounded-lg py-2"><p className="text-xl font-bold text-gray-700">{detail.form.summary?.total || 0}</p><p className="text-[11px] text-gray-500">Total Isi</p></div>
            </div>
            <div className="mb-3 p-2 bg-gray-50 rounded-lg flex flex-wrap items-center gap-2">
              <code className="text-xs text-gray-600 flex-1 min-w-[140px] truncate">{`${window.location.origin}/absensi/form/${detail.form.id}`}</code>
              <Button size="sm" variant="secondary" onClick={() => copyLink(detail.form.id)}><CopyIcon className="w-3.5 h-3.5" /></Button>
              <Button size="sm" onClick={() => downloadRekap(false)} disabled={!detail.responses.length || downloading} title="Unduh data rekap sebagai CSV (buka di Excel)">
                <DownloadIcon className="w-3.5 h-3.5 mr-1" />Unduh CSV
              </Button>
              {(() => {
                const nImg = detail.responses.filter((r) => Number(r.use_gocorp) && Number(r.has_gocorp_image)).length;
                return (
                  <Button
                    size="sm"
                    onClick={() => downloadRekap(true)}
                    loading={downloading}
                    disabled={!detail.responses.length || !nImg || downloading}
                    title={nImg ? `Unduh ZIP berisi CSV + ${nImg} gambar Go Corp` : 'Tidak ada gambar Go Corp untuk disertakan'}
                  >
                    <DownloadIcon className="w-3.5 h-3.5 mr-1" />CSV + Gambar{nImg ? ` (${nImg})` : ''}
                  </Button>
                );
              })()}
            </div>
            {detail.responses.length === 0 ? (
              <p className="text-center text-gray-500 text-sm py-6">Belum ada yang mengisi form ini.</p>
            ) : (
              <div className="overflow-auto max-h-[55vh]">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 border-b sticky top-0">
                    <tr>
                      <th className="px-3 py-2 text-left font-medium">Nama</th>
                      <th className="px-3 py-2 text-left font-medium">Tipe Anggota</th>
                      <th className="px-3 py-2 text-left font-medium">Divisi</th>
                      <th className="px-3 py-2 text-left font-medium">Status</th>
                      <th className="px-3 py-2 text-left font-medium">Catatan</th>
                      <th className="px-3 py-2 text-left font-medium">Transport</th>
                      <th className="px-3 py-2 text-left font-medium">Waktu</th>
                      <th className="px-3 py-2"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {detail.responses.map((r) => (
                      <tr key={r.id} className="align-top">
                        <td className="px-3 py-2">
                          <p className="font-medium text-gray-900">{r.full_name}</p>
                          <p className="text-xs text-gray-400">@{r.username}</p>
                        </td>
                        <td className="px-3 py-2 text-gray-600 capitalize">{r.member_type || '—'}</td>
                        <td className="px-3 py-2 text-gray-600 break-words max-w-[160px]">{r.division || '—'}</td>
                        <td className="px-3 py-2">
                          {r.attendance_status === 'hadir' ? (
                            <span className="inline-flex items-center gap-1 text-green-700 text-xs font-semibold"><CheckCircleIcon className="w-4 h-4" />Hadir</span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-red-600 text-xs font-semibold"><XCircleIcon className="w-4 h-4" />Tidak Hadir</span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-gray-600 whitespace-pre-wrap break-words max-w-[200px]">{r.note || '—'}</td>
                        <td className="px-3 py-2 text-gray-600 text-xs max-w-[340px]">
                          {Number(r.transport) ? (
                            <div className="space-y-1">
                              {Number(r.need_pickup) ? (
                                <p className="break-words">
                                  <span className="font-semibold text-gray-700">Dijemput:</span> {r.transport_pickup || '—'}
                                  {r.pickup_time ? <span className="text-gray-500"> · pukul {r.pickup_time} WIB</span> : null}
                                  {r.pickup_maps_url ? <> · <a className="text-[#002B5C] underline" target="_blank" rel="noopener noreferrer" href={r.pickup_maps_url}>peta</a></> : null}
                                </p>
                              ) : null}
                              {Number(r.need_dropoff) ? (
                                <p className="break-words">
                                  <span className="font-semibold text-gray-700">Diantar pulang:</span> {r.transport_dropoff || '—'}
                                  {r.dropoff_maps_url ? <> · <a className="text-[#002B5C] underline" target="_blank" rel="noopener noreferrer" href={r.dropoff_maps_url}>peta</a></> : null}
                                </p>
                              ) : null}
                              {Number(r.use_gocorp) ? (
                                <p className="break-words">
                                  <span className="font-semibold text-gray-700">Go Corp:</span> Ya
                                  {Number(r.has_gocorp_image) ? (
                                    <button type="button" onClick={() => viewGocorp(detail.form.id, r.user_id, r.full_name)} className="ml-1 text-[#002B5C] underline">Lihat profil</button>
                                  ) : <span className="text-gray-400"> (tanpa lampiran)</span>}
                                </p>
                              ) : null}
                              {!Number(r.need_pickup) && !Number(r.need_dropoff) && !Number(r.use_gocorp) ? <p className="text-gray-400">Butuh transport (tanpa detail)</p> : null}
                            </div>
                          ) : <span className="text-gray-400">Tidak</span>}
                        </td>
                        <td className="px-3 py-2 text-gray-500 text-xs whitespace-nowrap">{r.submitted_at ? formatWib(r.submitted_at, 'full') : '—'}</td>
                        <td className="px-3 py-2 text-right">
                          <Button size="sm" variant="secondary" onClick={() => handleReset(detail.form.id, r.user_id, r.full_name)} title="Reset agar bisa isi ulang">
                            <RefreshIcon className="w-3.5 h-3.5" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Modal barcode konsumsi — QR dari API, siap dicetak */}
      <Modal isOpen={qrOpen} onClose={() => setQrOpen(false)} title={qrData?.form ? `Barcode Konsumsi: ${qrData.form.title}` : 'Barcode Konsumsi'} size="lg">
        {qrLoading ? (
          <div className="flex justify-center py-10"><Loading /></div>
        ) : !qrData ? (
          <p className="text-center text-sm text-gray-500 py-6">Barcode tidak tersedia.</p>
        ) : (
          <div className="text-center">
            {qrData.qr_image ? (
              <img
                src={qrData.qr_image}
                alt={`Barcode konsumsi ${qrData.point?.code || ''}`}
                className="w-72 h-72 mx-auto border border-gray-200 rounded-lg bg-white"
              />
            ) : (
              <div className="w-72 h-72 mx-auto border-2 border-dashed border-gray-300 rounded-lg flex flex-col items-center justify-center bg-gray-50">
                <QrCodeIcon className="w-16 h-16 text-gray-300 mb-2" />
                <p className="text-sm text-gray-500">Gambar barcode tidak tersedia</p>
                <p className="text-xs text-gray-400">Kode tetap dapat dipakai:</p>
                <p className="text-lg font-mono font-bold text-gray-800">{qrData.point?.code}</p>
              </div>
            )}

            <div className="mt-4 space-y-1">
              <p className="text-lg font-mono font-bold text-gray-900">{qrData.point?.code}</p>
              <p className="text-sm text-gray-600">{qrData.point?.name}</p>
              <p className="text-xs text-gray-400">Cetak & tempel di lokasi pengambilan konsumsi</p>
              {qrData.point?.created_at && (
                <p className="text-[11px] text-gray-400">Dibuat: {formatWib(qrData.point.created_at, 'full')}</p>
              )}
            </div>

            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <Button
                size="sm"
                onClick={() => {
                  const w = window.open('', '_blank', 'width=480,height=640');
                  if (!w) { toast.error('Popup diblokir browser — izinkan popup untuk cetak'); return; }
                  w.document.write(`<!doctype html><html><head><title>Cetak Barcode — ${qrData.point?.code || ''}</title><style>body{font-family:sans-serif;text-align:center;padding:24px}img{width:320px;height:320px}h1{font-size:16px}p{margin:4px 0}</style></head><body><h1>${qrData.form?.title || ''}</h1><img src="${qrData.qr_image || ''}" alt="QR" /><p style="font-size:22px;font-weight:bold">${qrData.point?.code || ''}</p><p>${qrData.point?.name || ''}</p></body></html>`);
                  w.document.close();
                  w.focus();
                  setTimeout(() => { w.print(); }, 350);
                }}
                disabled={!qrData.qr_image}
              >
                <DownloadIcon className="w-4 h-4 mr-1" />Cetak
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  const a = document.createElement('a');
                  a.href = qrData.qr_image;
                  a.download = `barcode-konsumsi-${qrData.point?.code || 'form'}.png`;
                  a.click();
                }}
                disabled={!qrData.qr_image}
              >
                <DownloadIcon className="w-4 h-4 mr-1" />Unduh PNG
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

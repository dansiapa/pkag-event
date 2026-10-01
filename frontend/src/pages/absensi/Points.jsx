import { useState, useEffect, useCallback } from 'react';
import { Button, Card, Input, Select, Modal, Loading, toast } from '../../components/ui';
import {
  PlusIcon, EditIcon, TrashIcon, MapPinIcon, QrCodeIcon, RefreshIcon,
  ToggleLeftIcon, ToggleRightIcon,
} from '../../components/icons';
import absensiApi from '../../utils/absensiApi';
import { formatWib } from '../../utils/wib';

const EMPTY_FORM = { name: '', location: '', description: '', scan_mode: 'single', point_type: 'lokasi' };

/** Daftar titik dalam grid kartu. */
function PointsGrid({ loading, points, openCreate, openQr, handleToggle, openEdit, setDeleteTarget }) {
  if (loading) return <div className="flex justify-center py-16"><Loading /></div>;
  if (!points.length) {
    return (
      <Card className="p-10 text-center">
        <QrCodeIcon className="w-12 h-12 text-gray-300 mx-auto mb-3" />
        <p className="text-gray-500 text-sm mb-4">Belum ada titik absensi</p>
        <Button onClick={openCreate}><PlusIcon className="w-4 h-4 mr-1" />Buat titik pertama</Button>
      </Card>
    );
  }

  return (
    <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
      {points.map((p) => (
        <Card key={p.id} className="p-5 flex flex-col">
          <div className="flex items-start justify-between mb-2">
            <div className="min-w-0">
              <h3 className="font-semibold text-gray-900 truncate">{p.name}</h3>
              <p className="text-xs text-gray-500 truncate">{p.location || 'Tanpa lokasi'}</p>
            </div>
            {p.is_active ? (
              <span className="px-2 py-0.5 bg-green-100 text-green-700 rounded-full text-[10px] font-semibold whitespace-nowrap">AKTIF</span>
            ) : (
              <span className="px-2 py-0.5 bg-gray-200 text-gray-600 rounded-full text-[10px] font-semibold whitespace-nowrap">OFF</span>
            )}
          </div>

          {p.description && <p className="text-xs text-gray-600 line-clamp-2 mb-2">{p.description}</p>}

          <div className="flex flex-wrap gap-2 mb-3">
            <span className="px-2 py-1 bg-blue-50 text-blue-700 rounded text-[11px] font-medium">
              {p.scan_mode === 'multi' ? 'Multi-scan' : 'Sekali scan'}
            </span>
            <span className="px-2 py-1 bg-purple-50 text-purple-700 rounded text-[11px] font-medium capitalize">
              {p.point_type || 'lokasi'}
            </span>
            <span className="px-2 py-1 bg-gray-100 text-gray-700 rounded text-[11px] font-mono">{p.code}</span>
          </div>

          <p className="text-xs text-gray-400 mt-auto mb-3">
            {p.attended_count ?? 0} kehadiran · {formatWib(p.created_at, 'date')}
          </p>

          <div className="flex items-center gap-1 border-t border-gray-100 pt-3">
            <button onClick={() => openQr(p)} className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold text-[#002B5C] hover:bg-[#002B5C]/5 rounded-lg" title="Lihat barcode">
              <QrCodeIcon className="w-4 h-4" />Barcode
            </button>
            <button onClick={() => handleToggle(p)} className="p-2 rounded-lg text-gray-500 hover:text-[#002B5C] hover:bg-gray-100" title={p.is_active ? 'Nonaktifkan' : 'Aktifkan'}>
              {p.is_active ? <ToggleRightIcon className="w-4 h-4" /> : <ToggleLeftIcon className="w-4 h-4" />}
            </button>
            <button onClick={() => openEdit(p)} className="p-2 rounded-lg text-gray-500 hover:text-[#002B5C] hover:bg-gray-100" title="Edit">
              <EditIcon className="w-4 h-4" />
            </button>
            <button onClick={() => setDeleteTarget(p)} className="p-2 rounded-lg text-gray-500 hover:text-red-600 hover:bg-red-50" title="Hapus">
              <TrashIcon className="w-4 h-4" />
            </button>
          </div>
        </Card>
      ))}
    </div>
  );
}

/** Modal form buat/edit titik. */
function PointModal({ modalOpen, setModalOpen, editing, form, setForm, saving, handleSave }) {
  return (
    <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Titik Absensi' : 'Buat Titik Absensi'}>
      <form onSubmit={handleSave} className="space-y-3">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Nama titik *</label>
          <Input required placeholder="mis. Panggung Utama" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Lokasi</label>
          <Input placeholder="mis. Gedung A Lantai 2" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Deskripsi</label>
          <Input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Tipe titik</label>
            <Select value={form.point_type} onChange={(e) => setForm({ ...form, point_type: e.target.value })}>
              <option value="checkin">Check-in</option>
              <option value="checkout">Check-out</option>
              <option value="session">Sesi</option>
              <option value="general">Umum</option>
            </Select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Mode scan</label>
            <Select value={form.scan_mode} onChange={(e) => setForm({ ...form, scan_mode: e.target.value })}>
              <option value="single">Sekali scan (1 orang 1x)</option>
              <option value="multi">Multi (boleh berulang)</option>
            </Select>
          </div>
        </div>
        <p className="text-xs text-gray-400">
          Barcode dibuat otomatis saat titik disimpan. Kode hanya berfungsi sebagai penanda lokasi —
          identitas absensi tetap dari akun yang login.
        </p>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>Batal</Button>
          <Button type="submit" loading={saving}>{editing ? 'Simpan' : 'Buat Titik'}</Button>
        </div>
      </form>
    </Modal>
  );
}

/** Modal barcode QR + tombol cetak. */
function QrModal({ qrPoint, setQrPoint, qrImage }) {
  if (!qrPoint) return null;
  return (
    <Modal isOpen={!!qrPoint} onClose={() => setQrPoint(null)} title={`Barcode — ${qrPoint.name}`} size="lg">
      <div className="text-center">
        {qrImage ? (
          <img src={qrImage} alt={`QR ${qrPoint.name}`} className="mx-auto w-56 h-56" />
        ) : (
          <div className="flex justify-center py-16"><Loading text="Membuat barcode..." /></div>
        )}
        <p className="mt-3 font-mono text-lg font-bold text-gray-900">{qrPoint.code}</p>
        <p className="text-sm text-gray-600">{qrPoint.name}</p>
        {qrPoint.location && <p className="text-xs text-gray-500">{qrPoint.location}</p>}
        <p className="text-xs text-gray-400 mt-2">
          Cetak dan tempel barcode ini di lokasi. Anggota scan via menu Scan Absensi.
        </p>
        {qrImage && (
          <div className="flex justify-center gap-2 mt-4">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                const w = window.open('', '_blank', 'width=480,height=640');
                if (!w) { toast.error('Popup diblokir browser'); return; }
                w.document.write(
                  `<html><head><title>${qrPoint.name} - ${qrPoint.code}</title></head>
                   <body style="text-align:center;font-family:sans-serif;padding:24px">
                     <h2 style="margin:0 0 4px">${qrPoint.name}</h2>
                     <p style="margin:0 0 16px;color:#666">${qrPoint.location || ''}</p>
                     <img src="${qrImage}" style="width:320px;height:320px" />
                     <p style="font-family:monospace;font-size:18px;letter-spacing:2px">${qrPoint.code}</p>
                     <p style="color:#999;font-size:11px">Scan untuk absensi - PKAG Event</p>
                   </body></html>`
                );
                w.document.close();
                w.focus();
                setTimeout(() => w.print(), 400);
              }}
            >
              Cetak Barcode
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                // Unduh PNG dari data URL
                const a = document.createElement('a');
                a.href = qrImage;
                a.download = `qr-${qrPoint.code}.png`;
                a.click();
              }}
            >
              Unduh PNG
            </Button>
          </div>
        )}
      </div>
    </Modal>
  );
}

/** Modal konfirmasi hapus titik. */
function DeleteModal({ deleteTarget, setDeleteTarget, saving, handleDelete }) {
  return (
    <Modal isOpen={!!deleteTarget} onClose={() => setDeleteTarget(null)} title="Hapus Titik Absensi" size="sm">
      <p className="text-sm text-gray-600">
        Yakin menghapus titik <strong>{deleteTarget?.name}</strong>?
        Riwayat kehadiran pada titik ini tidak akan terhapus.
      </p>
      <div className="flex justify-end gap-2 mt-4">
        <Button variant="secondary" onClick={() => setDeleteTarget(null)}>Batal</Button>
        <Button variant="danger" loading={saving} onClick={handleDelete}>Hapus</Button>
      </div>
    </Modal>
  );
}

export default function AbsensiPoints() {
  const [points, setPoints] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [qrPoint, setQrPoint] = useState(null); // titik yang QR-nya sedang ditampilkan
  const [qrImage, setQrImage] = useState(null);

  const fetchPoints = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await absensiApi.get('/points');
      setPoints(res.data.data || []);
    } catch (err) {
      if (!silent) toast.error(err.response?.data?.message || 'Gagal memuat titik absensi');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchPoints(); }, [fetchPoints]);

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEdit = (p) => {
    setEditing(p);
    setForm({
      name: p.name || '', location: p.location || '', description: p.description || '',
      scan_mode: p.scan_mode || 'single', point_type: p.point_type || 'lokasi',
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing) {
        await absensiApi.put(`/points/${editing.id}`, form);
        toast.success('Titik absensi diperbarui');
      } else {
        await absensiApi.post('/points', form);
        toast.success('Titik absensi dibuat — barcode otomatis dibuat');
      }
      setModalOpen(false);
      fetchPoints(true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal menyimpan titik');
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (p) => {
    try {
      await absensiApi.post(`/points/${p.id}/toggle`);
      toast.success(p.is_active ? 'Titik dinonaktifkan' : 'Titik diaktifkan');
      fetchPoints(true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal mengubah status');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await absensiApi.delete(`/points/${deleteTarget.id}`);
      toast.success('Titik absensi dihapus');
      setDeleteTarget(null);
      fetchPoints(true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal menghapus titik');
    } finally {
      setSaving(false);
    }
  };

  const openQr = async (p) => {
    setQrPoint(p);
    setQrImage(null);
    try {
      const res = await absensiApi.get(`/points/${p.id}/qr`);
      setQrImage(res.data.data?.qr_image || null);
    } catch {
      toast.error('Gagal membuat barcode');
      setQrPoint(null);
    }
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 inline-flex items-center gap-2">
            <MapPinIcon className="w-6 h-6 text-[#002B5C]" />Barcode Absensi
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            {points.length} titik absensi — barcode lokasi dipindai anggota untuk absen
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => fetchPoints()}>
            <RefreshIcon className="w-4 h-4 mr-1" />Muat ulang
          </Button>
          <Button size="sm" onClick={openCreate}>
            <PlusIcon className="w-4 h-4 mr-1" />Buat Titik
          </Button>
        </div>
      </div>

      <PointsGrid
        loading={loading} points={points}
        openCreate={openCreate} openQr={openQr} handleToggle={handleToggle}
        openEdit={openEdit} setDeleteTarget={setDeleteTarget}
      />
      <PointModal
        modalOpen={modalOpen} setModalOpen={setModalOpen} editing={editing}
        form={form} setForm={setForm} saving={saving} handleSave={handleSave}
      />
      <QrModal qrPoint={qrPoint} setQrPoint={setQrPoint} qrImage={qrImage} />
      <DeleteModal
        deleteTarget={deleteTarget} setDeleteTarget={setDeleteTarget}
        saving={saving} handleDelete={handleDelete}
      />
    </div>
  );
}

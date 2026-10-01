import { useState, useEffect } from 'react';
import {
  PlusIcon, EditIcon, TrashIcon, MailIcon, RefreshIcon, ShieldIcon,
  CheckCircleIcon, XCircleIcon,
} from '../../components/icons';
import { Button, Card, Input, Modal, Loading, toast } from '../../components/ui';
import api from '../../utils/api';

const EMPTY_FORM = { prefix: '', label: '', is_active: true };

/** Normalisasi prefix: buang '@' di depan + huruf besar (sama seperti backend). */
const normalizePrefix = (v) => String(v || '').trim().replace(/^@+/, '').toLowerCase();

/** Baris tabel (komponen di module scope agar input tidak remount). */
function PrefixRow({ item, onEdit, onDelete, onToggle, busy }) {
  return (
    <tr className="hover:bg-gray-50">
      <td className="px-4 py-3">
        <span className="font-mono text-sm font-semibold text-[#002B5C]">@{item.prefix}</span>
      </td>
      <td className="px-4 py-3 text-sm text-gray-600">{item.label || '-'}</td>
      <td className="px-4 py-3">
        {item.is_active ? (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-700">
            <CheckCircleIcon className="w-3.5 h-3.5" />Aktif
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-500">
            <XCircleIcon className="w-3.5 h-3.5" />Nonaktif
          </span>
        )}
      </td>
      <td className="px-4 py-3 text-right">
        <div className="inline-flex items-center gap-1">
          <button onClick={() => onToggle(item)} disabled={busy}
            className="p-2 rounded-lg text-gray-500 hover:bg-gray-100 disabled:opacity-50"
            title={item.is_active ? 'Nonaktifkan' : 'Aktifkan'}>
            <RefreshIcon className="w-4 h-4" />
          </button>
          <button onClick={() => onEdit(item)}
            className="p-2 rounded-lg text-gray-500 hover:bg-gray-100"
            title="Edit">
            <EditIcon className="w-4 h-4 text-gray-600" />
          </button>
          <button onClick={() => onDelete(item)} disabled={busy}
            className="p-2 rounded-lg text-gray-500 hover:bg-red-50 disabled:opacity-50"
            title="Hapus">
            <TrashIcon className="w-4 h-4 text-red-500" />
          </button>
        </div>
      </td>
    </tr>
  );
}

/** Modal tambah / edit prefix. */
function PrefixModal({ show, onClose, form, setForm, onSubmit, saving, editing }) {
  if (!show) return null;
  return (
    <Modal isOpen={show} onClose={onClose} title={editing ? 'Edit Prefix Email' : 'Tambah Prefix Email'}>
      <form onSubmit={onSubmit} className="space-y-4">
        <Input
          label="Prefix Email *"
          value={form.prefix}
          onChange={e => setForm({ ...form, prefix: e.target.value })}
          placeholder="student.astra.ac.id"
          hint="Tanpa '@'. Contoh: student.astra.ac.id"
          required
        />
        <Input
          label="Keterangan"
          value={form.label}
          onChange={e => setForm({ ...form, label: e.target.value })}
          placeholder="Email mahasiswa"
        />
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={form.is_active}
            onChange={e => setForm({ ...form, is_active: e.target.checked })}
          />
          Aktif (boleh dipakai pada event yang membatasi prefix)
        </label>
        <div className="flex justify-end gap-3 pt-2 border-t">
          <Button type="button" variant="secondary" onClick={onClose}>Batal</Button>
          <Button type="submit" loading={saving}>{saving ? 'Menyimpan...' : 'Simpan'}</Button>
        </div>
      </form>
    </Modal>
  );
}

export default function AdminEmailPrefixes() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState(null);

  const fetchPrefixes = () =>
    api.get('/email-prefixes/admin/all')
      .then(res => setItems(res.data.data || []))
      .catch(() => toast.error('Gagal memuat prefix email'))
      .finally(() => setLoading(false));

  useEffect(() => { fetchPrefixes(); }, []);

  const openCreate = () => { setEditing(null); setForm(EMPTY_FORM); setModalOpen(true); };

  const openEdit = (item) => {
    setEditing(item);
    setForm({ prefix: item.prefix || '', label: item.label || '', is_active: !!item.is_active });
    setModalOpen(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const prefix = normalizePrefix(form.prefix);
    if (!prefix) { toast.error('Prefix email wajib diisi'); return; }

    setSaving(true);
    try {
      if (editing) {
        await api.put(`/email-prefixes/${editing.id}`, { prefix, label: form.label, is_active: form.is_active });
        toast.success('Prefix email diperbarui');
      } else {
        await api.post('/email-prefixes', { prefix, label: form.label, is_active: form.is_active });
        toast.success('Prefix email ditambahkan');
      }
      setModalOpen(false);
      setEditing(null);
      fetchPrefixes();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal menyimpan prefix email');
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (item) => {
    setBusyId(item.id);
    try {
      await api.put(`/email-prefixes/${item.id}`, { is_active: !item.is_active });
      fetchPrefixes();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal mengubah status');
    } finally { setBusyId(null); }
  };

  const handleDelete = async (item) => {
    if (!confirm(`Hapus prefix "@${item.prefix}"?`)) return;
    setBusyId(item.id);
    try {
      await api.delete(`/email-prefixes/${item.id}`);
      toast.success('Prefix email dihapus');
      fetchPrefixes();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal menghapus');
    } finally { setBusyId(null); }
  };

  if (loading) return <div className="flex justify-center py-20"><Loading size="lg" /></div>;

  const activeCount = items.filter(i => i.is_active).length;

  return (
    <div className="animate-in">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-bold inline-flex items-center gap-2">
            <MailIcon className="w-6 h-6 text-[#002B5C]" />Prefix Email
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            Daftar domain email yang diizinkan. Dipakai pada event yang mengaktifkan
            pembatasan prefix.
          </p>
        </div>
        <Button onClick={openCreate}><PlusIcon className="w-4 h-4 mr-2" />Tambah Prefix</Button>
      </div>

      <Card className="p-4 mb-4 flex items-start gap-3 bg-blue-50 border-blue-200">
        <ShieldIcon className="w-5 h-5 text-blue-600 flex-shrink-0 mt-0.5" />
        <p className="text-sm text-blue-800">
          Ada <strong>{activeCount}</strong> prefix aktif dari <strong>{items.length}</strong> prefix.
          Pada halaman <strong>Event</strong>, centang <em>Batasi Prefix Email</em> agar pendaftaran
          hanya menerima email dengan domain di daftar ini.
        </p>
      </Card>

      {items.length === 0 ? (
        <Card className="p-12 text-center text-gray-500">
          <MailIcon className="w-12 h-12 mx-auto mb-4 opacity-50" />
          <p>Belum ada prefix email.</p>
          <p className="text-sm mt-1">Klik <strong>Tambah Prefix</strong> untuk menambahkan domain yang diizinkan.</p>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 border-b">
                <tr>
                  {['Prefix', 'Keterangan', 'Status', ''].map((h, i) => (
                    <th key={i} className="px-4 py-3 text-left font-medium text-gray-600">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {items.map(item => (
                  <PrefixRow
                    key={item.id}
                    item={item}
                    onEdit={openEdit}
                    onDelete={handleDelete}
                    onToggle={handleToggle}
                    busy={busyId === item.id}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <PrefixModal
        show={modalOpen}
        onClose={() => setModalOpen(false)}
        form={form}
        setForm={setForm}
        onSubmit={handleSubmit}
        saving={saving}
        editing={!!editing}
      />
    </div>
  );
}
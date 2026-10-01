import { useState, useEffect, useCallback } from 'react';
import { Button, Card, Input, Select, Modal, Loading, toast } from '../../components/ui';
import {
  PlusIcon, SearchIcon, EditIcon, TrashIcon, UsersIcon, RefreshIcon, CheckCircleIcon, XCircleIcon,
} from '../../components/icons';
import absensiApi from '../../utils/absensiApi';

const EMPTY_FORM = {
  full_name: '', email: '', phone: '', member_type: 'panitia',
  division: '', company: '', username: '', password: '',
};

// Daftar tipe anggota: Talent, Panitia & Talent, Panitia
const MEMBER_TYPE_OPTIONS = [
  { value: 'talent', label: 'Talent' },
  { value: 'panitia_talent', label: 'Panitia & Talent' },
  { value: 'panitia', label: 'Panitia' },
];

const MEMBER_TYPE_LABEL = MEMBER_TYPE_OPTIONS.reduce((acc, o) => {
  acc[o.value] = o.label;
  return acc;
}, {});

/** Badge warna untuk tipe anggota. */
function typeBadge(t) {
  const label = MEMBER_TYPE_LABEL[t] || 'Panitia';
  const cls = {
    talent: 'bg-purple-100 text-purple-700',
    panitia_talent: 'bg-amber-100 text-amber-700',
    panitia: 'bg-blue-100 text-blue-700',
  }[t] || 'bg-blue-100 text-blue-700';
  return (
    <span className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${cls}`}>
      {label}
    </span>
  );
}

/** Kartu pencarian & filter. */
function MembersFilter({ search, setSearch, typeFilter, setTypeFilter, divisionFilter, setDivisionFilter, divisions, setPage }) {
  return (
    <Card className="p-4 mb-4">
      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <SearchIcon className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            type="text"
            placeholder="Cari nama, email, telepon, divisi..."
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            className="pl-9"
          />
        </div>
        <Select value={typeFilter} onChange={(e) => { setTypeFilter(e.target.value); setPage(1); }} className="w-44">
          <option value="">Semua tipe</option>
          {MEMBER_TYPE_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </Select>
        <Select value={divisionFilter} onChange={(e) => { setDivisionFilter(e.target.value); setPage(1); }} className="w-44">
          <option value="">Semua divisi</option>
          {divisions.map((d) => <option key={d} value={d}>{d}</option>)}
        </Select>
      </div>
    </Card>
  );
}

/** Tabel daftar anggota + pagination. */
function MembersTable({ loading, members, pagination, page, setPage, openEdit, setDeleteTarget }) {
  return (
    <Card className="overflow-hidden">
      {loading ? (
        <div className="flex justify-center py-16"><Loading /></div>
      ) : !members.length ? (
        <p className="text-sm text-gray-500 text-center py-16">Belum ada anggota yang cocok</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-50 text-left text-gray-600">
                <th className="px-4 py-3 font-semibold">Nama</th>
                <th className="px-4 py-3 font-semibold">Kontak</th>
                <th className="px-4 py-3 font-semibold">Tipe</th>
                <th className="px-4 py-3 font-semibold">Divisi / Perusahaan</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {members.map((m) => (
                <tr key={m.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3">
                    <p className="font-medium text-gray-900">{m.full_name}</p>
                    <p className="text-xs text-gray-400">@{m.username}</p>
                  </td>
                  <td className="px-4 py-3">
                    <p className="text-gray-700">{m.email || '-'}</p>
                    <p className="text-xs text-gray-500">{m.phone || '-'}</p>
                  </td>
                  <td className="px-4 py-3">{typeBadge(m.member_type)}</td>
                  <td className="px-4 py-3">
                    <p className="text-gray-700">{m.division || '-'}</p>
                    <p className="text-xs text-gray-500">{m.company || '-'}</p>
                  </td>
                  <td className="px-4 py-3">
                    {m.is_active ? (
                      <span className="inline-flex items-center gap-1 text-xs text-green-700">
                        <CheckCircleIcon className="w-3.5 h-3.5" />Aktif
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs text-red-600">
                        <XCircleIcon className="w-3.5 h-3.5" />Nonaktif
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1">
                      <button onClick={() => openEdit(m)} className="p-2 rounded-lg text-gray-500 hover:text-[#002B5C] hover:bg-gray-100" title="Edit">
                        <EditIcon className="w-4 h-4" />
                      </button>
                      <button onClick={() => setDeleteTarget(m)} className="p-2 rounded-lg text-gray-500 hover:text-red-600 hover:bg-red-50" title="Hapus">
                        <TrashIcon className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {pagination.total_pages > 1 && (
        <div className="flex items-center justify-between px-4 py-3 border-t border-gray-100">
          <span className="text-xs text-gray-500">
            Halaman {pagination.page} dari {pagination.total_pages}
          </span>
          <div className="flex gap-2">
            <Button variant="secondary" size="xs" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Sebelumnya</Button>
            <Button variant="secondary" size="xs" disabled={page >= pagination.total_pages} onClick={() => setPage((p) => p + 1)}>Berikutnya</Button>
          </div>
        </div>
      )}
    </Card>
  );
}

/** Modal tambah/edit anggota. */
function MemberModal({ modalOpen, setModalOpen, editing, form, setForm, saving, handleSave }) {
  return (
    <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Anggota' : 'Tambah Anggota'}>
      <form onSubmit={handleSave} className="space-y-3">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Nama lengkap *</label>
          <Input required value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
            <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Telepon</label>
            <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Tipe *</label>
            <Select required value={form.member_type} onChange={(e) => setForm({ ...form, member_type: e.target.value })}>
              {MEMBER_TYPE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </Select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Divisi</label>
            <Input value={form.division} onChange={(e) => setForm({ ...form, division: e.target.value })} />
          </div>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Perusahaan / Instansi</label>
          <Input value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} />
        </div>
        {!editing && (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Username *</label>
              <Input required value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Password awal</label>
              <Input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="Default bila kosong" />
            </div>
          </div>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>Batal</Button>
          <Button type="submit" loading={saving}>{editing ? 'Simpan' : 'Tambah'}</Button>
        </div>
      </form>
    </Modal>
  );
}

/** Modal konfirmasi hapus. */
function DeleteModal({ deleteTarget, setDeleteTarget, saving, handleDelete }) {
  return (
    <Modal isOpen={!!deleteTarget} onClose={() => setDeleteTarget(null)} title="Hapus Anggota" size="sm">
      <p className="text-sm text-gray-600">
        Yakin menghapus <strong>{deleteTarget?.full_name}</strong>? Akun anggota tidak akan bisa login lagi.
      </p>
      <div className="flex justify-end gap-2 mt-4">
        <Button variant="secondary" onClick={() => setDeleteTarget(null)}>Batal</Button>
        <Button variant="danger" loading={saving} onClick={handleDelete}>Hapus</Button>
      </div>
    </Modal>
  );
}

export default function AbsensiMembers() {
  const [members, setMembers] = useState([]);
  const [divisions, setDivisions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [divisionFilter, setDivisionFilter] = useState('');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, total: 0, total_pages: 1 });

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null); // null = tambah, object = edit
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const fetchMembers = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page), limit: '20' });
      if (search) params.set('search', search);
      if (typeFilter) params.set('type', typeFilter);
      if (divisionFilter) params.set('division', divisionFilter);
      const res = await absensiApi.get(`/members?${params.toString()}`);
      setMembers(res.data.data || []);
      if (res.data.pagination) setPagination(res.data.pagination);
    } catch (err) {
      if (!silent) toast.error(err.response?.data?.message || 'Gagal memuat anggota');
    } finally {
      setLoading(false);
    }
  }, [page, search, typeFilter, divisionFilter]);

  useEffect(() => { fetchMembers(); }, [fetchMembers]);

  useEffect(() => {
    absensiApi.get('/members/divisions')
      .then((res) => setDivisions(res.data.data || []))
      .catch(() => {});
  }, []);

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEdit = (m) => {
    setEditing(m);
    setForm({
      full_name: m.full_name || '', email: m.email || '', phone: m.phone || '',
      member_type: m.member_type || 'panitia', division: m.division || '',
      company: m.company || '', username: '', password: '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing) {
        await absensiApi.put(`/members/${editing.id}`, form);
        toast.success('Anggota diperbarui');
      } else {
        await absensiApi.post('/members', form);
        toast.success('Anggota ditambahkan');
      }
      setModalOpen(false);
      fetchMembers(true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal menyimpan anggota');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await absensiApi.delete(`/members/${deleteTarget.id}`);
      toast.success('Anggota dihapus');
      setDeleteTarget(null);
      fetchMembers(true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal menghapus anggota');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 inline-flex items-center gap-2">
            <UsersIcon className="w-6 h-6 text-[#002B5C]" />Data Anggota
          </h1>
          <p className="text-sm text-gray-500 mt-1">Total {pagination.total} anggota terdaftar</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => fetchMembers()}>
            <RefreshIcon className="w-4 h-4 mr-1" />Muat ulang
          </Button>
          <Button size="sm" onClick={openCreate}>
            <PlusIcon className="w-4 h-4 mr-1" />Tambah Anggota
          </Button>
        </div>
      </div>

      <MembersFilter
        search={search} setSearch={setSearch}
        typeFilter={typeFilter} setTypeFilter={setTypeFilter}
        divisionFilter={divisionFilter} setDivisionFilter={setDivisionFilter}
        divisions={divisions} setPage={setPage}
      />

      <MembersTable
        loading={loading} members={members} pagination={pagination}
        page={page} setPage={setPage} openEdit={openEdit} setDeleteTarget={setDeleteTarget}
      />

      <MemberModal
        modalOpen={modalOpen} setModalOpen={setModalOpen} editing={editing}
        form={form} setForm={setForm} saving={saving} handleSave={handleSave}
      />

      <DeleteModal
        deleteTarget={deleteTarget} setDeleteTarget={setDeleteTarget}
        saving={saving} handleDelete={handleDelete}
      />
    </div>
  );
}

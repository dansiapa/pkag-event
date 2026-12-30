import { useState, useEffect, useCallback } from 'react';
import { Button, Card, Input, Select, Modal, Loading, toast } from '../../components/ui';
import {
  PlusIcon, EditIcon, TrashIcon, ShieldIcon, SearchIcon, RefreshIcon,
  CheckCircleIcon, XCircleIcon,
} from '../../components/icons';
import absensiApi from '../../utils/absensiApi';

const ROLE_BADGE = {
  admin: 'bg-purple-100 text-purple-700',
  koordinator: 'bg-blue-100 text-blue-700',
  anggota: 'bg-gray-100 text-gray-600',
};

const roleDisplay = {
  admin: 'Admin Absensi',
  koordinator: 'Koordinator',
  anggota: 'Anggota',
};

const EMPTY_FORM = { full_name: '', email: '', role: 'koordinator', division: '', password: '' };

/** Pencarian & filter role. */
function UsersFilter({ search, setSearch, roleFilter, setRoleFilter }) {
  return (
    <Card className="p-4 mb-4">
      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <SearchIcon className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            placeholder="Cari nama, username, email..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <Select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} className="w-48">
          <option value="">Semua role</option>
          <option value="admin">Admin Absensi</option>
          <option value="koordinator">Koordinator</option>
          <option value="anggota">Anggota</option>
        </Select>
      </div>
    </Card>
  );
}

/** Tabel akun pengguna. */
function UsersTable({ loading, users, openEdit, handleToggle, setResetTarget, setNewPassword, setDeleteTarget }) {
  return (
    <Card className="overflow-hidden">
      {loading ? (
        <div className="flex justify-center py-16"><Loading /></div>
      ) : !users.length ? (
        <p className="text-sm text-gray-500 text-center py-16">Belum ada pengguna</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-50 text-left text-gray-600">
                <th className="px-4 py-3 font-semibold">Nama</th>
                <th className="px-4 py-3 font-semibold">Kontak</th>
                <th className="px-4 py-3 font-semibold">Role</th>
                <th className="px-4 py-3 font-semibold">Divisi</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {users.map((u) => (
                <tr key={u.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3">
                    <p className="font-medium text-gray-900">{u.full_name}</p>
                    <p className="text-xs text-gray-400">@{u.username}</p>
                  </td>
                  <td className="px-4 py-3">
                    <p className="text-gray-700">{u.email || '-'}</p>
                    <p className="text-xs text-gray-500">{u.phone || '-'}</p>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${ROLE_BADGE[u.role] || 'bg-gray-100 text-gray-600'}`}>
                      {roleDisplay[u.role] || u.role}
                    </span>
                    {Number(u.must_change_password) === 1 && (
                      <span className="block mt-1 text-[10px] text-yellow-700">harus ganti password</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-gray-700">{u.division || '-'}</td>
                  <td className="px-4 py-3">
                    {u.is_active ? (
                      <button onClick={() => handleToggle(u)} className="inline-flex items-center gap-1 text-xs text-green-700 hover:underline" title="Klik untuk nonaktifkan">
                        <CheckCircleIcon className="w-3.5 h-3.5" />Aktif
                      </button>
                    ) : (
                      <button onClick={() => handleToggle(u)} className="inline-flex items-center gap-1 text-xs text-red-600 hover:underline" title="Klik untuk aktifkan">
                        <XCircleIcon className="w-3.5 h-3.5" />Nonaktif
                      </button>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1">
                      <button onClick={() => openEdit(u)} className="p-2 rounded-lg text-gray-500 hover:text-[#002B5C] hover:bg-gray-100" title="Edit">
                        <EditIcon className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => { setResetTarget(u); setNewPassword(''); }}
                        className="px-2 py-1.5 rounded-lg text-xs font-medium text-gray-600 hover:text-[#002B5C] hover:bg-gray-100"
                        title="Reset password"
                      >
                        Reset
                      </button>
                      <button onClick={() => setDeleteTarget(u)} className="p-2 rounded-lg text-gray-500 hover:text-red-600 hover:bg-red-50" title="Hapus">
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
    </Card>
  );
}

/** Modal tambah/edit pengguna. */
function UserModal({ modalOpen, setModalOpen, editing, form, setForm, saving, handleSave }) {
  return (
    <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Pengguna' : 'Tambah Pengguna'}>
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
            <label className="block text-sm font-medium text-gray-700 mb-1">Role *</label>
            <Select required value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
              <option value="koordinator">Koordinator</option>
              <option value="admin">Admin Absensi</option>
            </Select>
          </div>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Divisi</label>
          <Input value={form.division} onChange={(e) => setForm({ ...form, division: e.target.value })} />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            {editing ? 'Password baru (kosongkan bila tidak diubah)' : 'Password (opsional)'}
          </label>
          <Input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="Kosongkan untuk password default" />
        </div>
        <p className="text-xs text-gray-400">
          Username dibuat otomatis dari email/nama. Akun baru wajib ganti password saat login pertama.
        </p>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>Batal</Button>
          <Button type="submit" loading={saving}>{editing ? 'Simpan' : 'Buat Akun'}</Button>
        </div>
      </form>
    </Modal>
  );
}

/** Modal reset password. */
function ResetModal({ resetTarget, setResetTarget, newPassword, setNewPassword, saving, handleReset, resetResult, setResetResult }) {
  const close = () => { setResetTarget(null); setResetResult(null); setNewPassword(''); };

  const copyPassword = async () => {
    try {
      await navigator.clipboard.writeText(resetResult.password);
      toast.success('Password disalin');
    } catch {
      toast.error('Gagal menyalin, catat manual');
    }
  };

  // Setelah berhasil: tampilkan password baru sampai admin menutup modal.
  if (resetResult) {
    return (
      <Modal isOpen={!!resetTarget} onClose={close} title="Password Berhasil Direset" size="sm">
        <p className="text-sm text-gray-600 mb-3">
          Berikan kredensial ini ke <strong>{resetTarget?.full_name}</strong>. Semua sesi login lamanya sudah diputus.
        </p>
        <div className="rounded-lg border border-gray-200 bg-gray-50 p-3 space-y-1 text-sm">
          <div><span className="text-gray-500">Username:</span> <strong>{resetResult.username}</strong></div>
          <div className="flex items-center justify-between gap-2">
            <span><span className="text-gray-500">Password:</span> <strong className="font-mono">{resetResult.password}</strong></span>
            <Button size="sm" variant="secondary" onClick={copyPassword}>Salin</Button>
          </div>
        </div>
        {resetResult.auto && (
          <p className="text-xs text-amber-600 mt-2">Password dibuat otomatis — sarankan pengguna menggantinya setelah login.</p>
        )}
        <p className="text-xs text-gray-400 mt-2">Password tidak dapat dilihat lagi setelah modal ini ditutup.</p>
        <div className="flex justify-end mt-4">
          <Button onClick={close}>Selesai</Button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal isOpen={!!resetTarget} onClose={close} title="Reset Password" size="sm">
      <p className="text-sm text-gray-600 mb-3">
        Reset password untuk <strong>{resetTarget?.full_name}</strong> (@{resetTarget?.username}).
      </p>
      <label className="block text-sm font-medium text-gray-700 mb-1">
        Password baru (kosongkan agar dibuat otomatis)
      </label>
      <Input
        type="text"
        value={newPassword}
        onChange={(e) => setNewPassword(e.target.value)}
        placeholder="Kosongkan agar dibuat otomatis"
      />
      <p className="text-xs text-gray-400 mt-2">
        Minimal 6 karakter. Password baru akan ditampilkan setelah reset — catat atau salin.
      </p>
      <div className="flex justify-end gap-2 mt-4">
        <Button variant="secondary" onClick={close}>Batal</Button>
        <Button loading={saving} onClick={handleReset}>Reset Password</Button>
      </div>
    </Modal>
  );
}

/** Modal konfirmasi hapus pengguna. */
function DeleteModal({ deleteTarget, setDeleteTarget, saving, handleDelete }) {
  return (
    <Modal isOpen={!!deleteTarget} onClose={() => setDeleteTarget(null)} title="Hapus Pengguna" size="sm">
      <p className="text-sm text-gray-600">
        Yakin menghapus akun <strong>{deleteTarget?.full_name}</strong> (@{deleteTarget?.username})?
      </p>
      <div className="flex justify-end gap-2 mt-4">
        <Button variant="secondary" onClick={() => setDeleteTarget(null)}>Batal</Button>
        <Button variant="danger" loading={saving} onClick={handleDelete}>Hapus</Button>
      </div>
    </Modal>
  );
}

export default function AbsensiUsers() {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [resetTarget, setResetTarget] = useState(null);
  const [newPassword, setNewPassword] = useState('');
  const [resetResult, setResetResult] = useState(null);

  const fetchUsers = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search) params.set('search', search);
      if (roleFilter) params.set('role', roleFilter);
      const res = await absensiApi.get(`/users?${params.toString()}`);
      setUsers(res.data.data || []);
    } catch (err) {
      if (!silent) toast.error(err.response?.data?.message || 'Gagal memuat pengguna');
    } finally {
      setLoading(false);
    }
  }, [search, roleFilter]);

  useEffect(() => { fetchUsers(); }, [fetchUsers]);

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEdit = (u) => {
    setEditing(u);
    setForm({
      full_name: u.full_name || '', email: u.email || '',
      role: u.role || 'koordinator', division: u.division || '', password: '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing) {
        const payload = { full_name: form.full_name, email: form.email, role: form.role, division: form.division };
        if (form.password) payload.password = form.password;
        await absensiApi.put(`/users/${editing.id}`, payload);
        toast.success('Pengguna diperbarui');
      } else {
        await absensiApi.post('/users', form);
        toast.success('Akun dibuat');
      }
      setModalOpen(false);
      fetchUsers(true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal menyimpan pengguna');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await absensiApi.delete(`/users/${deleteTarget.id}`);
      toast.success('Pengguna dihapus');
      setDeleteTarget(null);
      fetchUsers(true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal menghapus pengguna');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    if (!resetTarget) return;
    setSaving(true);
    try {
      const res = await absensiApi.post(`/users/${resetTarget.id}/reset-password`, { new_password: newPassword || undefined });
      // Tampilkan password di modal (bukan toast yang cepat hilang) agar bisa dicatat/disalin.
      setResetResult({
        username: res.data.data?.username || resetTarget.username,
        password: res.data.data?.new_password || '',
        auto: !newPassword,
      });
      setNewPassword('');
      toast.success(res.data.message || 'Password berhasil direset');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal reset password');
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (u) => {
    try {
      await absensiApi.post(`/users/${u.id}/toggle`);
      fetchUsers(true);
      toast.success(u.is_active ? 'Akun dinonaktifkan' : 'Akun diaktifkan');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal mengubah status');
    }
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 inline-flex items-center gap-2">
            <ShieldIcon className="w-6 h-6 text-[#002B5C]" />Pengguna Absensi
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            {users.length} akun pengguna modul absensi
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => fetchUsers()}>
            <RefreshIcon className="w-4 h-4 mr-1" />Muat ulang
          </Button>
          <Button size="sm" onClick={openCreate}>
            <PlusIcon className="w-4 h-4 mr-1" />Tambah Pengguna
          </Button>
        </div>
      </div>

      <UsersFilter search={search} setSearch={setSearch} roleFilter={roleFilter} setRoleFilter={setRoleFilter} />
      <UsersTable
        loading={loading} users={users} openEdit={openEdit} handleToggle={handleToggle}
        setResetTarget={setResetTarget} setNewPassword={setNewPassword} setDeleteTarget={setDeleteTarget}
      />
      <UserModal
        modalOpen={modalOpen} setModalOpen={setModalOpen} editing={editing}
        form={form} setForm={setForm} saving={saving} handleSave={handleSave}
      />
      <ResetModal
        resetTarget={resetTarget} setResetTarget={setResetTarget}
        newPassword={newPassword} setNewPassword={setNewPassword}
        saving={saving} handleReset={handleReset}
        resetResult={resetResult} setResetResult={setResetResult}
      />
      <DeleteModal
        deleteTarget={deleteTarget} setDeleteTarget={setDeleteTarget}
        saving={saving} handleDelete={handleDelete}
      />
    </div>
  );
}

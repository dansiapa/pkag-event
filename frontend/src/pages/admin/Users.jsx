import { useState, useEffect } from 'react';
import { PlusIcon, EditIcon, TrashIcon, LogoutIcon } from '../../components/icons';
import { Card, Button, Modal, Input, Loading, toast } from '../../components/ui';
import api from '../../utils/api';

// SVG Icons untuk role
const AdminIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5">
    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
  </svg>
);

const OfficerIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5">
    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/>
    <circle cx="12" cy="7" r="4"/>
  </svg>
);

const UsherIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5">
    <path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/>
    <rect x="7" y="7" width="10" height="10" rx="1"/>
  </svg>
);

const roleConfig = {
  admin: { icon: AdminIcon, bgClass: 'bg-blue-100', textClass: 'text-blue-600', label: 'Administrator' },
  officer: { icon: OfficerIcon, bgClass: 'bg-gray-100', textClass: 'text-gray-600', label: 'Officer' },
  usher: { icon: UsherIcon, bgClass: 'bg-purple-100', textClass: 'text-purple-600', label: 'Usher' }
};

export default function AdminUsers() {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ username: '', password: '', full_name: '', email: '', role: 'officer', multi_login: false, is_active: true });
  // Error per field dari server: { password: 'Password minimal 8 karakter', ... }
  const [fieldErrors, setFieldErrors] = useState({});

  // Ubah satu field + hapus error field itu agar pesan hilang saat diperbaiki.
  const setField = (name, value) => {
    setForm(f => ({ ...f, [name]: value }));
    if (fieldErrors[name]) setFieldErrors(fe => ({ ...fe, [name]: undefined }));
  };

  const fetchUsers = () => {
    api.get('/users')
      .then(res => setUsers(res.data.data || []))
      .catch(() => toast.error('Gagal memuat pengguna'))
      .finally(() => setLoading(false));
  };

  useEffect(() => { fetchUsers(); }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFieldErrors({});
    try {
      if (editing) {
        const data = { ...form };
        if (!data.password) delete data.password;
        await api.put(`/users/${editing.id}`, data);
        toast.success('Pengguna diperbarui');
      } else {
        await api.post('/users', form);
        toast.success('Pengguna dibuat');
      }
      setShowModal(false);
      setEditing(null);
      setForm({ username: '', password: '', full_name: '', email: '', role: 'officer', multi_login: false, is_active: true });
      fetchUsers();
    } catch (err) {
      const data = err.response?.data;
      const list = Array.isArray(data?.errors) ? data.errors : [];
      if (list.length) {
        const byField = {};
        list.forEach(({ field, message }) => { if (field && !byField[field]) byField[field] = message; });
        setFieldErrors(byField);
        toast.error(list.length === 1 ? list[0].message : `${list.length} isian perlu diperbaiki: ${list.map(e => e.message).join('; ')}`);
      } else {
        toast.error(data?.message || 'Gagal menyimpan');
      }
    }
  };

  const handleEdit = (user) => {
    setEditing(user);
    setFieldErrors({});
    setForm({
      username: user.username,
      password: '',
      full_name: user.full_name,
      email: user.email || '',
      role: user.role,
      multi_login: !!Number(user.multi_login),
      is_active: !!Number(user.is_active),
    });
    setShowModal(true);
  };

  // Keluarkan semua sesi (paksa logout semua perangkat user)
  const handleRevokeSessions = async (user) => {
    if (!confirm(`Keluarkan SEMUA sesi login "${user.full_name}"?\n\nSemua perangkat yang sedang login sebagai pengguna ini akan ter-logout.`)) return;
    try {
      const res = await api.delete(`/users/${user.id}/sessions`);
      toast.success(res.data.message || 'Semua sesi dikeluarkan');
      fetchUsers();
    } catch (err) { toast.error(err.response?.data?.message || 'Gagal mengeluarkan sesi'); }
  };

  const handleDelete = async (id) => {
    if (!confirm('Hapus pengguna ini?')) return;
    try {
      await api.delete(`/users/${id}`);
      toast.success('Pengguna dihapus');
      fetchUsers();
    } catch (err) { toast.error(err.response?.data?.message || 'Gagal menghapus'); }
  };

  if (loading) return <div className="flex justify-center py-20"><Loading size="lg" /></div>;

  return (
    <div className="animate-in">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">Pengguna</h1>
        <Button onClick={() => { setEditing(null); setFieldErrors({}); setForm({ username: '', password: '', full_name: '', email: '', role: 'officer', multi_login: false, is_active: true }); setShowModal(true); }}>
          <PlusIcon className="w-4 h-4 mr-2" />Tambah
        </Button>
      </div>

      {/* Penanda versi — untuk memastikan browser memuat bundle terbaru */}
      <p className="text-xs text-gray-400 mb-3">
        v2 · multi-login · {users.length} pengguna
      </p>

      <div className="grid gap-3">
        {users.map((user) => {
          const role = roleConfig[user.role] || roleConfig.officer;
          const RoleIcon = role.icon;
          return (
            <Card key={user.id} className="p-4 flex items-center gap-4">
              <div className={`w-12 h-12 rounded-full flex items-center justify-center ${role.bgClass} ${role.textClass}`}>
                <RoleIcon />
              </div>
              <div className="flex-1">
                <h3 className="font-semibold flex items-center gap-2 flex-wrap">
                  {user.full_name}
                  {!!Number(user.multi_login) ? (
                    <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-blue-100 text-blue-700" title="Boleh login di banyak perangkat sekaligus">
                      MULTI LOGIN
                    </span>
                  ) : (
                    <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-amber-100 text-amber-700" title="Hanya 1 perangkat; login baru memutus sesi lama">
                      1 PERANGKAT
                    </span>
                  )}
                  {Number(user.active_sessions) > 0 && (
                    <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-green-100 text-green-700">
                      {user.active_sessions} SESI AKTIF
                    </span>
                  )}
                </h3>
                <p className="text-sm text-gray-500">@{user.username} · {role.label}</p>
              </div>
              <span className={`px-3 py-1 rounded-full text-xs font-medium ${user.is_active ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                {user.is_active ? 'Aktif' : 'Nonaktif'}
              </span>
              <div className="flex gap-2">
                {Number(user.active_sessions) > 0 && (
                  <Button variant="ghost" size="sm" onClick={() => handleRevokeSessions(user)} title="Keluarkan semua sesi login pengguna ini">
                    <LogoutIcon className="w-4 h-4 text-amber-600" />
                  </Button>
                )}
                <Button variant="ghost" size="sm" onClick={() => handleEdit(user)}><EditIcon className="w-4 h-4" /></Button>
                <Button variant="ghost" size="sm" onClick={() => handleDelete(user.id)}><TrashIcon className="w-4 h-4 text-red-500" /></Button>
              </div>
            </Card>
          );
        })}
      </div>

      <Modal isOpen={showModal} onClose={() => setShowModal(false)} title={editing ? 'Edit Pengguna' : 'Tambah Pengguna'}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <Input label="Username" value={form.username} onChange={e => setField('username', e.target.value)} required disabled={!!editing}
            error={fieldErrors.username} hint={!editing && !fieldErrors.username ? '3-50 karakter: huruf, angka, atau underscore (_)' : undefined} />
          <Input label={editing ? 'Password Baru (kosongkan jika tidak diubah)' : 'Password'} type="password" value={form.password}
            onChange={e => setField('password', e.target.value)} required={!editing}
            error={fieldErrors.password} hint={!fieldErrors.password ? 'Minimal 8 karakter, mengandung huruf besar, huruf kecil, dan angka' : undefined} />
          <Input label="Nama Lengkap" value={form.full_name} onChange={e => setField('full_name', e.target.value)} required error={fieldErrors.full_name} />
          <Input label="Email" type="email" value={form.email} onChange={e => setField('email', e.target.value)} error={fieldErrors.email} />
          <div>
            <label className="block text-sm font-medium mb-2">Role</label>
            <select value={form.role} onChange={e => setField('role', e.target.value)}
              className={`w-full px-4 py-3 rounded-lg border ${fieldErrors.role ? 'border-red-500' : 'border-gray-200'} focus:border-blue-500 focus:ring-2 focus:ring-blue-100 outline-none`}>
              <option value="usher">Usher (Scanner only)</option>
              <option value="officer">Officer (View only)</option>
              <option value="admin">Admin (Full access)</option>
            </select>
            <p className="text-xs text-gray-500 mt-1">
              {form.role === 'admin' && 'Full access: dapat mengelola semua data'}
              {form.role === 'officer' && 'View only: dapat melihat semua data, tidak dapat mengubah'}
              {form.role === 'usher' && 'Scanner only: hanya dapat mengakses scanner untuk check-in'}
            </p>
            {fieldErrors.role && <p className="mt-1.5 text-sm text-red-600">{fieldErrors.role}</p>}
          </div>
          {/* Kontrol Multi-Login */}
          <div className="p-3 bg-gray-50 rounded-lg border border-gray-200 space-y-3">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={form.multi_login}
                onChange={e => setForm({ ...form, multi_login: e.target.checked })}
                className="mt-1 w-4 h-4"
              />
              <span>
                <span className="font-medium text-sm block">Izinkan Multi Login (banyak perangkat)</span>
                <span className="text-xs text-gray-500">
                  {form.multi_login
                    ? 'Pengguna ini boleh login di beberapa perangkat sekaligus (mis. HP + laptop).'
                    : 'Hanya boleh 1 perangkat aktif: setiap login baru akan otomatis memutus sesi lama.'}
                </span>
              </span>
            </label>
            {editing && (
              <label className="flex items-start gap-3 cursor-pointer border-t border-gray-200 pt-3">
                <input
                  type="checkbox"
                  checked={form.is_active}
                  onChange={e => setForm({ ...form, is_active: e.target.checked })}
                  className="mt-1 w-4 h-4"
                />
                <span>
                  <span className="font-medium text-sm block">Akun Aktif</span>
                  <span className="text-xs text-gray-500">Nonaktifkan untuk memblokir pengguna ini login sama sekali.</span>
                </span>
              </label>
            )}
          </div>

          <div className="flex justify-end gap-3 pt-4">
            <Button type="button" variant="secondary" onClick={() => setShowModal(false)}>Batal</Button>
            <Button type="submit">{editing ? 'Simpan' : 'Buat'}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

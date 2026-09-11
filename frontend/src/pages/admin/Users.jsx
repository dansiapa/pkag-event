import { useState, useEffect } from 'react';
import { Plus, Edit, Trash2, Shield, User, ScanLine } from 'lucide-react';
import { Card, Button, Modal, Input, Loading, toast } from '../../components/ui';
import api from '../../utils/api';

const roleConfig = {
  admin: { icon: Shield, color: 'blue', label: 'Administrator' },
  officer: { icon: User, color: 'gray', label: 'Officer' },
  usher: { icon: ScanLine, color: 'purple', label: 'Usher' }
};

export default function AdminUsers() {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ username: '', password: '', full_name: '', email: '', role: 'officer' });

  const fetchUsers = () => {
    api.get('/users')
      .then(res => setUsers(res.data.data || []))
      .catch(() => toast.error('Gagal memuat pengguna'))
      .finally(() => setLoading(false));
  };

  useEffect(() => { fetchUsers(); }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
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
      setForm({ username: '', password: '', full_name: '', email: '', role: 'officer' });
      fetchUsers();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal menyimpan');
    }
  };

  const handleEdit = (user) => {
    setEditing(user);
    setForm({ username: user.username, password: '', full_name: user.full_name, email: user.email || '', role: user.role });
    setShowModal(true);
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
        <Button onClick={() => { setEditing(null); setForm({ username: '', password: '', full_name: '', email: '', role: 'officer' }); setShowModal(true); }}>
          <Plus className="w-4 h-4 mr-2" />Tambah
        </Button>
      </div>

      <div className="grid gap-3">
        {users.map((user) => {
          const role = roleConfig[user.role] || roleConfig.officer;
          const RoleIcon = role.icon;
          return (
            <Card key={user.id} className="p-4 flex items-center gap-4">
              <div className={`w-12 h-12 rounded-full flex items-center justify-center bg-${role.color}-100 text-${role.color}-600`}>
                <RoleIcon className="w-5 h-5" />
              </div>
              <div className="flex-1">
                <h3 className="font-semibold">{user.full_name}</h3>
                <p className="text-sm text-gray-500">@{user.username} · {role.label}</p>
              </div>
              <span className={`px-3 py-1 rounded-full text-xs font-medium ${user.is_active ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                {user.is_active ? 'Aktif' : 'Nonaktif'}
              </span>
              <div className="flex gap-2">
                <Button variant="ghost" size="sm" onClick={() => handleEdit(user)}><Edit className="w-4 h-4" /></Button>
                <Button variant="ghost" size="sm" onClick={() => handleDelete(user.id)}><Trash2 className="w-4 h-4 text-red-500" /></Button>
              </div>
            </Card>
          );
        })}
      </div>

      <Modal isOpen={showModal} onClose={() => setShowModal(false)} title={editing ? 'Edit Pengguna' : 'Tambah Pengguna'}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <Input label="Username" value={form.username} onChange={e => setForm({ ...form, username: e.target.value })} required disabled={!!editing} />
          <Input label={editing ? 'Password Baru (kosongkan jika tidak diubah)' : 'Password'} type="password" value={form.password}
            onChange={e => setForm({ ...form, password: e.target.value })} required={!editing} />
          <Input label="Nama Lengkap" value={form.full_name} onChange={e => setForm({ ...form, full_name: e.target.value })} required />
          <Input label="Email" type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} />
          <div>
            <label className="block text-sm font-medium mb-2">Role</label>
            <select value={form.role} onChange={e => setForm({ ...form, role: e.target.value })}
              className="w-full px-4 py-3 rounded-lg border border-gray-200 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 outline-none">
              <option value="usher">Usher (Scanner only)</option>
              <option value="officer">Officer (View only)</option>
              <option value="admin">Admin (Full access)</option>
            </select>
            <p className="text-xs text-gray-500 mt-1">
              {form.role === 'admin' && 'Full access: dapat mengelola semua data'}
              {form.role === 'officer' && 'View only: dapat melihat semua data, tidak dapat mengubah'}
              {form.role === 'usher' && 'Scanner only: hanya dapat mengakses scanner untuk check-in'}
            </p>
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

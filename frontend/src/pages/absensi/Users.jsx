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

const EMPTY_FORM = { full_name: '', email: '', role: 'koordinator', division: '', password: '' };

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
      const res = await absensiApi.post(`/users/${resetTarget.id}/reset-password`, { password: newPassword || undefined });
      const generated = res.data.data?.password;
      toast.success(generated ? `Password baru: ${generated} (catat sekarang!)` : 'Password direset');
      setResetTarget(null);
      setNewPassword('');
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

  return { stateOnly: true };
}

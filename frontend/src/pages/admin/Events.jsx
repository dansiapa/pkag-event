import { useState, useEffect, useRef } from 'react';
import { useOutletContext } from 'react-router-dom';
import { PlusIcon, EditIcon, TrashIcon, UsersIcon, ToggleLeftIcon, ToggleRightIcon, UploadIcon, XIcon } from '../../components/icons';
import { Card, Button, Modal, Input, Loading, toast } from '../../components/ui';
import api from '../../utils/api';

export default function AdminEvents() {
  const { isAdmin } = useOutletContext() || {};
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ name_id: '', name_en: '', description_id: '', description_en: '', event_date: '', location: '', total_tickets: 100 });
  const [posterFile, setPosterFile] = useState(null);
  const [posterPreview, setPosterPreview] = useState(null);
  const fileInputRef = useRef(null);

  const fetchEvents = () => {
    api.get('/events/admin/all')
      .then(res => setEvents(res.data.data || []))
      .catch(() => toast.error('Gagal memuat events'))
      .finally(() => setLoading(false));
  };

  useEffect(() => { fetchEvents(); }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      if (editing) {
        await api.put(`/events/${editing.id}`, form);
        toast.success('Event diperbarui');
      } else {
        const formData = new FormData();
        Object.keys(form).forEach(key => formData.append(key, form[key]));
        if (posterFile) formData.append('poster', posterFile);
        await api.post('/events', formData, { headers: { 'Content-Type': 'multipart/form-data' } });
        toast.success('Event dibuat');
      }
      setShowModal(false);
      setEditing(null);
      setForm({ name_id: '', name_en: '', description_id: '', description_en: '', event_date: '', location: '', total_tickets: 100 });
      setPosterFile(null);
      setPosterPreview(null);
      fetchEvents();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal menyimpan');
    }
  };

  const handleFileChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      setPosterFile(file);
      setPosterPreview(URL.createObjectURL(file));
    }
  };

  const clearPoster = () => {
    setPosterFile(null);
    setPosterPreview(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleEdit = (event) => {
    setEditing(event);
    setForm({
      name_id: event.name_id, name_en: event.name_en,
      description_id: event.description_id || '', description_en: event.description_en || '',
      event_date: event.event_date?.slice(0, 16), location: event.location || '', total_tickets: event.total_tickets
    });
    setShowModal(true);
  };

  const handleDelete = async (id) => {
    if (!confirm('Hapus event ini?')) return;
    try {
      await api.delete(`/events/${id}`);
      toast.success('Event dihapus');
      fetchEvents();
    } catch { toast.error('Gagal menghapus'); }
  };

  const handleToggleActive = async (event) => {
    try {
      await api.put(`/events/${event.id}`, { is_active: event.is_active ? 0 : 1 });
      toast.success(event.is_active ? 'Event dinonaktifkan' : 'Event diaktifkan');
      fetchEvents();
    } catch {
      toast.error('Gagal mengubah status');
    }
  };

  if (loading) return <div className="flex justify-center py-20"><Loading size="lg" /></div>;

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">Events</h1>
        {isAdmin && (
          <Button onClick={() => { setEditing(null); setForm({ name_id: '', name_en: '', description_id: '', description_en: '', event_date: '', location: '', total_tickets: 100 }); setPosterFile(null); setPosterPreview(null); setShowModal(true); }}>
            <PlusIcon className="w-4 h-4 mr-2" />Tambah Event
          </Button>
        )}
      </div>

      <div className="space-y-3">
        {events.length === 0 ? (
          <Card className="p-8 text-center text-gray-500">Belum ada event</Card>
        ) : events.map((event) => (
          <Card key={event.id} className={`p-4 ${!event.is_active ? 'opacity-60' : ''}`}>
            <div className="flex items-center gap-4">
              {event.poster_path ? (
                <img src={event.poster_path} alt={event.name_en} className="w-12 h-12 rounded-lg object-cover flex-shrink-0" />
              ) : (
                <div className={`w-12 h-12 rounded-lg ${event.is_active ? 'bg-blue-500' : 'bg-gray-400'} flex-shrink-0 flex items-center justify-center text-white font-bold`}>
                  {event.name_en?.charAt(0) || 'E'}
                </div>
              )}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="font-semibold truncate">{event.name_en}</h3>
                  {!event.is_active && (
                    <span className="px-2 py-0.5 text-xs bg-gray-200 text-gray-600 rounded-full">Nonaktif</span>
                  )}
                </div>
                <p className="text-sm text-gray-500">{new Date(event.event_date).toLocaleDateString('id-ID')}</p>
              </div>
              <div className="flex items-center gap-2 text-sm text-gray-500">
                <UsersIcon className="w-4 h-4" />
                <span>{event.available_tickets}/{event.total_tickets}</span>
              </div>
              {isAdmin && (
                <div className="flex gap-1">
                  <button 
                    onClick={() => handleToggleActive(event)} 
                    className="p-2 hover:bg-gray-100 rounded-lg"
                    title={event.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                  >
                    {event.is_active ? (
                      <ToggleRightIcon className="w-5 h-5 text-green-500" />
                    ) : (
                      <ToggleLeftIcon className="w-5 h-5 text-gray-400" />
                    )}
                  </button>
                  <button onClick={() => handleEdit(event)} className="p-2 hover:bg-gray-100 rounded-lg">
                    <EditIcon className="w-4 h-4 text-gray-600" />
                  </button>
                  <button onClick={() => handleDelete(event.id)} className="p-2 hover:bg-gray-100 rounded-lg">
                    <TrashIcon className="w-4 h-4 text-red-500" />
                  </button>
                </div>
              )}
            </div>
          </Card>
        ))}
      </div>

      <Modal isOpen={showModal} onClose={() => setShowModal(false)} title={editing ? 'Edit Event' : 'Tambah Event'}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <Input label="Nama (ID)" value={form.name_id} onChange={e => setForm({ ...form, name_id: e.target.value })} required />
            <Input label="Nama (EN)" value={form.name_en} onChange={e => setForm({ ...form, name_en: e.target.value })} required />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Input label="Tanggal" type="datetime-local" value={form.event_date} onChange={e => setForm({ ...form, event_date: e.target.value })} required />
            <Input label="Lokasi" value={form.location} onChange={e => setForm({ ...form, location: e.target.value })} />
          </div>
          <Input label="Total Tiket" type="number" value={form.total_tickets} onChange={e => setForm({ ...form, total_tickets: e.target.value })} />
          
          {/* Poster Upload - Only for new events */}
          {!editing && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Poster Event</label>
              <div className="flex items-center gap-4">
                {posterPreview ? (
                  <div className="relative">
                    <img src={posterPreview} alt="Preview" className="w-32 h-20 object-cover rounded-lg border" />
                    <button type="button" onClick={clearPoster} className="absolute -top-2 -right-2 p-1 bg-red-500 text-white rounded-full">
                      <XIcon className="w-3 h-3" />
                    </button>
                  </div>
                ) : (
                  <label className="flex items-center gap-2 px-4 py-2 border-2 border-dashed border-gray-300 rounded-lg cursor-pointer hover:border-blue-500 transition-colors">
                    <UploadIcon className="w-5 h-5 text-gray-400" />
                    <span className="text-sm text-gray-500">Pilih gambar</span>
                    <input type="file" ref={fileInputRef} accept="image/*" onChange={handleFileChange} className="hidden" />
                  </label>
                )}
              </div>
            </div>
          )}
          
          <div className="flex justify-end gap-3 pt-4">
            <Button type="button" variant="secondary" onClick={() => setShowModal(false)}>Batal</Button>
            <Button type="submit">{editing ? 'Simpan' : 'Buat'}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

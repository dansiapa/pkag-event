import { useState, useEffect } from 'react';
import { Plus, Edit, Trash2, Users } from 'lucide-react';
import { Card, Button, Modal, Input, Loading, toast } from '../../components/ui';
import api from '../../utils/api';

export default function AdminEvents() {
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ name_id: '', name_en: '', description_id: '', description_en: '', event_date: '', location: '', total_tickets: 100 });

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
        await api.post('/events', form);
        toast.success('Event dibuat');
      }
      setShowModal(false);
      setEditing(null);
      setForm({ name_id: '', name_en: '', description_id: '', description_en: '', event_date: '', location: '', total_tickets: 100 });
      fetchEvents();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal menyimpan');
    }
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

  if (loading) return <div className="flex justify-center py-20"><Loading size="lg" /></div>;

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">Events</h1>
        <Button onClick={() => { setEditing(null); setForm({ name_id: '', name_en: '', description_id: '', description_en: '', event_date: '', location: '', total_tickets: 100 }); setShowModal(true); }}>
          <Plus className="w-4 h-4 mr-2" />Tambah Event
        </Button>
      </div>

      <div className="space-y-3">
        {events.length === 0 ? (
          <Card className="p-8 text-center text-gray-500">Belum ada event</Card>
        ) : events.map((event) => (
          <Card key={event.id} className="p-4">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-lg bg-blue-500 flex-shrink-0 flex items-center justify-center text-white font-bold">
                {event.name_en?.charAt(0) || 'E'}
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="font-semibold truncate">{event.name_en}</h3>
                <p className="text-sm text-gray-500">{new Date(event.event_date).toLocaleDateString('id-ID')}</p>
              </div>
              <div className="flex items-center gap-2 text-sm text-gray-500">
                <Users className="w-4 h-4" />
                <span>{event.available_tickets}/{event.total_tickets}</span>
              </div>
              <div className="flex gap-1">
                <button onClick={() => handleEdit(event)} className="p-2 hover:bg-gray-100 rounded-lg">
                  <Edit className="w-4 h-4 text-gray-600" />
                </button>
                <button onClick={() => handleDelete(event.id)} className="p-2 hover:bg-gray-100 rounded-lg">
                  <Trash2 className="w-4 h-4 text-red-500" />
                </button>
              </div>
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
          <div className="flex justify-end gap-3 pt-4">
            <Button type="button" variant="secondary" onClick={() => setShowModal(false)}>Batal</Button>
            <Button type="submit">{editing ? 'Simpan' : 'Buat'}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

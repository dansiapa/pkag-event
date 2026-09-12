import { useState, useEffect } from 'react';
import { DownloadIcon, SearchIcon, UsersIcon, TicketIcon, CheckCircleIcon } from '../../components/icons';
import { Card, Button, Loading, toast } from '../../components/ui';
import api from '../../utils/api';

export default function AdminRegistrations() {
  const [events, setEvents] = useState([]);
  const [registrations, setRegistrations] = useState([]);
  const [selectedEvent, setSelectedEvent] = useState('');
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  useEffect(() => {
    api.get('/events/admin/all').then(res => setEvents(res.data.data || []))
      .catch(() => toast.error('Gagal memuat events')).finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (selectedEvent) {
      setLoading(true);
      api.get(`/registrations/admin/all?event_id=${selectedEvent}`)
        .then(res => setRegistrations(res.data.data || []))
        .finally(() => setLoading(false));
    } else setRegistrations([]);
  }, [selectedEvent]);

  const handleExport = () => {
    if (!selectedEvent) return;
    const token = localStorage.getItem('token');
    window.open(`${api.defaults.baseURL}/registrations/admin/export/${selectedEvent}?token=${token}`, '_blank');
  };

  const filtered = registrations.filter(r => 
    r.full_name.toLowerCase().includes(search.toLowerCase()) ||
    r.phone?.includes(search) || r.ticket_code.includes(search.toUpperCase())
  );
  const stats = { total: registrations.length, tickets: registrations.reduce((s, r) => s + (r.ticket_count || 1), 0),
    checkedIn: registrations.filter(r => r.check_in_status === 'checked_in').length };

  if (loading && !events.length) return <div className="flex justify-center py-20"><Loading size="lg" /></div>;

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">Data Pendaftaran</h1>
        {selectedEvent && <Button onClick={handleExport}><DownloadIcon className="w-4 h-4 mr-2" />Export CSV</Button>}
      </div>
      <Card className="p-4 mb-6">
        <label className="block text-sm font-medium mb-2">Pilih Event</label>
        <select value={selectedEvent} onChange={e => setSelectedEvent(e.target.value)} className="w-full md:w-96 px-3 py-2 border rounded-lg">
          <option value="">-- Pilih Event --</option>
          {events.map(e => <option key={e.id} value={e.id}>{e.name_en}</option>)}
        </select>
      </Card>
      {selectedEvent && (<>
        <div className="grid grid-cols-3 gap-4 mb-6">
          {[
            {icon: UsersIcon, val: stats.total, label: 'Pendaftar', bgClass: 'bg-blue-100', textClass: 'text-blue-600'}, 
            {icon: TicketIcon, val: stats.tickets, label: 'Total Tiket', bgClass: 'bg-green-100', textClass: 'text-green-600'},
            {icon: CheckCircleIcon, val: stats.checkedIn, label: 'Check-in', bgClass: 'bg-purple-100', textClass: 'text-purple-600'}
          ].map((s,i) => (
            <Card key={i} className="p-4"><div className="flex items-center gap-3">
              <div className={`w-10 h-10 rounded-lg ${s.bgClass} flex items-center justify-center`}><s.icon className={`w-5 h-5 ${s.textClass}`} /></div>
              <div><p className="text-2xl font-bold">{s.val}</p><p className="text-sm text-gray-500">{s.label}</p></div>
            </div></Card>
          ))}
        </div>
        <div className="relative mb-4">
          <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
          <input type="text" placeholder="Cari..." value={search} onChange={e => setSearch(e.target.value)} className="w-full pl-10 pr-4 py-2 border rounded-lg" />
        </div>
        {loading ? <Loading /> : !filtered.length ? <Card className="p-8 text-center text-gray-500">Belum ada data</Card> : (
          <Card className="overflow-x-auto"><table className="w-full text-sm">
            <thead className="bg-gray-50 border-b"><tr>
              {['Kode','Nama','No HP','Email','Tiket','Status'].map(h => <th key={h} className="px-4 py-3 text-left font-medium">{h}</th>)}
            </tr></thead>
            <tbody className="divide-y">{filtered.map(r => (
              <tr key={r.id} className="hover:bg-gray-50">
                <td className="px-4 py-3 font-mono text-xs">{r.ticket_code}</td>
                <td className="px-4 py-3 font-medium">{r.full_name}</td>
                <td className="px-4 py-3">{r.phone}</td>
                <td className="px-4 py-3">{r.email}</td>
                <td className="px-4 py-3 text-center">{r.ticket_count || 1}</td>
                <td className="px-4 py-3">{r.check_in_status === 'checked_in' ? 
                  <span className="px-2 py-1 rounded-full text-xs bg-green-100 text-green-700">Hadir</span> : 
                  <span className="px-2 py-1 rounded-full text-xs bg-gray-100">Pending</span>}</td>
              </tr>
            ))}</tbody>
          </table></Card>
        )}
      </>)}
    </div>
  );
}

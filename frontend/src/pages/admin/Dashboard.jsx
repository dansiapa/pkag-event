import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Calendar, Users, CheckCircle, Image, ArrowRight } from 'lucide-react';
import { Card } from '../../components/ui';
import api from '../../utils/api';

export default function Dashboard() {
  const [stats, setStats] = useState({ events: 0, registrations: 0, checkedIn: 0, gallery: 0 });

  useEffect(() => {
    Promise.all([
      api.get('/events/admin/all'),
      api.get('/gallery/admin'),
    ]).then(([eventsRes, galleryRes]) => {
      const events = eventsRes.data.data || [];
      const gallery = galleryRes.data.data || [];
      setStats(s => ({ ...s, events: events.length, gallery: gallery.length }));
    }).catch(console.error);
  }, []);

  const statCards = [
    { label: 'Total Event', value: stats.events, icon: Calendar, color: 'bg-[#002B5C]' },
    { label: 'Pendaftaran', value: stats.registrations, icon: Users, color: 'bg-[#E31937]' },
    { label: 'Check-in', value: stats.checkedIn, icon: CheckCircle, color: 'bg-green-600' },
    { label: 'Galeri', value: stats.gallery, icon: Image, color: 'bg-amber-500' },
  ];

  const menuItems = [
    { to: '/admin/events', label: 'Kelola Event', desc: 'Buat dan atur event', icon: Calendar, iconBg: 'bg-[#002B5C]/10 text-[#002B5C]' },
    { to: '/admin/gallery', label: 'Galeri', desc: 'Upload foto event', icon: Image, iconBg: 'bg-[#E31937]/10 text-[#E31937]' },
    { to: '/admin/users', label: 'Pengguna', desc: 'Kelola admin & officer', icon: Users, iconBg: 'bg-green-100 text-green-600' },
    { to: '/officer/scanner', label: 'Scanner', desc: 'Scan tiket peserta', icon: CheckCircle, iconBg: 'bg-amber-100 text-amber-600' },
  ];

  return (
    <div className="animate-in">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-[#002B5C]">Dashboard</h1>
        <p className="text-gray-500 text-sm mt-1">Selamat datang di panel admin PKAG Event</p>
      </div>
      
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        {statCards.map((stat) => (
          <Card key={stat.label} className="p-5">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-3xl font-bold text-[#002B5C]">{stat.value}</p>
                <p className="text-sm text-gray-500 mt-1">{stat.label}</p>
              </div>
              <div className={`w-12 h-12 ${stat.color} rounded-lg flex items-center justify-center shadow-lg`}>
                <stat.icon className="w-6 h-6 text-white" />
              </div>
            </div>
          </Card>
        ))}
      </div>

      <Card className="p-6">
        <h2 className="font-bold text-[#002B5C] text-lg mb-5">Menu Cepat</h2>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {menuItems.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className="group flex items-center gap-4 p-4 rounded-lg border-2 border-gray-100 hover:border-[#002B5C]/30 hover:bg-[#002B5C]/5 transition-all duration-200"
            >
              <div className={`w-12 h-12 rounded-lg flex items-center justify-center ${item.iconBg}`}>
                <item.icon className="w-6 h-6" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-[#002B5C]">{item.label}</p>
                <p className="text-xs text-gray-500 truncate">{item.desc}</p>
              </div>
              <ArrowRight className="w-5 h-5 text-gray-300 group-hover:text-[#002B5C] transition-colors" />
            </Link>
          ))}
        </div>
      </Card>
    </div>
  );
}

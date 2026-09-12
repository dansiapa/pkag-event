import { useState, useEffect } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { Card } from '../../components/ui';
import api from '../../utils/api';

// SVG Icons
const CalendarIcon = ({ className }) => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>
  </svg>
);
const UsersIcon = ({ className }) => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>
  </svg>
);
const CheckCircleIcon = ({ className }) => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>
  </svg>
);
const ImageIcon = ({ className }) => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/>
  </svg>
);
const ArrowRightIcon = ({ className }) => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/>
  </svg>
);

export default function Dashboard() {
  const { isAdmin } = useOutletContext() || {};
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
    { label: 'Total Event', value: stats.events, icon: CalendarIcon, color: 'bg-[#002B5C]' },
    { label: 'Pendaftaran', value: stats.registrations, icon: UsersIcon, color: 'bg-[#E31937]' },
    { label: 'Check-in', value: stats.checkedIn, icon: CheckCircleIcon, color: 'bg-green-600' },
    { label: 'Galeri', value: stats.gallery, icon: ImageIcon, color: 'bg-amber-500' },
  ];

  const allMenuItems = [
    { to: '/admin/events', label: 'Kelola Event', desc: 'Buat dan atur event', icon: CalendarIcon, iconBg: 'bg-[#002B5C]/10 text-[#002B5C]', adminOnly: false },
    { to: '/admin/gallery', label: 'Galeri', desc: 'Upload foto event', icon: ImageIcon, iconBg: 'bg-[#E31937]/10 text-[#E31937]', adminOnly: false },
    { to: '/admin/users', label: 'Pengguna', desc: 'Kelola admin & officer', icon: UsersIcon, iconBg: 'bg-green-100 text-green-600', adminOnly: true },
    { to: '/officer/scanner', label: 'Scanner', desc: 'Scan tiket peserta', icon: CheckCircleIcon, iconBg: 'bg-amber-100 text-amber-600', adminOnly: false },
  ];

  const menuItems = allMenuItems.filter(item => !item.adminOnly || isAdmin);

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
              <ArrowRightIcon className="w-5 h-5 text-gray-300 group-hover:text-[#002B5C] transition-colors" />
            </Link>
          ))}
        </div>
      </Card>
    </div>
  );
}

import { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { CheckCircleIcon, ClockIcon, CopyIcon, DownloadIcon } from '../../components/icons';
import { useLanguageStore } from '../../hooks/useLanguage';
import { Navbar } from '../../components/Navbar';
import { Button, Loading, toast } from '../../components/ui';
import api from '../../utils/api';

export default function Ticket() {
  const { code } = useParams();
  const { language, t } = useLanguageStore();
  const [ticket, setTicket] = useState(null);
  const [settings, setSettings] = useState({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([api.get(`/registrations/ticket/${code}`), api.get('/settings')])
      .then(([t, s]) => {
        setTicket(t.data.data);
        setSettings(s.data.data || {});
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [code]);

  const formatDate = (date) => new Intl.DateTimeFormat(language === 'id' ? 'id-ID' : 'en-US', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit'
  }).format(new Date(date));

  const copyTicketLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.success('Link tiket disalin');
    } catch {
      toast.error('Gagal menyalin link');
    }
  };

  const downloadQR = async () => {
    try {
      const res = await api.get(`/registrations/ticket/${code}/qr.png`, { responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = `tiket-${code}.png`;
      link.click();
      URL.revokeObjectURL(url);
      toast.success('QR code diunduh');
    } catch {
      toast.error('Gagal mengunduh QR code');
    }
  };

  if (loading) return <div className="min-h-screen flex items-center justify-center"><Loading size="lg" /></div>;
  if (!ticket) return <div className="min-h-screen flex items-center justify-center"><p>Ticket not found</p></div>;

  const eventName = language === 'id' ? ticket.event_name_id : ticket.event_name_en;
  // Status dibaca dari TIKET yang sedang dibuka (bukan dari baris pendaftaran),
  // supaya tiap barcode punya statusnya sendiri.
  const isCheckedIn = (ticket.current_ticket_status || ticket.check_in_status) === 'checked_in';
  const totalTickets = ticket.ticket_count || 1;
  const currentNo = ticket.current_ticket_no || 1;
  const siblingTickets = ticket.tickets || [];
  // Natal: satu QR untuk semua peserta -> tampilkan daftar nama, bukan QR per tiket.
  const singleQr = !!ticket.single_qr;
  const CATEGORY_LABEL = { dewasa: 'Natal Umum / Dewasa', anak: 'Natal Anak', pendamping: 'Pendamping Anak' };

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-600 to-indigo-600">
      <Navbar settings={settings} />
      <div className="pt-24 pb-12 px-4 flex items-center justify-center min-h-screen">
        <div className="bg-white rounded-3xl shadow-2xl overflow-hidden max-w-md w-full animate-in">
          {/* Header */}
          <div className="bg-gradient-to-r from-blue-500 to-indigo-500 p-6 text-white text-center">
            <h2 className="text-xl font-bold">{t('ticket.title')}</h2>
            <p className="text-white/80 text-sm mt-1">{eventName}</p>
          </div>

          {/* QR Code */}
          <div className="p-8 flex flex-col items-center border-b border-dashed">
            {totalTickets > 1 && (
              <p className="mb-3 text-sm font-semibold text-indigo-700">
                {singleQr ? `1 QR untuk ${totalTickets} peserta` : `Tiket ${currentNo} dari ${totalTickets}`}
              </p>
            )}
            {ticket.qr_code && (
              <div className="p-4 bg-white rounded-2xl shadow-lg hover:scale-105 transition-transform">
                <img src={ticket.qr_code} alt="QR Code" className="w-48 h-48" />
              </div>
            )}
            <p className="mt-4 text-gray-500 text-sm">{t('ticket.showQR')}</p>
            <div className="grid grid-cols-2 gap-2 w-full mt-4">
              <Button type="button" variant="secondary" size="sm" onClick={copyTicketLink}>
                <CopyIcon className="w-4 h-4 mr-1" />Salin Link
              </Button>
              <Button type="button" variant="secondary" size="sm" onClick={downloadQR}>
                <DownloadIcon className="w-4 h-4 mr-1" />Download QR
              </Button>
            </div>
          </div>

          {/* Natal: daftar peserta + status kehadiran masing-masing */}
          {singleQr && siblingTickets.length > 0 && (
            <div className="px-6 pt-6">
              <p className="text-sm font-medium text-gray-700 mb-2">Peserta</p>
              <div className="space-y-1.5">
                {siblingTickets.map(t => (
                  <div key={t.ticket_no} className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-sm border border-gray-200">
                    <span className="min-w-0">
                      <span className="block truncate text-gray-800">{t.attendee_name || `Peserta ${t.ticket_no}`}</span>
                      <span className="block text-xs text-gray-500">{CATEGORY_LABEL[t.category] || '-'}</span>
                    </span>
                    <span className={`shrink-0 text-xs font-medium ${t.check_in_status === 'checked_in' ? 'text-green-600' : 'text-gray-400'}`}>
                      {t.check_in_status === 'checked_in' ? 'Hadir' : 'Belum hadir'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Tiket lain dalam pemesanan yang sama */}
          {!singleQr && siblingTickets.length > 1 && (
            <div className="px-6 pt-6">
              <p className="text-sm font-medium text-gray-700 mb-2">Tiket lainnya</p>
              <div className="space-y-1.5">
                {siblingTickets.map(t => {
                  const isCurrent = Number(t.ticket_no) === currentNo;
                  return (
                    <a
                      key={t.ticket_no}
                      href={`/ticket/${t.ticket_code}`}
                      className={`flex items-center justify-between px-3 py-2 rounded-lg text-xs border transition-colors ${
                        isCurrent ? 'border-indigo-300 bg-indigo-50 font-semibold text-indigo-800'
                                 : 'border-gray-200 hover:bg-gray-50 text-gray-600'
                      }`}
                    >
                      <span>Tiket {t.ticket_no}</span>
                      <span className="font-mono">{t.ticket_code}</span>
                      <span className={t.check_in_status === 'checked_in' ? 'text-green-600' : 'text-gray-400'}>
                        {t.check_in_status === 'checked_in' ? 'Hadir' : 'Pending'}
                      </span>
                    </a>
                  );
                })}
              </div>
            </div>
          )}

          {/* Details */}
          <div className="p-6 space-y-4">
            <div className="flex justify-between">
              <span className="text-gray-500">{t('ticket.code')}</span>
              <span className="font-mono font-bold text-blue-600">{ticket.ticket_code}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-500">{t('ticket.name')}</span>
              <span className="font-medium">{ticket.full_name}</span>
            </div>
            {ticket.phone && (
              <div className="flex justify-between">
                <span className="text-gray-500">No. HP</span>
                <span className="text-sm">{ticket.phone}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-gray-500">{t('ticket.email')}</span>
              <span className="text-sm">{ticket.email}</span>
            </div>
            {(ticket.ticket_count || 1) > 1 && (
              <div className="flex justify-between">
                <span className="text-gray-500">Jumlah Tiket</span>
                <span className="font-medium text-indigo-600">{ticket.ticket_count} orang</span>
              </div>
            )}
            <div className="flex items-start justify-between">
              <span className="text-gray-500">{t('ticket.date')}</span>
              <span className="text-sm text-right">{formatDate(ticket.event_date)}</span>
            </div>
            {ticket.location && (
              <div className="flex items-start justify-between">
                <span className="text-gray-500">{t('ticket.location')}</span>
                <span className="text-sm text-right">{ticket.location}</span>
              </div>
            )}
            <div className="flex justify-between items-center pt-4 border-t">
              <span className="text-gray-500">{t('ticket.status')}</span>
              {isCheckedIn ? (
                <span className="flex items-center gap-1 text-green-600 font-medium">
                  <CheckCircleIcon className="w-4 h-4" />{t('ticket.checkedIn')}
                </span>
              ) : (
                <span className="flex items-center gap-1 text-blue-600 font-medium">
                  <ClockIcon className="w-4 h-4" />{t('ticket.confirmed')}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

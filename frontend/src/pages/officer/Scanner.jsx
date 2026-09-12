import { useState, useEffect, useRef } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { CheckCircleIcon, XCircleIcon, AlertCircleIcon, CameraIcon, RefreshIcon, ArrowLeftIcon, SearchIcon, UsersIcon, AlertTriangleIcon } from '../../components/icons';
import { Link } from 'react-router-dom';
import { Card, Button, toast } from '../../components/ui';
import { useAuthStore } from '../../hooks/useAuth';
import api from '../../utils/api';

export default function Scanner() {
  const { checkAuth } = useAuthStore();
  const [scanning, setScanning] = useState(false);
  const [result, setResult] = useState(null);
  const [events, setEvents] = useState([]);
  const [selectedEvent, setSelectedEvent] = useState('');
  const [stats, setStats] = useState(null);
  const [manualCode, setManualCode] = useState('');
  const [processing, setProcessing] = useState(false);
  const [recentCheckins, setRecentCheckins] = useState([]);
  const [cameraError, setCameraError] = useState(null);
  const [cameras, setCameras] = useState([]);
  const [selectedCamera, setSelectedCamera] = useState('');
  const scannerRef = useRef(null);

  useEffect(() => { checkAuth(); }, []);
  
  useEffect(() => { 
    api.get('/events').then(r => setEvents(r.data.data || [])).catch(console.error); 
    // Get available cameras
    Html5Qrcode.getCameras().then(devices => {
      setCameras(devices);
      if (devices.length > 0) {
        // Prefer back camera
        const backCam = devices.find(d => d.label.toLowerCase().includes('back') || d.label.toLowerCase().includes('rear'));
        setSelectedCamera(backCam?.id || devices[0].id);
      }
    }).catch(err => {
      console.error('Camera enumeration failed:', err);
      setCameraError('Tidak dapat mengakses daftar kamera. Pastikan izin kamera diaktifkan.');
    });
  }, []);
  
  useEffect(() => {
    if (selectedEvent) fetchStats();
  }, [selectedEvent]);

  const fetchStats = async () => {
    if (!selectedEvent) return;
    try {
      const res = await api.get(`/checkin/stats/${selectedEvent}`);
      setStats(res.data.data);
      setRecentCheckins(res.data.data?.recent || []);
    } catch (err) { console.error(err); }
  };

  const startScanner = async () => {
    if (!selectedEvent) {
      toast.error('Pilih event terlebih dahulu');
      return;
    }
    
    setCameraError(null);
    setScanning(true);
    setResult(null);
    
    // Small delay to ensure DOM is ready
    setTimeout(async () => {
      try {
        const html5QrCode = new Html5Qrcode("qr-reader");
        scannerRef.current = html5QrCode;
        
        const config = { fps: 10, qrbox: { width: 250, height: 250 } };
        
        // Try with selected camera first, fallback to facingMode
        if (selectedCamera) {
          await html5QrCode.start(selectedCamera, config, onScanSuccess, () => {});
        } else {
          await html5QrCode.start({ facingMode: "environment" }, config, onScanSuccess, () => {});
        }
      } catch (err) {
        console.error('Camera error:', err);
        setScanning(false);
        
        let errorMsg = 'Gagal mengakses kamera.';
        if (err.name === 'NotAllowedError' || err.message?.includes('Permission')) {
          errorMsg = 'Izin kamera ditolak. Buka pengaturan browser > Site Settings > Camera > Allow';
        } else if (err.name === 'NotFoundError') {
          errorMsg = 'Kamera tidak ditemukan di perangkat ini.';
        } else if (err.name === 'NotReadableError') {
          errorMsg = 'Kamera sedang digunakan aplikasi lain.';
        } else if (err.message?.includes('SSL') || err.message?.includes('secure')) {
          errorMsg = 'Kamera memerlukan HTTPS. Gunakan localhost atau aktifkan HTTPS.';
        }
        
        setCameraError(errorMsg);
        toast.error(errorMsg);
      }
    }, 200);
  };

  const stopScanner = async () => {
    if (scannerRef.current) {
      try { 
        await scannerRef.current.stop(); 
        scannerRef.current = null; 
      } catch (e) {
        console.error('Stop scanner error:', e);
      }
    }
    setScanning(false);
  };

  const processCheckin = async (code) => {
    if (!code || !selectedEvent) return;
    setProcessing(true);
    try {
      const res = await api.post(`/checkin/${selectedEvent}/${code}`);
      setResult({ type: 'success', data: res.data.data, message: 'Check-in berhasil!' });
      toast.success('Check-in berhasil!');
      fetchStats();
    } catch (err) {
      const d = err.response?.data;
      if (d?.status === 'already_checked') {
        setResult({ type: 'warning', data: d?.data, message: 'Sudah check-in sebelumnya' });
      } else if (d?.status === 'wrong_event') {
        setResult({ type: 'error', data: d?.data, message: 'Tiket bukan untuk event ini!' });
      } else {
        setResult({ type: 'error', data: d?.data, message: d?.message || 'Gagal check-in' });
      }
    } finally { setProcessing(false); }
  };

  const onScanSuccess = async (code) => {
    await stopScanner();
    processCheckin(code);
  };

  const handleManualCheckin = (e) => {
    e.preventDefault();
    if (!manualCode.trim()) { toast.error('Masukkan kode tiket'); return; }
    processCheckin(manualCode.trim().toUpperCase());
    setManualCode('');
  };

  const resetScan = () => {
    setResult(null);
    setCameraError(null);
  };

  const isHttps = window.location.protocol === 'https:' || window.location.hostname === 'localhost';

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="bg-white border-b border-slate-200 px-4 py-3 flex items-center gap-3">
        <Link to="/admin" className="p-2 hover:bg-slate-100 rounded-lg">
          <ArrowLeftIcon className="w-5 h-5 text-slate-600" />
        </Link>
        <h1 className="font-semibold text-slate-900">Scanner Check-in</h1>
      </div>

      <div className="max-w-lg mx-auto p-4">
        {/* HTTPS Warning */}
        {!isHttps && (
          <div className="mb-4 p-3 bg-yellow-50 border border-yellow-200 rounded-lg flex gap-3">
            <AlertTriangleIcon className="w-5 h-5 text-yellow-600 flex-shrink-0 mt-0.5" />
            <div className="text-sm">
              <p className="font-medium text-yellow-800">Kamera memerlukan HTTPS</p>
              <p className="text-yellow-700">Akses via localhost atau aktifkan HTTPS untuk menggunakan kamera.</p>
            </div>
          </div>
        )}

        {/* Event Selection */}
        <Card className="p-4 mb-4">
          <label className="block text-sm font-medium text-slate-700 mb-2">Pilih Event</label>
          <select 
            value={selectedEvent} 
            onChange={e => setSelectedEvent(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
          >
            <option value="">-- Pilih Event --</option>
            {events.map(e => <option key={e.id} value={e.id}>{e.name_id || e.name_en}</option>)}
          </select>
          
          {stats && (
            <div className="mt-3 pt-3 border-t border-slate-100 flex justify-between text-sm">
              <span className="text-slate-500">Check-in</span>
              <span className="font-medium text-slate-900">{stats.checked_in} / {stats.total}</span>
            </div>
          )}
        </Card>

        {/* Camera Selection */}
        {cameras.length > 1 && (
          <Card className="p-4 mb-4">
            <label className="block text-sm font-medium text-slate-700 mb-2">Pilih Kamera</label>
            <select 
              value={selectedCamera} 
              onChange={e => setSelectedCamera(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-sm"
            >
              {cameras.map(cam => (
                <option key={cam.id} value={cam.id}>{cam.label || `Camera ${cam.id}`}</option>
              ))}
            </select>
          </Card>
        )}

        {/* Manual Input */}
        {selectedEvent && (
          <Card className="p-4 mb-4">
            <label className="block text-sm font-medium text-slate-700 mb-2">Input Manual</label>
            <form onSubmit={handleManualCheckin} className="flex gap-2">
              <input
                type="text"
                value={manualCode}
                onChange={e => setManualCode(e.target.value.toUpperCase())}
                placeholder="PKAG-XXXXXX"
                className="flex-1 px-3 py-2 border border-slate-300 rounded-lg font-mono uppercase"
              />
              <Button type="submit" loading={processing} disabled={!manualCode.trim()}>
                <SearchIcon className="w-4 h-4" />
              </Button>
            </form>
          </Card>
        )}

        {/* Scanner Area */}
        <Card className="p-4 mb-4">
          {/* Camera Error */}
          {cameraError && (
            <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg">
              <p className="text-sm text-red-700">{cameraError}</p>
              <button 
                onClick={() => setCameraError(null)} 
                className="mt-2 text-sm text-red-600 underline"
              >
                Coba lagi
              </button>
            </div>
          )}

          {!scanning && !result && (
            <div className="text-center py-8">
              <CameraIcon className="w-16 h-16 mx-auto text-slate-300 mb-4" />
              <p className="text-slate-500 mb-4">Scan QR code atau gunakan input manual</p>
              <Button onClick={startScanner} disabled={!selectedEvent || !isHttps}>
                <CameraIcon className="w-4 h-4 mr-2" />Mulai Scan
              </Button>
              {!isHttps && (
                <p className="text-xs text-slate-400 mt-2">Gunakan input manual jika kamera tidak tersedia</p>
              )}
            </div>
          )}
          
          {scanning && (
            <div>
              <div id="qr-reader" className="rounded-lg overflow-hidden bg-black" style={{ minHeight: 300 }} />
              <Button variant="secondary" className="w-full mt-4" onClick={stopScanner}>
                Berhenti
              </Button>
            </div>
          )}
          
          {result && (
            <div className="text-center py-6">
              {result.type === 'success' && <CheckCircleIcon className="w-16 h-16 mx-auto text-green-500 mb-4" />}
              {result.type === 'warning' && <AlertCircleIcon className="w-16 h-16 mx-auto text-yellow-500 mb-4" />}
              {result.type === 'error' && <XCircleIcon className="w-16 h-16 mx-auto text-red-500 mb-4" />}
              
              {result.data?.full_name && <p className="font-semibold text-lg">{result.data.full_name}</p>}
              {result.data?.organization && <p className="text-slate-500 text-sm">{result.data.organization}</p>}
              <p className={`mt-2 font-medium ${result.type === 'success' ? 'text-green-600' : result.type === 'warning' ? 'text-yellow-600' : 'text-red-600'}`}>
                {result.message}
              </p>
              
              <div className="flex gap-2 justify-center mt-4">
                <Button onClick={() => { resetScan(); startScanner(); }}>
                  <RefreshIcon className="w-4 h-4 mr-2" />Scan Lagi
                </Button>
                <Button variant="secondary" onClick={resetScan}>Input Manual</Button>
              </div>
            </div>
          )}
        </Card>

        {/* Recent Checkins */}
        {recentCheckins.length > 0 && (
          <Card className="p-4">
            <div className="flex items-center gap-2 mb-3">
              <Users className="w-4 h-4 text-slate-500" />
              <h3 className="font-medium text-slate-700">Check-in Terakhir</h3>
            </div>
            <div className="space-y-2 max-h-48 overflow-y-auto">
              {recentCheckins.map((c, i) => (
                <div key={i} className="flex justify-between items-center text-sm py-2 border-b border-slate-100 last:border-0">
                  <span className="font-medium text-slate-900">{c.full_name}</span>
                  <span className="text-slate-400 text-xs">
                    {new Date(c.checked_in_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
              ))}
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}

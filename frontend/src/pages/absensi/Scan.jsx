import { useState, useEffect, useRef } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Button, Card, Input, Loading, toast } from '../../components/ui';
import {
  CheckCircleIcon, XCircleIcon, AlertCircleIcon, CameraIcon,
  RefreshIcon, ScanLineIcon, ClockIcon, LogOutIcon, ClipboardListIcon,
} from '../../components/icons';
import { Link, useNavigate } from 'react-router-dom';
import absensiApi from '../../utils/absensiApi';
import { useAbsensiAuthStore } from '../../hooks/useAbsensiAuth';
import { wibNowTime, formatWib } from '../../utils/wib';

const RESULT_RESET_MS = 4000;

export default function AbsensiScan() {
  const navigate = useNavigate();
  const { user, logout } = useAbsensiAuthStore();
  const [scanning, setScanning] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [result, setResult] = useState(null);
  const [manualCode, setManualCode] = useState('');
  const [paxCount, setPaxCount] = useState(1);
  const [todayCount, setTodayCount] = useState(0);
  const [cameras, setCameras] = useState([]);
  const [selectedCamera, setSelectedCamera] = useState('');
  const [clock, setClock] = useState(wibNowTime());
  const [cameraError, setCameraError] = useState(null);
  const [loggingOut, setLoggingOut] = useState(false);

  const scannerRef = useRef(null);
  const resetTimerRef = useRef(null);
  const processingRef = useRef(false);

  // Jam WIB berjalan di layar scan
  useEffect(() => {
    const timer = setInterval(() => setClock(wibNowTime()), 1000);
    return () => clearInterval(timer);
  }, []);

  /** Keluar dari modul absensi. */
  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await stopScanner();
    } catch { /* abaikan */ }
    await logout();
    navigate('/absensi/login', { replace: true });
  };

  const fetchToday = async () => {
    try {
      const res = await absensiApi.get('/attendance-forms/active');
      if (res.data?.success) setTodayCount((res.data.data || []).length);
    } catch { /* bukan hal kritis */ }
  };

  const stopScanner = async () => {
    try {
      if (scannerRef.current) {
        await scannerRef.current.stop();
        scannerRef.current.clear();
        scannerRef.current = null;
      }
    } catch { /* abaikan */ }
    setScanning(false);
  };

  const submitScan = async (rawCode) => {
    const code = String(rawCode || '').trim();
    if (!code) {
      processingRef.current = false;
      return;
    }

    setProcessing(true);
    setResult(null);

    try {
      // Scanner untuk barcode KONSUMSI (kehadiran dicatat via Form Absensi).
      // Bisa multiple pax untuk rekap konsumsi banyak orang sekaligus.
      const res = await absensiApi.post('/consumption/scan', { point_code: code, pax: paxCount });
      setResult({ type: 'success', data: res.data.data, message: res.data.message });
      toast.success(res.data.message || 'Konsumsi tercatat');
      fetchToday();
    } catch (err) {
      const d = err.response?.data;
      if (d?.status === 'already_taken' || d?.status === 'already_scanned') {
        setResult({ type: 'warning', data: d.data, message: d.message });
        toast.error(d.message || 'Sudah tercatat');
      } else if (d?.status === 'not_attending') {
        // Panitia/talent yang belum isi form atau konfirmasi tidak hadir:
        // arahkan ke Absensi Saya untuk isi form dulu.
        setResult({ type: 'error', data: d?.data, message: d.message, needForm: true });
        toast.error(d.message || 'Belum bisa ambil konsumsi');
      } else {
        setResult({ type: 'error', data: d?.data, message: d?.message || 'Absensi gagal' });
        toast.error(d?.message || 'Absensi gagal');
      }
    } finally {
      setProcessing(false);
      processingRef.current = false;
      // Auto-reset supaya anggota berikutnya bisa langsung scan
      clearTimeout(resetTimerRef.current);
      resetTimerRef.current = setTimeout(() => setResult(null), RESULT_RESET_MS);
    }
  };

  const onScanSuccess = async (decodedText) => {
    if (processingRef.current) return;
    processingRef.current = true;
    await stopScanner();
    submitScan(decodedText);
  };

  const startScanner = async () => {
    setResult(null);
    setCameraError(null);
    setScanning(true);

    // Tunggu elemen #qr-reader ter-render
    setTimeout(async () => {
      try {
        const instance = new Html5Qrcode('qr-reader');
        scannerRef.current = instance;
        const config = { fps: 10, qrbox: { width: 250, height: 250 } };

        if (selectedCamera) {
          await instance.start(selectedCamera, config, onScanSuccess, () => {});
        } else {
          await instance.start({ facingMode: 'environment' }, config, onScanSuccess, () => {});
        }
      } catch {
        setScanning(false);
        setCameraError('Gagal mengakses kamera. Berikan izin kamera atau gunakan input manual.');
      }
    }, 200);
  };

  // Muat daftar kamera & jumlah absensi hari ini
  useEffect(() => {
    Html5Qrcode.getCameras()
      .then((devices) => {
        setCameras(devices);
        const back = devices.find((d) => /back|rear|environment/i.test(d.label));
        if (back) setSelectedCamera(back.id);
        else if (devices.length) setSelectedCamera(devices[0].id);
      })
      .catch(() => setCameraError('Kamera tidak terdeteksi. Gunakan input manual di bawah.'));

    fetchToday();
    return () => {
      clearTimeout(resetTimerRef.current);
      stopScanner();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleManualSubmit = (e) => {
    e.preventDefault();
    if (!manualCode.trim()) {
      toast.error('Masukkan kode barcode');
      return;
    }
    submitScan(manualCode.trim().toUpperCase());
    setManualCode('');
  };

  /** Kartu area kamera + kontrol scan. */
  const renderScannerCard = () => (
    <Card className="p-4 mb-4">
      {scanning ? (
        <>
          <div id="qr-reader" className="rounded-lg overflow-hidden bg-black min-h-[260px]" />
          <Button variant="secondary" className="w-full mt-3" onClick={stopScanner}>
            <XCircleIcon className="w-4 h-4 mr-2" />Hentikan Kamera
          </Button>
        </>
      ) : (
        <div className="text-center py-6">
          <div className="w-20 h-20 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <ScanLineIcon className="w-10 h-10 text-gray-400" />
          </div>
          <p className="text-sm text-gray-600 mb-1">Arahkan kamera ke barcode konsumsi</p>
          <p className="text-xs text-gray-400 mb-4">Pengambilan tercatat otomatis (khusus yang konfirmasi Hadir di form absensi)</p>
          <Button onClick={startScanner} loading={processing} className="w-full">
            <CameraIcon className="w-4 h-4 mr-2" />Buka Kamera &amp; Scan
          </Button>
          {cameras.length > 1 && (
            <select
              value={selectedCamera}
              onChange={(e) => setSelectedCamera(e.target.value)}
              className="w-full mt-3 px-3 py-2 text-sm border rounded-lg"
            >
              {cameras.map((c) => (
                <option key={c.id} value={c.id}>{c.label || `Kamera ${String(c.id).slice(0, 8)}`}</option>
              ))}
            </select>
          )}
        </div>
      )}

      {cameraError && (
        <div className="mt-3 p-3 bg-yellow-50 border border-yellow-200 rounded-lg flex items-start gap-2">
          <AlertCircleIcon className="w-5 h-5 text-yellow-600 flex-shrink-0 mt-0.5" />
          <p className="text-xs text-yellow-800">{cameraError}</p>
        </div>
      )}

      {processing && (
        <div className="mt-3 flex items-center justify-center gap-2 text-sm text-gray-600">
          <Loading size="sm" />
          <span>Mencatat pengambilan...</span>
        </div>
      )}
    </Card>
  );

  /** Kartu input manual bila kamera bermasalah. */
  const renderManualCard = () => (
    <Card className="p-4">
      <label className="block text-sm font-medium text-gray-700 mb-2">
        Input Manual (bila kamera bermasalah)
      </label>
      <form onSubmit={handleManualSubmit} className="flex gap-2">
        <Input
          type="text"
          placeholder="mis. KNS-XXXXXX"
          value={manualCode}
          onChange={(e) => setManualCode(e.target.value.toUpperCase())}
          className="flex-1"
        />
        <Button type="submit" loading={processing}>Ambil</Button>
      </form>
      <button
        type="button"
        onClick={fetchToday}
        className="mt-3 text-xs text-gray-500 hover:text-gray-700 inline-flex items-center gap-1"
      >
        <RefreshIcon className="w-3.5 h-3.5" />Perbarui data
      </button>
    </Card>
  );

  return (
    <div className="max-w-lg mx-auto">
      {/* Header */}
      <div className="text-center mb-5">
        <h1 className="text-xl font-bold text-gray-900">Scan Konsumsi</h1>
        <p className="text-sm text-gray-500 mt-1">
          {user?.full_name ? `Halo, ${user.full_name}` : 'Pindai barcode konsumsi untuk mencatat pengambilan'}
        </p>
        <div className="mt-3 inline-flex items-center gap-2 px-4 py-2 bg-[#002B5C] rounded-full">
          <ClockIcon className="w-4 h-4 text-white" />
          <span className="text-white text-sm font-mono font-semibold">{clock} WIB</span>
        </div>
      </div>

      {/* Halaman ini berdiri sendiri (tanpa sidebar) — sediakan navigasi
          antar halaman absensi + tombol logout agar anggota tetap bisa keluar. */}
      <div className="flex items-center justify-between gap-2 mb-5">
        <Link
          to="/absensi/saya"
          className="inline-flex items-center gap-2 px-3 py-2 text-sm font-medium text-[#002B5C] bg-white border-2 border-gray-200 rounded-lg hover:bg-gray-50"
        >
          <ClipboardListIcon className="w-4 h-4" />
          Absensi Saya
        </Link>
        <button
          onClick={handleLogout}
          disabled={loggingOut}
          className="inline-flex items-center gap-2 px-3 py-2 text-sm font-medium text-white bg-[#E31937] rounded-lg hover:bg-[#c41530] transition-colors disabled:opacity-50"
        >
          <LogOutIcon className="w-4 h-4" />
          {loggingOut ? 'Memproses...' : 'Keluar'}
        </button>
      </div>

      {/* Statistik hari ini */}
      <Card className="p-4 mb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-green-100 flex items-center justify-center">
            <CheckCircleIcon className="w-5 h-5 text-green-600" />
          </div>
          <div>
            <p className="text-2xl font-bold text-gray-900">{todayCount}</p>
            <p className="text-xs text-gray-500">Form absensi yang sedang dibuka</p>
          </div>
        </div>
      </Card>

      {/* Hasil absensi — ditampilkan besar agar mudah dibaca di lokasi */}
      {result && (
        <div className={`mb-4 rounded-xl border-2 p-5 ${
          result.type === 'success' ? 'bg-green-50 border-green-400'
            : result.type === 'warning' ? 'bg-yellow-50 border-yellow-400'
              : 'bg-red-50 border-red-400'
        }`}>
          <div className="flex items-start gap-3">
            {result.type === 'success' && <CheckCircleIcon className="w-10 h-10 text-green-600 flex-shrink-0" />}
            {result.type === 'warning' && <AlertCircleIcon className="w-10 h-10 text-yellow-600 flex-shrink-0" />}
            {result.type === 'error' && <XCircleIcon className="w-10 h-10 text-red-600 flex-shrink-0" />}
            <div className="flex-1 min-w-0">
              <p className={`text-lg font-bold ${
                result.type === 'success' ? 'text-green-800'
                  : result.type === 'warning' ? 'text-yellow-800' : 'text-red-800'
              }`}>
                {result.type === 'success' ? 'PENGAMBILAN BERHASIL'
                  : result.type === 'warning' ? 'SUDAH TERCATAT' : 'GAGAL'}
              </p>
              {result.data?.full_name && (
                <p className="text-base font-semibold text-gray-900 mt-1">{result.data.full_name}</p>
              )}
              {result.data?.division && <p className="text-sm text-gray-600">{result.data.division}</p>}
              {result.data?.point_name && (
                <p className="text-sm text-gray-700 mt-2">
                  Konsumsi: <strong>{result.data.point_name}</strong>
                </p>
              )}
              {result.data?.pax && (
                <p className="text-sm text-gray-700 mt-1">Pax: <strong>{result.data.pax}</strong></p>
              )}
              {result.data?.form_title && (
                <p className="text-xs text-gray-500 mt-1">Form: {result.data.form_title}</p>
              )}
              <p className="text-sm text-gray-700 mt-1">
                Waktu:{' '}
                <strong className="font-mono">
                  {result.data?.scanned_at_display || formatWib(result.data?.scanned_at, 'full')}
                </strong>
              </p>
              {!result.data?.point_name && result.message && (
                <p className="text-sm text-gray-700 mt-1">{result.message}</p>
              )}
              {result.needForm && (
                <Link
                  to="/absensi/saya"
                  className="inline-flex items-center gap-1.5 mt-3 px-3 py-2 text-sm font-semibold text-white bg-[#002B5C] rounded-lg"
                >
                  <ClipboardListIcon className="w-4 h-4" />
                  Isi Form Absensi dulu
                </Link>
              )}
            </div>
          </div>
        </div>
      )}

      {renderScannerCard()}
      {renderManualCard()}

      <p className="text-center text-xs text-gray-400 mt-4">
        Waktu absensi mengikuti zona <strong>WIB (GMT+7)</strong>
      </p>
    </div>
  );
}

import { useState, useEffect, useCallback } from 'react';
import { Card, Loading, toast } from '../../components/ui';
import {
  ClipboardListIcon, CheckCircleIcon, ClockIcon, RefreshIcon, ScanLineIcon,
} from '../../components/icons';
import absensiApi from '../../utils/absensiApi';
import { formatWib } from '../../utils/wib';

export default function AbsensiMyAttendance() {
  const [records, setRecords] = useState([]);
  const [summary, setSummary] = useState({ attended: 0, total_points: 0 });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fetchRecords = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setRefreshing(true);
    try {
      const res = await absensiApi.get('/attendance/me');
      const payload = res.data.data || {};
      setRecords(payload.records || []);
      setSummary({
        attended: payload.attended || 0,
        total_points: payload.total_points || 0,
      });
    } catch (err) {
      if (!silent) toast.error(err.response?.data?.message || 'Gagal memuat riwayat absensi');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { fetchRecords(); }, [fetchRecords]);

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-md mx-auto px-4 py-6">
        <div className="flex items-center justify-between mb-5">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 inline-flex items-center gap-2">
              <ClipboardListIcon className="w-6 h-6 text-[#002B5C]" />Absensi Saya
            </h1>
            <p className="text-sm text-gray-500 mt-1">Riwayat kehadiran kamu (WIB)</p>
          </div>
          <button
            onClick={() => fetchRecords(true)}
            className="p-2 rounded-lg text-gray-500 hover:text-[#002B5C] hover:bg-gray-100"
            title="Muat ulang"
          >
            <RefreshIcon className={`w-5 h-5 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {loading ? (
          <div className="flex justify-center py-20"><Loading /></div>
        ) : !records.length ? (
          <Card className="p-10 text-center">
            <ScanLineIcon className="w-12 h-12 text-gray-300 mx-auto mb-3" />
            <p className="text-gray-500 text-sm">Belum ada riwayat absensi</p>
            <p className="text-xs text-gray-400 mt-1">
              Scan barcode di lokasi via menu Scan Absensi untuk mencatat kehadiran.
            </p>
          </Card>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <Card className="p-4 text-center">
                <p className="text-2xl font-bold text-[#002B5C]">{summary.attended}</p>
                <p className="text-xs text-gray-500">Titik sudah absen</p>
              </Card>
              <Card className="p-4 text-center">
                <p className="text-2xl font-bold text-gray-900">{summary.total_points}</p>
                <p className="text-xs text-gray-500">Total titik aktif</p>
              </Card>
            </div>

            {records.map((r) => (
              <Card key={r.id} className="p-4 flex items-center gap-3">
                <div className="w-11 h-11 rounded-lg bg-green-100 flex items-center justify-center flex-shrink-0">
                  <CheckCircleIcon className="w-5 h-5 text-green-600" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-gray-900 truncate">{r.point_name}</p>
                  <p className="text-xs text-gray-500 inline-flex items-center gap-1">
                    <ClockIcon className="w-3.5 h-3.5" />
                    {formatWib(r.scanned_at, 'full')}
                  </p>
                </div>
                {r.scan_count > 1 && (
                  <span className="px-2 py-0.5 bg-blue-50 text-blue-700 rounded-full text-[11px] font-medium whitespace-nowrap">
                    {r.scan_count}x
                  </span>
                )}
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

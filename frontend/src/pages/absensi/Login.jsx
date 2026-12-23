import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Input, Card, toast } from '../../components/ui';
import { AlertCircleIcon, UsersIcon } from '../../components/icons';
import { useAbsensiAuthStore } from '../../hooks/useAbsensiAuth';
import MfaChallenge from '../../components/MfaChallenge';
import { wibNowDisplay, wibNowTime } from '../../utils/wib';

export default function AbsensiLogin() {
  const navigate = useNavigate();
  const { login, verifyMfa, sendMfaEmail, isAuthenticated, user } = useAbsensiAuthStore();
  const [form, setForm] = useState({ username: '', password: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [mfa, setMfa] = useState(null); // langkah ke-2 untuk admin

  const handleVerify = async (code, method) => {
    const r = await verifyMfa(mfa.mfa_token, code, method);
    if (r.success) {
      toast.success('Login berhasil');
      navigate(r.user?.role === 'anggota' ? '/absensi/scan' : '/absensi', { replace: true });
    }
    return r;
  };

  const backToLogin = () => {
    setMfa(null);
    setForm((f) => ({ ...f, password: '' }));
  };
  const [clock, setClock] = useState(wibNowTime());

  // Jam WIB berjalan di layar login — memudahkan panitia memastikan waktu server
  useEffect(() => {
    const timer = setInterval(() => setClock(wibNowTime()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Sudah login → arahkan sesuai peran
  useEffect(() => {
    if (isAuthenticated && user) {
      const role = user.role;
      if (role === 'anggota') navigate('/absensi/scan', { replace: true });
      else navigate('/absensi', { replace: true });
    }
  }, [isAuthenticated, user, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);

    if (!form.username.trim() || !form.password) {
      setError('Username dan password wajib diisi');
      return;
    }

    setLoading(true);
    try {
      const result = await login(form.username.trim(), form.password);
      if (result.success) {
        toast.success('Login berhasil');
        const role = result.user?.role;
        navigate(role === 'anggota' ? '/absensi/scan' : '/absensi', { replace: true });
      } else if (result.mfa) {
        setMfa(result.mfa);
      } else {
        setError(result.message || 'Login gagal');
        toast.error(result.message || 'Login gagal');
      }
    } catch (err) {
      setError('Terjadi kesalahan. Coba lagi.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#002B5C] via-[#003d7a] to-[#002B5C] flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-6">
          <div className="w-16 h-16 bg-white rounded-2xl flex items-center justify-center mx-auto mb-4 shadow-lg">
            <UsersIcon className="w-9 h-9 text-[#002B5C]" />
          </div>
          <h1 className="text-2xl font-bold text-white">Absensi PKAG</h1>
          <p className="text-white/70 text-sm mt-1">Sistem Absensi Kehadiran</p>
          <p className="text-white/50 text-xs mt-2 font-mono">{clock} WIB (GMT+7)</p>
        </div>

        <Card className="p-6">
          {mfa ? (
            <MfaChallenge
              challenge={mfa}
              onVerify={handleVerify}
              onSendEmail={() => sendMfaEmail(mfa.mfa_token)}
              onCancel={backToLogin}
            />
          ) : (<>
          <h2 className="text-lg font-semibold text-gray-900 mb-1">Masuk</h2>
          <p className="text-sm text-gray-500 mb-5">
            Gunakan akun yang diberikan admin/koordinator
          </p>

          {error && (
            <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2">
              <AlertCircleIcon className="w-5 h-5 text-red-600 flex-shrink-0 mt-0.5" />
              <p className="text-sm text-red-700">{error}</p>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <Input
              label="Username"
              type="text"
              placeholder="mis. budi.santoso"
              value={form.username}
              onChange={(e) => setForm({ ...form, username: e.target.value })}
              autoComplete="username"
              autoFocus
              required
            />
            <Input
              label="Password"
              type="password"
              placeholder="••••••••"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              autoComplete="current-password"
              required
            />
            <Button type="submit" className="w-full" loading={loading}>
              Masuk
            </Button>
          </form>

          <p className="text-xs text-gray-500 text-center mt-5">
            Waktu layar mengikuti zona <strong>WIB (GMT+7)</strong> — sama dengan waktu
            yang tercatat pada absensi Anda.
          </p>
          </>)}
        </Card>

        <p className="text-center text-white/50 text-xs mt-6">
          Modul absensi terpisah dari aplikasi event. Akun aplikasi event tidak berlaku di sini.
        </p>
      </div>
    </div>
  );
}

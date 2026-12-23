import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LogInIcon } from '../../components/icons';
import { Button, Input, toast } from '../../components/ui';
import { useAuthStore } from '../../hooks/useAuth';
import MfaChallenge from '../../components/MfaChallenge';

export default function Login() {
  const [form, setForm] = useState({ username: '', password: '' });
  const [loading, setLoading] = useState(false);
  const [mfa, setMfa] = useState(null); // langkah ke-2 untuk admin
  const navigate = useNavigate();
  const { login, verifyMfa, sendMfaEmail } = useAuthStore();

  const goHome = () => {
    // Usher hanya punya akses scanner — langsung ke sana, bukan ke dashboard admin.
    const role = useAuthStore.getState().user?.role;
    navigate(role === 'usher' ? '/officer/scanner' : '/admin');
  };

  const handleVerify = async (code, method) => {
    const r = await verifyMfa(mfa.mfa_token, code, method);
    if (r.success) goHome();
    return r;
  };

  const backToLogin = () => {
    setMfa(null);
    setForm((f) => ({ ...f, password: '' }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const result = await login(form.username, form.password);
      if (result.success) {
        goHome();
      } else if (result.mfa) {
        setMfa(result.mfa);
      } else {
        toast.error(result.message || 'Login gagal');
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Login gagal');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#002B5C] flex items-center justify-center p-4 relative overflow-hidden">
      {/* Background pattern */}
      <div className="absolute inset-0 hero-pattern opacity-30" />
      <div className="absolute top-0 right-0 w-1/2 h-full bg-gradient-to-l from-[#E31937]/20 to-transparent" />
      
      <div className="relative w-full max-w-md">
        <div className="bg-white rounded-xl shadow-2xl overflow-hidden">
          {/* Red accent */}
          <div className="h-1.5 bg-[#E31937]" />
          
          <div className="p-8">
            {mfa ? (
              <MfaChallenge
                challenge={mfa}
                onVerify={handleVerify}
                onSendEmail={() => sendMfaEmail(mfa.mfa_token)}
                onCancel={backToLogin}
              />
            ) : (<>
            <div className="text-center mb-8">
              <div className="w-16 h-16 bg-[#002B5C] rounded-xl flex items-center justify-center mx-auto mb-4 shadow-lg">
                <LogInIcon className="w-8 h-8 text-white" />
              </div>
              <h1 className="text-2xl font-bold text-[#002B5C]">Admin Login</h1>
              <p className="text-gray-500 text-sm mt-2">Masuk ke panel administrasi</p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5">
              <Input
                type="text"
                label="Username"
                placeholder="adminpkag"
                value={form.username}
                onChange={(e) => setForm({ ...form, username: e.target.value })}
                required
              />
              <Input
                type="password"
                label="Password"
                placeholder="••••••••"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                required
              />
              <Button type="submit" loading={loading} className="w-full" size="lg">
                Masuk
              </Button>
            </form>
            </>)}
          </div>
        </div>
        
        <p className="text-center text-sm text-white/50 mt-6">
          © {new Date().getFullYear()} PKAG ASTRA Event
        </p>
      </div>
    </div>
  );
}

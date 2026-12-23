import { useState } from 'react';
import { Button, toast } from './ui';
import { ShieldIcon, MailIcon, CopyIcon, ArrowLeftIcon } from './icons';

/**
 * Langkah ke-2 login admin (MFA).
 *
 * props:
 *   challenge   — data dari server: { mfa_setup, mfa_token, email_available, email_hint, setup? }
 *   onVerify    — async (code, method) => { success, message?, expired? }
 *   onSendEmail — async () => { success, message }
 *   onCancel    — kembali ke form username/password
 */
export default function MfaChallenge({ challenge, onVerify, onSendEmail, onCancel }) {
  const isSetup = !!challenge?.mfa_setup;
  const [method, setMethod] = useState('totp');
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const [showSecret, setShowSecret] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    const clean = code.replace(/\s/g, '');
    if (!/^\d{6}$/.test(clean)) { setError('Masukkan kode 6 digit'); return; }
    setError(null);
    setLoading(true);
    try {
      const r = await onVerify(clean, method);
      if (!r.success) {
        setError(r.message || 'Kode salah');
        setCode('');
        if (r.expired) { toast.error(r.message); onCancel(); }
      }
    } finally {
      setLoading(false);
    }
  };

  const sendEmail = async () => {
    setSending(true);
    setError(null);
    try {
      const r = await onSendEmail();
      if (r.success) {
        toast.success(r.message);
        setMethod('email');
        setCode('');
      } else {
        setError(r.message);
        if (r.expired) { toast.error(r.message); onCancel(); }
      }
    } finally {
      setSending(false);
    }
  };

  const copySecret = async () => {
    try {
      await navigator.clipboard.writeText(challenge.setup.secret);
      toast.success('Kode disalin');
    } catch {
      setShowSecret(true);
    }
  };

  return (
    <div>
      <div className="flex items-start gap-3 mb-5">
        <div className="w-10 h-10 rounded-lg bg-[#002B5C]/10 flex items-center justify-center flex-shrink-0">
          <ShieldIcon className="w-5 h-5 text-[#002B5C]" />
        </div>
        <div>
          <h2 className="text-lg font-semibold text-gray-900">
            {isSetup ? 'Aktifkan verifikasi 2 langkah' : 'Verifikasi 2 langkah'}
          </h2>
          <p className="text-sm text-gray-500 mt-0.5">
            {isSetup
              ? 'Akun admin wajib memakai aplikasi authenticator. Cukup sekali.'
              : method === 'email'
                ? `Masukkan kode yang dikirim ke ${challenge.email_hint || 'email Anda'}.`
                : 'Masukkan kode 6 digit dari aplikasi authenticator Anda.'}
          </p>
        </div>
      </div>

      {isSetup && challenge.setup && (
        <ol className="space-y-4 mb-5 text-sm text-gray-700">
          <li>
            <p className="font-medium">1. Pasang aplikasi authenticator di HP</p>
            <p className="text-xs text-gray-500 mt-0.5">Google Authenticator, Microsoft Authenticator, atau Authy.</p>
          </li>
          <li>
            <p className="font-medium">2. Scan QR ini dari aplikasi tersebut</p>
            <img
              src={challenge.setup.qr}
              alt="QR code untuk aplikasi authenticator"
              width={180}
              height={180}
              className="mx-auto my-3 rounded-lg border border-gray-200"
            />
            <p className="text-xs text-gray-500 text-center">
              Tidak bisa scan?{' '}
              <button type="button" onClick={() => setShowSecret((v) => !v)} className="text-[#002B5C] font-medium underline">
                Masukkan kode manual
              </button>
            </p>
            {showSecret && (
              <div className="mt-2 flex items-center gap-2 bg-gray-50 border border-gray-200 rounded-lg px-3 py-2">
                <code className="flex-1 text-xs font-mono break-all select-all">{challenge.setup.secret}</code>
                <button type="button" onClick={copySecret} className="text-gray-500 hover:text-[#002B5C]" aria-label="Salin kode">
                  <CopyIcon className="w-4 h-4" />
                </button>
              </div>
            )}
          </li>
          <li>
            <p className="font-medium">3. Masukkan kode 6 digit yang muncul</p>
          </li>
        </ol>
      )}

      <form onSubmit={submit} className="space-y-4">
        <input
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus
          maxLength={7}
          placeholder="000000"
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/[^\d\s]/g, ''))}
          aria-label="Kode verifikasi 6 digit"
          aria-invalid={error ? true : undefined}
          className="w-full text-center text-2xl font-mono tracking-[0.5em] py-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#002B5C]/30"
        />
        {error && <p className="text-sm text-[#E31937] text-center" role="alert">{error}</p>}
        <Button type="submit" className="w-full" loading={loading}>
          {isSetup ? 'Aktifkan & Masuk' : 'Verifikasi'}
        </Button>
      </form>

      <div className="mt-5 flex flex-col items-center gap-2 text-sm">
        {!isSetup && challenge.email_available && (
          method === 'email' ? (
            <div className="flex gap-4">
              <button type="button" onClick={() => { setMethod('totp'); setCode(''); setError(null); }} className="text-[#002B5C] font-medium">
                Pakai authenticator
              </button>
              <button type="button" onClick={sendEmail} disabled={sending} className="text-gray-500 disabled:opacity-60">
                {sending ? 'Mengirim…' : 'Kirim ulang kode'}
              </button>
            </div>
          ) : (
            <button type="button" onClick={sendEmail} disabled={sending}
              className="inline-flex items-center gap-1.5 text-[#002B5C] font-medium disabled:opacity-60">
              <MailIcon className="w-4 h-4" />
              {sending ? 'Mengirim…' : `HP tidak ada? Kirim kode ke ${challenge.email_hint}`}
            </button>
          )
        )}
        {!isSetup && !challenge.email_available && (
          <p className="text-xs text-gray-500 text-center">HP tidak ada? Hubungi admin lain untuk mereset verifikasi Anda.</p>
        )}
        <button type="button" onClick={onCancel} className="inline-flex items-center gap-1 text-gray-500 hover:text-gray-700">
          <ArrowLeftIcon className="w-4 h-4" />Kembali ke login
        </button>
      </div>
    </div>
  );
}

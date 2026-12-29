import { useState, useEffect, useRef } from 'react';
import { scrollToFirstError } from '../../utils/scrollToError';
import { PlusIcon, EditIcon, TrashIcon, CheckIcon, UserIcon } from '../../components/icons';
import { Input, Select } from '../../components/ui';

// Aturan registrasi Natal Astra + Natal Anak.
// HARUS sama dengan api/utils/natal.js (server tetap penentu akhir).
export const NATAL = { maxPeserta: 5, maxAnak: 4, maxPendamping: 2, batasUmurAnak: 15 };

// Warna ikon: dewasa = warna utama, anak = kuning, pendamping = kuning lebih gelap.
export const CATEGORY = {
  dewasa: { label: 'Natal Umum / Dewasa', short: 'Dewasa', icon: 'bg-[#002B5C] text-white', pill: 'bg-blue-50 text-[#002B5C] border-blue-200' },
  anak: { label: 'Natal Anak', short: 'Natal Anak', icon: 'bg-amber-300 text-amber-900', pill: 'bg-amber-50 text-amber-800 border-amber-200' },
  pendamping: { label: 'Pendamping Anak', short: 'Pendamping', icon: 'bg-amber-600 text-white', pill: 'bg-amber-100 text-amber-900 border-amber-300' },
};

const RELATIONS = {
  dewasa: ['Istri / suami', 'Orang tua', 'Anak', 'Saudara', 'Lainnya'],
  anak: ['Anak', 'Cucu', 'Keponakan', 'Adik', 'Lainnya'],
  pendamping: ['Istri / suami', 'Orang tua', 'Saudara', 'Pengasuh', 'Lainnya'],
};

const GENDER = { L: 'Laki-laki', P: 'Perempuan' };

/** Validasi satu peserta. index 0 = pendaftar sendiri. */
export function validateParticipant(p, index) {
  const e = {};
  const isSelf = index === 0;
  if (!isSelf && String(p.name || '').trim().length < 2) e.name = 'Nama lengkap wajib diisi';
  if (!p.category) e.category = 'Pilih ikut sebagai apa';
  if (!isSelf && p.category && !p.relation) e.relation = 'Pilih hubungan dengan karyawan';
  // Umur, jenis kelamin & nama panggilan hanya untuk Natal Anak.
  if (p.category === 'anak') {
    const age = Number(p.age);
    if (p.age === '' || p.age == null || !Number.isInteger(age)) e.age = 'Umur wajib diisi (angka)';
    else if (age < 0 || age > NATAL.batasUmurAnak) e.age = `Natal Anak khusus usia maksimal ${NATAL.batasUmurAnak} tahun. Daftarkan sebagai Dewasa.`;
    if (!p.gender) e.gender = 'Pilih jenis kelamin';
    if (!String(p.nickname || '').trim()) e.nickname = 'Nama panggilan wajib diisi';
  }
  return e;
}

/** Validasi aturan kuota seluruh daftar. Mengembalikan pesan error atau ''. */
export function validateGroup(list, { anakLeft = null, adultLeft = null } = {}) {
  const c = (k) => list.filter((p) => p.category === k).length;
  if (list.length > NATAL.maxPeserta) return `Maksimal ${NATAL.maxPeserta} peserta per QR.`;
  if (c('anak') > NATAL.maxAnak) return `Maksimal ${NATAL.maxAnak} anak per pendaftaran.`;
  if (c('pendamping') > NATAL.maxPendamping) return `Maksimal ${NATAL.maxPendamping} pendamping per pendaftaran.`;
  if (c('pendamping') && !c('anak')) return 'Pendamping hanya bisa didaftarkan jika ada anak yang ikut Natal Anak.';
  // Kuota Natal Anak dipakai anak + pendamping anak; Natal Umum dipakai dewasa.
  const anakGroup = c('anak') + c('pendamping');
  if (anakLeft != null && anakGroup > anakLeft) {
    return anakLeft > 0 ? `Kuota Natal Anak (anak + pendamping) tersisa ${anakLeft} tempat.` : 'Kuota Natal Anak sudah penuh.';
  }
  const adults = c('dewasa');
  if (adultLeft != null && adults > Math.max(adultLeft, 0)) {
    return adultLeft > 0 ? `Tiket Natal Umum tersisa ${adultLeft} orang dewasa.` : 'Tiket Natal Umum sudah habis.';
  }
  for (let i = 0; i < list.length; i++) {
    if (Object.keys(validateParticipant(list[i], i)).length) {
      return `Data peserta ${i + 1} belum lengkap. Klik ikon ubah untuk melengkapi.`;
    }
  }
  return '';
}

/** Bentuk payload untuk API. */
export const toPayload = (list) => list.map((p) => ({
  name: p.name, category: p.category, relation: p.relation,
  age: p.category === 'anak' ? p.age : null,
  gender: p.category === 'anak' ? p.gender : null,
  nickname: p.nickname, allergies: p.allergies,
}));

const emptyDraft = () => ({ name: '', category: '', relation: '', age: '', gender: '', nickname: '', allergies: '' });

function detailLine(p) {
  const bits = [];
  if (p.nickname) bits.push(`"${p.nickname}"`);
  if (p.category === 'anak' && p.age !== '' && p.age != null) bits.push(`${p.age} th`);
  if (p.category === 'anak' && p.gender) bits.push(GENDER[p.gender]);
  if (p.relation) bits.push(p.relation);
  return bits.join(' · ');
}

/** Ikon peserta, warnanya mengikuti kategori. */
const Avatar = ({ category }) => (
  <div className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${CATEGORY[category]?.icon || 'bg-slate-200 text-slate-500'}`}>
    <UserIcon className="w-4 h-4" />
  </div>
);

/** Kartu peserta yang sedang diisi (belum "Simpan") — dipulihkan dari localStorage. */
function loadEditor(draftKey, valueLength) {
  if (!draftKey) return null;
  try {
    const s = JSON.parse(localStorage.getItem(draftKey) || 'null');
    if (!s || !Number.isInteger(s.editing) || s.editing < 1 || s.editing > valueLength) return null;
    return { editing: s.editing, draft: { ...emptyDraft(), ...(s.draft || {}) } };
  } catch {
    return null;
  }
}

export default function NatalParticipants({ value, onChange, registrantName, error, onEditingChange, anakLeft = null, draftKey = null, checkSignal = 0 }) {
  const max = NATAL.maxPeserta;
  const [restored] = useState(() => loadEditor(draftKey, value.length));
  const [editing, setEditing] = useState(restored?.editing ?? null); // index yang sedang diubah (value.length = peserta baru)
  const [draft, setDraft] = useState(restored?.draft ?? emptyDraft());
  const [draftErrs, setDraftErrs] = useState({});

  // Beri tahu parent bila kartu yang dipulihkan masih terbuka.
  useEffect(() => {
    if (restored) onEditingChange?.(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Simpan kartu yang sedang diisi; hapus bila tidak ada yang diisi.
  useEffect(() => {
    if (!draftKey) return;
    try {
      if (editing === null) localStorage.removeItem(draftKey);
      else localStorage.setItem(draftKey, JSON.stringify({ editing, draft }));
    } catch { /* storage tidak tersedia */ }
  }, [draftKey, editing, draft]);

  const self = value[0] || { category: 'dewasa' };
  const count = (k, list = value) => list.filter((p) => p.category === k).length;

  const setEditingState = (idx) => {
    setEditing(idx);
    onEditingChange?.(idx !== null);
  };

  const updateSelf = (patch) => {
    const next = [...value];
    next[0] = { ...self, ...patch };
    onChange(next);
  };

  const startAdd = () => { setDraft(emptyDraft()); setDraftErrs({}); setEditingState(value.length); };
  const startEdit = (i) => { setDraft({ ...emptyDraft(), ...value[i] }); setDraftErrs({}); setEditingState(i); };
  const cancel = () => setEditingState(null);

  // Alasan kategori tidak bisa dipilih untuk draft (kuota penuh).
  const others = value.filter((_, i) => i !== editing);
  // Anak + pendamping berbagi kuota Natal Anak.
  const anakQuotaFull = anakLeft != null && count('anak', others) + count('pendamping', others) >= anakLeft;
  const blocked = {
    anak: count('anak', others) >= NATAL.maxAnak ? `maks. ${NATAL.maxAnak} anak`
      : anakQuotaFull ? 'kuota penuh' : '',
    pendamping: count('pendamping', others) >= NATAL.maxPendamping ? `maks. ${NATAL.maxPendamping} pendamping`
      : anakQuotaFull ? 'kuota Natal Anak penuh' : '',
  };

  const checkDraft = () => {
    const errs = validateParticipant(draft, editing);
    if (draft.category && blocked[draft.category]) errs.category = `Tidak bisa memilih ${CATEGORY[draft.category].label} (${blocked[draft.category]})`;
    setDraftErrs(errs);
    return errs;
  };

  // Lompat ke field pertama yang error di kartu setelah error dirender.
  const cardRef = useRef(null);
  const [errTick, setErrTick] = useState(0);
  useEffect(() => { if (errTick) scrollToFirstError(cardRef.current); }, [errTick]);

  // Parent menekan "Daftar" saat kartu masih terbuka -> tampilkan error kartu.
  useEffect(() => {
    if (checkSignal && editing !== null) checkDraft();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checkSignal]);

  const save = () => {
    const errs = checkDraft();
    if (Object.keys(errs).length) { setErrTick((n) => n + 1); return; }
    const clean = { ...draft, name: draft.name.trim() };
    // Bersihkan field yang hanya berlaku untuk Natal Anak.
    if (clean.category !== 'anak') Object.assign(clean, { age: '', gender: '', nickname: '', allergies: '' });
    const next = [...value];
    next[editing] = clean;
    onChange(next);
    setEditingState(null);
  };

  const remove = (i) => {
    onChange(value.filter((_, idx) => idx !== i));
    if (editing !== null) setEditingState(null);
  };

  const setD = (patch) => {
    const next = { ...draft, ...patch };
    // Hubungan yang tidak valid untuk kategori baru dikosongkan.
    if (patch.category && next.relation && !RELATIONS[patch.category].includes(next.relation)) next.relation = '';
    setDraft(next);
    setDraftErrs((e) => {
      const copy = { ...e };
      Object.keys(patch).forEach((k) => delete copy[k]);
      return copy;
    });
  };

  const editorCard = (title) => (
    <div ref={cardRef} data-error={error ? 'true' : undefined}
      className={`rounded-xl border-2 bg-white p-4 space-y-4 scroll-mt-4 ${error ? 'border-red-300' : 'border-[#002B5C]/30'}`}>
      <div className="flex items-center gap-3">
        <Avatar category={draft.category} />
        <p className="text-sm font-semibold text-slate-900">{title}</p>
      </div>
      <Input
        label="Nama lengkap"
        placeholder="Nama sesuai identitas"
        value={draft.name}
        onChange={(e) => setD({ name: e.target.value })}
        error={draftErrs.name}
        autoFocus
      />
      <div>
        <Select
          label="Ikut sebagai"
          value={draft.category}
          onChange={(e) => setD({ category: e.target.value })}
          error={draftErrs.category}
        >
          <option value="">Pilih</option>
          <option value="dewasa">Natal Umum / Dewasa</option>
          <option value="anak" disabled={!!blocked.anak}>
            Natal Anak{blocked.anak ? ` (${blocked.anak})` : ''}
          </option>
          <option value="pendamping" disabled={!!blocked.pendamping}>
            Pendamping Anak{blocked.pendamping ? ` (${blocked.pendamping})` : ''}
          </option>
        </Select>
        {draft.category === 'anak' && (
          <p className="mt-1.5 text-xs text-slate-500">Khusus anak usia maksimal {NATAL.batasUmurAnak} tahun.</p>
        )}
        {draft.category === 'pendamping' && (
          <p className="mt-1.5 text-xs text-slate-500">Orang dewasa yang mendampingi anak di Natal Anak.</p>
        )}
      </div>

      {draft.category === 'anak' && (
        <>
          <Input
            label="Nama panggilan"
            placeholder="Untuk name tag anak"
            value={draft.nickname}
            onChange={(e) => setD({ nickname: e.target.value })}
            error={draftErrs.nickname}
          />
          <div className="grid grid-cols-2 gap-3 items-start">
            <Input
              label="Umur"
              inputMode="numeric"
              maxLength={2}
              placeholder="tahun"
              value={draft.age ?? ''}
              onChange={(e) => setD({ age: e.target.value.replace(/\D/g, '') })}
              error={draftErrs.age}
            />
            <Select
              label="Jenis kelamin"
              value={draft.gender}
              onChange={(e) => setD({ gender: e.target.value })}
              error={draftErrs.gender}
            >
              <option value="">Pilih</option>
              {Object.entries(GENDER).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
          </div>
        </>
      )}

      {draft.category && (
        <Select
          label="Hubungan dengan karyawan"
          value={draft.relation}
          onChange={(e) => setD({ relation: e.target.value })}
          error={draftErrs.relation}
        >
          <option value="">Pilih</option>
          {RELATIONS[draft.category].map((r) => <option key={r} value={r}>{r}</option>)}
        </Select>
      )}

      {draft.category === 'anak' && (
        <Input
          label="Alergi / kondisi khusus"
          placeholder='Opsional, mis. "alergi kacang"'
          value={draft.allergies}
          onChange={(e) => setD({ allergies: e.target.value })}
        />
      )}

      <div className="flex justify-end gap-2 pt-1">
        <button type="button" onClick={cancel} className="h-10 px-4 rounded-lg border border-slate-300 text-sm text-slate-700 hover:bg-slate-50">
          Batal
        </button>
        <button type="button" onClick={save} className="h-10 px-5 rounded-lg bg-[#002B5C] text-white text-sm font-medium hover:bg-[#003d80] inline-flex items-center gap-1.5">
          <CheckIcon className="w-4 h-4" />Simpan
        </button>
      </div>
    </div>
  );

  const summary = ['dewasa', 'anak', 'pendamping']
    .map((k) => [k, count(k)])
    .filter(([, n]) => n > 0)
    .map(([k, n]) => `${n} ${CATEGORY[k].short}`)
    .join(' · ');

  return (
    <div>
      <div className="flex items-baseline justify-between mb-2">
        <label className="block text-sm font-medium text-slate-700">Peserta</label>
        <span className="text-xs text-slate-500">{value.length} dari {max} · {summary}</span>
      </div>
      <p className="text-xs text-slate-500 mb-3">
        Satu QR untuk semua peserta di bawah. Setiap Karyawan yang mendaftar dapat mengajak peserta lain.
      </p>

      <div className="space-y-3">
        {/* Peserta 1: pendaftar sendiri — hanya Dewasa atau Pendamping Anak */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-3">
          <div className="flex items-center gap-3">
            <Avatar category={self.category} />
            <div className="min-w-0">
              <p className="font-semibold text-slate-900 truncate">
                {registrantName?.trim() || <span className="text-slate-400 font-normal">Nama Anda (isi di atas)</span>}
              </p>
              <p className="text-xs text-slate-500">Anda · pendaftar</p>
            </div>
          </div>
          <Select
            label="Ikut sebagai"
            value={self.category}
            onChange={(e) => updateSelf({ category: e.target.value })}
          >
            <option value="dewasa">Natal Umum / Dewasa</option>
            <option value="pendamping" disabled={self.category !== 'pendamping' && count('pendamping') >= NATAL.maxPendamping}>
              Pendamping Anak
            </option>
          </Select>
        </div>

        {/* Peserta lain */}
        {value.slice(1).map((p, k) => {
          const i = k + 1;
          if (editing === i) return <div key={i}>{editorCard(`Ubah peserta ${i + 1}`)}</div>;
          const incomplete = Object.keys(validateParticipant(p, i)).length > 0;
          return (
            <div key={i} className={`rounded-xl border bg-white p-4 flex items-start gap-3 ${incomplete ? 'border-red-300' : 'border-slate-200'}`}>
              <Avatar category={p.category} />
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-slate-900 truncate">{p.name}</p>
                <span className={`inline-block mt-1 px-2 py-0.5 rounded-full border text-xs ${CATEGORY[p.category]?.pill || ''}`}>
                  {CATEGORY[p.category]?.label}
                </span>
                {detailLine(p) && <p className="text-xs text-slate-500 mt-1">{detailLine(p)}</p>}
                {incomplete && <p className="text-xs text-red-600 mt-1">Data belum lengkap</p>}
              </div>
              <div className="flex gap-1 shrink-0">
                <button type="button" onClick={() => startEdit(i)} disabled={editing !== null}
                  className="p-2 rounded-lg hover:bg-slate-100 disabled:opacity-40" aria-label={`Ubah ${p.name}`}>
                  <EditIcon className="w-4 h-4 text-slate-600" />
                </button>
                <button type="button" onClick={() => remove(i)} disabled={editing !== null}
                  className="p-2 rounded-lg hover:bg-red-50 disabled:opacity-40" aria-label={`Hapus ${p.name}`}>
                  <TrashIcon className="w-4 h-4 text-red-500" />
                </button>
              </div>
            </div>
          );
        })}

        {editing === value.length && editorCard(`Peserta ${value.length + 1}`)}

        {editing === null && value.length < max && (
          <button
            type="button"
            onClick={startAdd}
            className="w-full min-h-[48px] rounded-xl border-2 border-dashed border-slate-300 text-slate-600 hover:border-[#002B5C] hover:text-[#002B5C] inline-flex items-center justify-center gap-2 text-sm font-medium transition-colors"
          >
            <PlusIcon className="w-4 h-4" />Tambah peserta
          </button>
        )}
        {value.length >= max && (
          <p className="text-xs text-slate-500 text-center">Batas {max} peserta per QR sudah tercapai.</p>
        )}
      </div>

      {error && <p data-error={editing === null ? 'true' : undefined} className="mt-2 text-sm text-red-600">{error}</p>}
    </div>
  );
}

// Aturan registrasi "Natal Astra" dengan Natal Anak.
// Satu pendaftaran = satu QR, berisi beberapa peserta (satu baris event_tickets
// per peserta). Aturan di sini WAJIB sama dengan frontend
// (frontend/src/pages/public/NatalRegisterForm.jsx), tetapi server tetap
// menjadi penentu akhir.

export const NATAL = {
  maxPeserta: 5, // 1 QR maksimal 5 peserta (tidak mengikuti max_ticket_per_person)
  maxAnak: 4,
  maxPendamping: 2,
  batasUmurAnak: 15, // anak: maksimal 15 tahun (<= 15)
};

/** Kuota: dewasa memakai kuota Natal Umum; anak + pendamping anak memakai kuota Natal Anak (lihat utils/capacity.js). */
export const isAnak = (p) => p.category === 'anak';

export const CATEGORIES = ['dewasa', 'anak', 'pendamping'];
export const CATEGORY_LABEL = {
  dewasa: 'Natal Umum / Dewasa',
  anak: 'Natal Anak',
  pendamping: 'Pendamping Anak',
};

export const RELATIONS = {
  dewasa: ['Karyawan sendiri', 'Istri / suami', 'Orang tua', 'Anak', 'Saudara', 'Lainnya'],
  anak: ['Anak', 'Cucu', 'Keponakan', 'Adik', 'Lainnya'],
  pendamping: ['Karyawan sendiri', 'Istri / suami', 'Orang tua', 'Saudara', 'Pengasuh', 'Lainnya'],
};

export const isNatalAstraConcept = (concept) =>
  String(concept || '').trim().toLowerCase() === 'natal astra';

/** Event memakai form registrasi Natal (konsep Natal Astra + Natal Anak aktif). */
export const isNatalRegistration = (event) =>
  !!event && isNatalAstraConcept(event.event_concept) && Number(event.natal_anak_enabled) === 1;

const str = (v, max = 100) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const int = (v) => {
  const n = Number(String(v ?? '').trim());
  return Number.isInteger(n) ? n : NaN;
};

/**
 * Validasi + normalisasi daftar peserta.
 * @returns {{ error: string } | { participants: Array }}
 */
export function normalizeParticipants(raw, { max, registrantName }) {
  if (!Array.isArray(raw) || raw.length === 0) {
    return { error: 'Tambahkan minimal 1 peserta' };
  }
  if (raw.length > max) {
    return { error: `Maksimal ${max} peserta per pendaftaran` };
  }

  const out = [];
  for (let i = 0; i < raw.length; i++) {
    const p = raw[i] || {};
    const label = `Peserta ${i + 1}`;
    const category = CATEGORIES.includes(p.category) ? p.category : null;
    if (!category) return { error: `${label}: pilih kategori (Dewasa / Natal Anak / Pendamping)` };
    // Peserta pertama selalu pendaftar sendiri (orang dewasa).
    if (i === 0 && category === 'anak') {
      return { error: 'Pendaftar harus terdaftar sebagai Dewasa atau Pendamping Anak' };
    }

    const name = i === 0 ? str(registrantName) : str(p.name);
    if (name.length < 2) return { error: `${label}: nama lengkap wajib diisi` };

    const relation = i === 0 ? 'Karyawan sendiri' : str(p.relation, 50);
    if (!RELATIONS[category].includes(relation)) {
      return { error: `${label} (${name}): pilih hubungan dengan karyawan` };
    }

    const row = { name, category, relation, age: null, gender: null, details: null };

    // Umur & jenis kelamin hanya untuk Natal Anak.
    if (category === 'anak') {
      const age = int(p.age);
      if (Number.isNaN(age)) return { error: `${label} (${name}): umur wajib diisi dengan angka` };
      if (age < 0 || age > NATAL.batasUmurAnak) {
        return { error: `${name}: Natal Anak khusus usia maksimal ${NATAL.batasUmurAnak} tahun. Daftarkan sebagai Dewasa.` };
      }
      if (!['L', 'P'].includes(p.gender)) return { error: `${label} (${name}): pilih jenis kelamin` };
      row.age = age;
      row.gender = p.gender;
      const nickname = str(p.nickname, 50);
      if (!nickname) return { error: `${name}: nama panggilan wajib diisi` };
      row.details = JSON.stringify({
        nickname,
        allergies: str(p.allergies, 200) || null,
        special_needs: !!p.special_needs,
      });
    }

    out.push(row);
  }

  const count = (c) => out.filter((p) => p.category === c).length;
  const anak = count('anak');
  const pendamping = count('pendamping');
  if (anak > NATAL.maxAnak) return { error: `Maksimal ${NATAL.maxAnak} anak per pendaftaran` };
  if (pendamping > NATAL.maxPendamping) return { error: `Maksimal ${NATAL.maxPendamping} pendamping per pendaftaran` };
  if (pendamping && !anak) return { error: 'Pendamping hanya bisa didaftarkan jika ada anak yang ikut Natal Anak' };

  return { participants: out };
}

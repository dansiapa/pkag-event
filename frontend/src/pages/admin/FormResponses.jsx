import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { DownloadIcon, SearchIcon, TrashIcon } from '../../components/icons';
import { Card, Button, Loading, toast } from '../../components/ui';
import api from '../../utils/api';

// Halaman PENUH: View Respons sebuah form (menggantikan modal kecil),
// pola layout sama dengan halaman Data Pendaftaran.
export default function FormResponses() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [form, setForm] = useState(null);
  const [responses, setResponses] = useState({ responses: [], fields: [] });
  const [loading, setLoading] = useState(true);
  const [clearing, setClearing] = useState(false);
  const [search, setSearch] = useState('');

  useEffect(() => {
    let alive = true;
    Promise.all([
      api.get(`/forms/admin/${id}`),
      api.get(`/forms/${id}/responses`),
    ]).then(([fRes, rRes]) => {
      if (!alive) return;
      setForm(fRes.data.data);
      setResponses(rRes.data.data);
    }).catch(() => toast.error('Gagal memuat respons'))
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [id]);

  const allResponses = responses.responses || [];
  const fields = responses.fields || [];

  // Respons dianggap TIDAK LENGKAP (disembunyikan dari tabel & CSV) bila ada
  // field WAJIB (is_required) yang jawabannya kosong/null. Field heading/paragraph
  // dan field bersyarat (kondisional, condition_field_id terisi) TIDAK dihitung
  // karena belum tentu terisi/relevan untuk setiap responden.
  const isAnswerEmpty = (r, f) => {
    if (f.field_type === 'file') {
      const af = r.answer_files?.[f.id];
      return !af || (!af.name && !af.view_link && !af.drive_file_id);
    }
    const v = r.answers?.[f.id];
    return v === undefined || v === null || String(v).trim() === '';
  };
  const requiredFields = fields.filter(f =>
    f.is_required && f.field_type !== 'heading' && f.field_type !== 'paragraph' &&
    (f.condition_field_id === null || f.condition_field_id === undefined || f.condition_field_id === '')
  );
  const completeResponses = allResponses.filter(r => !requiredFields.some(f => isAnswerEmpty(r, f)));

  const filtered = completeResponses.filter(r => {
    const q = search.toLowerCase();
    if (!q) return true;
    const values = [
      new Date(r.submitted_at).toLocaleString(),
      ...fields.map(f => [
        r.answers?.[f.id],
        r.answer_files?.[f.id]?.name,
        r.answer_files?.[f.id]?.view_link,
      ]).flat()
    ];
    return values.some(v => String(v || '').toLowerCase().includes(q));
  });

  // Escape nilai untuk CSV (koma, kutip, newline)
  const csvCell = (val) => {
    const s = String(val ?? '');
    return (s.includes(',') || s.includes('"') || s.includes('\n')) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const isFileField = (f) => f.field_type === 'file';

  // Nilai untuk DITAMPILKAN di tabel. Beberapa field (checkbox/multi) disimpan
  // sebagai JSON string (mis. ["A","B"]); ubah jadi teks terbaca "A, B".
  // Juga normalkan "\n" literal menjadi newline asli agar whitespace-pre-wrap
  // menampilkannya dengan benar (mencegah sel terlihat "kosong").
  const displayAnswer = (val) => {
    if (val === undefined || val === null) return '';
    let s = String(val);
    const trimmed = s.trim();
    if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) s = parsed.map(v => String(v)).join(', ');
      } catch { /* biarkan apa adanya */ }
    }
    // Ubah escape literal \n / \r\n / \t menjadi karakter asli
    s = s.replace(/\\r\\n/g, '\n').replace(/\\n/g, '\n').replace(/\\t/g, '\t');
    return s;
  };
  // CSV: pakai data APA ADANYA (semua respons, tanpa filter lengkap & tanpa filter search).
  // Filter (respons tidak lengkap + kolom search) hanya untuk TAMPILAN depan/tabel.
  const exportCSV = () => {
    if (allResponses.length === 0) return;

    // Kolom HANYA mengikuti field form (+ nomor urut & waktu submit).
    // Field upload menghasilkan 2 kolom: Nama File + Link Drive.
    const headers = ['No',
      ...fields.map(f => isFileField(f)
        ? [`${f.label_id} (Nama File)`, `${f.label_id} (Link Google Drive)`]
        : f.label_id).flat().map(csvCell),
      'Submitted'];

    // Rows: APA ADANYA — semua respons tanpa filter
    const rows = allResponses.map((r, i) => {
      const row = [
        i + 1,
        ...fields.map(f => {
          // Field upload: keluarkan nama file + link Google Drive
          if (isFileField(f)) {
            const af = r.answer_files?.[f.id];
            return [csvCell(af?.name || af?.drive_file_id || ''), csvCell(af?.view_link || '')];
          }
          return [csvCell(r.answers?.[f.id] || '')];
        }).flat(),
        new Date(r.submitted_at).toLocaleString()
      ];
      return row.join(',');
    });

    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `form-responses-${(form?.title_id || 'export').replace(/\s+/g, '-')}-${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success('CSV exported');
  };

  const handleClear = async () => {
    const total = allResponses.length;
    if (!total) { toast.info('Tidak ada respons untuk dikosongkan'); return; }
    if (!confirm(`Kosongkan SEMUA respons form "${form?.title_id}"?\n\nTotal: ${total} respons.\nSemua jawaban akan dihapus PERMANEN dan tidak bisa dibatalkan!`)) return;
    setClearing(true);
    try {
      const res = await api.delete(`/forms/${id}/responses`);
      toast.success(res.data.message || 'Semua respons dikosongkan');
      const fresh = await api.get(`/forms/${id}/responses`);
      setResponses(fresh.data.data);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal mengosongkan respons');
    } finally {
      setClearing(false);
    }
  };

  if (loading) return <div className="flex justify-center py-20"><Loading size="lg" /></div>;

  return (
    <div className="animate-in">
      <div className="flex flex-wrap items-end justify-between gap-3 mb-6">
        <div>
          <button onClick={() => navigate('/admin/forms')} className="text-sm text-gray-500 hover:text-[#002B5C] mb-1">
            ← Kembali ke Daftar Form
          </button>
          <h1 className="text-2xl font-bold flex items-start gap-2 flex-wrap whitespace-pre-wrap break-words">
            Respons: {form?.title_id}
            <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${form?.is_active ? 'bg-green-100 text-green-700' : 'bg-gray-200 text-gray-500'}`}>
              {form?.is_active ? 'AKTIF' : 'NONAKTIF'}
            </span>
          </h1>
        </div>
        <div className="flex gap-2">
          <Button onClick={exportCSV} disabled={allResponses.length === 0}><DownloadIcon className="w-4 h-4 mr-2" />Export CSV</Button>
          <Button variant="danger" onClick={handleClear} loading={clearing} disabled={allResponses.length === 0} title="Hapus semua respons form ini">
            <TrashIcon className="w-4 h-4 mr-2" />Kosongkan Respons
          </Button>
        </div>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
        <Card className="p-4">
          <p className="text-2xl font-bold">{completeResponses.length}</p>
          <p className="text-sm text-gray-500">Total Response (Lengkap)</p>
        </Card>
        <Card className="p-4">
          <p className="text-2xl font-bold">{fields.length}</p>
          <p className="text-sm text-gray-500">Jumlah Kolom (Semua Field)</p>
        </Card>
        <Card className="p-4">
          <p className="text-2xl font-bold">{filtered.length}</p>
          <p className="text-sm text-gray-500">Hasil Filter</p>
        </Card>
      </div>
      {allResponses.length - completeResponses.length > 0 && (
        <p className="text-xs text-amber-600 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mb-4">
          {allResponses.length - completeResponses.length} respons tidak lengkap (ada field wajib kosong) disembunyikan dari tampilan depan (tetap ikut di Export CSV).
        </p>
      )}

      <div className="relative mb-4">
        <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
        <input
          type="text"
          placeholder="Cari nama, email, jawaban, nama file, atau link Drive..."
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="w-full pl-10 pr-4 py-2 border rounded-lg"
        />
      </div>

      {filtered.length === 0 ? <Card className="p-8 text-center text-gray-500">Tidak ada response yang cocok</Card> : (
        <Card className="overflow-auto max-h-[70vh]">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b sticky top-0">
              <tr>
                <th className="px-4 py-3 text-left font-medium">#</th>
                {fields.map(f => <th key={f.id} className="px-4 py-3 text-left font-medium whitespace-pre-wrap break-words align-top">{f.label_id}</th>)}
                <th className="px-4 py-3 text-left font-medium">Submitted</th>
              </tr>
            </thead>
            <tbody className="divide-y">{filtered.map((r, i) => (
              <tr key={r.id} className="hover:bg-gray-50 align-top">
                <td className="px-4 py-3 text-gray-500">{i + 1}</td>
                {fields.map(f => (
                  <td key={f.id} className="px-4 py-3 max-w-xs whitespace-pre-wrap break-words">
                    {r.answer_files?.[f.id] ? (
                      <div className="space-y-0.5">
                        <a href={r.answer_files[f.id].view_link} target="_blank" rel="noreferrer" className="text-blue-600 underline font-medium block break-all">
                          📎 {r.answer_files[f.id].name}
                        </a>
                        <a href={r.answer_files[f.id].view_link} target="_blank" rel="noreferrer" className="text-gray-400 text-xs break-all block">
                          {r.answer_files[f.id].view_link}
                        </a>
                      </div>
                    ) : (displayAnswer(r.answers?.[f.id]) || '-')}
                  </td>
                ))}
                <td className="px-4 py-3 text-gray-500 whitespace-nowrap">{new Date(r.submitted_at).toLocaleString()}</td>
              </tr>
            ))}</tbody>
          </table>
        </Card>
      )}
    </div>
  );
}

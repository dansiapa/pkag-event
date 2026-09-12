import { useState, useEffect, useRef } from 'react';
import { useOutletContext } from 'react-router-dom';
import { PlusIcon, TrashIcon } from '../../components/icons';
import { Card, Button, Modal, Input, Loading, toast } from '../../components/ui';
import api from '../../utils/api';
import { compressImage } from '../../utils/imageCompressor';

export default function AdminGallery() {
  const { isAdmin } = useOutletContext() || {};
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState('');
  const [form, setForm] = useState({ title_id: '', title_en: '', description_id: '', description_en: '' });
  const fileRef = useRef();

  const fetchGallery = () => {
    api.get('/gallery/admin')
      .then(res => setItems(res.data.data || []))
      .catch(() => toast.error('Gagal memuat galeri'))
      .finally(() => setLoading(false));
  };

  useEffect(() => { fetchGallery(); }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const file = fileRef.current?.files[0];
    if (!file) { toast.error('Pilih gambar terlebih dahulu'); return; }

    setUploading(true);
    setUploadProgress('Mengompresi gambar...');

    try {
      // Compress image if larger than 1MB
      let imageToUpload = file;
      if (file.size > 1024 * 1024) {
        const compressedBlob = await compressImage(file, {
          maxWidth: 1920,
          maxHeight: 1080,
          quality: 0.85,
          maxSizeMB: 4
        });
        imageToUpload = new File([compressedBlob], file.name, { type: compressedBlob.type });
        console.log(`Compressed: ${(file.size/1024/1024).toFixed(2)}MB -> ${(imageToUpload.size/1024/1024).toFixed(2)}MB`);
      }

      setUploadProgress('Mengupload...');

      const formData = new FormData();
      formData.append('image', imageToUpload);
      formData.append('title_id', form.title_id);
      formData.append('title_en', form.title_en);
      formData.append('description_id', form.description_id);
      formData.append('description_en', form.description_en);

      await api.post('/gallery', formData, { headers: { 'Content-Type': 'multipart/form-data' } });
      toast.success('Gambar diupload');
      setShowModal(false);
      setForm({ title_id: '', title_en: '', description_id: '', description_en: '' });
      fetchGallery();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Upload gagal');
    } finally {
      setUploading(false);
      setUploadProgress('');
    }
  };

  const handleDelete = async (id) => {
    if (!confirm('Hapus gambar ini?')) return;
    try {
      await api.delete(`/gallery/${id}`);
      toast.success('Gambar dihapus');
      fetchGallery();
    } catch { toast.error('Gagal menghapus'); }
  };

  if (loading) return <div className="flex justify-center py-20"><Loading size="lg" /></div>;

  return (
    <div className="animate-in">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">Galeri</h1>
        {isAdmin && (
          <Button onClick={() => setShowModal(true)}><PlusIcon className="w-4 h-4 mr-2" />Tambah Foto</Button>
        )}
      </div>

      {items.length === 0 ? (
        <Card className="p-12 text-center text-gray-500">
          <p>Belum ada foto. Tambah foto untuk ditampilkan di landing page.</p>
        </Card>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {items.map((item) => (
            <div key={item.id} className="relative group aspect-square rounded-xl overflow-hidden bg-gray-100">
              <img src={item.image_path} alt={item.title_en || item.title_id} className="w-full h-full object-cover" />
              {isAdmin && (
                <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                  <Button variant="danger" size="sm" onClick={() => handleDelete(item.id)}><TrashIcon className="w-4 h-4" /></Button>
                </div>
              )}
              {(item.title_en || item.title_id) && (
                <div className="absolute bottom-0 left-0 right-0 p-2 bg-gradient-to-t from-black/70 to-transparent">
                  <p className="text-white text-sm truncate">{item.title_en || item.title_id}</p>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <Modal isOpen={showModal} onClose={() => setShowModal(false)} title="Tambah Foto">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-2">Gambar</label>
            <input ref={fileRef} type="file" accept="image/*" required
              className="w-full px-4 py-3 border-2 border-dashed border-gray-200 rounded-lg" />
            <p className="text-xs text-gray-500 mt-1">Gambar akan otomatis dikompres jika lebih dari 1MB</p>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Input label="Judul (ID)" value={form.title_id} onChange={e => setForm({ ...form, title_id: e.target.value })} />
            <Input label="Judul (EN)" value={form.title_en} onChange={e => setForm({ ...form, title_en: e.target.value })} />
          </div>
          <div className="flex justify-end gap-3 pt-4">
            <Button type="button" variant="secondary" onClick={() => setShowModal(false)}>Batal</Button>
            <Button type="submit" loading={uploading}>
              {uploading ? uploadProgress || 'Mengupload...' : 'Upload'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

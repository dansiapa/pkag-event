import SiteShell from '../../site/SiteShell';
import { PageSections, GallerySection } from '../../site/sections';

/**
 * Halaman Galeri lengkap. Judul/section di atasnya diatur di
 * Admin → Tampilan Website → Galeri; grid foto selalu tampil di bawahnya.
 * Foto diambil langsung dari CDN Google (lh3), tanpa melewati server.
 */
export default function Gallery() {
  return (
    <SiteShell title="Gallery">
      <PageSections page="gallery" />
      <GallerySection s={{}} full />
    </SiteShell>
  );
}

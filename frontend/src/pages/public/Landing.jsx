import SiteShell from '../../site/SiteShell';
import { PageSections } from '../../site/sections';

// Beranda: isi & urutan section diatur di Admin → Tampilan Website → Beranda.
export default function Landing() {
  return (
    <SiteShell>
      <PageSections page="home" />
    </SiteShell>
  );
}

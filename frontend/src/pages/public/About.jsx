import SiteShell from '../../site/SiteShell';
import { PageSections } from '../../site/sections';

// Get to Know PKAG: diatur di Admin → Tampilan Website → Get to Know PKAG.
export default function About() {
  return (
    <SiteShell title="Get to Know PKAG">
      <PageSections page="about" />
    </SiteShell>
  );
}

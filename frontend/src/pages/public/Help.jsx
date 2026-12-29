import SiteShell from '../../site/SiteShell';
import { PageSections } from '../../site/sections';

// Help & Support (FAQ, kontak): diatur di Admin → Tampilan Website → Help & Support.
export default function Help() {
  return (
    <SiteShell title="Help & Support">
      <PageSections page="help" />
    </SiteShell>
  );
}

import { LATER_NAV_ITEMS } from '@/lib/navigation';
import { ComingSoonView } from './ComingSoonView';

export function generateStaticParams() {
  return LATER_NAV_ITEMS.map((item) => ({ feature: item.slug }));
}

export default async function ComingSoonPage({ params }: { params: Promise<{ feature: string }> }) {
  const { feature } = await params;
  return <ComingSoonView slug={feature} />;
}

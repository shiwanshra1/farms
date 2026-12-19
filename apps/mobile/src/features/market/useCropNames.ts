import { useEffect, useState } from 'react';
import { fallbackChain } from '@anvaddya/i18n';
import type { ContentBundle } from '@anvaddya/shared';
import { useT } from '@/i18n/context';
import { loadContent } from '@/features/content/api';
import { localName } from '@/features/farm/farm';

/** Crop names from the cached content bundle (0 reads), and the crop list for "Another crop". */
export function useCropNames(): { crops: ContentBundle['crops']; cropName: (id: string) => string | null } {
  const { lang } = useT();
  const chain = fallbackChain(lang);
  const [crops, setCrops] = useState<ContentBundle['crops']>([]);
  useEffect(() => {
    loadContent().then(
      (c) => setCrops(c.bundle.crops),
      () => setCrops([]),
    );
  }, []);
  return {
    crops,
    cropName: (id) => {
      const c = crops.find((x) => x.id === id);
      return c ? localName(c.name, chain) : null;
    },
  };
}

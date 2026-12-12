'use client';

import { useSearchParams } from 'next/navigation';
import * as React from 'react';
import { FarmerDetailView } from '@/features/farmers/components/FarmerDetailView';

function FarmerDetailQueryBridge() {
  const params = useSearchParams();
  const id = params.get('id') ?? '';
  return <FarmerDetailView farmerId={id} />;
}

export default function FarmerDetailPage() {
  return (
    <React.Suspense fallback={null}>
      <FarmerDetailQueryBridge />
    </React.Suspense>
  );
}

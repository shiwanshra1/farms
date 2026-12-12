'use client';

import * as React from 'react';
import { RoleGuard } from '@/components/auth/RoleGuard';
import { ConsoleShell } from '@/components/layout/ConsoleShell';

export default function ConsoleGroupLayout({ children }: { children: React.ReactNode }) {
  return (
    <RoleGuard>
      <ConsoleShell>{children}</ConsoleShell>
    </RoleGuard>
  );
}

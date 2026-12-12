import type { Metadata } from 'next';
import * as React from 'react';
import { ConsoleProviders } from '@/components/providers/ConsoleProviders';
import './globals.css';

export const metadata: Metadata = {
  title: 'Anvaddya Farms — Operations Console',
  description: 'Admin and zone manager operations console for Anvaddya Farms',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <ConsoleProviders>{children}</ConsoleProviders>
      </body>
    </html>
  );
}

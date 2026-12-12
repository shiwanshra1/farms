import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  output: 'export',
  images: {
    unoptimized: true,
  },
  transpilePackages: [
    '@anvaddya/shared',
    '@anvaddya/tokens',
    '@anvaddya/i18n',
    '@anvaddya/content',
  ],
};

export default nextConfig;

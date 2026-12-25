import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'PHOTOASMS',
    short_name: 'PHOTOASMS',
    description: 'Bulk SMS for Tanzanian businesses',
    start_url: '/app',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#01326A',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    ],
  };
}

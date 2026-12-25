import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'TripIntel', short_name: 'TripIntel', description: 'Plan a trip that fits your budget, with real trains and days that work.',
    id: '/', start_url: '/', display: 'standalone', background_color: '#000000', theme_color: '#000000', categories: ['travel'],
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-mask.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }
}

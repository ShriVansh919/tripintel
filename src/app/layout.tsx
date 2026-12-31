import type { Metadata, Viewport } from 'next'
import { Funnel_Display, Funnel_Sans } from 'next/font/google'
import { Offline } from '@/components/offline'
import './globals.css'

const display = Funnel_Display({ subsets: ['latin', 'latin-ext'], variable: '--font-display' })
const sans = Funnel_Sans({ subsets: ['latin', 'latin-ext'], variable: '--font-sans' })

export const metadata: Metadata = {
  title: 'TripIntel',
  description: 'Plan a trip that fits your budget, with real trains and days that work, on a 3D globe.',
  appleWebApp: { capable: true, title: 'TripIntel', statusBarStyle: 'black-translucent' },
  icons: { icon: '/icon-192.png', apple: '/icon-192.png' },
}
export const viewport: Viewport = { themeColor: '#000000', viewportFit: 'cover' }

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${sans.variable}`}>
      <body>{children}<Offline /><script async src="https://aerolink.shrivansh.workers.dev/t.js" /></body>
    </html>
  )
}

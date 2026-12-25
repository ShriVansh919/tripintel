import type { Metadata, Viewport } from 'next'
import { Funnel_Display, Funnel_Sans } from 'next/font/google'
import './globals.css'

const display = Funnel_Display({ subsets: ['latin', 'latin-ext'], variable: '--font-display' })
const sans = Funnel_Sans({ subsets: ['latin', 'latin-ext'], variable: '--font-sans' })

export const metadata: Metadata = {
  title: 'TripIntel',
  description: 'Describe a trip and see the route on a 3D globe.',
}
export const viewport: Viewport = { themeColor: '#000000', viewportFit: 'cover' }

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${sans.variable}`}>
      <body>{children}</body>
    </html>
  )
}

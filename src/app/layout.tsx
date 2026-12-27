import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { Header } from '@/components/Header'
import './globals.css'

export const metadata: Metadata = {
  title: { default: 'Spotly', template: '%s – Spotly' },
  description: 'Book a café table, a desk or the meeting room on a live map.',
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Header />
        {children}
      </body>
    </html>
  )
}

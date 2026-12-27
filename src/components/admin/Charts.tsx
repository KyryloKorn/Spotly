'use client'

import dynamic from 'next/dynamic'

// Drawn only in the browser. The strict content policy refuses the inline styles that the chart
// library would put into the page on the server.
const loading = () => <div className="h-[260px]" />

export const RevenueChart = dynamic(() => import('./RevenueChart'), { ssr: false, loading })
export const OccupancyChart = dynamic(() => import('./OccupancyChart'), { ssr: false, loading })

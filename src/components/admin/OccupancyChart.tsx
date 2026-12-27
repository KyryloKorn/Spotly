'use client'

import { Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { axisTicks, chartColors, Tip } from './chart-parts'

export type OccupancyDay = { day: string; label: string; share: number | null; text: string; bookings: number }

export default function OccupancyChart({ days, today }: { days: OccupancyDay[]; today: string }) {
  const ticks = axisTicks(Math.max(0.1, ...days.map(({ share }) => share ?? 0)))
  return (
    <ResponsiveContainer width="100%" height={260}>
      <BarChart data={days} margin={{ top: 22, right: 0, bottom: 0, left: 0 }} accessibilityLayer>
        <CartesianGrid vertical={false} stroke={chartColors.grid} />
        <XAxis
          dataKey="day" tickFormatter={(day: string) => String(Number(day.slice(8)))} interval={0}
          tick={{ fill: chartColors.text, fontSize: 13 }} axisLine={{ stroke: chartColors.grid }} tickLine={false}
        />
        <YAxis
          width={44} tickFormatter={(share: number) => `${Number((share * 100).toFixed(1))}%`} tick={{ fill: chartColors.text, fontSize: 13 }}
          axisLine={false} tickLine={false} ticks={ticks} domain={[0, ticks.at(-1) ?? 1]}
        />
        <Tooltip
          cursor={{ fill: chartColors.hover }} isAnimationActive={false}
          content={({ active, payload }) => {
            const day = payload?.[0]?.payload as OccupancyDay | undefined
            return active && day
              ? <Tip title={day.label} rows={[['Booked', day.text], ['Bookings', String(day.bookings)]]} />
              : null
          }}
        />
        <ReferenceLine
          x={today} stroke={chartColors.text} strokeWidth={1.5} strokeDasharray="6 4"
          label={{ value: 'Today', position: 'top', fill: chartColors.text, fontSize: 13 }}
        />
        <Bar dataKey="share" fill={chartColors.first} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  )
}

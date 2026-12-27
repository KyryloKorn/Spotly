'use client'

import { Bar, BarChart, BarStack, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { Overview } from '@/lib/admin'
import { formatMoney } from '@/lib/messages'
import { formatMonth } from '@/lib/time'
import { axisTicks, chartColors, Tip } from './chart-parts'

type Month = Overview['months'][number]

export default function RevenueChart({ months, currency }: { months: Month[]; currency: string }) {
  // At least 40 euros, so an empty year does not look broken.
  const ticks = axisTicks(Math.max(4000, ...months.map(({ bookings, memberships }) => bookings + memberships)))
  const money = (cents: number) => formatMoney(cents, currency)
  return (
    <ResponsiveContainer width="100%" height={260}>
      <BarChart data={months} margin={{ top: 8, right: 0, bottom: 0, left: 0 }} accessibilityLayer>
        <CartesianGrid vertical={false} stroke={chartColors.grid} />
        <XAxis
          dataKey="month" tickFormatter={(month: string) => formatMonth(month).slice(0, 3)}
          tick={{ fill: chartColors.text, fontSize: 13 }} axisLine={{ stroke: chartColors.grid }} tickLine={false}
        />
        <YAxis
          width={56} tickFormatter={money} tick={{ fill: chartColors.text, fontSize: 13 }} axisLine={false} tickLine={false}
          ticks={ticks} domain={[0, ticks.at(-1) ?? 0]}
        />
        <Tooltip
          cursor={{ fill: chartColors.hover }} isAnimationActive={false}
          content={({ active, payload }) => {
            const month = payload?.[0]?.payload as Month | undefined
            return active && month ? (
              <Tip title={formatMonth(month.month)} rows={[
                ['Kept', money(month.bookings + month.memberships)],
                ['Bookings', money(month.bookings), chartColors.first],
                ['Memberships', money(month.memberships), chartColors.second],
                ['Returned', money(month.refunded)],
              ]} />
            ) : null
          }}
        />
        <BarStack stackId="money" radius={[4, 4, 0, 0]}>
          <Bar dataKey="bookings" name="Bookings" fill={chartColors.first} stroke="#fff" strokeWidth={1} maxBarSize={24} isAnimationActive={false} />
          <Bar dataKey="memberships" name="Memberships" fill={chartColors.second} stroke="#fff" strokeWidth={1} maxBarSize={24} isAnimationActive={false} />
        </BarStack>
      </BarChart>
    </ResponsiveContainer>
  )
}

export const chartColors = { first: '#17805f', second: '#c98500', grid: '#cbd6d0', text: '#52635b', hover: '#edf2ef' }

/** Round numbers for the axis, from zero to just above the highest value. */
export function axisTicks(highest: number): number[] {
  const rough = highest / 4
  const size = 10 ** Math.floor(Math.log10(rough))
  const step = ([1, 2, 2.5, 5, 10].find((factor) => factor * size >= rough) ?? 10) * size
  return Array.from({ length: Math.ceil(highest / step) + 1 }, (_, i) => i * step)
}

export function Swatch({ color }: { color: string }) {
  return <svg viewBox="0 0 12 12" className="inline-block size-3 shrink-0" aria-hidden="true"><rect width="12" height="12" rx="3" fill={color} /></svg>
}

type Row = [name: string, value: string, color?: string]

export function Tip({ title, rows }: { title: string; rows: Row[] }) {
  return (
    <div className="rounded-lg border border-fog bg-white px-4 py-3 text-sm shadow-lg">
      <p className="font-semibold">{title}</p>
      <dl className="mt-1 space-y-0.5">
        {rows.map(([name, value, color]) => (
          <div key={name} className="flex items-center justify-between gap-6">
            <dt className="flex items-center gap-2 text-slate">{color && <Swatch color={color} />}{name}</dt>
            <dd className="font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

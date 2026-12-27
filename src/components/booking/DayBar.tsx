import { formatTime, localTime } from '@/lib/time'
import type { Taken } from '@/lib/venue'

type Props = {
  opens: number
  closes: number
  taken: Taken[]
  chosen: { start: number; minutes: number } | null
  /** The chosen time is only outlined when it cannot be booked, so taken times stay visible. */
  free: boolean
  timeZone: string
}

/** The whole day of one place: taken times and the chosen time between them. */
export function DayBar({ opens, closes, taken, chosen, free, timeZone }: Props) {
  const width = closes - opens
  const busy = taken.map((time) => {
    const start = localTime(new Date(time.starts_at), timeZone).minutes
    const minutes = (Date.parse(time.ends_at) - Date.parse(time.starts_at)) / 60_000
    return { start, minutes }
  })
  const hours: number[] = []
  for (let time = Math.ceil(opens / 120) * 120; time <= closes; time += 120) hours.push(time)
  const text = busy.length === 0
    ? 'Free all day'
    : `Taken ${busy.map(({ start, minutes }) => `${formatTime(start)} to ${formatTime(start + minutes)}`).join(', ')}`

  return (
    <figure>
      <svg viewBox={`-26 0 ${width + 52} 104`} className="w-full" role="img" aria-label={text}>
        <defs>
          <pattern id="busy" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="14" height="14" className="fill-fog" />
            <rect width="6" height="14" className="fill-slate/40" />
          </pattern>
        </defs>
        <rect y="8" width={width} height="44" rx="8" className="fill-mint" />
        {busy.map(({ start, minutes }) => (
          <rect key={start} x={start - opens} y="8" width={minutes} height="44" fill="url(#busy)" />
        ))}
        {chosen && (
          <rect x={chosen.start - opens} y="4" width={chosen.minutes} height="52" rx="6" className={`stroke-ink ${free ? 'fill-sun' : 'fill-none'}`} strokeWidth="4" />
        )}
        {hours.map((time) => (
          <text key={time} x={time - opens} y="96" textAnchor="middle" fontSize="36" className="fill-slate">{time / 60}</text>
        ))}
      </svg>
      <figcaption className="mt-1 text-sm text-slate">{text}</figcaption>
    </figure>
  )
}

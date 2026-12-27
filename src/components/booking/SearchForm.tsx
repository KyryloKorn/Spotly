import { Icon, type IconName } from '@/components/Icon'
import { formatLength, formatTime, isDate } from '@/lib/time'
import { filters, type Filter, type Wish } from '@/lib/venue'

const chips: Record<Filter, { name: string; icon: IconName }> = {
  window: { name: 'Window side', icon: 'window' },
  power: { name: 'Power outlet', icon: 'power' },
  quiet: { name: 'Quiet zone', icon: 'quiet' },
  group: { name: 'For groups', icon: 'group' },
}

type Props = {
  wish: Wish
  dates: { first: string; last: string }
  times: number[]
  lengths: number[]
  maxGuests: number
  chosen: Filter[]
  onChange: (part: Partial<Wish>) => void
  onFilter: (chosen: Filter[]) => void
}

export function SearchForm({ wish, dates, times, lengths, maxGuests, chosen, onChange, onFilter }: Props) {
  const label = 'grid gap-1.5 text-sm font-semibold'
  const field = 'field font-normal'
  return (
    <form onSubmit={(event) => event.preventDefault()} aria-label="When and how many">
      <div className="grid grid-cols-2 gap-3 sm:max-lg:grid-cols-4">
        <label className={label}>
          Date
          <input
            type="date" className={field} value={wish.date} min={dates.first} max={dates.last} required
            onChange={(event) => isDate(event.target.value) && onChange({ date: event.target.value })}
          />
        </label>
        <label className={label}>
          People
          <select className={field} value={wish.guests} onChange={(event) => onChange({ guests: Number(event.target.value) })}>
            {Array.from({ length: maxGuests }, (_, i) => i + 1).map((count) => <option key={count}>{count}</option>)}
          </select>
        </label>
        <label className={label}>
          From
          <select
            className={field} value={wish.start ?? ''} disabled={times.length === 0}
            onChange={(event) => onChange({ start: Number(event.target.value) })}
          >
            {times.length === 0 && <option value="">–</option>}
            {times.map((time) => <option key={time} value={time}>{formatTime(time)}</option>)}
          </select>
        </label>
        <label className={label}>
          For
          <select className={field} value={wish.minutes} onChange={(event) => onChange({ minutes: Number(event.target.value) })}>
            {lengths.map((length) => <option key={length} value={length}>{formatLength(length)}</option>)}
          </select>
        </label>
      </div>
      <div role="group" aria-label="What the place should have" className="mt-4 flex flex-wrap gap-2">
        {filters.map((filter) => {
          const active = chosen.includes(filter)
          return (
            <button
              key={filter} type="button" aria-pressed={active}
              onClick={() => onFilter(active ? chosen.filter((other) => other !== filter) : [...chosen, filter])}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-fog bg-white px-3 text-sm transition-colors hover:border-pine aria-pressed:border-pine aria-pressed:bg-mint aria-pressed:font-semibold"
            >
              <Icon name={chips[filter].icon} />{chips[filter].name}
            </button>
          )
        })}
      </div>
    </form>
  )
}

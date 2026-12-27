import type { SpotView } from './FloorMap'

const badges: Record<SpotView['state'], string> = {
  free: 'bg-mint text-ink',
  taken: 'bg-fog text-ink',
  unsuitable: 'border border-dashed border-slate/60 text-slate',
  mine: 'bg-pine text-white',
}

type Props = { views: SpotView[]; selectedId: number | null; onSelect: (id: number) => void }

export function SpotList({ views, selectedId, onSelect }: Props) {
  const order = { mine: 0, free: 1, taken: 2, unsuitable: 3 }
  const sorted = views.toSorted((a, b) => order[a.state] - order[b.state] || a.spot.id - b.spot.id)
  return (
    <ul className="divide-y divide-fog overflow-hidden rounded-xl bg-white">
      {sorted.map(({ spot, state, note }) => (
        <li key={spot.id}>
          <button
            type="button"
            aria-pressed={spot.id === selectedId}
            onClick={() => onSelect(spot.id)}
            className="flex w-full items-center gap-4 px-4 py-3 text-left -outline-offset-2 hover:bg-paper aria-pressed:bg-sun"
          >
            <span className="font-semibold">{spot.name}</span>
            <span className={spot.id === selectedId ? 'text-ink' : 'text-slate'}>
              {spot.seats === 1 ? '1 seat' : `${spot.seats} seats`}
            </span>
            <span className={`ml-auto rounded-full px-3 py-1 text-sm font-semibold ${badges[state]}`}>{note}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}

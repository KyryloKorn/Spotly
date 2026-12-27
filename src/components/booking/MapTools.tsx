import { Icon, type IconName } from '@/components/Icon'

export type MapView = 'room' | 'map' | 'list'
export const lastZoom = 2

const views: [MapView, string, IconName][] = [['room', '3D plan', 'room'], ['map', '2D map', 'map'], ['list', 'List', 'list']]
const legend = [
  ['Free', 'border-pine bg-mint'], ['Taken', 'border-slate/60 bg-slate/30'],
  ['Does not fit', 'border-dashed border-slate/70 bg-white'], ['Chosen', 'border-ink/60 bg-sun'],
] as const

type Props = { view: MapView; onView: (view: MapView) => void; zoom: number; onZoom: (zoom: number) => void }

export function MapTools({ view, onView, zoom, onZoom }: Props) {
  const card = 'rounded-xl border border-fog bg-white shadow-sm'
  const zoomButton = 'grid size-10 place-items-center hover:bg-paper disabled:text-fog'
  return (
    <div className="flex flex-col items-end gap-2.5 px-4 pb-4 lg:absolute lg:right-5 lg:bottom-5 lg:p-0">
      <div className="flex w-full items-end justify-between gap-2.5 lg:w-auto lg:justify-end">
        <div role="group" aria-label="How to show the places" className={`${card} flex p-1`}>
          {views.map(([name, text, icon]) => (
            <button
              key={name} type="button" aria-pressed={view === name} onClick={() => onView(name)}
              className="flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm text-slate hover:text-ink aria-pressed:bg-mint/60 aria-pressed:font-semibold aria-pressed:text-pine"
            >
              <Icon name={icon} />{text}
            </button>
          ))}
        </div>
        {view !== 'list' && (
          <div role="group" aria-label="Zoom" className={`${card} overflow-hidden`}>
            <button type="button" aria-label="Zoom in" disabled={zoom === lastZoom} onClick={() => onZoom(zoom + 1)} className={`${zoomButton} border-b border-fog`}><Icon name="plus" /></button>
            <button type="button" aria-label="Zoom out" disabled={zoom === 0} onClick={() => onZoom(zoom - 1)} className={zoomButton}><Icon name="minus" /></button>
          </div>
        )}
      </div>
      {view !== 'list' && (
        <ul className={`${card} flex flex-wrap gap-x-4 gap-y-1 px-4 py-2 text-sm`}>
          {legend.map(([name, look]) => (
            <li key={name} className="flex items-center gap-2"><span className={`size-4 rounded border-2 ${look}`} />{name}</li>
          ))}
        </ul>
      )}
    </div>
  )
}

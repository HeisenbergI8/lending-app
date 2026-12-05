import Link from 'next/link'
import { ChevronDown } from 'lucide-react'

import { ActionForm } from '@/components/forms.tsx'
import { Money } from '@/components/money.tsx'
import { markerTones } from '@/lib/marker-colors.ts'
import { cn } from '@/lib/utils'
import { removeAdvanceMarker } from '@/server/lenders/marker-actions.ts'
import { type AdvanceMarkerView } from '@/server/lenders/markers.ts'

/**
 * The advance markers above "Out with" (decisions.md, 11). One card per open
 * marker: how much is back, how much the loans do not cover, and, opened, its
 * loans with "Show only these loans" and "Remove marker". Closed markers fold
 * into one line underneath, so they stop competing with the open ones.
 *
 * <details> rather than client state: opening a card is the browser's own job,
 * works before any script loads, and keeps this a server component.
 */
export function AdvanceMarkerCards({
  markers,
  focused,
  focusHref,
}: {
  markers: AdvanceMarkerView[]
  /** The marker the list is narrowed to, if any. */
  focused: string | null
  /** This page with the list narrowed to one marker (or to none). */
  focusHref: (markerId: string | null) => string
}) {
  const open = markers.filter((marker) => !marker.progress.closed)
  const closed = markers.filter((marker) => marker.progress.closed)
  if (markers.length === 0) return null

  return (
    <div className="space-y-2">
      {open.length > 0 ? (
        <div className={cn('grid gap-2', open.length > 1 && 'sm:grid-cols-2')}>
          {open.map((marker) => {
            const tones = markerTones(marker.colorHex)
            const isFocused = focused === marker.id
            return (
              <details
                key={marker.id}
                open={isFocused}
                className={cn('group rounded-2xl ring-1', isFocused && 'ring-2')}
                style={{ background: tones.tint, ['--tw-ring-color' as string]: isFocused ? tones.dot : tones.line }}
              >
                <summary className="cursor-pointer list-none p-3.5 [&::-webkit-details-marker]:hidden">
                  <span className="flex items-center justify-between gap-3">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="size-2.5 shrink-0 rounded-full" style={{ background: tones.dot }} aria-hidden />
                      <span className="truncate text-sm font-semibold">{marker.name}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5">
                      <span className="text-sm font-semibold" style={{ color: tones.ink }}>
                        {marker.progress.percent}%
                      </span>
                      <ChevronDown className="text-muted-foreground size-4 transition-transform group-open:rotate-180" aria-hidden />
                    </span>
                  </span>
                  <span className="bg-foreground/10 mt-2.5 block h-2 overflow-hidden rounded-full" aria-hidden>
                    <span
                      className="block h-full rounded-full"
                      style={{ width: `${marker.progress.percent}%`, background: tones.dot }}
                    />
                  </span>
                  <span className="mt-2 flex flex-wrap justify-between gap-x-3 gap-y-0.5 text-xs">
                    <span className="text-muted-foreground">
                      <Money amount={marker.progress.back} variant="display" className="text-foreground font-semibold" /> back of{' '}
                      <Money amount={marker.target} variant="display" />
                    </span>
                    {marker.progress.notCovered > 0 ? (
                      <span className="text-status-critical font-semibold">
                        <Money amount={marker.progress.notCovered} variant="display" /> not covered
                      </span>
                    ) : (
                      <span className="text-status-good font-semibold">Fully covered</span>
                    )}
                  </span>
                </summary>

                <div className="space-y-2 px-3.5 pb-3.5">
                  {marker.note ? <p className="text-muted-foreground text-xs">{marker.note}</p> : null}
                  <ul className="space-y-1">
                    {marker.loans.map((part) => (
                      <li key={part.loanId} className="flex justify-between gap-3 text-sm">
                        <span className="truncate">{part.borrowerName}</span>
                        <span className="text-muted-foreground shrink-0 text-xs">
                          <Money amount={part.back} variant="display" className="text-foreground" /> of{' '}
                          <Money amount={part.amount} variant="display" />
                        </span>
                      </li>
                    ))}
                  </ul>
                  <div className="flex flex-wrap items-start gap-2 pt-1">
                    <Link
                      href={focusHref(isFocused ? null : marker.id)}
                      scroll={false}
                      className="bg-card inline-flex min-h-9 items-center rounded-lg px-3 text-sm font-medium ring-1"
                      style={{ color: tones.ink, ['--tw-ring-color' as string]: tones.line }}
                    >
                      {isFocused ? 'Show all loans' : 'Show only these loans'}
                    </Link>
                    <RemoveMarker marker={marker} />
                  </div>
                </div>
              </details>
            )
          })}
        </div>
      ) : null}

      {closed.length > 0 ? (
        <details className="group text-xs">
          <summary className="text-muted-foreground cursor-pointer list-none [&::-webkit-details-marker]:hidden">
            {closed.length === 1 ? '1 marker' : `${closed.length} markers`} paid back and closed:{' '}
            {closed.map((marker) => marker.name).join(', ')}
            <ChevronDown className="ml-1 inline size-3.5 transition-transform group-open:rotate-180" aria-hidden />
          </summary>
          <ul className="mt-2 space-y-1.5">
            {closed.map((marker) => (
              <li key={marker.id} className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  <span className="size-2 rounded-full" style={{ background: marker.colorHex }} aria-hidden />
                  {marker.name} · <Money amount={marker.progress.back} variant="display" /> back
                </span>
                <RemoveMarker marker={marker} />
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  )
}

function RemoveMarker({ marker }: { marker: AdvanceMarkerView }) {
  return (
    <ActionForm
      action={removeAdvanceMarker}
      sound="trash"
      values={{ markerId: marker.id }}
      variant="ghost"
      size="sm"
      buttonClassName="text-status-critical"
      confirm={{
        title: `Remove ${marker.name}?`,
        body: 'The loans and the money stay exactly as they are. Only the marker and its colour go.',
        action: 'Remove marker',
      }}
    >
      Remove marker
    </ActionForm>
  )
}

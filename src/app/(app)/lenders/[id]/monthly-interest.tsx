import { BarChart3, ChevronDown } from 'lucide-react'

import { Money } from '@/components/money.tsx'
import { IconChip } from '@/components/stat-tile.tsx'
import { centavos } from '@/lib/money/centavos.ts'
import type { MonthInterest } from '@/server/lenders/queries.ts'

/**
 * Interest earned, month by month, with the Admin's own money and the cut
 * apart (an Admin asked for it, 2026-12-08: "how much galing sa cut, sa own
 * capital").
 *
 * WHAT EACH FIGURE IS: the Interest earned card's figure for that month, in its
 * two halves (interestSplitIn in server/lenders/queries.ts). So it is earned,
 * spread over the days each loan ran, NOT cash collected that month, and the
 * note says so. "Own money" is earningsCentavos on this pot's own funding rows;
 * "Cut" is adminCutCentavos on every OTHER funder's row, the Admin pot only.
 * Own + cut = the month's total, always, because the total is their sum.
 *
 * Newest month first, the last six open and the rest behind a disclosure: the
 * question is nearly always "last month" or "this month".
 */

const monthFormat = new Intl.DateTimeFormat('en-PH', { month: 'short', year: 'numeric' })
const SHOWN = 6

export function MonthlyInterest({ months, isSelf }: { months: MonthInterest[]; isSelf: boolean }) {
  if (months.length === 0) return null

  const newestFirst = [...months].reverse()
  const own = centavos(months.reduce((sum, m) => sum + m.own, 0))
  const cut = centavos(months.reduce((sum, m) => sum + m.cut, 0))
  const total = centavos(own + cut)
  const span = months.length === 1 ? 'this month' : `the last ${months.length} months`

  return (
    <section className="bg-card space-y-4 rounded-2xl p-4 ring-1 ring-border/70 shadow-rest sm:p-5">
      <div className="flex items-start gap-3">
        <IconChip icon={BarChart3} tint="violet" />
        <div className="min-w-0">
          <h2 className="text-base font-semibold tracking-tight">Interest earned by month</h2>
          <p className="text-muted-foreground text-sm">
            {isSelf ? 'From the Admin’s own money, and from the cut.' : 'What this pot’s money earned each month.'}
          </p>
        </div>
      </div>

      {/* The whole span first, so the months below read as parts of it. */}
      <div className="bg-muted/40 space-y-2 rounded-xl p-3">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-muted-foreground text-xs">Total, {span}</span>
          <Money amount={total} variant="display" className="text-lg font-semibold" />
        </div>
        {isSelf ? (
          <>
            <SplitBar own={own} cut={cut} />
            <Legend own={own} cut={cut} />
          </>
        ) : null}
      </div>

      <ul className="divide-border/60 divide-y">
        {newestFirst.slice(0, SHOWN).map((month) => (
          <MonthRow key={month.month.toISOString()} month={month} isSelf={isSelf} />
        ))}
      </ul>

      {newestFirst.length > SHOWN ? (
        <details className="group">
          <summary className="text-muted-foreground hover:text-foreground inline-flex min-h-9 cursor-pointer list-none items-center gap-1 text-sm font-medium [&::-webkit-details-marker]:hidden">
            <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden />
            <span className="group-open:hidden">Show {newestFirst.length - SHOWN} earlier months</span>
            <span className="hidden group-open:inline">Hide earlier months</span>
          </summary>
          <ul className="divide-border/60 mt-1 divide-y">
            {newestFirst.slice(SHOWN).map((month) => (
              <MonthRow key={month.month.toISOString()} month={month} isSelf={isSelf} />
            ))}
          </ul>
        </details>
      ) : null}

      <p className="text-muted-foreground text-xs text-pretty">
        Spread across the days each loan ran, the same way as Interest earned above: what the money earned in each month,
        not what was collected in it.
      </p>
    </section>
  )
}

function MonthRow({ month, isSelf }: { month: MonthInterest; isSelf: boolean }) {
  const total = centavos(month.own + month.cut)
  return (
    <li className="space-y-1.5 py-2.5">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-sm font-medium">
          {monthFormat.format(month.month)}
          {month.soFar ? <span className="text-muted-foreground font-normal"> · so far</span> : null}
        </span>
        <Money amount={total} variant="column" muted={total === 0} className="text-sm font-semibold" />
      </div>
      {isSelf ? (
        <>
          <SplitBar own={month.own} cut={month.cut} />
          <Legend own={month.own} cut={month.cut} />
        </>
      ) : null}
    </li>
  )
}

function SplitBar({ own, cut }: { own: number; cut: number }) {
  const total = own + cut
  if (total === 0) return <div className="bg-muted h-1.5 rounded-full" aria-hidden />
  return (
    <div className="bg-muted flex h-1.5 overflow-hidden rounded-full" aria-hidden>
      <div className="bg-brand h-full" style={{ width: `${(own / total) * 100}%` }} />
      <div className="h-full bg-amber-500" style={{ width: `${(cut / total) * 100}%` }} />
    </div>
  )
}

function Legend({ own, cut }: { own: number; cut: number }) {
  return (
    <dl className="text-muted-foreground flex flex-wrap justify-between gap-x-4 gap-y-0.5 text-xs">
      <div className="flex items-center gap-1.5">
        <span className="bg-brand size-2 rounded-full" aria-hidden />
        <dt>Own money</dt>
        <dd className="text-foreground font-medium">
          <Money amount={centavos(own)} variant="column" muted={own === 0} />
        </dd>
      </div>
      <div className="flex items-center gap-1.5">
        <span className="size-2 rounded-full bg-amber-500" aria-hidden />
        <dt>Cut</dt>
        <dd className="text-foreground font-medium">
          <Money amount={centavos(cut)} variant="column" muted={cut === 0} />
        </dd>
      </div>
    </dl>
  )
}

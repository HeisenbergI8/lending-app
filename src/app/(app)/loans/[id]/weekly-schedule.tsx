'use client'

import { useActionState, useEffect, useState } from 'react'
import { AlertTriangle, Check, CheckCircle2, ChevronDown, Circle, Clock, Paperclip, Undo2 } from 'lucide-react'

import { ActionForm, SubmitButton } from '@/components/forms.tsx'
import { Money } from '@/components/money.tsx'
import { ProofInput } from '@/components/proof-input.tsx'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NO_ERROR } from '@/lib/form-state.ts'
import { withSound } from '@/lib/sound.ts'
import { calendarDate, storedCalendarDate } from '@/lib/money/weeks.ts'
import { cn } from '@/lib/utils'
import type { LoanDetail, LoanWeekRow } from '@/server/loans/queries.ts'
import { deleteProof } from '@/server/payments/actions.ts'
import type { ProofFileView } from '@/server/payments/queries.ts'
import { markWeekPaid, undoWeekPaid, weekProof } from '@/server/payments/week-actions.ts'

import { AddProofForm } from './payment-panel.tsx'
import { ProofList } from './proof-list.tsx'

/**
 * The week by week schedule of a loan that collects its interest weekly.
 *
 * BOTH DATES ARE ON THIS PAGE and neither stands in for the other. The Active
 * Loans list shows the next unpaid week, because that is what needs chasing;
 * this page shows that AND the capital date, because that is what was agreed.
 * FEATURES.md section 5.
 *
 * ONE WEEK AT A TIME. Only the earliest unpaid week carries a button. The rest
 * are rows. There is no paying ahead and no paying two weeks in one go, so
 * offering a button on week 9 while week 7 is owed would be offering something
 * the server refuses.
 *
 * TWENTY ROWS IS NOT A LIST ANYONE READS ON A PHONE, so it opens on the weeks
 * that matter — everything collected, plus the one being chased and the two
 * after it — with the rest behind a disclosure.
 *
 * The colours are the four status tokens and nothing else, and every state
 * ships an icon and a word beside the tint: the rule in CONVENTIONS.md, which
 * matters here more than anywhere because this is twenty rows of near-identical
 * figures distinguished mainly by state.
 */

const dateFormat = new Intl.DateTimeFormat('en-PH', { day: 'numeric', month: 'short', year: 'numeric' })

/** How many unpaid weeks to show before the disclosure. */
const WEEKS_AHEAD = 3

function today(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

/** Past its due day and still owed. Compared as calendar days, so a week due today is not late yet. */
function isLate(week: LoanWeekRow): boolean {
  return week.paidOn === null && storedCalendarDate(week.dueOn) < calendarDate(new Date())
}

/**
 * One week, as two short lines a thumb can scan: WHICH week and its amount on
 * top, WHEN and whether a receipt is in underneath. The status is the dot on the
 * left (icon and word as well as colour, per CONVENTIONS.md), so the right-hand
 * column is only ever the amount and the receipt.
 *
 * A collected week opens on tap, to show its receipts, add one, or undo the
 * week. Those used to be a separate "Add proof" row under every week and an
 * Undo button on every line, which made twenty weeks forty rows of buttons
 * (owner, 2026-11-27).
 */
function WeekRow({
  loanId,
  week,
  open,
  setOpen,
}: {
  loanId: string
  week: LoanWeekRow
  open: boolean
  setOpen: (open: boolean) => void
}) {
  const paid = week.paidOn !== null
  const late = isLate(week)
  const state = paid ? 'paid' : late ? 'late' : week.isNext ? 'next' : 'later'
  const DOT = {
    paid: { icon: Check, label: 'Collected', className: 'bg-status-good-bg text-status-good' },
    late: { icon: AlertTriangle, label: 'Overdue', className: 'bg-status-critical-bg text-status-critical' },
    next: { icon: Clock, label: 'Next to collect', className: 'bg-brand-bg text-brand-strong' },
    later: { icon: Circle, label: 'Not due yet', className: 'bg-muted text-muted-foreground' },
  }[state]

  const body = (
    <>
      <span className={cn('flex size-8 shrink-0 items-center justify-center rounded-full', DOT.className)} title={DOT.label}>
        <DOT.icon className="size-4" aria-hidden />
        <span className="sr-only">{DOT.label}</span>
      </span>

      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">
          Week {week.week}
          {week.withCapital ? <span className="text-muted-foreground font-normal"> · with the capital</span> : null}
        </span>
        <span className={cn('block text-xs', late ? 'text-status-critical' : 'text-muted-foreground')}>
          {paid
            ? `Collected ${dateFormat.format(week.paidOn as Date)}`
            : late
              ? `Overdue · was due ${dateFormat.format(week.dueOn)}`
              : `Due ${dateFormat.format(week.dueOn)}`}
        </span>
      </span>

      <span className="flex shrink-0 flex-col items-end gap-0.5">
        {/* tabular-nums in a column, per CONVENTIONS.md: it stacks the decimal points. */}
        <Money amount={week.interest} variant="column" className={cn('text-sm', paid ? 'font-medium' : 'text-muted-foreground')} />
        {paid ? (
          week.missingProof ? (
            <span className="text-status-warning inline-flex items-center gap-1 text-xs font-medium">
              <AlertTriangle className="size-3" aria-hidden />
              No receipt
            </span>
          ) : (
            <span className="text-muted-foreground inline-flex items-center gap-1 text-xs">
              <Paperclip className="size-3" aria-hidden />
              {week.proofCount === 1 ? '1 receipt' : `${week.proofCount} receipts`}
            </span>
          )
        ) : null}
      </span>
    </>
  )

  if (!paid || !week.paymentId) {
    return <li className="flex items-center gap-3 py-2.5">{body}</li>
  }

  return (
    <li className={cn('-mx-2 rounded-xl px-2', open && 'bg-muted/40')}>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="flex w-full cursor-pointer items-center gap-3 py-2.5 text-left"
      >
        {body}
        <ChevronDown className={cn('text-muted-foreground size-4 shrink-0 transition-transform', open && 'rotate-180')} aria-hidden />
      </button>

      {open ? (
        <div className="space-y-3 pb-3 pl-11">
          {week.proofCount > 0 ? <WeekProofFiles paymentId={week.paymentId} count={week.proofCount} /> : null}
          <AddProofForm loanId={loanId} paymentId={week.paymentId} />

          {/* UNDOING A WEEK RECORDED BY MISTAKE. It moves figures on five screens,
              so it is confirmed like every other undo. The row is soft-deleted, so
              the proof stays attached and recording the week again reuses it. */}
          <ActionForm
            action={undoWeekPaid}
            sound="restore"
            values={{ loanId, weekNumber: String(week.week) }}
            variant="ghost"
            size="sm"
            pendingLabel="Undoing…"
            confirm={{
              title: `Undo week ${week.week}?`,
              body: 'The week goes back to being owed and its share leaves floating funds. The proof stays attached, and recording it again reuses the same row.',
              action: 'Undo the week',
            }}
          >
            <Undo2 className="size-4" aria-hidden />
            Undo week {week.week}
          </ActionForm>
        </div>
      ) : null}
    </li>
  )
}

/**
 * A collected week's receipts, fetched WHEN THE WEEK IS OPENED, not with the
 * schedule: twenty weeks of signed links on every render is the cost
 * paymentForLoan's note warns about. Fetched again whenever the count changes,
 * so a file attached or removed here shows up without a reload.
 */
function WeekProofFiles({ paymentId, count }: { paymentId: string; count: number }) {
  // Keyed by what was fetched, so a stale answer is never shown as current and
  // "Loading" needs no state of its own.
  const [loaded, setLoaded] = useState<{ key: string; files: ProofFileView[] } | null>(null)
  const key = `${paymentId}:${count}`

  useEffect(() => {
    let live = true
    weekProof(paymentId).then((files) => {
      if (live) setLoaded({ key, files })
    })
    return () => {
      live = false
    }
  }, [paymentId, key])

  if (loaded?.key !== key) {
    return <p className="text-muted-foreground text-xs">Loading the proof…</p>
  }

  return (
    <ProofList
      files={loaded.files}
      remove={deleteProof}
      field="proofFileId"
      removeBody="It stops showing on this week. It is not listed on Recently Deleted, so put it back by uploading it again."
    />
  )
}

const markWeekPaidWithSound = withSound(markWeekPaid, 'cashIn')

/**
 * Collecting one week.
 *
 * Wrapped only for its sound, the same trade MarkPaidPanel makes. On success
 * the row it belongs to is replaced by the week that was just collected, so
 * nothing left on screen could play it afterwards.
 *
 * THE AMOUNT IS NOT A FIELD and neither is the week. Both are read from the
 * loan: the amount was fixed the day it was created, and the week is whichever
 * one is earliest unpaid. Neither can be mistyped because neither is typed.
 */
function MarkWeekPaidForm({ loanId, week }: { loanId: string; week: LoanWeekRow }) {
  const [state, formAction] = useActionState(markWeekPaidWithSound, NO_ERROR)

  return (
    <form action={formAction} className="bg-muted/40 space-y-3 rounded-xl p-3">
      <input type="hidden" name="loanId" value={loanId} />

      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm font-semibold">Collect week {week.week}</p>
        <Money amount={week.interest} variant="display" className="text-base font-semibold" />
      </div>
      <p className={cn('-mt-2 text-xs', isLate(week) ? 'text-status-critical font-medium' : 'text-muted-foreground')}>
        {isLate(week) ? 'Overdue · was due ' : 'Due '}
        {dateFormat.format(week.dueOn)}. The capital stays out on loan.
      </p>

      <div className="space-y-2 sm:max-w-xs">
        <Label htmlFor="weekPaidOn">Date paid</Label>
        <Input id="weekPaidOn" name="paidOn" type="date" defaultValue={today()} required />
      </div>

      <ProofInput
        label="Receipt"
        hint="Optional. The screenshot, the chat, or both. They can be added later."
      />

      {state.error ? (
        <Alert variant="destructive" role="alert">
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      ) : null}

      <SubmitButton pendingLabel="Recording…" className="w-full sm:w-auto">
        <CheckCircle2 className="size-4" aria-hidden />
        Record week {week.week}
      </SubmitButton>
    </form>
  )
}

export function WeeklySchedule({ loan }: { loan: LoanDetail }) {
  const [showAll, setShowAll] = useState(false)
  // The week that is open. While one is, the collect form steps aside: one
  // upload box on screen, so a receipt cannot land on the wrong week. Derived
  // against the live rows, so a week undone while open closes on its own.
  const [openWeek, setOpenWeek] = useState<number | null>(null)
  const weekOpen = loan.weeks.some((week) => week.week === openWeek && week.paymentId)

  const next = loan.weeks.find((week) => week.isNext) ?? null
  const collected = loan.weeks.filter((week) => week.paidOn !== null).length
  // Everything already collected, plus the week being chased and the two after it.
  const cutoff = (next?.week ?? loan.weeks.length) + WEEKS_AHEAD
  const shown = showAll ? loan.weeks : loan.weeks.filter((week) => week.paidOn !== null || week.week <= cutoff)
  const hidden = loan.weeks.length - shown.length

  return (
    <section className="bg-card space-y-4 rounded-2xl p-4 ring-1 ring-border/70 shadow-rest">
      <div className="space-y-2">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-base font-semibold tracking-tight">Weekly collections</h2>
          <p className="text-muted-foreground text-sm">
            <span className="text-foreground font-semibold">{collected}</span> of {loan.weeks.length} weeks
          </p>
        </div>
        <div className="bg-muted h-2 overflow-hidden rounded-full" aria-hidden>
          <div className="bg-status-good h-full rounded-full" style={{ width: `${(collected / Math.max(loan.weeks.length, 1)) * 100}%` }} />
        </div>
        {/* Both figures come from releasedOnFunding in weeklyDetail
            (server/loans/queries.ts), never added up from the rows below.
            "Collected" is interest only. "Still to collect" is the whole total
            minus that, so it INCLUDES the capital: what the borrower has left to
            hand over. They are not two halves of one figure. */}
        <dl className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs">
          <div className="flex gap-1.5">
            <dt className="text-muted-foreground">Interest collected</dt>
            <dd className="font-medium">
              <Money amount={loan.weeklyCollected} variant="display" muted={loan.weeklyCollected === 0} />
            </dd>
          </div>
          <div className="flex gap-1.5">
            <dt className="text-muted-foreground">Still to collect, with capital</dt>
            <dd className="font-medium">
              <Money amount={loan.weeklyOutstanding} variant="display" />
            </dd>
          </div>
        </dl>
      </div>

      {next && !next.withCapital && !weekOpen ? <MarkWeekPaidForm loanId={loan.id} week={next} /> : null}

      {next?.withCapital ? (
        <p className="text-muted-foreground bg-muted/40 rounded-xl p-3 text-xs">
          Every week but the last is collected. The last week comes with the capital: use Mark as paid below.
        </p>
      ) : null}

      <ul className="divide-border/60 divide-y">
        {shown.map((week) => (
          <WeekRow
            key={week.week}
            loanId={loan.id}
            week={week}
            open={weekOpen && openWeek === week.week}
            setOpen={(open) => setOpenWeek(open ? week.week : null)}
          />
        ))}
      </ul>

      {hidden > 0 ? (
        <Button type="button" variant="ghost" size="sm" onClick={() => setShowAll(true)}>
          <ChevronDown className="size-4" aria-hidden />
          Show {hidden} more {hidden === 1 ? 'week' : 'weeks'}
        </Button>
      ) : null}

      <p className="text-muted-foreground text-xs">
        The capital comes back on {dateFormat.format(loan.capitalDueOn)}, with the last week. Tap a collected week to see
        or add its receipt.
      </p>
    </section>
  )
}

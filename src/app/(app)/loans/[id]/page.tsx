import Link from 'next/link'
import { notFound } from 'next/navigation'
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Bell,
  CalendarPlus,
  CheckCircle2,
  HandCoins,
  Pencil,
  Trash2,
  Wallet,
} from 'lucide-react'

import { ActionForm } from '@/components/forms.tsx'
import { LoanStatusBadge } from '@/components/loan-status.tsx'
import { Money } from '@/components/money.tsx'
import { IconChip, StatTile } from '@/components/stat-tile.tsx'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { formatPesos } from '@/lib/money/centavos.ts'
import { calendarDate, describeTerm, storedCalendarDate } from '@/lib/money/weeks.ts'
import { nextReminderOn } from '@/lib/loan-state.ts'
import { requireUser } from '@/server/auth/guard.ts'
import { deleteLoan, deleteLoanNote } from '@/server/loans/actions.ts'
import { undoExtension } from '@/server/loans/extend-actions.ts'
import { type LoanExtensions, extensionsForLoan } from '@/server/loans/extensions.ts'
import { type LoanDetail, getLoan } from '@/server/loans/queries.ts'
import { receiptsForLoan, sentProofCount } from '@/server/loans/receipts.ts'
import { undoPayment } from '@/server/payments/actions.ts'
import { paymentForLoan } from '@/server/payments/queries.ts'

import { AdvanceForm } from './advance-form.tsx'
import { NoteForm } from './note-form.tsx'
import { MarkPaidPanel } from './payment-panel.tsx'
import { ConvertToWeekly } from './convert-to-weekly.tsx'
import { ExtendLoan } from './extend-loan.tsx'
import { ReceiptsTab } from './receipts-tab.tsx'
import { WeeklySchedule } from './weekly-schedule.tsx'

const dateFormat = new Intl.DateTimeFormat('en-PH', { day: 'numeric', month: 'short', year: 'numeric' })
// A note is often several in one day, so it carries the time as well as the date.
const stampFormat = new Intl.DateTimeFormat('en-PH', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
})
const percent = (bps: number) => `${(bps / 100).toLocaleString('en-PH', { maximumFractionDigits: 2 })}%`

/**
 * " 5%/wk", or nothing at all when the loan charges a fixed amount.
 *
 * A fixed-amount loan stores no rate — there was none — so the line says what
 * was earned and stops. The alternative, printing a rate worked back out of the
 * amount, would put a percentage on the screen that nobody agreed to.
 */
const perWeek = (bps: number | null) => (bps === null ? '' : ` ${percent(bps)}/wk`)

/** How this loan charges, for the line under the borrower's name. */
const chargeNote = (loan: { interestBasis: string; borrowerRateBps: number | null }) =>
  loan.interestBasis === 'WEEKLY_RATE' && loan.borrowerRateBps !== null
    ? `borrower pays ${percent(loan.borrowerRateBps)} a week`
    : 'interest set as a fixed amount'

/** "2026-09-22" for <input type="date">, in the admin's own timezone. */
function todayForInput(): string {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

/** "Maria Santos" → "Maria". The full name is already on the line above it. */
const firstName = (name: string) => name.split(' ')[0]

export async function generateMetadata({ params }: PageProps<'/loans/[id]'>) {
  const user = await requireUser()
  const loan = await getLoan(user.id, (await params).id)
  return { title: loan ? `${loan.borrowerName}'s loan` : 'Loan' }
}

/**
 * One loan, and where every peso of it goes.
 *
 * Nothing on this page is recalculated. Each figure was decided the day the loan
 * was created and written down, so what is shown here is what was agreed — not
 * what today's default rates would produce.
 */
type Tab = 'overview' | 'collections' | 'receipts'

export default async function LoanPage({ params, searchParams }: PageProps<'/loans/[id]'>) {
  const user = await requireUser()
  const { id } = await params
  const loan = await getLoan(user.id, id)
  if (!loan) notFound()

  const paid = loan.state === 'paid'
  const weekly = loan.interestCollection === 'WEEKLY'
  // A Collections tab only while there are weeks still to collect; a paid
  // weekly loan's history is under Receipts.
  const hasCollections = weekly && !paid
  const asked = (await searchParams).tab
  const tab: Tab = asked === 'receipts' ? 'receipts' : asked === 'collections' && hasCollections ? 'collections' : 'overview'

  const [extensions, sentCount] = await Promise.all([extensionsForLoan(user.id, id), sentProofCount(user.id, id)])
  // Closed by an extension where the borrower paid the interest and the capital
  // carried on as a new loan. Its "payment" is that interest, not a repayment.
  const rolledOver = extensions.rows.find((row) => row.continuedLoanId !== null) ?? null
  const continuation = extensions.continuedFrom !== null

  // What has no receipt yet, counted without signing a single link: the money
  // sent, each collected week, and the payment that settled it. The same three
  // the Receipts tab lists, so its badge and its "Missing" filter agree.
  const missingReceipts =
    (sentCount === 0 && !continuation ? 1 : 0) +
    loan.weeks.filter((week) => week.missingProof).length +
    (paid && loan.missingProof ? 1 : 0)

  const [payment, receipts] = await Promise.all([
    paid && tab === 'overview' ? paymentForLoan(user.id, id) : Promise.resolve(null),
    tab === 'receipts'
      ? receiptsForLoan(user.id, {
          id,
          startOn: loan.startOn,
          capital: loan.capital,
          weekly,
          continuation,
          rolledOver: rolledOver !== null,
        })
      : Promise.resolve(null),
  ])

  const nextWeek = loan.weeks.find((week) => week.isNext) ?? null
  const collectedWeeks = loan.weeks.filter((week) => week.paidOn !== null).length

  return (
    <div className="space-y-5">
      <header className="space-y-3">
        <Link href="/loans" className="text-muted-foreground hover:text-foreground -my-2 inline-flex min-h-11 items-center gap-1 py-2 text-sm pointer-fine:my-0 pointer-fine:min-h-0 pointer-fine:py-0">
          <ArrowLeft className="size-4" aria-hidden />
          Loans
        </Link>

        {/* WHO, then WHAT STATE, then the facts of the deal on one line. The
            facts used to be two loose sentences that wrapped mid-phrase on a
            phone, and the rate was said twice: here and in the hero (owner,
            2026-11-27). Now the header says when and how long, the hero says how
            much, and each fact appears once. */}
        <div className="space-y-1.5">
          <h1 className="text-[1.75rem] leading-tight font-semibold tracking-tight">
            <Link
              href={`/borrowers/${loan.borrowerId}`}
              className="-my-1 inline-flex min-h-11 items-center py-1 hover:underline pointer-fine:my-0 pointer-fine:min-h-0 pointer-fine:py-0"
            >
              {loan.borrowerName}
            </Link>
          </h1>
          <div className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
            <LoanStatusBadge state={loan.state} />
            {/* capitalDueOn, never loan.dueOn: on a weekly loan the latter is the
                next unpaid WEEK, and this is the term that was agreed. */}
            <span>
              {dateFormat.format(loan.startOn)} → {dateFormat.format(loan.capitalDueOn)}
            </span>
            <span aria-hidden>·</span>
            <span>{describeTerm(loan.termDays)}</span>
          </div>
          {/* "Remind me every N weeks", set on Edit. The next day comes from the
              same rule the badge uses (lib/loan-state.ts). */}
          {loan.remindEveryWeeks && !paid ? (
            <p className="text-muted-foreground inline-flex items-center gap-1.5 text-xs">
              <Bell className="size-3.5" aria-hidden />
              {(() => {
                const next = nextReminderOn(
                  storedCalendarDate(loan.startOn),
                  storedCalendarDate(loan.capitalDueOn),
                  loan.remindEveryWeeks,
                  calendarDate(new Date()),
                )
                const every = loan.remindEveryWeeks === 1 ? 'every week' : `every ${loan.remindEveryWeeks} weeks`
                return next ? `Reminder ${every} · next ${dateFormat.format(next)}` : `Reminder ${every} · none left before it is due`
              })()}
            </p>
          ) : null}
        </div>

        {/* A paid loan is not editable: its payment records a total that was
            agreed and handed over. Delete lives at the foot of the page: it is
            the one thing here nobody should hit by mistake. */}
        {paid ? null : (
          <div className="flex flex-wrap items-center gap-2">
            <ExtendLoan
              loanId={loan.id}
              ready={extensions.ready}
              capital={loan.capital}
              interest={loan.interest}
              termDays={loan.termDays}
              dueOn={storedCalendarDate(loan.capitalDueOn)}
              basis={loan.interestBasis}
              collection={loan.interestCollection}
              borrowerRateBps={loan.borrowerRateBps}
            />
            <Button asChild variant="ghost" size="sm">
              <Link href={`/loans/${loan.id}/edit`}>
                <Pencil className="size-4" aria-hidden />
                Edit
              </Link>
            </Button>
          </div>
        )}
      </header>

      {rolledOver ? (
        // Not "Repaid": only the interest changed hands. The capital is still
        // out, on the loan this one continued as.
        <StatTile
          hero
          icon={CalendarPlus}
          label="Interest paid, extended"
          value={<Money amount={rolledOver.interestPaid} variant="display" />}
          note={`paid ${dateFormat.format(rolledOver.extendedOn)} · the ${formatPesos(loan.capital)} capital carried on as a new loan`}
        />
      ) : (
        <StatTile
          hero
          icon={paid ? CheckCircle2 : HandCoins}
          label={paid ? 'Repaid' : 'They repay'}
          value={<Money amount={loan.total} variant="display" />}
          note={
            paid && loan.paidOn
              ? `${formatPesos(loan.capital)} capital + ${formatPesos(loan.interest)} interest · paid ${dateFormat.format(loan.paidOn)}`
              : `${formatPesos(loan.capital)} capital + ${formatPesos(loan.interest)} interest${chargeNote(loan) ? ` · ${chargeNote(loan)}` : ''}`
          }
          tone={loan.state === 'overdue' ? 'critical' : undefined}
        />
      )}

      <LoanTabs loanId={loan.id} tab={tab} collections={hasCollections} missing={missingReceipts} nextLate={hasCollections && loan.state === 'overdue'} />

      {tab === 'receipts' && receipts ? <ReceiptsTab loanId={loan.id} receipts={receipts} /> : null}

      {tab === 'collections' ? (
        <>
          <WeeklySchedule loan={loan} />
          <MarkPaidPanel loanId={loan.id} total={formatPesos(loan.weeklyOutstanding)} weekly />
        </>
      ) : null}

      {tab === 'overview' ? (
        <>
          {/* Collecting a week is the thing the Admin comes here to do twenty
              times, so the overview says where it stands and goes straight there. */}
          {hasCollections ? (
            <Link
              href={`/loans/${loan.id}?tab=collections`}
              scroll={false}
              className="bg-card hover:ring-brand-line block space-y-2.5 rounded-2xl p-4 ring-1 ring-border/70 shadow-rest transition-shadow"
            >
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="text-base font-semibold tracking-tight">Weekly collections</h2>
                <p className="text-muted-foreground text-sm">
                  <span className="text-foreground font-semibold">{collectedWeeks}</span> of {loan.weeks.length} weeks
                </p>
              </div>
              <div className="bg-muted h-2 overflow-hidden rounded-full" aria-hidden>
                <div className="bg-status-good h-full rounded-full" style={{ width: `${(collectedWeeks / Math.max(loan.weeks.length, 1)) * 100}%` }} />
              </div>
              {nextWeek ? (
                <p className="flex items-center justify-between gap-3 text-sm">
                  <span className={cn(loan.state === 'overdue' ? 'text-status-critical font-medium' : 'text-muted-foreground')}>
                    {nextWeek.withCapital ? 'Last week, with the capital' : `Next: week ${nextWeek.week}`} ·{' '}
                    {loan.state === 'overdue' ? 'overdue since' : 'due'} {dateFormat.format(nextWeek.dueOn)}
                  </span>
                  <span className="text-brand inline-flex shrink-0 items-center gap-1 font-medium">
                    Collect
                    <ArrowRight className="size-4" aria-hidden />
                  </span>
                </p>
              ) : null}
            </Link>
          ) : null}

          <ExtensionsSection extensions={extensions} />

          {/* THE INTEREST AND WHO KEEPS IT, in one card. It was three tiles, the
              first repeating the hero; the Admin's share is the figure the owner
              comes to the page for, so it leads. Admin and lenders always add back
              to the total, because lenderEarnings is carved out of it. */}
          <InterestSplit loan={loan} />

          {/* Switching a loan that was not created weekly. Offered only when the
              server would accept it, so the button never leads to a refusal. */}
          {loan.convertible ? (
            <ConvertToWeekly
              loanId={loan.id}
              weeks={loan.convertible.weeks}
              weeklyAmount={formatPesos(loan.convertible.weeklyInterest)}
              capitalDueOn={loan.capitalDueOn}
              weekDates={loan.convertible.weekDates}
            />
          ) : null}

          {paid ? (
            <PaymentSection loanId={loan.id} payment={payment} missingProof={loan.missingProof} rolledOver={rolledOver !== null} />
          ) : weekly ? null : (
            <MarkPaidPanel loanId={loan.id} total={formatPesos(loan.total)} />
          )}

          {/* DRAWING EARLY ON WHAT THIS LOAN WILL RETURN. Only when there is
              something to say: no stake and nothing drawn gets no section. */}
          {loan.adminStake.stake > 0 || loan.advances.length > 0 ? <AdvanceSection loan={loan} paid={paid} /> : null}

          <FundersSection loan={loan} />

          <NotesSection loanId={loan.id} notes={loan.notes} />

          <div className="border-border/70 flex justify-center border-t pt-4">
            <ActionForm
              action={deleteLoan}
              sound="trash"
              values={{ loanId: loan.id }}
              variant="ghost"
              size="sm"
              className="text-status-critical"
              pendingLabel="Deleting…"
              confirm={{
                title: 'Delete this loan?',
                body: 'It moves to Recently Deleted with its payment and proof, and can be restored for thirty days.',
                action: 'Delete loan',
              }}
            >
              <Trash2 className="size-4" aria-hidden />
              Delete this loan
            </ActionForm>
          </div>
        </>
      ) : null}
    </div>
  )
}

/**
 * Overview, Collections and Receipts, as a segmented bar. Links, not client
 * state: each tab has its own address, so Back returns to it and a link to the
 * receipts can be shared. Receipts carries how many are missing, so a gap shows
 * from every tab.
 */
function LoanTabs({
  loanId,
  tab,
  collections,
  missing,
  nextLate,
}: {
  loanId: string
  tab: Tab
  collections: boolean
  missing: number
  nextLate: boolean
}) {
  const tabs: { key: Tab; label: string; badge?: { text: string; tone: 'warning' | 'critical' } }[] = [
    { key: 'overview', label: 'Overview' },
    ...(collections ? [{ key: 'collections' as const, label: 'Collections', badge: nextLate ? { text: '!', tone: 'critical' as const } : undefined }] : []),
    { key: 'receipts', label: 'Receipts', badge: missing > 0 ? { text: String(missing), tone: 'warning' } : undefined },
  ]

  return (
    <nav aria-label="Loan sections" className="bg-muted sticky top-[4.25rem] z-20 flex rounded-full p-1 md:top-4">
      {tabs.map((item) => (
        <Link
          key={item.key}
          href={item.key === 'overview' ? `/loans/${loanId}` : `/loans/${loanId}?tab=${item.key}`}
          scroll={false}
          aria-current={tab === item.key ? 'page' : undefined}
          className={cn(
            'inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-full px-3 text-sm font-medium transition-colors',
            tab === item.key ? 'bg-card text-foreground shadow-rest' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {item.label}
          {item.badge ? (
            <span
              className={cn(
                'inline-flex min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] leading-5 font-semibold',
                item.badge.tone === 'critical' ? 'bg-status-critical-bg text-status-critical' : 'bg-status-warning-bg text-status-warning',
              )}
            >
              {item.badge.text}
              <span className="sr-only">{item.badge.tone === 'critical' ? ' overdue' : ' missing'}</span>
            </span>
          ) : null}
        </Link>
      ))}
    </nav>
  )
}

/** The interest, and how it splits between the Admin and the other funders. */
function InterestSplit({ loan }: { loan: LoanDetail }) {
  const total = Math.max(loan.interest, 1)
  const adminShare = (loan.adminEarnings / total) * 100

  return (
    <section className="bg-card space-y-3 rounded-2xl p-4 ring-1 ring-border/70 shadow-rest">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-base font-semibold tracking-tight">Interest</h2>
        <Money amount={loan.interest} variant="display" className="text-base font-semibold" />
      </div>
      <div className="bg-muted flex h-2 overflow-hidden rounded-full" aria-hidden>
        <div className="h-full bg-violet-500" style={{ width: `${adminShare}%` }} />
        <div className="h-full bg-emerald-500" style={{ width: `${100 - adminShare}%` }} />
      </div>
      <dl className="space-y-2 text-sm">
        <div className="flex items-start justify-between gap-3">
          <dt className="flex items-start gap-2">
            <span className="mt-1.5 size-2 shrink-0 rounded-full bg-violet-500" aria-hidden />
            <span>
              Admin
              <span className="text-muted-foreground block text-xs">the cut, plus what the Admin’s own money earns</span>
            </span>
          </dt>
          <dd className="font-medium">
            <Money amount={loan.adminEarnings} variant="display" muted={loan.adminEarnings === 0} />
          </dd>
        </div>
        <div className="flex items-start justify-between gap-3">
          <dt className="flex items-start gap-2">
            <span className="mt-1.5 size-2 shrink-0 rounded-full bg-emerald-500" aria-hidden />
            <span>
              Other lenders
              <span className="text-muted-foreground block text-xs">
                {loan.lenderEarnings === 0 ? 'nobody else funded this' : 'their share, after the cut'}
              </span>
            </span>
          </dt>
          <dd className="font-medium">
            <Money amount={loan.lenderEarnings} variant="display" muted={loan.lenderEarnings === 0} />
          </dd>
        </div>
      </dl>
    </section>
  )
}

/** Whose money is in the loan, and what each share earns. */
function FundersSection({ loan }: { loan: LoanDetail }) {
  return (
    <section className="space-y-3">
      <h2 className="text-base font-semibold tracking-tight">Whose money, and what it earns</h2>

      <ul className="space-y-2">
        {loan.funders.map((funder) => (
          <li key={funder.lenderId} className="bg-card rounded-2xl p-4 ring-1 ring-border/70 shadow-rest">
            <div className="flex items-center justify-between gap-3">
              <Link
                href={`/lenders/${funder.lenderId}`}
                className="-my-2 inline-flex min-h-11 items-center py-2 text-sm font-medium hover:underline pointer-fine:my-0 pointer-fine:min-h-0 pointer-fine:py-0"
              >
                {funder.name}
              </Link>
              <Money amount={funder.principal} variant="display" className="text-sm font-semibold" />
            </div>

            {/* THE ADMIN'S OWN MONEY GETS ONE LINE, not two columns. An "Admin
                cut ₱0.00" beside it is right and reads as a loss: on their own
                money there is no one to take a cut from. */}
            {funder.isSelf ? (
              <p className="text-muted-foreground mt-2 text-xs">
                Admin earns{perWeek(funder.lenderRateBps)} ·{' '}
                <span className="text-foreground font-medium">
                  <Money amount={funder.earnings} variant="display" />
                </span>
                . All of it: the Admin’s own money, with nothing to split.
              </p>
            ) : (
              /* One column on a phone, two from `sm`: side by side in half a
                 375px screen they wrapped into a stack of fragments. */
              <dl className="text-muted-foreground mt-2 grid grid-cols-1 gap-1 text-xs sm:grid-cols-2 sm:gap-2">
                <div className="flex items-center justify-between gap-1.5 sm:justify-start">
                  <dt>
                    {firstName(funder.name)} earns{perWeek(funder.lenderRateBps)}
                  </dt>
                  <dd className="text-foreground shrink-0 font-medium">
                    <Money amount={funder.earnings} variant="display" />
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-1.5 sm:justify-start">
                  <dt>Admin cut{perWeek(funder.adminCutBps)}</dt>
                  <dd className="text-foreground shrink-0 font-medium">
                    <Money amount={funder.adminCut} variant="display" />
                  </dd>
                </div>
              </dl>
            )}
          </li>
        ))}
      </ul>

      <p className="text-muted-foreground text-xs">Every share was fixed when the loan was created and is never recalculated.</p>
    </section>
  )
}

/**
 * What the Admin can still draw against this loan, and what they already have.
 *
 * THREE FIGURES THAT ADD UP, printed together because separately any one of
 * them is misleading. "Returns" is everything the loan hands the Admin pot when
 * it settles: their own capital back, what that capital earned, and the cut
 * charged on the other funders' money. "Drawn" is what has left already.
 * "Left to draw" is the difference, and the server recomputes it before
 * accepting anything — see adminStakeInLoan.
 *
 * NONE OF THIS IS MONEY IN HAND. The interest inside "Returns" has not arrived;
 * that is what makes a draw against it an advance rather than a withdrawal, and
 * why the pot's floating funds can go negative when one is taken.
 */
function AdvanceSection({ loan, paid }: { loan: LoanDetail; paid: boolean }) {
  const { stake, advanced, headroom } = loan.adminStake

  return (
    <section className="bg-card space-y-3 rounded-2xl p-4 ring-1 ring-border/70 shadow-rest">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <IconChip icon={Wallet} tint="violet" />
          <div className="min-w-0">
            <h2 className="text-base font-semibold tracking-tight">The Admin&rsquo;s share of this loan</h2>
            <p className="text-muted-foreground mt-0.5 text-sm">
              {paid
                ? 'This loan has been repaid, so its share is in the Admin pot already.'
                : 'Money can be drawn out of the Admin pot now, against what this loan will return to it.'}
            </p>
          </div>
        </div>

        {paid || headroom === 0 ? null : (
          <AdvanceForm loanId={loan.id} headroom={formatPesos(headroom)} today={todayForInput()} />
        )}
      </div>

      <dl className="grid gap-2 sm:grid-cols-3">
        <div className="flex items-baseline justify-between gap-3 sm:block">
          <dt className="text-muted-foreground text-xs">Returns to the Admin pot</dt>
          <dd className="text-sm font-semibold sm:mt-0.5">
            <Money amount={stake} variant="display" />
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-3 sm:block">
          <dt className="text-muted-foreground text-xs">Drawn in advance</dt>
          <dd className="text-sm sm:mt-0.5">
            <Money amount={advanced} variant="display" muted={advanced === 0} />
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-3 sm:block">
          <dt className="text-muted-foreground text-xs">Left to draw</dt>
          <dd className="text-sm sm:mt-0.5">
            <Money amount={headroom} variant="display" muted={headroom === 0} />
          </dd>
        </div>
      </dl>

      {loan.advances.length > 0 ? (
        <ul className="divide-border/70 border-border divide-y rounded-xl border">
          {loan.advances.map((advance) => (
            <li key={advance.id} className="flex items-center gap-3 p-2.5">
              <span className="bg-muted text-muted-foreground flex size-8 shrink-0 items-center justify-center rounded-full">
                <ArrowUpRight className="size-4" aria-hidden />
              </span>
              <div className="min-w-0 flex-1 text-sm">
                <div className="font-medium">Advance</div>
                <div className="text-muted-foreground truncate text-xs">
                  {dateFormat.format(advance.occurredOn)}
                  {advance.note ? ` · ${advance.note}` : ''}
                </div>
              </div>
              <Money amount={advance.amount} variant="display" className="text-sm font-semibold" />
            </li>
          ))}
        </ul>
      ) : null}

      <p className="text-muted-foreground text-xs">
        {loan.advances.length > 0
          ? 'Each advance is a withdrawal on the Admin pot and is undone from there, in the withdrawal history.'
          : 'An advance leaves the Admin pot the day it is taken, whether or not this loan has been repaid.'}
      </p>
    </section>
  )
}

/**
 * The Admin's own remarks on a loan.
 *
 * Newest first, because the last thing that happened is what is being looked
 * for. Nothing here is a figure and nothing adds these up: it is a place to
 * write down what was said on the phone, and the rest of the app never reads it.
 *
 * DELETING ONE REALLY DELETES IT. Everything else in this app goes to Recently
 * Deleted for thirty days because destroying it would destroy money history;
 * a note carries none. The dialog says so rather than promising an undo that
 * does not exist.
 */
function NotesSection({ loanId, notes }: { loanId: string; notes: LoanDetail['notes'] }) {
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="text-base font-semibold tracking-tight">Notes</h2>
        {notes.length > 0 ? (
          <p className="text-muted-foreground text-xs">
            {notes.length === 1 ? '1 note' : `${notes.length} notes`}
          </p>
        ) : null}
      </div>

      <NoteForm loanId={loanId} />

      {notes.length === 0 ? (
        <p className="text-muted-foreground bg-card/60 border-border rounded-2xl border border-dashed p-6 text-center text-sm">
          Nothing written on this loan yet.
        </p>
      ) : (
        <ul className="space-y-2">
          {notes.map((note) => (
            <li key={note.id} className="bg-card rounded-2xl p-3 ring-1 ring-border/70 shadow-rest">
              <div className="flex items-start justify-between gap-3">
                {/* The note as it was typed, line breaks and all. A remark is
                    often a short list, and collapsing it to one paragraph would
                    lose the thing that made it readable. */}
                <p className="min-w-0 flex-1 text-sm whitespace-pre-wrap">{note.body}</p>
                <ActionForm
                  action={deleteLoanNote}
                  sound="trash"
                  values={{ noteId: note.id }}
                  variant="ghost"
                  size="sm"
                  pendingLabel="Deleting…"
                  confirm={{
                    title: 'Delete this note?',
                    body: 'Notes are not kept in Recently Deleted. This one goes for good.',
                    action: 'Delete note',
                  }}
                >
                  <Trash2 className="size-4" aria-hidden />
                  <span className="sr-only">Delete note</span>
                </ActionForm>
              </div>
              <p className="text-muted-foreground mt-1.5 text-xs">{stampFormat.format(note.createdAt)}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/**
 * What was paid, and what backs it up.
 *
 * The "no proof" warning is prominent by design: a payment can be recorded with
 * nothing attached, and the only thing stopping that being forgotten is this
 * line. It disappears the moment a file arrives.
 *
 * Undoing a payment puts the loan back to running. The payment row is deleted
 * rather than destroyed, so the proof stays with it and marking it paid again
 * picks up where it left off.
 */
function PaymentSection({
  loanId,
  payment,
  missingProof,
  rolledOver,
}: {
  loanId: string
  payment: Awaited<ReturnType<typeof paymentForLoan>>
  missingProof: boolean
  /**
   * Closed by an extension with the interest paid. The payment is that interest,
   * not a repayment, and undoing it alone would put the loan back to running
   * beside the loan its capital carried on as — the same capital out twice. So
   * it says what it is, and points at the extension's own Undo instead.
   */
  rolledOver: boolean
}) {
  return (
    <section className="bg-card space-y-3 rounded-2xl p-4 ring-1 ring-border/70 shadow-rest">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold tracking-tight">Payment</h2>
          <p className="text-muted-foreground mt-0.5 text-xs">
            {rolledOver
              ? `The interest, paid ${payment ? dateFormat.format(payment.paidOn) : ''} when the loan was extended. To take it back, undo the extension above.`
              : payment
                ? `Paid in full on ${dateFormat.format(payment.paidOn)}.`
                : 'Recorded as paid.'}
          </p>
        </div>
        {rolledOver ? null : (
        <ActionForm
          action={undoPayment}
          sound="restore"
          values={{ loanId }}
          variant="ghost"
          size="sm"
          pendingLabel="Undoing…"
          confirm={{
            title: 'Undo this payment?',
            body: 'The loan goes back to running. The proof stays attached, so marking it paid again picks up where this left off.',
            action: 'Undo payment',
          }}
        >
          Undo payment
        </ActionForm>
        )}
      </div>

      {/* Its receipts are on the Receipts tab with every other one, so there is
          one place to look and one place to add. */}
      <Link
        href={`/loans/${loanId}?tab=receipts#final`}
        scroll={false}
        className={cn(
          'inline-flex items-center gap-1.5 text-sm font-medium',
          missingProof ? 'text-status-warning' : 'text-brand',
        )}
      >
        {missingProof ? <AlertTriangle className="size-4 shrink-0" aria-hidden /> : null}
        {missingProof ? 'No receipt yet · add it under Receipts' : `See the receipt${payment && payment.files.length > 1 ? 's' : ''}`}
        <ArrowRight className="size-4" aria-hidden />
      </Link>
    </section>
  )
}

/**
 * The loan's extension history, and where it continued from or to.
 *
 * Rendered only when there is something to say. Each line is what was agreed,
 * read off the LoanExtension row: the day, the weeks added, the old and new due
 * dates, the interest added, and — when the borrower paid the interest that day —
 * that payment and a link to the loan the capital carried on as. The latest one
 * can be undone, for an extension entered by mistake.
 */
function ExtensionsSection({ extensions }: { extensions: LoanExtensions }) {
  if (extensions.rows.length === 0 && !extensions.continuedFrom) return null
  const latest = extensions.rows.at(-1)

  return (
    <section className="bg-card space-y-3 rounded-2xl p-4 ring-1 ring-border/70 shadow-rest">
      <div className="flex items-center gap-2.5">
        <IconChip icon={CalendarPlus} tint="amber" />
        <h2 className="text-base font-semibold tracking-tight">
          {extensions.rows.length === 0
            ? 'Continued loan'
            : extensions.rows.length === 1
              ? 'Extended once'
              : `Extended ${extensions.rows.length} times`}
        </h2>
      </div>

      {extensions.continuedFrom ? (
        <p className="text-muted-foreground text-sm">
          Carries on a loan extended {dateFormat.format(extensions.continuedFrom.on)}, after its interest was paid.{' '}
          <Link href={`/loans/${extensions.continuedFrom.loanId}`} className="text-brand font-medium">
            See the earlier loan
          </Link>
        </p>
      ) : null}

      {extensions.rows.length > 0 ? (
        <ul className="divide-border/70 divide-y text-sm">
          {extensions.rows.map((row) => (
            <li key={row.id} className="flex items-start justify-between gap-3 py-2">
              <div className="min-w-0">
                <div className="font-medium">
                  +{describeTerm(row.addedDays)} · {dateFormat.format(row.extendedOn)}
                </div>
                <div className="text-muted-foreground text-xs">
                  Was due {dateFormat.format(row.fromDueOn)}, now {dateFormat.format(row.toDueOn)} ·{' '}
                  <Money amount={row.addedInterest} variant="display" /> more interest
                </div>
                <div className="text-muted-foreground text-xs">
                  {row.continuedLoanId ? (
                    <>
                      <Money amount={row.interestPaid} variant="display" /> interest paid that day ·{' '}
                      <Link href={`/loans/${row.continuedLoanId}`} className="text-brand font-medium">
                        continued as a new loan
                      </Link>
                    </>
                  ) : (
                    'Nothing paid then; it is all due at the end.'
                  )}
                </div>
              </div>
              {row.id === latest?.id ? (
                <ActionForm
                  action={undoExtension}
                  sound="trash"
                  values={{ extensionId: row.id }}
                  variant="ghost"
                  size="sm"
                  pendingLabel="Undoing…"
                  confirm={{
                    title: 'Undo this extension?',
                    body: row.continuedLoanId
                      ? 'The new loan is removed, and this loan goes back to running with its interest unpaid.'
                      : 'The loan goes back to its old due date and interest.',
                    action: 'Undo extension',
                  }}
                >
                  Undo
                </ActionForm>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}

import { type Centavos, centavos } from './centavos.ts'

/**
 * HOW FAR AN ADVANCE MARKER HAS BEEN PAID BACK. A marker moves no money (see
 * AdvanceMarker in schema.prisma); this only reads the loans it names.
 *
 * One rule per loan on the marker:
 *   back = interest collected on the loan since the marker was made,
 *          never below zero and never above the amount that counts.
 *
 * "Collected" is the pot's share of the loan's interest minus what is still to
 * collect (LenderFunding.earnings - toCollect). A repaid loan has nothing left
 * to collect, so it counts as fully back without a case of its own.
 *
 * A loan that is no longer there (deleted) is left out of the marker entirely:
 * it can neither pay the advance back nor hold the marker open forever.
 *
 * The marker is CLOSED when every loan still on it has paid back its amount.
 */

export type MarkerPart = { loanId: string; amount: Centavos; collectedAtMark: Centavos }

/** What the page already knows about a loan: the pot's share of its interest, and what of it is still to come. */
export type LoanInterest = { earnings: Centavos; toCollect: Centavos }

export type PartProgress = MarkerPart & { back: Centavos }

export type MarkerProgress = {
  /** What the loans on it count for, added up. */
  covered: Centavos
  /** What of that has come in since the marker was made. */
  back: Centavos
  /** The advance minus what the loans cover. Zero when they cover all of it. */
  notCovered: Centavos
  /** back as a share of the advance, 0 to 100, rounded down so 100 means really paid back. */
  percent: number
  closed: boolean
  parts: PartProgress[]
}

export function markerProgress(
  target: Centavos,
  parts: MarkerPart[],
  loans: ReadonlyMap<string, LoanInterest>,
): MarkerProgress {
  const live: PartProgress[] = []
  for (const part of parts) {
    const loan = loans.get(part.loanId)
    if (!loan) continue
    const collected = loan.earnings - loan.toCollect
    const back = Math.min(Math.max(collected - part.collectedAtMark, 0), part.amount)
    live.push({ ...part, back: centavos(back) })
  }

  const covered = live.reduce((total, part) => total + part.amount, 0)
  const back = live.reduce((total, part) => total + part.back, 0)
  return {
    covered: centavos(covered),
    back: centavos(back),
    notCovered: centavos(Math.max(target - covered, 0)),
    percent: target > 0 ? Math.min(100, Math.floor((back / target) * 100)) : 0,
    closed: live.length > 0 && live.every((part) => part.back >= part.amount),
    parts: live,
  }
}

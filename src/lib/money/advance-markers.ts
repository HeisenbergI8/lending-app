import { type Centavos, centavos } from './centavos.ts'

/**
 * HOW FAR AN ADVANCE MARKER HAS BEEN PAID BACK. A marker moves no money (see
 * AdvanceMarker in schema.prisma); this only reads the loans it names.
 *
 * WHAT A LOAN COUNTS FOR: what it still has to bring back to the pot, capital
 * plus the pot's interest still to collect (the Admin's call, 2026-12-05; it
 * was interest only before). That is `stillToComeBack`, and it is the most one
 * loan can count for on a marker.
 *
 * One rule per loan on the marker:
 *   back = what the loan has brought back since the marker was made,
 *          never below zero and never above the amount that counts.
 *
 * "Brought back" is the pot's interest collected so far (earnings - toCollect)
 * plus the capital once the loan is repaid. Weekly payments carry interest only;
 * capital comes back in one piece when the loan is settled.
 *
 * A loan that is no longer there (deleted) is left out of the marker entirely:
 * it can neither pay the advance back nor hold the marker open forever.
 *
 * The marker is CLOSED when every loan still on it has paid back its amount.
 */

export type MarkerPart = { loanId: string; amount: Centavos; collectedAtMark: Centavos }

/** What the page already knows about one of the pot's loans. */
export type LoanReturn = {
  principal: Centavos
  earnings: Centavos
  toCollect: Centavos
  /** Settled: the capital is back in the pot. */
  repaid: boolean
}

/** What a running loan still has to bring back: the most it can count for on a marker. */
export function stillToComeBack(loan: LoanReturn): Centavos {
  return centavos(loan.repaid ? 0 : loan.principal + loan.toCollect)
}

/** What a loan has brought back to the pot so far. Stored on a marker as collectedAtMark. */
export function broughtBack(loan: LoanReturn): Centavos {
  return centavos(loan.earnings - loan.toCollect + (loan.repaid ? loan.principal : 0))
}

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
  loans: ReadonlyMap<string, LoanReturn>,
): MarkerProgress {
  const live: PartProgress[] = []
  for (const part of parts) {
    const loan = loans.get(part.loanId)
    if (!loan) continue
    const back = Math.min(Math.max(broughtBack(loan) - part.collectedAtMark, 0), part.amount)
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

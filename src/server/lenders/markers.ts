import { type Centavos, centavos } from '../../lib/money/centavos.ts'
import { type LoanReturn, type MarkerProgress, markerProgress } from '../../lib/money/advance-markers.ts'
import { db } from '../db.ts'
import { type LenderDetail } from './queries.ts'

/**
 * Advance markers on one pot, with how far each has been paid back.
 *
 * Read on the Admin pot only (decisions.md, 3). The loans' figures come from
 * the LenderDetail the page already holds, so a marker's progress is drawn on
 * exactly the figures the "Out with" rows show, and never on a second query
 * that could disagree with them.
 */

export type AdvanceMarkerView = {
  id: string
  name: string
  colorHex: string
  note: string | null
  target: Centavos
  createdAt: Date
  progress: MarkerProgress
  /** One per loan still on the marker, with the borrower's name for the card. */
  loans: { loanId: string; borrowerName: string; amount: Centavos; back: Centavos }[]
}

export function returnsByLoan(lender: Pick<LenderDetail, 'fundings' | 'settled'>): Map<string, LoanReturn> {
  return new Map(
    [...lender.fundings, ...lender.settled].map((row) => [
      row.loanId,
      { principal: row.principal, earnings: row.earnings, toCollect: row.toCollect, repaid: row.state === 'paid' },
    ]),
  )
}

export async function advanceMarkers(
  userId: string,
  lender: Pick<LenderDetail, 'id' | 'isSelf' | 'fundings' | 'settled'>,
): Promise<AdvanceMarkerView[]> {
  if (!lender.isSelf) return []

  const rows = await db.advanceMarker.findMany({
    where: { userId, lenderId: lender.id },
    include: { loans: true },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  })

  const returns = returnsByLoan(lender)
  const names = new Map([...lender.fundings, ...lender.settled].map((row) => [row.loanId, row.borrowerName]))

  // A marker whose loans have all been deleted has nothing left to show or to
  // pay it back, so it is left out rather than shown as an empty card forever.
  return rows.flatMap((row) => {
    const progress = markerProgress(
      centavos(row.targetCentavos),
      row.loans.map((part) => ({
        loanId: part.loanId,
        amount: centavos(part.amountCentavos),
        collectedAtMark: centavos(part.collectedAtMarkCentavos),
      })),
      returns,
    )
    if (progress.parts.length === 0) return []
    return [{
      id: row.id,
      name: row.name,
      colorHex: row.colorHex,
      note: row.note,
      target: centavos(row.targetCentavos),
      createdAt: row.createdAt,
      progress,
      loans: progress.parts.map((part) => ({
        loanId: part.loanId,
        borrowerName: names.get(part.loanId) ?? 'A loan',
        amount: part.amount,
        back: part.back,
      })),
    }]
  })
}

/** Loan id → the open marker it is on, with the amount of it that counts. */
export function openMarkerByLoan(markers: AdvanceMarkerView[]): Map<string, { marker: AdvanceMarkerView; amount: Centavos }> {
  const map = new Map<string, { marker: AdvanceMarkerView; amount: Centavos }>()
  for (const marker of markers) {
    if (marker.progress.closed) continue
    for (const part of marker.loans) map.set(part.loanId, { marker, amount: part.amount })
  }
  return map
}

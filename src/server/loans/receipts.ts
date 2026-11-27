import { type Centavos, centavos } from '../../lib/money/centavos.ts'
import { db } from '../db.ts'
import { type ProofFileView, signFiles } from '../payments/queries.ts'
import { isMissingTable } from './extensions.ts'

/**
 * Every receipt on one loan, each labelled with WHAT it backs and WHEN.
 *
 * The Receipts tab on the loan page. Before it, the screenshots were spread
 * over three places (the money sent, each week's row, the settling payment)
 * and a week's were hidden behind a button, so checking "do I have a receipt
 * for every collection?" meant opening twenty rows one by one (owner, 2026-11-27).
 *
 * The links are signed only when this tab is opened, never on the loan page's
 * other tabs: a weekly loan can carry forty files, and minting forty links on
 * every render is the cost payments/queries.ts warns about.
 */

export type ReceiptKind = 'sent' | 'week' | 'final'

export type ReceiptGroup = {
  /** Stable, for React keys and the #anchor a week row links to. */
  key: string
  kind: ReceiptKind
  /** "Money sent to the borrower", "Week 3 interest", "Final payment". */
  title: string
  /** The day the money moved: the loan's start, or the day it was paid. */
  on: Date
  amount: Centavos
  /** The payment to attach to; null for the money sent, which attaches to the loan. */
  paymentId: string | null
  files: ProofFileView[]
}

export type LoanReceipts = { groups: ReceiptGroup[]; missing: number }

export async function receiptsForLoan(
  userId: string,
  loan: {
    id: string
    startOn: Date
    capital: Centavos
    weekly: boolean
    /** Made by an extension: no money was sent, so no transfer to show. */
    continuation: boolean
    /** Closed by an extension with the interest paid: its "payment" is that interest, not a repayment. */
    rolledOver: boolean
  },
): Promise<LoanReceipts> {
  const [sentRows, payments] = await Promise.all([
    db.loanProof
      .findMany({
        where: { loanId: loan.id, userId, deletedAt: null },
        orderBy: { uploadedAt: 'asc' },
        select: { id: true, mimeType: true, sizeBytes: true, storagePath: true },
      })
      // Before the LoanProof table exists there is nothing to show for the money sent.
      .catch((error: unknown) => {
        if (isMissingTable(error)) return null
        throw error
      }),
    db.payment.findMany({
      where: { loanId: loan.id, userId, deletedAt: null },
      orderBy: [{ paidOn: 'asc' }],
      select: {
        id: true,
        weekNumber: true,
        paidOn: true,
        amountCentavos: true,
        proofFiles: {
          where: { deletedAt: null },
          orderBy: { uploadedAt: 'asc' },
          select: { id: true, mimeType: true, sizeBytes: true, storagePath: true },
        },
      },
    }),
  ])

  const groups: ReceiptGroup[] = []

  // A loan continued by an extension sent no money, so it has no transfer to show.
  if (sentRows && !(loan.continuation && sentRows.length === 0)) {
    groups.push({
      key: 'sent',
      kind: 'sent',
      title: 'Money sent to the borrower',
      on: loan.startOn,
      amount: loan.capital,
      paymentId: null,
      files: await signFiles(sentRows),
    })
  }

  // Weeks in order, then the settling payment last: the order the money moved in.
  const ordered = [...payments].sort((a, b) => (a.weekNumber ?? Infinity) - (b.weekNumber ?? Infinity))
  const signed = await Promise.all(ordered.map((payment) => signFiles(payment.proofFiles)))
  ordered.forEach((payment, index) => {
    const week = payment.weekNumber
    groups.push({
      key: week === null ? 'final' : `week-${week}`,
      kind: week === null ? 'final' : 'week',
      title:
        week !== null
          ? `Week ${week} interest`
          : loan.rolledOver
            ? 'Interest paid at extension'
            : loan.weekly
              ? 'Final payment: capital and last week'
              : 'Full payment',
      on: payment.paidOn,
      amount: centavos(payment.amountCentavos),
      paymentId: payment.id,
      files: signed[index],
    })
  })

  return { groups, missing: groups.filter((group) => group.files.length === 0).length }
}

/**
 * How many screenshots of the money sent, without signing any: the tab badge
 * needs the count on every render, the links only when the tab is open.
 * Null before the LoanProof table exists.
 */
export async function sentProofCount(userId: string, loanId: string): Promise<number | null> {
  try {
    return await db.loanProof.count({ where: { loanId, userId, deletedAt: null } })
  } catch (error) {
    if (isMissingTable(error)) return null
    throw error
  }
}

'use server'

import { revalidatePath } from 'next/cache'

import { centavos, formatPesos, parsePesos } from '../../lib/money/centavos.ts'
import { broughtBack, stillToComeBack } from '../../lib/money/advance-markers.ts'
import { isMarkerHex } from '../../lib/marker-colors.ts'
import { requireUser } from '../auth/guard.ts'
import { db } from '../db.ts'
import { type FormState, NO_ERROR, amount, failed, text } from '../forms.ts'
import { advanceMarkers, openMarkerByLoan } from './markers.ts'
import { getLender } from './queries.ts'

/**
 * Saving and removing advance markers. A marker moves no money (see
 * AdvanceMarker in schema.prisma), so nothing here touches the ledger.
 *
 * Every figure the form showed is checked again here, from the rows as they are
 * now: what each loan still has to collect, and whether another marker took the
 * loan in another tab. A posted number is a request, not a fact.
 */

const NAME_MAX = 60
const NOTE_MAX = 200
/** The amount columns are Postgres INTEGER: centavos above this cannot be stored. */
const AMOUNT_MAX = 2_147_483_647

export async function createAdvanceMarker(_prev: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser()

  const lender = await getLender(user.id, text(form, 'lenderId'))
  if (!lender || !lender.isSelf) return failed('Markers go on the Admin pot only.')

  const name = text(form, 'name')
  if (!name) return failed('Give the marker a name.')
  if (name.length > NAME_MAX) return failed(`Keep the name under ${NAME_MAX} characters.`)

  // The advance may be left empty: it is then the loans' total, worked out
  // below from the amounts that passed every check (decisions.md, 16).
  const targetTyped = text(form, 'target')
  const target = targetTyped ? amount(form, 'target') : null
  if (target && !target.ok) return failed(`Advance: ${target.error}`)

  const colorHex = text(form, 'color').toLowerCase()
  if (!isMarkerHex(colorHex)) return failed('Pick a colour for the marker.')

  const note = text(form, 'note')
  if (note.length > NOTE_MAX) return failed(`Keep the note under ${NOTE_MAX} characters.`)

  const loanIds = [...new Set(form.getAll('loanIds').map(String))]
  if (loanIds.length === 0) return failed('Pick at least one loan.')

  const running = new Map(lender.fundings.map((row) => [row.loanId, row]))
  const taken = openMarkerByLoan(await advanceMarkers(user.id, lender))

  const parts = []
  for (const loanId of loanIds) {
    const row = running.get(loanId)
    if (!row) return failed('One of the loans is no longer running. Close the form and pick again.')
    const other = taken.get(loanId)
    if (other) return failed(`${row.borrowerName}'s loan is already on ${other.marker.name}.`)
    // Capital plus the Admin interest still to collect (decisions.md, 5-6).
    const loan = { principal: row.principal, earnings: row.earnings, toCollect: row.toCollect, repaid: false }
    const most = stillToComeBack(loan)
    if (most <= 0) return failed(`${row.borrowerName}'s loan has nothing left to bring back.`)

    const typed = parsePesos(text(form, `amount-${loanId}`))
    if (!typed.ok || typed.value <= 0) return failed(`Enter how much of ${row.borrowerName}'s loan counts.`)
    if (typed.value > most) {
      return failed(`${row.borrowerName}'s loan has only ${formatPesos(most)} left to bring back to the Admin pot.`)
    }
    parts.push({ loanId, amountCentavos: typed.value, collectedAtMarkCentavos: broughtBack(loan) })
  }

  const targetCentavos = target?.ok ? target.value : centavos(parts.reduce((total, part) => total + part.amountCentavos, 0))
  if (targetCentavos > AMOUNT_MAX) return failed('That advance is too large to record.')

  await db.advanceMarker.create({
    data: {
      userId: user.id,
      lenderId: lender.id,
      name,
      colorHex,
      note: note || null,
      targetCentavos,
      loans: { create: parts },
    },
  })

  revalidatePath(`/lenders/${lender.id}`)
  return NO_ERROR
}

/**
 * Removing a marker deletes it for real. It is a label, not money history, so
 * there is nothing for Recently Deleted to keep: the loans and the ledger are
 * exactly as they were, and marking them again takes a minute.
 */
export async function removeAdvanceMarker(_prev: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser()

  const marker = await db.advanceMarker.findFirst({
    where: { id: text(form, 'markerId'), userId: user.id },
    select: { id: true, lenderId: true },
  })
  if (!marker) return failed('That marker is already gone.')

  await db.advanceMarker.deleteMany({ where: { id: marker.id, userId: user.id } })

  revalidatePath(`/lenders/${marker.lenderId}`)
  return NO_ERROR
}

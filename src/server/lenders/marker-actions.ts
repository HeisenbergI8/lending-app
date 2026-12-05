'use server'

import { revalidatePath } from 'next/cache'

import { formatPesos, parsePesos } from '../../lib/money/centavos.ts'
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

  const target = amount(form, 'target')
  if (!target.ok) return failed(`Advance: ${target.error}`)
  if (target.value > AMOUNT_MAX) return failed('That advance is too large to record.')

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
    if (row.toCollect <= 0) return failed(`${row.borrowerName}'s loan has no Admin interest left to collect.`)

    const typed = parsePesos(text(form, `amount-${loanId}`))
    if (!typed.ok || typed.value <= 0) return failed(`Enter how much of ${row.borrowerName}'s loan counts.`)
    if (typed.value > row.toCollect) {
      return failed(`${row.borrowerName}'s loan has only ${formatPesos(row.toCollect)} of Admin interest left.`)
    }
    parts.push({ loanId, amountCentavos: typed.value, collectedAtMarkCentavos: row.earnings - row.toCollect })
  }

  await db.advanceMarker.create({
    data: {
      userId: user.id,
      lenderId: lender.id,
      name,
      colorHex,
      note: note || null,
      targetCentavos: target.value,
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

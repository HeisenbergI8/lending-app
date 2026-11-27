'use client'

import Image from 'next/image'
import { useState } from 'react'
import { AlertTriangle, CalendarCheck, CheckCircle2, FileText, Paperclip, Plus, Send } from 'lucide-react'

import { ActionForm } from '@/components/forms.tsx'
import { Money } from '@/components/money.tsx'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import { deleteLoanProof } from '@/server/loans/proof-actions.ts'
import type { LoanReceipts, ReceiptGroup } from '@/server/loans/receipts.ts'
import { deleteProof } from '@/server/payments/actions.ts'
import type { ProofFileView } from '@/server/payments/queries.ts'

import { AddProofForm } from './payment-panel.tsx'

/**
 * Every receipt on the loan, one card per thing the money did: sent to the
 * borrower, each week collected, the final payment. Each card says what it is,
 * the day, the amount, and whether a receipt is in, so a missing one stands out
 * without opening anything (owner, 2026-11-27).
 *
 * "Missing only" is the tracking view: what is still to chase.
 */

const dateFormat = new Intl.DateTimeFormat('en-PH', { day: 'numeric', month: 'short', year: 'numeric' })

const ICON = { sent: Send, week: CalendarCheck, final: CheckCircle2 } as const

export function ReceiptsTab({ loanId, receipts }: { loanId: string; receipts: LoanReceipts }) {
  const [missingOnly, setMissingOnly] = useState(false)
  const { groups, missing } = receipts
  const shown = missingOnly ? groups.filter((group) => group.files.length === 0) : groups

  if (groups.length === 0) {
    return (
      <p className="text-muted-foreground bg-card/60 border-border rounded-2xl border border-dashed p-6 text-center text-sm">
        No money has moved on this loan yet, so there are no receipts to keep.
      </p>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className={cn('inline-flex items-center gap-1.5 text-sm font-medium', missing > 0 ? 'text-status-warning' : 'text-status-good')}>
          {missing > 0 ? <AlertTriangle className="size-4" aria-hidden /> : <CheckCircle2 className="size-4" aria-hidden />}
          {missing > 0
            ? `${missing} of ${groups.length} ${missing === 1 ? 'has' : 'have'} no receipt yet`
            : `All ${groups.length} have a receipt`}
        </p>

        {missing > 0 ? (
          <div className="bg-muted inline-flex rounded-full p-1 text-xs font-medium" role="group" aria-label="Which receipts">
            {[
              { label: 'All', value: false },
              { label: `Missing (${missing})`, value: true },
            ].map((option) => (
              <button
                key={option.label}
                type="button"
                aria-pressed={missingOnly === option.value}
                onClick={() => setMissingOnly(option.value)}
                className={cn(
                  'min-h-9 cursor-pointer rounded-full px-3 transition-colors',
                  missingOnly === option.value ? 'bg-card text-foreground shadow-rest' : 'text-muted-foreground',
                )}
              >
                {option.label}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      <ol className="space-y-3">
        {shown.map((group) => (
          <ReceiptCard key={group.key} loanId={loanId} group={group} />
        ))}
      </ol>
    </div>
  )
}

function ReceiptCard({ loanId, group }: { loanId: string; group: ReceiptGroup }) {
  const [adding, setAdding] = useState(false)
  const Icon = ICON[group.kind]
  const none = group.files.length === 0
  const sent = group.kind === 'sent'

  return (
    <li id={group.key} className="bg-card scroll-mt-24 space-y-3 rounded-2xl p-4 ring-1 ring-border/70 shadow-rest">
      <div className="flex items-start gap-3">
        <span className="bg-brand-bg text-brand-strong flex size-9 shrink-0 items-center justify-center rounded-xl">
          <Icon className="size-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold">{group.title}</h3>
          <p className="text-muted-foreground text-xs">
            <Money amount={group.amount} variant="display" /> · {sent ? 'sent' : 'paid'} {dateFormat.format(group.on)}
          </p>
        </div>
        {none ? (
          <span className="text-status-warning bg-status-warning-bg inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium">
            <AlertTriangle className="size-3.5" aria-hidden />
            Missing
          </span>
        ) : (
          <span className="text-status-good bg-status-good-bg inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium">
            <Paperclip className="size-3.5" aria-hidden />
            {group.files.length}
          </span>
        )}
      </div>

      {none ? null : (
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5">
          {group.files.map((file, index) => (
            <li key={file.id}>
              <ReceiptThumb
                file={file}
                label={`${group.title} · ${dateFormat.format(group.on)}`}
                position={group.files.length > 1 ? `Receipt ${index + 1} of ${group.files.length}` : 'Receipt'}
                // The money sent keeps at least one screenshot; the server refuses the last one anyway.
                remove={sent ? (group.files.length > 1 ? { action: deleteLoanProof, field: 'loanProofId' } : null) : { action: deleteProof, field: 'proofFileId' }}
              />
            </li>
          ))}
        </ul>
      )}

      {adding ? (
        <div className="border-border/70 space-y-2 border-t pt-3">
          <AddProofForm loanId={loanId} paymentId={group.paymentId ?? undefined} sent={sent} />
          <Button type="button" variant="ghost" size="sm" onClick={() => setAdding(false)}>
            Done
          </Button>
        </div>
      ) : (
        <Button type="button" variant={none ? 'outline' : 'ghost'} size="sm" onClick={() => setAdding(true)}>
          <Plus className="size-4" aria-hidden />
          {none ? 'Add receipt' : 'Add another'}
        </Button>
      )}
    </li>
  )
}

/** A square thumbnail that opens the full receipt, labelled with what it is for and the day. */
function ReceiptThumb({
  file,
  label,
  position,
  remove,
}: {
  file: ProofFileView
  label: string
  position: string
  remove: { action: React.ComponentProps<typeof ActionForm>['action']; field: string } | null
}) {
  const tile = 'bg-muted ring-border/70 relative flex aspect-square w-full items-center justify-center overflow-hidden rounded-xl ring-1'

  if (!file.url) {
    return (
      <div className={cn(tile, 'text-muted-foreground p-2 text-center text-[11px]')}>Link unavailable</div>
    )
  }
  if (file.isPdf) {
    // A document needs a reader, not a lightbox.
    return (
      <a href={file.url} target="_blank" rel="noopener noreferrer" className={cn(tile, 'text-muted-foreground flex-col gap-1 text-[11px]')}>
        <FileText className="size-5" aria-hidden />
        PDF
      </a>
    )
  }

  return (
    <Dialog>
      <DialogTrigger asChild>
        <button type="button" className={cn(tile, 'focus-visible:ring-ring/50 cursor-pointer focus-visible:ring-3 focus-visible:outline-none')}>
          {/* Signed and short-lived, from a private bucket: Next's optimizer could not fetch it. */}
          <Image src={file.url} alt="" fill sizes="(max-width: 640px) 33vw, 160px" unoptimized className="object-cover" />
          <span className="sr-only">Open {position.toLowerCase()} for {label}</span>
        </button>
      </DialogTrigger>
      <DialogContent className="max-w-3xl p-3">
        <DialogTitle className="px-1 pt-1.5 text-sm">{label}</DialogTitle>
        <p className="text-muted-foreground -mt-1 px-1 pb-2 text-xs">{position}</p>
        <div className="ring-border/60 relative h-[65vh] w-full overflow-hidden rounded-xl ring-1">
          <Image src={file.url} alt={label} fill sizes="(max-width: 768px) 100vw, 768px" unoptimized className="object-contain" />
        </div>
        {remove ? (
          <div className="flex justify-end pt-1">
            <ActionForm
              action={remove.action}
              sound="trash"
              values={{ [remove.field]: file.id }}
              variant="ghost"
              size="sm"
              pendingLabel="Removing…"
              confirm={{
                title: 'Remove this receipt?',
                body: 'It stops showing on the loan. It is not listed on Recently Deleted, so put it back by uploading it again.',
                action: 'Remove receipt',
              }}
            >
              Remove
            </ActionForm>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

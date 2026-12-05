'use client'

import { useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Plus, Tag } from 'lucide-react'

import { Avatar } from '@/components/avatar.tsx'
import { FormDialog } from '@/components/forms.tsx'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { type Centavos, centavos, formatPesos, parsePesos } from '@/lib/money/centavos.ts'
import { DEFAULT_MARKER_HEX, MARKER_SAMPLES, markerColorName, markerTones } from '@/lib/marker-colors.ts'
import { type FormState } from '@/lib/form-state.ts'
import { cn } from '@/lib/utils'
import { createAdvanceMarker } from '@/server/lenders/marker-actions.ts'

export type MarkCandidate = {
  loanId: string
  borrowerName: string
  photo: string | null
  /** "Due Dec 20 · 10 weeks", already worded by the page. */
  when: string
  /** The Admin interest still to collect: the most this loan can count for. */
  toCollect: Centavos
  /** The open marker this loan is already on, if any. It cannot be ticked. */
  lockedBy: string | null
}

/** Pesos as the Admin would type them: "24,000" or "24,000.50", never "24,000.00". */
function typed(amount: Centavos): string {
  return formatPesos(amount).replace('₱', '').replace(/\.00$/, '')
}

function parsed(value: string): Centavos {
  const result = parsePesos(value)
  return result.ok ? result.value : centavos(0)
}

/**
 * Marking loans for an advance (decisions.md, 13): tick the rows, a bar at the
 * bottom keeps count, Next opens the form. Lives under ?mark=1 so Cancel is a
 * plain link back and the list underneath is every running loan, not one page.
 *
 * The totals in the form are a preview. The server checks every amount again.
 */
export function MarkLoans({
  lenderId,
  candidates,
  exitHref,
}: {
  lenderId: string
  candidates: MarkCandidate[]
  exitHref: string
}) {
  const router = useRouter()
  const saved = useRef(false)
  const [picked, setPicked] = useState<string[]>([])
  const [open, setOpen] = useState(false)
  const [target, setTarget] = useState('')
  const [name, setName] = useState('')
  const [color, setColor] = useState<string>(DEFAULT_MARKER_HEX)
  const [amounts, setAmounts] = useState<Record<string, string>>({})

  const chosen = useMemo(() => candidates.filter((row) => picked.includes(row.loanId)), [candidates, picked])
  const amountOf = (row: MarkCandidate) => amounts[row.loanId] ?? typed(row.toCollect)
  const cover = chosen.reduce((total, row) => total + Math.min(parsed(amountOf(row)), row.toCollect), 0)
  const advance = parsed(target)
  const gap = advance - cover
  const custom = !MARKER_SAMPLES.some((sample) => sample.hex === color)
  const tones = markerTones(color)

  const toggle = (loanId: string) =>
    setPicked((now) => (now.includes(loanId) ? now.filter((id) => id !== loanId) : [...now, loanId]))

  async function save(previous: FormState, form: FormData): Promise<FormState> {
    const result = await createAdvanceMarker(previous, form)
    if (result.error === null) saved.current = true
    return result
  }

  const pickedLabel = picked.length === 1 ? '1 loan picked' : `${picked.length} loans picked`

  return (
    <div className="space-y-3">
      <p className="bg-brand-bg text-brand rounded-xl px-3 py-2.5 text-sm">
        Tick the loans that will pay back the advance. Loans already on a marker can&rsquo;t be ticked.
      </p>

      <ul className="space-y-2">
        {candidates.map((row) => {
          const checked = picked.includes(row.loanId)
          const locked = row.lockedBy !== null
          return (
            <li key={row.loanId}>
              <label
                className={cn(
                  'bg-card flex items-center gap-3 rounded-2xl p-3 ring-1 transition-[box-shadow,--tw-ring-color] duration-200',
                  checked ? 'ring-brand bg-brand-bg ring-2' : 'ring-border/70 shadow-rest',
                  locked ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
                )}
              >
                <input
                  type="checkbox"
                  className="accent-brand size-5 shrink-0"
                  checked={checked}
                  disabled={locked}
                  onChange={() => toggle(row.loanId)}
                />
                <Avatar name={row.borrowerName} photo={row.photo} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{row.borrowerName}</div>
                  <div className="text-muted-foreground mt-0.5 text-xs">{row.when}</div>
                  {locked ? <div className="text-muted-foreground mt-0.5 text-xs">Already on {row.lockedBy}</div> : null}
                </div>
                <div className="shrink-0 text-right">
                  <div className="money-column text-sm font-semibold">{formatPesos(row.toCollect)}</div>
                  <div className="text-muted-foreground text-xs">interest left</div>
                </div>
              </label>
            </li>
          )
        })}
      </ul>

      <div className="bg-foreground text-background sticky bottom-3 z-10 flex items-center justify-between gap-3 rounded-2xl py-2 pr-2 pl-4 shadow-lg">
        <span className="text-sm font-medium">{pickedLabel}</span>
        <span className="flex gap-2">
          <Button asChild variant="ghost" className="text-background hover:bg-background/15 hover:text-background">
            <Link href={exitHref} scroll={false}>
              Cancel
            </Link>
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={picked.length === 0}
            onClick={() => setOpen(true)}
          >
            Next
          </Button>
        </span>
      </div>

      <FormDialog
        action={save}
        sound="create"
        title="New marker"
        description={`${pickedLabel}. No money moves: this only marks which loans pay back the advance.`}
        submitLabel="Save marker"
        open={open}
        onOpenChange={(next) => {
          setOpen(next)
          if (!next && saved.current) router.replace(exitHref, { scroll: false })
        }}
      >
        <input type="hidden" name="lenderId" value={lenderId} />
        <input type="hidden" name="color" value={color} />
        {chosen.map((row) => (
          <input key={row.loanId} type="hidden" name="loanIds" value={row.loanId} />
        ))}

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="marker-name">Name</Label>
            <Input
              id="marker-name"
              name="name"
              autoComplete="off"
              maxLength={60}
              placeholder="Car downpayment"
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
            />
          </div>
          <PesoField id="marker-target" name="target" label="Advance the Admin took" value={target} onChange={setTarget} />
        </div>

        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-medium">
            Colour <span className="text-muted-foreground font-normal">· {markerColorName(color)}</span>
          </legend>
          <div className="flex flex-wrap items-center gap-2.5">
            {MARKER_SAMPLES.map((sample) => (
              <button
                key={sample.hex}
                type="button"
                aria-label={sample.name}
                aria-pressed={color === sample.hex}
                onClick={() => setColor(sample.hex)}
                className={cn(
                  'ring-offset-background size-9 rounded-full ring-offset-2 transition-shadow',
                  color === sample.hex ? 'ring-foreground ring-2' : 'ring-border ring-1',
                )}
                style={{ background: sample.hex }}
              />
            ))}
            <span className="bg-border mx-0.5 h-7 w-px" aria-hidden />
            <label
              title="Pick any colour"
              className={cn(
                'ring-offset-background relative flex size-9 cursor-pointer items-center justify-center rounded-full ring-offset-2',
                custom ? 'ring-foreground ring-2' : 'ring-border ring-1',
              )}
              style={{
                background: custom
                  ? color
                  : 'conic-gradient(#ea580c, #ca8a04, #16a34a, #0891b2, #2563eb, #7c3aed, #db2777, #ea580c)',
              }}
            >
              <input
                type="color"
                aria-label="Pick any colour"
                value={color}
                onChange={(event) => setColor(event.target.value.toLowerCase())}
                className="absolute inset-0 size-full cursor-pointer opacity-0"
              />
              <Plus className="size-4 text-white drop-shadow" aria-hidden />
            </label>
          </div>
          <div className="rounded-xl p-3 ring-1" style={{ background: tones.tint, ['--tw-ring-color' as string]: tones.line }}>
            <div className="text-muted-foreground mb-1.5 text-[11px] font-semibold tracking-wide uppercase">Preview on a row</div>
            <MarkerLine hex={color} name={name.trim() || 'Marker name'} amount={chosen[0] ? parsed(amountOf(chosen[0])) : centavos(0)} />
          </div>
        </fieldset>

        <div className="space-y-2">
          <Label htmlFor="marker-note">
            Note <span className="text-muted-foreground font-normal">(optional)</span>
          </Label>
          <Input id="marker-note" name="note" autoComplete="off" maxLength={200} placeholder="Taken Nov 20, interest claimed early" />
        </div>

        <div className="space-y-2">
          <div className="text-sm font-medium">How much of each loan counts</div>
          <ul className="divide-border divide-y">
            {chosen.map((row) => {
              const value = amountOf(row)
              const over = parsed(value) > row.toCollect
              return (
                <li key={row.loanId} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                  <div className="min-w-0 flex-[1_1_10rem]">
                    <label htmlFor={`amount-${row.loanId}`} className="block text-sm font-medium">
                      {row.borrowerName}
                    </label>
                    <span className="text-muted-foreground text-xs">Up to {formatPesos(row.toCollect)} of Admin interest left</span>
                  </div>
                  <PesoInput
                    id={`amount-${row.loanId}`}
                    name={`amount-${row.loanId}`}
                    value={value}
                    onChange={(next) => setAmounts((now) => ({ ...now, [row.loanId]: next }))}
                    className="w-36"
                  />
                  {over ? (
                    <p className="text-status-critical basis-full text-xs">
                      More than this loan pays the Admin. Lower it to {formatPesos(row.toCollect)} or less.
                    </p>
                  ) : null}
                </li>
              )
            })}
          </ul>
        </div>

        <dl className="bg-muted/60 space-y-1 rounded-xl px-3.5 py-3 text-sm">
          <div className="flex justify-between gap-3">
            <dt className="text-muted-foreground">Advance</dt>
            <dd className="money-column">{formatPesos(advance)}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-muted-foreground">Loans cover</dt>
            <dd className="money-column">{formatPesos(centavos(cover))}</dd>
          </div>
          <div className={cn('flex justify-between gap-3 font-semibold', gap > 0 ? 'text-status-critical' : 'text-status-good')}>
            <dt>{gap > 0 ? 'Not covered yet' : 'Fully covered'}</dt>
            <dd className="money-column">{formatPesos(centavos(Math.max(gap, 0)))}</dd>
          </div>
        </dl>
      </FormDialog>
    </div>
  )
}

/**
 * The line a marked row carries (decisions.md, 11): tag, marker name in its
 * colour, and how much of the loan's interest counts. Shared with the preview
 * so the form shows exactly what the row will.
 */
export function MarkerLine({ hex, name, amount }: { hex: string; name: string; amount: Centavos }) {
  const tones = markerTones(hex)
  return (
    <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs">
      <Tag className="size-3.5 shrink-0" style={{ color: tones.dot }} fill="currentColor" strokeWidth={0} aria-hidden />
      <span className="font-semibold" style={{ color: tones.ink }}>
        {name}
      </span>
      <span className="text-muted-foreground whitespace-nowrap">· {formatPesos(amount)} of its interest</span>
    </span>
  )
}

function PesoInput({
  id,
  name,
  value,
  onChange,
  className,
}: {
  id: string
  name: string
  value: string
  onChange: (value: string) => void
  className?: string
}) {
  return (
    <div className={cn('relative', className)}>
      <span className="text-muted-foreground pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm" aria-hidden>
        ₱
      </span>
      <Input
        id={id}
        name={name}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        placeholder="0.00"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="money-column pl-7 text-right"
        required
      />
    </div>
  )
}

function PesoField({
  id,
  name,
  label,
  value,
  onChange,
}: {
  id: string
  name: string
  label: string
  value: string
  onChange: (value: string) => void
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <PesoInput id={id} name={name} value={value} onChange={onChange} />
    </div>
  )
}

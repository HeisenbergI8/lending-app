import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { centavos } from '../../src/lib/money/centavos.ts'
import { type LoanReturn, broughtBack, markerProgress, stillToComeBack } from '../../src/lib/money/advance-markers.ts'

const peso = (n: number) => centavos(n * 100)
const loan = (earnings: number, toCollect: number, principal = 0, repaid = false): LoanReturn => ({
  principal: peso(principal),
  earnings: peso(earnings),
  toCollect: peso(toCollect),
  repaid,
})

describe('markerProgress', () => {
  test('nothing collected since marking means nothing back', () => {
    const loans = new Map([['a', loan(36_000, 24_000)]])
    const p = markerProgress(peso(40_000), [{ loanId: 'a', amount: peso(24_000), collectedAtMark: peso(12_000) }], loans)
    assert.equal(p.back, 0)
    assert.equal(p.covered, peso(24_000))
    assert.equal(p.notCovered, peso(16_000))
    assert.equal(p.closed, false)
  })

  test('interest collected before the marker never counts', () => {
    const loans = new Map([['a', loan(36_000, 19_200)]])
    const p = markerProgress(peso(24_000), [{ loanId: 'a', amount: peso(24_000), collectedAtMark: peso(12_000) }], loans)
    assert.equal(p.back, peso(4_800))
    assert.equal(p.percent, 20)
  })

  test('back is capped at the amount that counts', () => {
    const loans = new Map([['a', loan(36_000, 0)]])
    const p = markerProgress(peso(50_000), [{ loanId: 'a', amount: peso(10_000), collectedAtMark: peso(0) }], loans)
    assert.equal(p.back, peso(10_000))
  })

  test('closes when every loan has paid back its amount, even if the advance is not covered', () => {
    const loans = new Map([
      ['a', loan(10_000, 0)],
      ['b', loan(8_000, 0)],
    ])
    const p = markerProgress(
      peso(30_000),
      [
        { loanId: 'a', amount: peso(10_000), collectedAtMark: peso(0) },
        { loanId: 'b', amount: peso(8_000), collectedAtMark: peso(0) },
      ],
      loans,
    )
    assert.equal(p.closed, true)
    assert.equal(p.notCovered, peso(12_000))
    assert.equal(p.percent, 60)
  })

  test('stays open while one loan still owes', () => {
    const loans = new Map([
      ['a', loan(10_000, 0)],
      ['b', loan(8_000, 4_000)],
    ])
    const p = markerProgress(
      peso(18_000),
      [
        { loanId: 'a', amount: peso(10_000), collectedAtMark: peso(0) },
        { loanId: 'b', amount: peso(8_000), collectedAtMark: peso(0) },
      ],
      loans,
    )
    assert.equal(p.closed, false)
    assert.equal(p.back, peso(14_000))
  })

  test('a deleted loan drops out and cannot hold the marker open', () => {
    const loans = new Map([['a', loan(10_000, 0)]])
    const p = markerProgress(
      peso(20_000),
      [
        { loanId: 'a', amount: peso(10_000), collectedAtMark: peso(0) },
        { loanId: 'gone', amount: peso(10_000), collectedAtMark: peso(0) },
      ],
      loans,
    )
    assert.equal(p.covered, peso(10_000))
    assert.equal(p.closed, true)
  })

  test('a marker with no loans left is never closed', () => {
    const p = markerProgress(peso(5_000), [{ loanId: 'gone', amount: peso(5_000), collectedAtMark: peso(0) }], new Map())
    assert.equal(p.closed, false)
    assert.equal(p.percent, 0)
  })

  test('percent rounds down, so 100 only when it is all back', () => {
    const loans = new Map([['a', loan(10_000, 1)]])
    const p = markerProgress(peso(10_000), [{ loanId: 'a', amount: peso(10_000), collectedAtMark: peso(0) }], loans)
    assert.equal(p.percent, 99)
  })

  test('capital counts once the loan is repaid', () => {
    // Marked with 50k capital out and 6k interest still to come: counts up to 56k.
    const before = loan(12_000, 6_000, 50_000)
    const at = broughtBack(before)
    const after = new Map([['a', loan(12_000, 0, 50_000, true)]])
    const p = markerProgress(peso(56_000), [{ loanId: 'a', amount: peso(56_000), collectedAtMark: at }], after)
    assert.equal(p.back, peso(56_000))
    assert.equal(p.closed, true)
  })

  test('capital does not count while the loan is still running', () => {
    const loans = new Map([['a', loan(12_000, 0, 50_000)]])
    const p = markerProgress(peso(56_000), [{ loanId: 'a', amount: peso(56_000), collectedAtMark: peso(6_000) }], loans)
    assert.equal(p.back, peso(6_000))
    assert.equal(p.closed, false)
  })
})

describe('stillToComeBack', () => {
  test('is capital plus interest left on a running loan', () => {
    assert.equal(stillToComeBack(loan(12_000, 6_000, 50_000)), peso(56_000))
  })
  test('is nothing once repaid', () => {
    assert.equal(stillToComeBack(loan(12_000, 0, 50_000, true)), 0)
  })
})

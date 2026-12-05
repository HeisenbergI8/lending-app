import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { centavos } from '../../src/lib/money/centavos.ts'
import { type LoanInterest, markerProgress } from '../../src/lib/money/advance-markers.ts'

const peso = (n: number) => centavos(n * 100)
const loan = (earnings: number, toCollect: number): LoanInterest => ({ earnings: peso(earnings), toCollect: peso(toCollect) })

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
})

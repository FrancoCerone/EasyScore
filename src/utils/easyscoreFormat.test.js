import assert from 'node:assert/strict'
import test from 'node:test'
import { readTabSalaStrudel } from './easyscoreFormat.js'

test('strudel assente o vuoto: null', () => {
  assert.equal(readTabSalaStrudel({}), null)
  assert.equal(readTabSalaStrudel({ strudel: '   ' }), null)
  assert.equal(readTabSalaStrudel({ strudel: { code: '' } }), null)
  assert.equal(readTabSalaStrudel({ strudel: 42 }), null)
})

test('strudel come stringa: 4 beat per ciclo', () => {
  assert.deepEqual(readTabSalaStrudel({ strudel: 's("bd")' }), { code: 's("bd")', beatsPerCycle: 4 })
})

test('strudel come oggetto con beatsPerCycle', () => {
  assert.deepEqual(
    readTabSalaStrudel({ strudel: { code: 's("bd")', beatsPerCycle: 3 } }),
    { code: 's("bd")', beatsPerCycle: 3 }
  )
  assert.equal(readTabSalaStrudel({ strudel: { code: 'x', beatsPerCycle: 0 } }).beatsPerCycle, 4)
  assert.equal(readTabSalaStrudel({ strudel: { code: 'x', beatsPerCycle: 99 } }).beatsPerCycle, 32)
})

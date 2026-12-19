import assert from 'node:assert/strict'
import test from 'node:test'
import { buildMeasures, clockOffset, measureWindow, predictBeat } from './protocol.js'

test('due battute da un rigo da 8 beat con highlight 4', () => {
  const line = {
    x: 0.009551582369251363,
    y: 0.5995192843779815,
    w: 0.3763266086623961,
    h: 0.036210606304643345,
    beats: 8,
    highlight: 4
  }
  const measures = buildMeasures([{ lines: [line] }])
  assert.equal(measures.length, 2)
  assert.equal(measures[0].firstBeat, 1)
  assert.equal(measures[1].firstBeat, 5)
  assert.ok(Math.abs(measures[0].rect.w - line.w / 2) < 1e-12)
  assert.ok(Math.abs(measures[1].rect.x - (line.x + line.w / 2)) < 1e-12)
  assert.equal(measures[0].rect.y, line.y)
  assert.equal(measures[0].rect.h, line.h)
})

test('la finestra è una pagina 3×2 e cambia ogni 6 battute', () => {
  const measures = buildMeasures([{
    lines: [{ x: 0, y: 0, w: 1, h: 0.1, beats: 32, highlight: 4 }]
  }])
  const first = measureWindow(measures, 6)
  assert.equal(first.slots[0].firstBeat, 1)
  assert.equal(first.slots[1].firstBeat, 5)
  assert.equal(first.currentIndex, 1)
  assert.equal(first.cursor, 1 / 4)
  assert.equal(first.slots[5].firstBeat, 21)

  const nextPage = measureWindow(measures, 25)
  assert.equal(nextPage.slots[0].firstBeat, 25)
  assert.equal(nextPage.currentIndex, 0)
  assert.equal(nextPage.slots[2], null)
})

test('il beat previsto avanza solo mentre si suona', () => {
  const running = { beat: 1, bpm: 60, phase: 'running', countIn: null, at: 0 }
  assert.equal(predictBeat(running, 2000), 3)
  assert.equal(predictBeat({ ...running, phase: 'count-in' }, 2000), 1)
  assert.equal(predictBeat({ ...running, phase: 'paused' }, 2000), 1)
  assert.equal(predictBeat(running, 0), 1)
})

test('lo scarto di orologio toglie metà del viaggio', () => {
  assert.equal(clockOffset(1000, 5000, 1200), 3900)
})

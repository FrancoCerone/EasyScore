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

test('la finestra mostra precedente, corrente e successiva', () => {
  const measures = buildMeasures([{
    lines: [{ x: 0, y: 0, w: 1, h: 0.1, beats: 12, highlight: 4 }]
  }])
  const window = measureWindow(measures, 6)
  assert.equal(window.current.firstBeat, 5)
  assert.equal(window.prev.firstBeat, 1)
  assert.equal(window.next.firstBeat, 9)
  assert.equal(window.cursor, 1 / 4)
  assert.equal(window.placed, true)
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

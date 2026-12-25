import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createTabSalaScore,
  readTabSalaBpm,
  readTabSalaPrecount,
  readTabSalaStrudel,
  readTabSalaSyncMarks,
  readTabSalaIdleImage,
  readTabSalaVideo,
  readTabSalaVideoStart,
  videoSecondsAtBeat
} from './easyscoreFormat.js'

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

test('info fornisce bpm, precount, start e marker se mancano in cima', () => {
  const data = {
    info: {
      bpm: 96,
      precount: 4,
      videoStart: 1.5,
      syncMarks: [{ beat: 9, offset: 0.11 }]
    }
  }
  assert.equal(readTabSalaBpm(data), 96)
  assert.equal(readTabSalaPrecount(data), 4)
  assert.equal(readTabSalaVideoStart(data), 1.5)
  assert.deepEqual(readTabSalaSyncMarks(data), [{ beat: 9, offset: 0.11 }])
})

test('i marker spostano il video dal beat indicato in poi', () => {
  const score = {
    bpm: 60,
    videoStart: 2,
    syncMarks: [{ beat: 3, offset: 0.1 }, { beat: 5, offset: -0.05 }]
  }
  assert.equal(videoSecondsAtBeat(score, 1), 2)
  assert.ok(Math.abs(videoSecondsAtBeat(score, 3) - 4.1) < 1e-9)
  assert.ok(Math.abs(videoSecondsAtBeat(score, 5) - 6.05) < 1e-9)
})

test('video Base64 diventa un blob riproducibile', () => {
  const video = readTabSalaVideo({
    video: { name: 'prova.mp4', type: 'video/mp4', data: 'AAAA' }
  })
  assert.equal(video.name, 'prova.mp4')
  assert.equal(video.type, 'video/mp4')
  assert.equal(video.blob.size, 3)
})

test('immagine a riposo Base64 diventa un blob', () => {
  const idle = readTabSalaIdleImage({
    idleImage: { name: 'copertina.png', type: 'image/png', data: 'AAAA' }
  })
  assert.equal(idle.name, 'copertina.png')
  assert.equal(idle.type, 'image/png')
  assert.equal(idle.blob.size, 3)
})

test('createTabSalaScore legge info e video', () => {
  const image = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64'
  ).toString('base64')
  const score = createTabSalaScore({
    kind: 'tab-sala',
    pages: [{ image, type: 'image/png', lines: [{ x: 0.1, y: 0.1, w: 0.8, h: 0.1, beats: 4 }] }],
    info: { bpm: 88, precount: 2, videoStart: 0.4, syncMarks: [{ beat: 2, offset: -0.02 }] },
    video: { name: 'brano.mp4', type: 'video/mp4', data: 'AAAAIGZ0eXBpc29t' },
    idleImage: {
      name: 'copertina.png',
      type: 'image/png',
      data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
    }
  }, 'brano.easyscore.json', 'id-1')
  assert.equal(score.bpm, 88)
  assert.equal(score.precount, 2)
  assert.equal(score.videoStart, 0.4)
  assert.deepEqual(score.syncMarks, [{ beat: 2, offset: -0.02 }])
  assert.equal(score.videoName, 'brano.mp4')
  assert.ok(score.videoBlob)
  assert.equal(score.idleImageName, 'copertina.png')
  assert.ok(score.idleImageBlob)
})

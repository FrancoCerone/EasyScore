// Contratto EasyScore (master) ↔ occhiali (follower).
// Copia allineata: glasses/src/sync/protocol.ts

export const PROTOCOL_VERSION = 1

/** Codice sessione proposto di default: uguale negli occhiali (glasses/src/sync/protocol.ts). */
export const DEFAULT_SESSION = '1234'

export const normalizeSession = (value) => {
  const session = String(value ?? '').trim()
  if (!session || session.length > 32) return ''
  return session
}

export const isRelayUrl = (value) => /^wss?:\/\/\S+$/i.test(String(value ?? '').trim())

/** Percorso del relay sulla stessa origine della pagina: il dev server lo inoltra alla porta 8787. */
export const RELAY_PATH = '/relay'

export const defaultRelayUrl = (locationLike, configured = import.meta.env?.VITE_RELAY_URL) => {
  if (configured && isRelayUrl(configured)) return String(configured).trim()
  // Stessa origine: in https diventa wss:// senza certificati o porte in più.
  const protocol = locationLike?.protocol === 'https:' ? 'wss:' : 'ws:'
  const host = locationLike?.host || '127.0.0.1:3000'
  return `${protocol}//${host}${RELAY_PATH}`
}

/** Spartito da mandare una volta: pagine, righi, niente beat. */
export const toScorePayload = (score) => ({
  id: String(score.id),
  name: score.name || 'Spartito',
  bpm: score.bpm || 120,
  precount: score.precount || 0,
  pages: (score.pages || []).map((page) => ({
    name: page.name,
    imageUrl: page.url,
    lines: page.lines || [],
    notes: page.notes || []
  }))
})

export const stateMessage = (session, state) => ({
  v: PROTOCOL_VERSION,
  type: 'state',
  session,
  state: {
    beat: state.beat,
    bpm: state.bpm,
    phase: state.phase,
    countIn: state.countIn ?? null,
    at: state.at
  }
})

/**
 * Beat previsto sull'orologio del master.
 * Avanza solo mentre phase è "running": in conteggio e in pausa resta fermo.
 */
export const predictBeat = (state, masterNow) => {
  if (!state) return 0
  if (state.phase !== 'running') return state.beat
  const bpm = Number(state.bpm)
  if (!Number.isFinite(bpm) || bpm <= 0) return state.beat
  const elapsed = masterNow - state.at
  if (!Number.isFinite(elapsed) || elapsed <= 0) return state.beat
  return state.beat + Math.floor(elapsed / (60000 / bpm))
}

/** Scarto da sommare a Date.now() locale per stimare l'orologio del master. */
export const clockOffset = (sentAt, masterNow, receivedAt) => {
  const rtt = receivedAt - sentAt
  return masterNow - (sentAt + rtt / 2)
}

/**
 * Una battuta è un gruppo di `highlight` beat dentro il rigo.
 * Il rettangolo è in frazioni della pagina, come i righi del JSON.
 */
export const buildMeasures = (pages = []) => {
  const measures = []
  let beat = 1
  pages.forEach((page, pageIndex) => {
    for (const line of page.lines || []) {
      const count = line.beats
      const group = line.highlight || count
      if (!count || count < 1 || !group) continue
      const slice = line.w / count
      let origin = 0
      while (origin < count) {
        const widthBeats = Math.min(group, count - origin)
        measures.push({
          pageIndex,
          firstBeat: beat,
          beats: widthBeats,
          rect: {
            x: line.x + origin * slice,
            y: line.y,
            w: widthBeats * slice,
            h: line.h
          }
        })
        beat += widthBeats
        origin += widthBeats
      }
    }
  })
  return measures
}

/** Pagina da 6 battute, letta a righe su una griglia 3×2. */
export const MEASURE_WINDOW = 6

const blankWindow = () => ({
  slots: Array(MEASURE_WINDOW).fill(null),
  currentIndex: -1,
  cursor: 0,
  placed: false
})

export const measureWindow = (measures, beat) => {
  if (!measures.length) return blankWindow()

  let index = -1
  if (beat >= 1) {
    index = measures.findIndex(
      (measure) => beat >= measure.firstBeat && beat < measure.firstBeat + measure.beats
    )
    if (index < 0) index = measures.length - 1
  }
  const origin = index < 0 ? 0 : Math.floor(index / MEASURE_WINDOW) * MEASURE_WINDOW
  const slots = Array.from({ length: MEASURE_WINDOW }, (_, slot) => measures[origin + slot] ?? null)
  if (index < 0) return { slots, currentIndex: -1, cursor: 0, placed: false }

  const current = measures[index]
  const local = Math.min(current.beats, Math.max(0, beat - current.firstBeat))
  return {
    slots,
    currentIndex: index - origin,
    cursor: current.beats > 0 ? local / current.beats : 0,
    placed: true
  }
}

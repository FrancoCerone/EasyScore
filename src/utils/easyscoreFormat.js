// Formato spartito "tab-sala" esportato da EasyScore Configurator.
// Specifica: formato-easyscore.md

export const TAB_SALA_KIND = 'tab-sala'

const MIN_LINE_W = 0.02
const MIN_LINE_H = 0.015
const MIN_NOTE_W = 0.02
const MIN_NOTE_H = 0.015
const MAX_NOTE_TEXT = 400
const DEFAULT_BEATS = 8
const MAX_BEATS = 128
const DEFAULT_BPM = 120
const MIN_BPM = 30
const MAX_BPM = 300
const MAX_PRECOUNT = 32

export const isEasyScoreFileName = (name = '') => name.toLowerCase().endsWith('.json')

export const isTabSalaDocument = (data) =>
  !!data && typeof data === 'object' && data.kind === TAB_SALA_KIND

const tabSalaInfo = (data) =>
  data?.info && typeof data.info === 'object' ? data.info : {}

const tabSalaField = (data, key) => {
  if (data && data[key] != null) return data[key]
  const info = tabSalaInfo(data)
  return info[key] != null ? info[key] : undefined
}

const toNumber = (value) => {
  const n = typeof value === 'string' ? Number(value) : value
  return typeof n === 'number' && Number.isFinite(n) ? n : null
}

const clamp = (value, min, max) => Math.min(max, Math.max(min, value))

const normalizeLine = (raw) => {
  if (!raw || typeof raw !== 'object') return null

  const x = toNumber(raw.x)
  const y = toNumber(raw.y)
  let w = toNumber(raw.w)
  let h = toNumber(raw.h)
  if (x === null || y === null || w === null || h === null) return null

  w = Math.min(w, 1)
  h = Math.min(h, 1)
  if (w < MIN_LINE_W || h < MIN_LINE_H) return null

  const beatsRaw = toNumber(raw.beats)
  const beats = beatsRaw === null ? DEFAULT_BEATS : clamp(Math.round(beatsRaw), 1, MAX_BEATS)

  const highlightRaw = toNumber(raw.highlight)
  const highlight = highlightRaw === null ? beats : clamp(Math.round(highlightRaw), 1, beats)

  // Il rettangolo resta dentro la pagina: x + w e y + h non superano 1
  return {
    x: clamp(x, 0, 1 - w),
    y: clamp(y, 0, 1 - h),
    w,
    h,
    beats,
    highlight
  }
}

const normalizeNote = (raw) => {
  if (!raw || typeof raw !== 'object') return null

  const x = toNumber(raw.x)
  const y = toNumber(raw.y)
  let w = toNumber(raw.w)
  let h = toNumber(raw.h)
  if (x === null || y === null || w === null || h === null) return null

  w = Math.min(w, 1)
  h = Math.min(h, 1)
  if (w < MIN_NOTE_W || h < MIN_NOTE_H) return null

  const text = typeof raw.text === 'string' ? raw.text.slice(0, MAX_NOTE_TEXT) : ''
  if (!text.trim()) return null

  return {
    x: clamp(x, 0, 1 - w),
    y: clamp(y, 0, 1 - h),
    w,
    h,
    text
  }
}

const decodePageImage = (page, pageNumber) => {
  if (typeof page.image !== 'string') {
    throw new Error(`pagina ${pageNumber}: immagine mancante`)
  }
  const base64 = page.image.replace(/\s+/g, '')
  try {
    if (!base64 || atob(base64).length === 0) throw new Error('vuota')
  } catch {
    throw new Error(`pagina ${pageNumber}: immagine Base64 non valida`)
  }
  const type = typeof page.type === 'string' && page.type.startsWith('image/')
    ? page.type
    : 'image/png'
  return `data:${type};base64,${base64}`
}

/**
 * Valida un documento tab-sala e lo converte nelle pagine usate dall'app.
 * Lancia un Error con un messaggio leggibile se il file va rifiutato.
 */
export const parseTabSala = (data) => {
  if (!isTabSalaDocument(data)) {
    throw new Error('non è un file EasyScore (kind diverso da "tab-sala")')
  }
  if (!Array.isArray(data.pages) || data.pages.length === 0) {
    throw new Error('nessuna pagina presente')
  }

  return data.pages.map((page, index) => {
    const pageNumber = index + 1
    if (!page || typeof page !== 'object') {
      throw new Error(`pagina ${pageNumber} non valida`)
    }
    if (!Array.isArray(page.lines)) {
      throw new Error(`pagina ${pageNumber}: "lines" mancante`)
    }
    return {
      name: typeof page.name === 'string' ? page.name : `Pagina ${pageNumber}`,
      url: decodePageImage(page, pageNumber),
      // L'ordine dei righi è quello di lettura: non va cambiato
      lines: page.lines.map(normalizeLine).filter(Boolean),
      // Gli appunti sono facoltativi e non entrano nella numerazione dei beat
      notes: Array.isArray(page.notes) ? page.notes.map(normalizeNote).filter(Boolean) : []
    }
  })
}

/** BPM del file (campo "bpm" o "info.bpm"), limitato all'intervallo del metronomo. Se manca: 120. */
export const readTabSalaBpm = (data) => {
  const bpm = toNumber(tabSalaField(data, 'bpm'))
  return bpm === null || bpm <= 0 ? DEFAULT_BPM : clamp(Math.round(bpm), MIN_BPM, MAX_BPM)
}

/** Click di conteggio prima dell'evidenziazione (campo "precount" o "info.precount"). Se manca: 0. */
export const readTabSalaPrecount = (data) => {
  const precount = toNumber(tabSalaField(data, 'precount'))
  return precount === null || precount <= 0 ? 0 : clamp(Math.round(precount), 0, MAX_PRECOUNT)
}

const DEFAULT_PER_BAR = 4
const MAX_PER_BAR = 12

/** Pulsazioni per battuta (campo "perBar" o "info.perBar"). Se manca: 4. */
export const readTabSalaPerBar = (data) => {
  const perBar = toNumber(tabSalaField(data, 'perBar'))
  return perBar === null || perBar <= 0 ? DEFAULT_PER_BAR : clamp(Math.round(perBar), 1, MAX_PER_BAR)
}

/** Secondo del video in cui cade il beat 1. Se manca: null. */
export const readTabSalaVideoStart = (data) => {
  const start = toNumber(tabSalaField(data, 'videoStart'))
  return start === null || start < 0 ? null : start
}

const MAX_SYNC_OFFSET = 5

/** Marker Sync: [{ beat, offset }], beat globale da 1, offset in secondi. */
export const readTabSalaSyncMarks = (data) => {
  const raw = tabSalaField(data, 'syncMarks')
  if (!Array.isArray(raw)) return []
  const seen = new Set()
  const marks = []
  raw.forEach((item) => {
    const beat = Math.max(1, Math.round(toNumber(item?.beat) || 0))
    const offsetRaw = toNumber(item?.offset)
    if (!beat || seen.has(beat) || offsetRaw === null) return
    seen.add(beat)
    marks.push({
      beat,
      offset: clamp(Math.round(offsetRaw * 100) / 100, -MAX_SYNC_OFFSET, MAX_SYNC_OFFSET)
    })
  })
  marks.sort((a, b) => a.beat - b.beat)
  return marks
}

const syncOffsetAtBeat = (marks, beatNumber) => {
  const beat = Math.max(1, Math.round(Number(beatNumber) || 1))
  return (marks || []).reduce((sum, mark) => (mark.beat <= beat ? sum + mark.offset : sum), 0)
}

/** Secondo del video per il beat globale B, con start e marker Sync. */
export const videoSecondsAtBeat = (score, beatNumber, bpm = score?.bpm) => {
  const start = toNumber(score?.videoStart)
  const tempo = toNumber(bpm)
  if (start === null || tempo === null || tempo <= 0) return null
  const beat = Math.max(1, Math.round(Number(beatNumber) || 1))
  return Math.max(0, start + (beat - 1) * (60 / tempo) + syncOffsetAtBeat(score?.syncMarks, beat))
}

const bytesFromBase64 = (raw) => {
  const clean = String(raw || '').replace(/\s+/g, '')
  if (!clean) return null
  try {
    const binary = atob(clean)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
    return bytes
  } catch {
    return null
  }
}

/** Video MP4 del file (campo "video": { name, type, data Base64 }). Se manca o è illeggibile: null. */
export const readTabSalaVideo = (data) => {
  const packed = data?.video
  if (!packed || typeof packed !== 'object') return null
  const bytes = bytesFromBase64(packed.data)
  if (!bytes || bytes.length === 0) return null
  const type = typeof packed.type === 'string' && packed.type.startsWith('video/')
    ? packed.type
    : 'video/mp4'
  const blob = new Blob([bytes], { type })
  return {
    blob,
    name: String(packed.name || 'video.mp4').slice(0, 120),
    type,
    url: typeof URL !== 'undefined' && URL.createObjectURL ? URL.createObjectURL(blob) : ''
  }
}

export const scoreHasVideo = (score) => Boolean(score?.videoUrl || score?.videoBlob)

/** Immagine da mostrare a spartito fermo (campo "idleImage": { name, type, data Base64 }). */
export const readTabSalaIdleImage = (data) => {
  const packed = data?.idleImage
  if (!packed || typeof packed !== 'object') return null
  const bytes = bytesFromBase64(packed.data)
  if (!bytes || bytes.length === 0) return null
  const type = typeof packed.type === 'string' && packed.type.startsWith('image/')
    ? packed.type
    : 'image/png'
  const blob = new Blob([bytes], { type })
  return {
    blob,
    name: String(packed.name || 'immagine').slice(0, 120),
    type,
    url: typeof URL !== 'undefined' && URL.createObjectURL ? URL.createObjectURL(blob) : ''
  }
}

export const scoreHasIdleImage = (score) => Boolean(score?.idleImageUrl || score?.idleImageBlob)

export const scoreHasStageMedia = (score) => scoreHasVideo(score) || scoreHasIdleImage(score)

const MAX_STRUDEL_CODE = 200000
const DEFAULT_BEATS_PER_CYCLE = 4
const MAX_BEATS_PER_CYCLE = 32

/**
 * Codice Strudel facoltativo (campo "strudel"): una stringa con il codice oppure
 * { code, beatsPerCycle }. Se manca o è vuoto: null, e lo spartito usa il metronomo.
 */
export const readTabSalaStrudel = (data) => {
  const raw = data?.strudel
  const code = typeof raw === 'string' ? raw : typeof raw?.code === 'string' ? raw.code : ''
  if (!code.trim() || code.length > MAX_STRUDEL_CODE) return null
  const bpcRaw = toNumber(raw?.beatsPerCycle)
  const beatsPerCycle = bpcRaw === null || bpcRaw <= 0
    ? DEFAULT_BEATS_PER_CYCLE
    : clamp(Math.round(bpcRaw), 1, MAX_BEATS_PER_CYCLE)
  return { code, beatsPerCycle }
}

const stripEasyScoreExtension = (fileName) =>
  fileName.replace(/\.easyscore\.json$/i, '').replace(/\.json$/i, '')

/** Crea uno spartito della scaletta a partire da un documento tab-sala. */
export const createTabSalaScore = (data, fileName, id) => {
  const pages = parseTabSala(data)
  const strudel = readTabSalaStrudel(data)
  const video = readTabSalaVideo(data)
  const idleImage = readTabSalaIdleImage(data)
  const videoStart = readTabSalaVideoStart(data)
  const syncMarks = readTabSalaSyncMarks(data)
  return {
    ...(strudel ? { strudel } : {}),
    ...(video ? {
      videoBlob: video.blob,
      videoUrl: video.url,
      videoName: video.name,
      videoType: video.type
    } : {}),
    ...(idleImage ? {
      idleImageBlob: idleImage.blob,
      idleImageUrl: idleImage.url,
      idleImageName: idleImage.name,
      idleImageType: idleImage.type
    } : {}),
    ...(videoStart != null ? { videoStart } : {}),
    ...(syncMarks.length ? { syncMarks } : {}),
    id,
    name: stripEasyScoreExtension(fileName),
    kind: TAB_SALA_KIND,
    pages,
    // Prima pagina come anteprima/compatibilità con gli spartiti immagine
    base64: pages[0].url,
    url: pages[0].url,
    bpm: readTabSalaBpm(data),
    perBar: readTabSalaPerBar(data),
    precount: readTabSalaPrecount(data),
    zoom: 100
  }
}

/**
 * Numerazione globale dei beat: parte da 1 e prosegue tra righi e pagine
 * nell'ordine dell'array.
 */
export const buildBeatMap = (pages = []) => {
  const lines = []
  let nextBeat = 1
  pages.forEach((page, pageIndex) => {
    page.lines.forEach((line, lineIndex) => {
      lines.push({ pageIndex, lineIndex, line, firstBeat: nextBeat })
      nextBeat += line.beats
    })
  })
  return { lines, totalBeats: nextBeat - 1 }
}

/** Fascia e cursore per il beat globale B, oppure null se B non è in nessun rigo. */
export const locateBeat = (beatMap, beat) => {
  if (!beatMap || beat < 1 || beat > beatMap.totalBeats) return null

  const entry = beatMap.lines.find(
    ({ line, firstBeat }) => beat >= firstBeat && beat < firstBeat + line.beats
  )
  if (!entry) return null

  const { line, firstBeat } = entry
  const count = line.beats
  const group = line.highlight
  const index = beat - firstBeat
  const origin = Math.floor(index / group) * group
  const groupWidth = Math.min(group, count - origin)
  const slice = (1 / count) * line.w

  return {
    pageIndex: entry.pageIndex,
    lineIndex: entry.lineIndex,
    line,
    band: { x: line.x + origin * slice, y: line.y, w: groupWidth * slice, h: line.h },
    cursor: { x: line.x + index * slice, y: line.y, h: line.h }
  }
}

/** Primo beat globale di un rigo, per posizionarsi toccandolo. */
export const firstBeatOfLine = (beatMap, pageIndex, lineIndex) =>
  beatMap?.lines.find(l => l.pageIndex === pageIndex && l.lineIndex === lineIndex)?.firstBeat ?? null

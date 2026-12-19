// Seconda uscita audio: copia tutto quello che arriva all'uscita principale della
// pagina (l'AudioContext di Strudel suona sull'uscita di sistema, per esempio il
// Bluetooth) anche su un altro dispositivo scelto, per esempio il jack delle cuffie.
//
// Come funziona: ogni nodo audio collegato all'uscita (AudioDestinationNode) viene
// collegato anche a un MediaStreamAudioDestinationNode; lo stream suona in un
// elemento <audio> indirizzato al dispositivo scelto con setSinkId.
// Va installato prima di caricare Strudel, che collega la sua uscita all'avvio.
// La copia vale solo mentre il pannello Strudel è aperto (setSecondOutputActive):
// gli altri suoni della pagina, come il metronomo, restano solo sull'uscita di sistema.
// Funziona su Chrome e Edge per computer; su iOS e Android non c'è setSinkId.

const STORAGE_KEY = 'easyscore.secondAudioOutput'

const supported =
  typeof window !== 'undefined' &&
  typeof AudioNode !== 'undefined' &&
  typeof MediaStreamAudioDestinationNode !== 'undefined' &&
  typeof HTMLMediaElement !== 'undefined' &&
  'setSinkId' in HTMLMediaElement.prototype

const tees = new Map() // AudioContext -> { stream, sources: Set<AudioNode> }
let installed = false
let deviceId = ''
let audioEl = null
let originalConnect = null
let active = false
const excluded = new WeakSet() // AudioContext che non vanno copiati (metronomo)

const teeFor = (context) => {
  let tee = tees.get(context)
  if (!tee) {
    tee = { stream: null, sources: new Set() }
    tees.set(context, tee)
  }
  return tee
}

// Collega le sorgenti allo stream e lo fa suonare sul dispositivo scelto
const route = async () => {
  if (!deviceId || !active) {
    audioEl?.pause()
    return
  }
  // Per ora una sola uscita di pagina conta: quella dell'ultimo AudioContext usato
  const entries = [...tees.entries()].filter(([context]) => context.state !== 'closed')
  if (!entries.length) return
  const [context, tee] = entries[entries.length - 1]
  if (!tee.stream) tee.stream = new MediaStreamAudioDestinationNode(context)
  tee.sources.forEach((node) => {
    try { originalConnect.call(node, tee.stream) } catch { /* nodo non più valido */ }
  })
  if (!audioEl) {
    audioEl = new Audio()
    audioEl.autoplay = true
  }
  if (audioEl.srcObject !== tee.stream.stream) audioEl.srcObject = tee.stream.stream
  if (audioEl.sinkId !== deviceId) await audioEl.setSinkId(deviceId)
  await audioEl.play()
}

const disconnectTees = () => {
  tees.forEach((tee) => {
    if (!tee.stream) return
    tee.sources.forEach((node) => {
      try { node.disconnect(tee.stream) } catch { /* non collegato */ }
    })
  })
}

export const isSecondOutputSupported = () => supported

// Esclude dalla copia un AudioContext che non è di Strudel (per esempio il metronomo)
export const excludeFromSecondOutput = (context) => {
  if (!context) return
  excluded.add(context)
  tees.delete(context)
}

export const installSecondOutput = () => {
  if (!supported || installed) return
  installed = true
  originalConnect = AudioNode.prototype.connect
  AudioNode.prototype.connect = function connect(destination, ...rest) {
    const result = originalConnect.call(this, destination, ...rest)
    if (destination instanceof AudioDestinationNode && !excluded.has(destination.context)) {
      // Si annotano sempre (Strudel può avviare l'audio anche fuori dal pannello),
      // ma si copiano solo mentre il pannello Strudel è aperto
      const tee = teeFor(destination.context)
      tee.sources.add(this)
      if (!active) {
        // niente copia
      } else if (deviceId && tee.stream) {
        try { originalConnect.call(this, tee.stream) } catch { /* ignora */ }
      } else if (deviceId) {
        route().catch(() => {})
      }
    }
    return result
  }
  try { deviceId = localStorage.getItem(STORAGE_KEY) || '' } catch { deviceId = '' }
}

export const getSecondOutput = () => deviceId

// Accende la copia mentre il pannello Strudel è aperto, la spegne quando si chiude
export const setSecondOutputActive = (on) => {
  active = !!on
  if (!active) {
    disconnectTees()
    audioEl?.pause()
  } else {
    route().catch(() => {}) // se il browser blocca l'audio, riparte al prossimo Play
  }
}

// Sceglie la seconda uscita ('' = nessuna). Va chiamata da un gesto dell'utente
// (clic), perché il browser lascia partire l'audio solo così.
export const setSecondOutput = async (id) => {
  deviceId = id || ''
  try { localStorage.setItem(STORAGE_KEY, deviceId) } catch { /* ignora */ }
  if (!deviceId) disconnectTees()
  await route()
}

// Da chiamare a ogni Play: riavvia l'audio della seconda uscita se il browser l'ha fermato
export const resumeSecondOutput = () => {
  if (deviceId) route().catch((err) => console.warn('Seconda uscita audio:', err?.message || err))
}

// Elenco delle uscite audio. I nomi si vedono solo con il permesso del microfono,
// come fa Strudel: lo si chiede una volta e si chiude subito.
export const listAudioOutputs = async () => {
  try {
    const mic = await navigator.mediaDevices.getUserMedia({ audio: true })
    mic.getTracks().forEach((track) => track.stop())
  } catch {
    // Senza permesso i nomi possono restare vuoti
  }
  const devices = await navigator.mediaDevices.enumerateDevices()
  return devices
    .filter((d) => d.kind === 'audiooutput' && d.deviceId !== 'default' && d.deviceId !== 'communications')
    .map((d, i) => ({ deviceId: d.deviceId, label: d.label || `Uscita ${i + 1}` }))
}

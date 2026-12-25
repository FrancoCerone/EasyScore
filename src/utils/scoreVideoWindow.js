import { scoreHasStageMedia, scoreHasVideo, videoSecondsAtBeat } from './easyscoreFormat'

const CHANNEL_NAME = 'easyscore-video'
const MUTE_KEY = 'easyscore-video-muted'
let popup = null
let channel = null
let pendingScore = null
let pendingProject = null
let playerReady = false
let playerOpen = false
let cachedDetails = null
let permissionState = 'unknown'
let warnedDenied = false
let videoMuted = readVideoMuted()

function readVideoMuted() {
  try {
    return localStorage.getItem(MUTE_KEY) === '1'
  } catch {
    return false
  }
}

const videoPageUrl = () => `${import.meta.env.BASE_URL || '/'}video.html`

const screenBox = (screen) => ({
  left: screen.availLeft ?? screen.left ?? 0,
  top: screen.availTop ?? screen.top ?? 0,
  width: screen.availWidth ?? screen.width ?? 960,
  height: screen.availHeight ?? screen.height ?? 540
})

const pickProjectionScreen = (details) => {
  const screens = Array.from(details?.screens || [])
  if (screens.length < 2) return null
  const current = details.currentScreen
  return screens.find((screen) => screen !== current && screen.isInternal === false)
    || screens.find((screen) => screen !== current)
    || null
}

const popupFeatures = (box) => {
  if (!box) return 'popup=yes,width=960,height=540'
  return `popup=yes,left=${Math.round(box.left)},top=${Math.round(box.top)},width=${Math.round(box.width)},height=${Math.round(box.height)}`
}

const placeOnScreen = (win, box) => {
  if (!win || !box) return
  try {
    win.moveTo(box.left, box.top)
    win.resizeTo(box.width, box.height)
  } catch {
    /* ignore */
  }
}

const requestProjectionFullscreen = (win, screen) => {
  const root = win?.document?.documentElement
  if (!root?.requestFullscreen) return
  const attempt = (options) => {
    const result = options ? root.requestFullscreen(options) : root.requestFullscreen()
    if (result && result.catch) result.catch(() => {})
  }
  try {
    if (screen) attempt({ screen })
    else attempt()
  } catch {
    try {
      attempt()
    } catch {
      /* ignore */
    }
  }
}

const sendProject = (box) => {
  pendingProject = box
  if (!playerReady || !box) return
  getChannel().postMessage({ type: 'project', ...box })
}

const applyProjection = (win, box, screen) => {
  if (!box) return
  placeOnScreen(win, box)
  sendProject(box)
  requestProjectionFullscreen(win, screen)
}

const rememberDetails = (details) => {
  if (!details) return details
  cachedDetails = details
  permissionState = 'granted'
  return details
}

const requestScreenDetails = () => {
  if (cachedDetails) return Promise.resolve(cachedDetails)
  if (typeof window.getScreenDetails !== 'function') return Promise.resolve(null)
  return window.getScreenDetails().then(rememberDetails)
}

const cachedProjection = () => {
  const screen = pickProjectionScreen(cachedDetails)
  return screen ? { box: screenBox(screen), screen } : null
}

const projectWhenReady = (win, detailsPromise) => {
  const known = cachedProjection()
  if (known) {
    applyProjection(win, known.box, known.screen)
    return
  }
  if (!detailsPromise) return
  detailsPromise.then((details) => {
    const screen = pickProjectionScreen(details)
    if (!screen) return
    applyProjection(win || popup, screenBox(screen), screen)
  }).catch(() => {
    permissionState = 'denied'
    if (!warnedDenied && window.screen?.isExtended) {
      warnedDenied = true
      window.alert('Per mandare il video a schermo intero sul secondo schermo, consenti la gestione delle finestre. Se Chrome l\'ha bloccata, riaprila da Impostazioni sito → Gestione delle finestre.')
    }
  })
}

const prefetchScreensIfAllowed = () => {
  if (!window.screen?.isExtended || typeof window.getScreenDetails !== 'function') return
  const start = () => {
    if (permissionState !== 'granted') return
    window.getScreenDetails().then(rememberDetails).catch(() => {})
  }
  if (!navigator.permissions?.query) return
  navigator.permissions.query({ name: 'window-management' }).then((status) => {
    permissionState = status.state
    status.onchange = () => {
      permissionState = status.state
      if (status.state === 'granted') start()
    }
    start()
  }).catch(() => {})
}

prefetchScreensIfAllowed()

const getChannel = () => {
  if (channel) return channel
  channel = new BroadcastChannel(CHANNEL_NAME)
  channel.onmessage = (event) => {
    if (event.data?.type === 'ready') {
      playerReady = true
      playerOpen = true
      if (pendingScore) sendLoad(pendingScore)
      if (pendingProject) sendProject(pendingProject)
      sendMute()
    }
    if (event.data?.type === 'closed') {
      playerReady = false
      playerOpen = false
      popup = null
    }
  }
  return channel
}

const sendLoad = (score) => {
  if (!score?.videoBlob && !score?.idleImageBlob) return
  getChannel().postMessage({
    type: 'load',
    blob: score.videoBlob || null,
    name: score.videoName || score.name || 'Video EasyScore',
    idleBlob: score.idleImageBlob || null,
    idleName: score.idleImageName || ''
  })
  sendMute()
}

const sendMute = () => {
  getChannel().postMessage({ type: 'mute', muted: videoMuted })
}

/** Audio del video spento: la scelta resta salvata nel browser. */
export const getScoreVideoMuted = () => videoMuted

export const setScoreVideoMuted = (muted) => {
  videoMuted = Boolean(muted)
  try {
    localStorage.setItem(MUTE_KEY, videoMuted ? '1' : '0')
  } catch {
    /* ignore */
  }
  sendMute()
}

/** Apre la finestra del video. Va chiamata da un click, altrimenti il browser la blocca. */
export const openScoreVideoWindow = (score) => {
  if (!scoreHasStageMedia(score) || (!score.videoBlob && !score.idleImageBlob)) return null
  pendingScore = score
  getChannel()

  const wantsProjection = Boolean(window.screen?.isExtended)
  const detailsPromise = wantsProjection ? requestScreenDetails() : null
  const known = wantsProjection ? cachedProjection() : null
  const openingBox = known?.box || null

  if (scoreVideoWindowOpen()) {
    try {
      if (popup && !popup.closed) popup.focus()
    } catch {
      /* ignore */
    }
    sendLoad(score)
    if (wantsProjection) projectWhenReady(popup, detailsPromise)
    return popup || true
  }

  playerReady = false
  popup = window.open(videoPageUrl(), 'easyscore-video', popupFeatures(openingBox))
  playerOpen = Boolean(popup)
  try {
    window.focus()
  } catch {
    /* ignore */
  }
  if (wantsProjection) projectWhenReady(popup, detailsPromise)
  return popup
}

/** Carica video e immagine a riposo dello spartito nella finestra già aperta. */
export const loadScoreVideo = (score) => {
  if (!scoreHasStageMedia(score) || (!score.videoBlob && !score.idleImageBlob)) return
  pendingScore = score
  getChannel()
  if (playerReady || scoreVideoWindowOpen()) sendLoad(score)
}

export const closeScoreVideoWindow = () => {
  try {
    getChannel().postMessage({ type: 'close' })
  } catch {
    /* ignore */
  }
  if (popup && !popup.closed) {
    popup.close()
    try {
      if (!popup.closed) popup.location.replace('about:blank')
    } catch {
      /* ignore */
    }
  }
  popup = null
  pendingScore = null
  pendingProject = null
  playerReady = false
  playerOpen = false
}

export const scoreVideoWindowOpen = () => playerOpen || Boolean(popup && !popup.closed)

/**
 * Allinea il video al beat.
 * In conteggio o in pausa resta fermo e, se c'è, mostra l'immagine a riposo.
 */
export const syncScoreVideo = ({ score, beat, playing, bpm }) => {
  if (!scoreHasStageMedia(score) || !scoreVideoWindowOpen()) return
  const seconds = scoreHasVideo(score) ? videoSecondsAtBeat(score, beat || 1, bpm) : null
  if (!playerReady) sendLoad(score)
  getChannel().postMessage({ type: 'sync', seconds, playing: Boolean(playing) })
}

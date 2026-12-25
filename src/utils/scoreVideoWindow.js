import { scoreHasStageMedia, scoreHasVideo, videoSecondsAtBeat } from './easyscoreFormat'

const CHANNEL_NAME = 'easyscore-video'
let popup = null
let channel = null
let pendingScore = null
let playerReady = false
let playerOpen = false

const videoPageUrl = () => `${import.meta.env.BASE_URL || '/'}video.html`

const getChannel = () => {
  if (channel) return channel
  channel = new BroadcastChannel(CHANNEL_NAME)
  channel.onmessage = (event) => {
    if (event.data?.type === 'ready') {
      playerReady = true
      playerOpen = true
      if (pendingScore) sendLoad(pendingScore)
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
}

/** Apre la finestra del video. Va chiamata da un click, altrimenti il browser la blocca. */
export const openScoreVideoWindow = (score) => {
  if (!scoreHasStageMedia(score) || (!score.videoBlob && !score.idleImageBlob)) return null
  pendingScore = score
  getChannel()

  if (scoreVideoWindowOpen()) {
    try {
      if (popup && !popup.closed) popup.focus()
    } catch {
      /* ignore */
    }
    sendLoad(score)
    return popup || true
  }

  playerReady = false
  popup = window.open(videoPageUrl(), 'easyscore-video', 'popup=yes,width=960,height=540')
  playerOpen = Boolean(popup)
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

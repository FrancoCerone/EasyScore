import { PROTOCOL_VERSION } from './protocol.js'

/**
 * Pubblica lo spartito e il beat verso il relay.
 * Lo spartito parte una volta (e a ogni cambio pezzo); il beat a ogni click.
 */
export function createGlassesLink({ relay, session, onStatus }) {
  let socket = null
  let closed = false
  let retryTimer = 0
  let lastScore = null
  let lastState = null

  const send = (message) => {
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(message))
    }
  }

  const connect = () => {
    if (closed) return
    onStatus('connessione')
    try {
      socket = new WebSocket(relay)
    } catch {
      onStatus('errore')
      return
    }
    socket.onopen = () => {
      onStatus('connesso')
      send({ v: PROTOCOL_VERSION, type: 'join', role: 'master', session })
      if (lastScore) send(lastScore)
      if (lastState) send(lastState)
    }
    socket.onmessage = (event) => {
      let message
      try {
        message = JSON.parse(event.data)
      } catch {
        return
      }
      if (message.type === 'ping' && message.from) {
        send({
          v: PROTOCOL_VERSION,
          type: 'pong',
          to: message.from,
          t: message.t,
          masterNow: Date.now()
        })
      }
    }
    socket.onerror = () => onStatus('errore')
    socket.onclose = () => {
      if (closed) return
      onStatus('riconnessione')
      retryTimer = window.setTimeout(connect, 1000)
    }
  }

  connect()

  return {
    publishScore(score) {
      lastScore = { v: PROTOCOL_VERSION, type: 'score', session, score }
      send(lastScore)
    },
    publishState(state) {
      lastState = {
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
      }
      send(lastState)
    },
    close() {
      closed = true
      window.clearTimeout(retryTimer)
      socket?.close()
    }
  }
}

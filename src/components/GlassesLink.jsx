import { useEffect, useRef, useState } from 'react'
import { createGlassesLink } from '../sync/publishSession'
import {
  DEFAULT_SESSION,
  defaultRelayUrl,
  isRelayUrl,
  normalizeSession,
  toScorePayload
} from '../sync/protocol'
import './GlassesLink.css'

const SESSION_KEY = 'easyscore-glasses-session'
const RELAY_KEY = 'easyscore-glasses-relay'

const statusLabel = {
  spento: 'Spento',
  connessione: 'Connessione…',
  connesso: 'Connesso',
  riconnessione: 'Riconnessione…',
  errore: 'Relay non raggiungibile'
}

const GlassesLink = ({ score, beat, bpm, phase, countIn }) => {
  const [open, setOpen] = useState(false)
  const [session, setSession] = useState(() => localStorage.getItem(SESSION_KEY) || DEFAULT_SESSION)
  const [relay, setRelay] = useState(() => localStorage.getItem(RELAY_KEY) || defaultRelayUrl(window.location))
  const [linked, setLinked] = useState(false)
  const [status, setStatus] = useState('spento')
  const linkRef = useRef(null)
  const scoreRef = useRef(score)
  const snapshotRef = useRef({ beat, bpm, phase, countIn })
  scoreRef.current = score
  snapshotRef.current = { beat, bpm, phase, countIn }

  useEffect(() => {
    if (!linked) {
      linkRef.current?.close()
      linkRef.current = null
      setStatus('spento')
      return undefined
    }
    const code = normalizeSession(session)
    if (!code || !isRelayUrl(relay)) {
      setStatus('errore')
      setLinked(false)
      return undefined
    }
    localStorage.setItem(SESSION_KEY, code)
    localStorage.setItem(RELAY_KEY, relay.trim())
    const link = createGlassesLink({
      relay: relay.trim(),
      session: code,
      onStatus: setStatus
    })
    linkRef.current = link
    if (scoreRef.current?.pages) link.publishScore(toScorePayload(scoreRef.current))
    const snap = snapshotRef.current
    link.publishState({ ...snap, at: Date.now() })
    return () => {
      link.close()
      if (linkRef.current === link) linkRef.current = null
    }
  }, [linked, session, relay])

  useEffect(() => {
    if (!linked || !linkRef.current || !score?.pages) return
    linkRef.current.publishScore(toScorePayload(score))
  }, [linked, score])

  useEffect(() => {
    if (!linked || !linkRef.current) return
    linkRef.current.publishState({ beat, bpm, phase, countIn, at: Date.now() })
  }, [linked, beat, bpm, phase, countIn])

  const toggleLink = () => {
    if (linked) {
      setLinked(false)
      return
    }
    if (!normalizeSession(session) || !isRelayUrl(relay)) {
      setStatus('errore')
      return
    }
    setLinked(true)
  }

  return (
    <>
      <button
        type="button"
        className={`portrait-button ${linked ? 'glasses-link-on' : ''}`}
        onClick={() => setOpen((value) => !value)}
        title="Occhiali"
      >
        OC
      </button>
      {open && (
        <div className="glasses-link">
          <div className="glasses-link-title">Occhiali</div>
          <label className="glasses-link-field">
            Codice sessione
            <input
              value={session}
              maxLength={32}
              onChange={(event) => setSession(event.target.value)}
              disabled={linked}
            />
          </label>
          <label className="glasses-link-field">
            Relay
            <input
              value={relay}
              onChange={(event) => setRelay(event.target.value)}
              disabled={linked}
              spellCheck={false}
            />
          </label>
          <div className="glasses-link-row">
            <button type="button" className="glasses-link-button" onClick={toggleLink}>
              {linked ? 'Scollega' : 'Collega'}
            </button>
            <span className="glasses-link-status">{statusLabel[status] || status}</span>
          </div>
          {!score?.pages && (
            <p className="glasses-link-note">Il seguito parte con uno spartito EasyScore.</p>
          )}
        </div>
      )}
    </>
  )
}

export default GlassesLink

import React, { useEffect, useRef, useState } from 'react'
import './StrudelPanel.css'

// Editor Strudel (web component <strudel-editor> di @strudel/repl) sotto lo spartito.
// Strudel fa da clock: a ogni frame si legge la posizione dello scheduler, in cicli,
// e la si passa a onCycle. Play/pausa arrivano dal genitore con isPlaying.
//
// Lo scheduler di Strudel non riprende bene dopo pause() (recupera il tempo passato),
// quindi la pausa è uno stop e il play riparte sempre dal ciclo indicato (startAt).

const loadRepl = () => import('@strudel/repl')

const StrudelPanel = ({ code, isPlaying, startCycle, seek, onCycle, onStartedChange, onPlayPause }) => {
  const lastSeekRef = useRef(seek)
  const hostRef = useRef(null)
  const elementRef = useRef(null)
  const [status, setStatus] = useState('loading') // loading | ready | error
  const [error, setError] = useState(null)
  const startingRef = useRef(false)
  const onCycleRef = useRef(onCycle)
  onCycleRef.current = onCycle
  const onStartedRef = useRef(onStartedChange)
  onStartedRef.current = onStartedChange

  // Crea l'editor una volta per spartito
  useEffect(() => {
    let cancelled = false
    const host = hostRef.current
    loadRepl()
      .then(() => {
        if (cancelled || !host) return
        const el = document.createElement('strudel-editor')
        el.setAttribute('code', code)
        el.addEventListener('update', (e) => {
          const state = e.detail || {}
          setError(state.error ? String(state.error.message || state.error) : null)
          // Avvio o stop dall'editor stesso (Ctrl+Invio / Ctrl+.)
          if (!startingRef.current) onStartedRef.current?.(!!state.started)
        })
        host.appendChild(el)
        elementRef.current = el
        setStatus('ready')
      })
      .catch((err) => {
        console.error('Strudel non caricato:', err)
        if (!cancelled) {
          setStatus('error')
          setError(String(err?.message || err))
        }
      })

    return () => {
      cancelled = true
      const editor = elementRef.current?.editor
      if (editor) {
        try { editor.repl.scheduler.stop() } catch { /* già fermo */ }
        document.removeEventListener('start-repl', editor.onStartRepl)
      }
      elementRef.current = null
      if (host) host.innerHTML = ''
    }
  }, [code])

  // Play / pausa
  useEffect(() => {
    const editor = elementRef.current?.editor
    if (status !== 'ready' || !editor) return
    const scheduler = editor.repl.scheduler

    const seeking = seek !== lastSeekRef.current
    lastSeekRef.current = seek

    if (!isPlaying) {
      if (scheduler.started) scheduler.stop()
      return
    }
    // Già in esecuzione: si riparte solo se è stato toccato un altro punto dello spartito
    if (scheduler.started && !seeking) return

    let cancelled = false
    const startAt = async () => {
      startingRef.current = true
      try {
        // stop() toglie anche l'evidenziazione del codice: si valuta dopo, così
        // l'editor la ricostruisce (e applica eventuali modifiche fatte al codice)
        if (scheduler.started) scheduler.stop()
        await editor.evaluate(false)
        if (editor.repl.state.evalError || cancelled) return
        const cycle = Math.max(0, startCycle || 0)
        scheduler.lastEnd = cycle
        scheduler.lastBegin = cycle
        scheduler.lastTick = scheduler.getTime()
        await scheduler.start()
      } catch (err) {
        console.error('Strudel: avvio fallito', err)
        setError(String(err?.message || err))
      } finally {
        startingRef.current = false
      }
    }
    startAt()
    return () => { cancelled = true }
  }, [isPlaying, status, seek])

  // Posizione dello scheduler a ogni frame
  useEffect(() => {
    if (status !== 'ready') return
    let frame
    const loop = () => {
      const scheduler = elementRef.current?.editor?.repl?.scheduler
      if (scheduler?.started && !startingRef.current) {
        onCycleRef.current?.(scheduler.now())
      }
      frame = requestAnimationFrame(loop)
    }
    frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
  }, [status])

  return (
    <div className="strudel-panel">
      <div className="strudel-status">
        <button
          className="strudel-play"
          onClick={() => onPlayPause?.()}
          disabled={status !== 'ready'}
          aria-label={isPlaying ? 'Pausa' : 'Play'}
        >
          {isPlaying ? '⏸️' : '▶️'}
        </button>
        {status === 'loading' && 'Carico Strudel…'}
        {status === 'error' && 'Strudel non disponibile'}
        {status === 'ready' && !error && (isPlaying ? 'Strudel suona' : 'Strudel pronto · Play o Spazio per partire')}
        {error && <span className="strudel-error">Errore: {error}</span>}
      </div>
      <div className="strudel-host" ref={hostRef} />
    </div>
  )
}

export default StrudelPanel

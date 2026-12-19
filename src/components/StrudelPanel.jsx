import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  getSecondOutput,
  installSecondOutput,
  isSecondOutputSupported,
  listAudioOutputs,
  resumeSecondOutput,
  setSecondOutput,
  setSecondOutputActive
} from '../utils/secondAudioOutput'
import './StrudelPanel.css'

// Editor Strudel (web component <strudel-editor> di @strudel/repl) sotto lo spartito.
// Strudel fa da clock: a ogni frame si legge la posizione dello scheduler, in cicli,
// e la si passa a onCycle. Play/pausa arrivano dal genitore con isPlaying.
//
// Lo scheduler di Strudel non riprende bene dopo pause() (recupera il tempo passato),
// quindi la pausa è uno stop e il play riparte sempre da capo dello scheduler.
//
// Precount: il codice inizia con il conteggio (i primi precountCycles cicli). Per
// ripartire dal ciclo T del brano si suona prima il conteggio e poi il brano spostato:
// cicli dello scheduler [0, P) = conteggio, [P, …) = brano dal ciclo T (offset T - P).
// Lo spostamento si applica a ogni pattern caricato, anche a quelli valutati dall'editor.

// La copia verso la seconda uscita va installata prima che Strudel colleghi l'audio
const loadRepl = () => {
  installSecondOutput()
  return import('@strudel/repl')
}

// Selettore della seconda uscita audio (per esempio il jack, mentre Strudel suona sul Bluetooth)
const SecondOutputPicker = () => {
  const [outputs, setOutputs] = useState(null)
  const [selected, setSelected] = useState(getSecondOutput())
  const [problem, setProblem] = useState(null)

  if (!isSecondOutputSupported()) return null

  const scan = async () => {
    try {
      setOutputs(await listAudioOutputs())
      setProblem(null)
    } catch (err) {
      setProblem('Uscite non disponibili')
      console.warn('Elenco uscite audio:', err)
    }
  }

  const choose = async (id) => {
    if (id === '__scan') {
      await scan()
      return
    }
    setSelected(id)
    try {
      await setSecondOutput(id)
      setProblem(null)
    } catch (err) {
      setProblem('Uscita non raggiungibile')
      console.warn('Seconda uscita audio:', err)
    }
  }

  const known = outputs?.some((o) => o.deviceId === selected)
  return (
    <label className="strudel-output" title="Strudel suona sull'uscita di sistema e anche su questa">
      <span>🎧 Anche su</span>
      <select
        value={selected}
        onChange={(e) => choose(e.target.value)}
        onFocus={() => { if (!outputs) scan() }}
      >
        <option value="">nessuna</option>
        {selected && !known && <option value={selected}>uscita scelta</option>}
        {outputs?.map((o) => (
          <option key={o.deviceId} value={o.deviceId}>{o.label}</option>
        ))}
        {!outputs && <option value="__scan">Cerca uscite…</option>}
      </select>
      {problem && <span className="strudel-error">{problem}</span>}
    </label>
  )
}

const shiftAfterPrecount = (pattern, precountCycles, offset) => {
  if (!pattern || offset <= 0) return pattern
  const P = precountCycles
  const begin = (hap) => hap.whole?.begin?.valueOf()
  const countIn = pattern.filterHaps((hap) => hap.whole && begin(hap) < P)
  const song = pattern.early(offset).filterHaps((hap) => hap.whole && begin(hap) >= P)
  return countIn.stack(song)
}

// Parti del codice suonate al ciclo t (posizioni nel testo, come le evidenzia Strudel)
const activeRanges = (pattern, t) => {
  const ranges = []
  for (const hap of pattern.queryArc(t, t + 1e-4)) {
    if (!hap.whole || hap.whole.begin.valueOf() > t || hap.whole.end.valueOf() <= t) continue
    for (const loc of hap.context?.locations || []) ranges.push([loc.start, loc.end])
  }
  return ranges.sort((a, b) => a[0] - b[0])
}

// Vista del codice per la modalità ruotata: CodeMirror non supporta la rotazione CSS
// (disegna solo un paio di righe), quindi qui il codice è in sola lettura, con i colori
// della sintassi e le parti suonate evidenziate.
const TOKEN_RE = /(\/\/[^\n]*)|("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`)|\b(\d+(?:\.\d+)?)\b|\b(const|let|var|return|true|false|null)\b|([A-Za-z_$][\w$]*)(?=\s*\()|([A-Za-z_$][\w$]*)(?=\s*:)/g
const TOKEN_CLASSES = [null, 'tk-comment', 'tk-string', 'tk-number', 'tk-keyword', 'tk-function', 'tk-property']

// Colori della sintassi: [inizio, fine, classe] per ogni parola riconosciuta
const tokenize = (code) => {
  const tokens = []
  for (const m of code.matchAll(TOKEN_RE)) {
    const group = m.findIndex((g, i) => i > 0 && g !== undefined)
    tokens.push([m.index, m.index + m[0].length, TOKEN_CLASSES[group]])
  }
  return tokens
}

const CodeView = ({ code, ranges }) => {
  const tokens = useMemo(() => tokenize(code), [code])
  const preRef = useRef(null)

  // Spezza il testo ai bordi di parole colorate e parti suonate
  const parts = useMemo(() => {
    const cuts = new Set([0, code.length])
    tokens.forEach(([s, e]) => { cuts.add(s); cuts.add(e) })
    ranges.forEach(([s, e]) => { cuts.add(s); cuts.add(e) })
    const points = [...cuts].filter((p) => p >= 0 && p <= code.length).sort((a, b) => a - b)
    const out = []
    let t = 0
    for (let i = 0; i < points.length - 1; i++) {
      const [s, e] = [points[i], points[i + 1]]
      while (t < tokens.length && tokens[t][1] <= s) t++
      const cls = t < tokens.length && tokens[t][0] <= s ? tokens[t][2] : null
      const marked = ranges.some(([rs, re]) => rs <= s && e <= re)
      const text = code.slice(s, e)
      if (marked) out.push(<mark key={s} className={cls || undefined}>{text}</mark>)
      else if (cls) out.push(<span key={s} className={cls}>{text}</span>)
      else out.push(text)
    }
    return out
  }, [code, tokens, ranges])

  // Tiene in vista la prima parte suonata delle battute (le altre sono in fondo al codice)
  useEffect(() => {
    const wrap = preRef.current?.parentElement
    const marks = preRef.current?.querySelectorAll('mark')
    if (!wrap || !marks?.length) return
    const mark = marks[0]
    const top = mark.offsetTop - wrap.offsetTop
    if (top < wrap.scrollTop + 20 || top > wrap.scrollTop + wrap.clientHeight - 40) {
      wrap.scrollTo({ top: Math.max(0, top - wrap.clientHeight / 3), behavior: 'smooth' })
    }
  }, [parts])

  return <pre className="strudel-codeview" ref={preRef}>{parts}</pre>
}

const StrudelPanel = ({ code, isPlaying, startCycle, seek, precountCycles = 0, rotated = false, onCycle, onStartedChange, onPlayPause }) => {
  const [ranges, setRanges] = useState([])
  const rangesKeyRef = useRef('')
  const rotatedRef = useRef(rotated)
  rotatedRef.current = rotated
  const lastSeekRef = useRef(seek)
  const offsetRef = useRef(0) // ciclo del brano = ciclo dello scheduler + offset (dopo il conteggio)
  const precountRef = useRef(precountCycles)
  precountRef.current = precountCycles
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
  // La seconda uscita copia l'audio solo mentre questo pannello è aperto
  useEffect(() => {
    setSecondOutputActive(true)
    return () => setSecondOutputActive(false)
  }, [])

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
        // Ogni pattern caricato passa dallo spostamento dopo il conteggio
        const scheduler = el.editor.repl.scheduler
        const setPattern = scheduler.setPattern.bind(scheduler)
        scheduler.setPattern = (pattern, autostart) =>
          setPattern(shiftAfterPrecount(pattern, precountRef.current, offsetRef.current), autostart)
        // Valuta subito senza suonare: compaiono gli slider e si caricano i suoni
        startingRef.current = true
        Promise.resolve(el.editor.evaluate(false))
          .catch((err) => console.warn('Strudel: prima valutazione fallita', err))
          .finally(() => { startingRef.current = false })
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
        // Si parte sempre dal conteggio; il brano riprende dal ciclo richiesto
        offsetRef.current = Math.max(0, (startCycle || 0) - precountRef.current)
        await editor.evaluate(false)
        if (editor.repl.state.evalError || cancelled) return
        scheduler.lastEnd = 0
        scheduler.lastBegin = 0
        scheduler.lastTick = scheduler.getTime()
        await scheduler.start()
        resumeSecondOutput()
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

  // Tornando in orizzontale CodeMirror va rimisurato: la rotazione gli falsa le misure
  useEffect(() => {
    if (rotated || status !== 'ready') return
    const remeasure = () => elementRef.current?.editor?.editor?.requestMeasure()
    const frame = requestAnimationFrame(remeasure)
    const timer = setTimeout(remeasure, 400) // dopo la transizione della rotazione (0,3 s)
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(timer)
    }
  }, [rotated, status])

  // Posizione dello scheduler a ogni frame
  useEffect(() => {
    if (status !== 'ready') return
    let frame
    const loop = () => {
      const scheduler = elementRef.current?.editor?.repl?.scheduler
      if (scheduler?.started && !startingRef.current) {
        const cycle = scheduler.now()
        // Durante il conteggio il ciclo è quello dello scheduler, poi quello del brano
        onCycleRef.current?.(cycle < precountRef.current ? cycle : cycle + offsetRef.current)
        if (rotatedRef.current && scheduler.pattern) {
          const next = activeRanges(scheduler.pattern, cycle)
          const key = next.join(';')
          if (key !== rangesKeyRef.current) {
            rangesKeyRef.current = key
            setRanges(next)
          }
        }
      } else if (rangesKeyRef.current) {
        rangesKeyRef.current = ''
        setRanges([])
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
        <SecondOutputPicker />
      </div>
      {/* L'editor resta montato anche in verticale: è lui che valuta e fa suonare il codice */}
      <div className={`strudel-host ${rotated ? 'strudel-host-hidden' : ''}`} ref={hostRef} />
      {rotated && (
        <div className="strudel-codeview-wrap">
          <CodeView code={elementRef.current?.editor?.code ?? code} ranges={ranges} />
        </div>
      )}
    </div>
  )
}

export default StrudelPanel

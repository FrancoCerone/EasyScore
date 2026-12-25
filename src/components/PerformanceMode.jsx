import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import useStore from '../store/useStore'
import { buildBeatMap, firstBeatOfLine, locateBeat, scoreHasStageMedia } from '../utils/easyscoreFormat'
import { closeScoreVideoWindow, loadScoreVideo, openScoreVideoWindow, scoreVideoWindowOpen, syncScoreVideo } from '../utils/scoreVideoWindow'
import GlassesLink from './GlassesLink'
import Metronome from './Metronome'
import StrudelPanel from './StrudelPanel'
import useWakeLock from '../utils/useWakeLock'
import './PerformanceMode.css'

const PerformanceMode = () => {
  const {
    scores,
    currentScoreIndex,
    nextScore,
    previousScore,
    setIsPerformanceMode,
    updateScore
  } = useStore()

  const currentScore = scores[currentScoreIndex]
  // Lo schermo non si spegne mentre si legge lo spartito
  useWakeLock(true)
  // Con Strudel si parte fermi: l'audio va avviato dal Play
  const [isPlaying, setIsPlaying] = useState(!currentScore?.strudel)
  const [isPortraitMode, setIsPortraitMode] = useState(false)
  const [currentBPM, setCurrentBPM] = useState(currentScore?.bpm || 120)
  const [currentZoom, setCurrentZoom] = useState(currentScore?.zoom || 100)
  // Barra dello zoom nascosta: appare quando si muove il mouse (o si tocca lo schermo)
  const [zoomBarVisible, setZoomBarVisible] = useState(false)
  const zoomBarHoverRef = useRef(false)
  useEffect(() => {
    let timer
    const show = () => {
      setZoomBarVisible(true)
      clearTimeout(timer)
      timer = setTimeout(() => {
        if (!zoomBarHoverRef.current) setZoomBarVisible(false)
      }, 2500)
    }
    document.addEventListener('mousemove', show)
    document.addEventListener('touchstart', show, { passive: true })
    return () => {
      clearTimeout(timer)
      document.removeEventListener('mousemove', show)
      document.removeEventListener('touchstart', show)
    }
  }, [])
  const [isDragging, setIsDragging] = useState(false)
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 })
  const [imagePosition, setImagePosition] = useState({ x: 0, y: 0 })
  const [touchStartDistance, setTouchStartDistance] = useState(null)
  const [touchStartZoom, setTouchStartZoom] = useState(null)
  const scoreViewerRef = React.useRef(null)
  const performanceRef = useRef(null)

  // Spartiti EasyScore: evidenziazione del rigo a ogni click del metronomo
  const isTabSala = Array.isArray(currentScore?.pages)
  const beatMap = useMemo(
    () => (isTabSala ? buildBeatMap(currentScore.pages) : null),
    [isTabSala, currentScore?.pages]
  )
  const [beat, setBeat] = useState(0) // beat globale corrente, 0 = nessuno
  const active = locateBeat(beatMap, beat)
  const tabSalaRef = useRef(null)
  const pageRefs = useRef([])

  // Spartiti con codice Strudel: Strudel suona e fa da clock al posto del metronomo
  const strudel = isTabSala ? currentScore.strudel || null : null
  const [strudelStart, setStrudelStart] = useState(0) // ciclo da cui ripartire al Play
  const [strudelSeek, setStrudelSeek] = useState(0)   // cambia per riposizionare mentre suona
  const lastCycleRef = useRef(0)
  const loadedVideoScoreIdRef = useRef(null)

  // Precount: dopo Play si contano N click prima che l'evidenziazione avanzi.
  // Si usano ref perché il metronomo (componente figlio) può suonare il primo click
  // prima che gli effetti di questo componente vengano eseguiti.
  const precountLeftRef = useRef(isTabSala ? currentScore.precount || 0 : 0)
  const precountStepRef = useRef(0)
  const holdBeatRef = useRef(false) // il primo beat dopo il conteggio resta quello toccato
  const [countIn, setCountIn] = useState(null) // numero del conteggio mostrato a schermo
  const [phase, setPhase] = useState(() => {
    if (!isTabSala || strudel) return 'idle'
    return (currentScore.precount || 0) > 0 ? 'count-in' : 'running'
  })

  const startCountIn = (precount) => {
    precountLeftRef.current = precount || 0
    precountStepRef.current = 0
    setCountIn(null)
  }

  const handleBeat = useCallback(() => {
    if (precountLeftRef.current > 0) {
      precountLeftRef.current -= 1
      precountStepRef.current += 1
      setCountIn(precountStepRef.current)
      setPhase('count-in')
      return
    }
    setCountIn(null)
    setPhase('running')
    if (holdBeatRef.current) {
      holdBeatRef.current = false
      return
    }
    setBeat(prev => prev + 1)
  }, [])

  // Nuovo spartito: si riparte fermi dal primo beat. Play, conteggio e metronomo
  // partono solo quando si preme Play. Lo stop avviene durante il render, così il
  // metronomo del brano nuovo non riceve mai isPlaying=true dal brano precedente.
  // Al primo mount non si azzera: il metronomo (figlio) ha già suonato il primo click.
  const [playbackScoreId, setPlaybackScoreId] = useState(currentScore?.id)
  if (currentScore?.id !== playbackScoreId) {
    setPlaybackScoreId(currentScore?.id)
    setBeat(0)
    holdBeatRef.current = false
    setStrudelStart(0)
    lastCycleRef.current = 0
    precountLeftRef.current = 0
    precountStepRef.current = 0
    setCountIn(null)
    setIsPlaying(false)
    setPhase('idle')
  }
  useEffect(() => {
    if (scoreViewerRef.current) scoreViewerRef.current.scrollTop = 0
  }, [currentScore?.id])

  // Posizione di Strudel (in cicli) → conteggio iniziale e beat dello spartito
  const handleStrudelCycle = useCallback((cycle) => {
    // Appena dopo l'avvio Strudel può dare un ciclo appena negativo: si aspetta lo 0
    if (!strudel || !beatMap || cycle < 0) return
    lastCycleRef.current = cycle
    const precount = currentScore.precount || 0
    const elapsed = Math.floor(cycle * strudel.beatsPerCycle + 1e-6) // beat già suonati
    const songBeat = elapsed + 1 - precount
    if (songBeat <= 0) {
      setCountIn(elapsed + 1)
      setPhase('count-in')
      return
    }
    if (songBeat > beatMap.totalBeats) {
      // Fine del brano: ci si ferma e si torna all'inizio
      setIsPlaying(false)
      setBeat(0)
      setStrudelStart(0)
      lastCycleRef.current = 0
      setCountIn(null)
      setPhase('idle')
      scoreViewerRef.current?.scrollTo({ top: 0, behavior: 'smooth' })
      return
    }
    setCountIn(null)
    setPhase('running')
    setBeat(songBeat)
  }, [strudel, beatMap, currentScore?.precount])

  // Avvio o stop dall'editor Strudel (Ctrl+Invio / Ctrl+.)
  const handleStrudelStarted = useCallback((started) => {
    setIsPlaying(started)
    if (!started) {
      setStrudelStart(Math.floor(lastCycleRef.current))
      setCountIn(null)
      setPhase(prev => (prev === 'idle' ? 'idle' : 'paused'))
    }
  }, [])

  // Tiene visibile il rigo attivo (calcolo sul layout, funziona anche in modalità portrait ruotata)
  useEffect(() => {
    if (!active) return
    const viewer = scoreViewerRef.current
    const page = pageRefs.current[active.pageIndex]
    const container = tabSalaRef.current
    if (!viewer || !page || !container) return

    const style = window.getComputedStyle(viewer)
    const padTop = parseFloat(style.paddingTop) || 0
    const padBottom = parseFloat(style.paddingBottom) || 0
    const visibleHeight = viewer.clientHeight - padTop - padBottom
    const lineTop = container.offsetTop + page.offsetTop + active.line.y * page.offsetHeight
    const topInView = lineTop - (viewer.scrollTop + padTop)

    if (topInView < 8 || topInView > visibleHeight * 0.55) {
      viewer.scrollTo({ top: lineTop - padTop - 16, behavior: 'smooth' })
    }
  }, [active?.pageIndex, active?.lineIndex])

  // Toccando un rigo ci si posiziona sul beat toccato
  const handleLineClick = (e, pageIndex, lineIndex, line) => {
    const firstBeat = firstBeatOfLine(beatMap, pageIndex, lineIndex)
    if (firstBeat === null) return
    const width = e.currentTarget.offsetWidth || 1
    const index = Math.min(line.beats - 1, Math.max(0, Math.floor((e.nativeEvent.offsetX / width) * line.beats)))
    setBeat(firstBeat + index)
    if (strudel) {
      // Strudel suona il conteggio e poi riparte proprio da questo beat
      const cycle = (firstBeat + index - 1 + (currentScore.precount || 0)) / strudel.beatsPerCycle
      lastCycleRef.current = cycle
      setCountIn(null)
      setStrudelStart(cycle)
      setStrudelSeek(n => n + 1)
      return
    }
    // Da fermo: al prossimo Play (dopo il precount) si parte proprio da questo beat
    holdBeatRef.current = !isPlaying
  }

  useEffect(() => {
    if (currentScore) {
      setCurrentBPM(currentScore.bpm || 120)
      setCurrentZoom(currentScore.zoom || 100)
      setImagePosition({ x: 0, y: 0 }) // Reset posizione quando cambia spartito
    }
  }, [currentScore])

  // Gestione zoom con rotella del mouse
  useEffect(() => {
    const handleWheel = (e) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault()
        const delta = e.deltaY > 0 ? -10 : 10
        handleZoomChange(currentZoom + delta)
      }
    }

    const viewer = scoreViewerRef.current
    if (viewer) {
      viewer.addEventListener('wheel', handleWheel, { passive: false })
      return () => viewer.removeEventListener('wheel', handleWheel)
    }
  }, [currentZoom, currentScore])

  // Calcola distanza tra due punti touch
  const getTouchDistance = (touch1, touch2) => {
    const dx = touch1.clientX - touch2.clientX
    const dy = touch1.clientY - touch2.clientY
    return Math.sqrt(dx * dx + dy * dy)
  }

  // Gestione drag dell'immagine quando è zoomata (mouse)
  const handleMouseDown = (e) => {
    if (!isTabSala && currentZoom > 100 && e.button === 0) {
      setIsDragging(true)
      setDragStart({
        x: e.clientX - imagePosition.x,
        y: e.clientY - imagePosition.y
      })
    }
  }

  const handleMouseMove = (e) => {
    if (isDragging && currentZoom > 100) {
      setImagePosition({
        x: e.clientX - dragStart.x,
        y: e.clientY - dragStart.y
      })
    }
  }

  const handleMouseUp = () => {
    setIsDragging(false)
  }

  // Gestione touch per pan e pinch-to-zoom
  const handleTouchStart = (e) => {
    if (e.touches.length === 1 && !isTabSala && currentZoom > 100) {
      // Pan con un dito
      setIsDragging(true)
      setDragStart({
        x: e.touches[0].clientX - imagePosition.x,
        y: e.touches[0].clientY - imagePosition.y
      })
    } else if (e.touches.length === 2) {
      // Pinch-to-zoom con due dita
      e.preventDefault()
      const distance = getTouchDistance(e.touches[0], e.touches[1])
      setTouchStartDistance(distance)
      setTouchStartZoom(currentZoom)
    }
  }

  const handleTouchMove = (e) => {
    if (e.touches.length === 1 && isDragging && currentZoom > 100) {
      // Pan
      setImagePosition({
        x: e.touches[0].clientX - dragStart.x,
        y: e.touches[0].clientY - dragStart.y
      })
    } else if (e.touches.length === 2 && touchStartDistance !== null) {
      // Pinch-to-zoom
      e.preventDefault()
      const distance = getTouchDistance(e.touches[0], e.touches[1])
      const scale = distance / touchStartDistance
      const newZoom = touchStartZoom * scale
      handleZoomChange(newZoom)
    }
  }

  const handleTouchEnd = () => {
    setIsDragging(false)
    setTouchStartDistance(null)
    setTouchStartZoom(null)
  }

  useEffect(() => {
    if (isDragging) {
      document.addEventListener('mousemove', handleMouseMove)
      document.addEventListener('mouseup', handleMouseUp)
      return () => {
        document.removeEventListener('mousemove', handleMouseMove)
        document.removeEventListener('mouseup', handleMouseUp)
      }
    }
  }, [isDragging, dragStart])

  const handleBPMChange = (newBPM) => {
    if (currentScore) {
      setCurrentBPM(newBPM)
      updateScore(currentScore.id, { bpm: newBPM })
    }
  }

  const handleZoomChange = (newZoom) => {
    if (currentScore) {
      const clampedZoom = Math.max(25, Math.min(500, newZoom))
      setCurrentZoom(clampedZoom)
      updateScore(currentScore.id, { zoom: clampedZoom })
    }
  }

  const handleZoomIn = () => {
    handleZoomChange(currentZoom + 10)
  }

  const handleZoomOut = () => {
    handleZoomChange(currentZoom - 10)
  }

  const handleZoomReset = () => {
    handleZoomChange(100)
    setImagePosition({ x: 0, y: 0 }) // Reset posizione quando si resetta lo zoom
  }

  const handleZoomFit = () => {
    // Spartiti EasyScore: le pagine occupano già tutta la larghezza
    if (isTabSala) {
      handleZoomChange(100)
      return
    }
    // Calcola lo zoom per fittare l'immagine
    if (currentScore) {
      const img = new Image()
      img.onload = () => {
        const viewer = scoreViewerRef.current
        if (viewer) {
          const viewerWidth = viewer.clientWidth
          const viewerHeight = viewer.clientHeight - 200 // Sottrai spazio per header e controlli
          const imgAspect = img.width / img.height
          const viewerAspect = viewerWidth / viewerHeight
          
          let fitZoom = 100
          if (imgAspect > viewerAspect) {
            // Immagine più larga
            fitZoom = (viewerWidth / img.width) * 100
          } else {
            // Immagine più alta
            fitZoom = (viewerHeight / img.height) * 100
          }
          
          handleZoomChange(Math.min(200, Math.max(50, fitZoom)))
          setImagePosition({ x: 0, y: 0 }) // Reset posizione quando si fa fit
        }
      }
      img.src = currentScore.base64 || currentScore.url
    }
  }

  const stopPlayback = () => {
    startCountIn(0)
    setCountIn(null)
    setIsPlaying(false)
    setPhase('idle')
    setBeat(0)
  }

  const handlePrevious = () => {
    if (currentScoreIndex > 0) {
      stopPlayback()
      previousScore()
    }
  }

  const handleNext = () => {
    if (currentScoreIndex < scores.length - 1) {
      stopPlayback()
      nextScore()
    }
  }

  const handleExit = () => {
    closeScoreVideoWindow()
    setIsPerformanceMode(false)
  }

  const handlePlayPause = () => {
    const nextPlaying = !isPlaying
    if (nextPlaying && scoreHasStageMedia(currentScore)) {
      openScoreVideoWindow(currentScore)
      loadedVideoScoreIdRef.current = currentScore.id
    }
    if (strudel) {
      if (!nextPlaying) {
        // Pausa: al prossimo Play conteggio e poi si riprende dall'inizio di questa battuta
        setStrudelStart(Math.floor(lastCycleRef.current))
        setCountIn(null)
        setPhase(beat > 0 ? 'paused' : 'idle')
      }
      setIsPlaying(nextPlaying)
      return
    }
    // Prima che il metronomo riparta, così il primo click è già un click di conteggio
    startCountIn(nextPlaying && isTabSala ? currentScore.precount : 0)
    if (!nextPlaying) setPhase(beat > 0 ? 'paused' : 'idle')
    else setPhase(isTabSala && (currentScore.precount || 0) > 0 ? 'count-in' : 'running')
    setIsPlaying(nextPlaying)
  }

  const togglePortraitMode = () => {
    const newPortraitMode = !isPortraitMode
    setIsPortraitMode(newPortraitMode)
    
    // Aggiungi/rimuovi classe al body per prevenire scroll
    if (newPortraitMode) {
      document.body.classList.add('portrait-mode-active')
    } else {
      document.body.classList.remove('portrait-mode-active')
    }
  }

  // Cleanup quando il componente viene smontato
  useEffect(() => {
    return () => {
      document.body.classList.remove('portrait-mode-active')
    }
  }, [])

  // I tasti Precedente/Successivo restano sopra il metronomo o il pannello Strudel,
  // anche quando la finestra è stretta e il pannello in basso diventa più alto.
  useLayoutEffect(() => {
    const root = performanceRef.current
    if (!root) return
    const panel = root.querySelector('.metronome-container, .strudel-panel')
    if (!panel) return

    const applyHeight = () => {
      root.style.setProperty('--bottom-panel-height', `${panel.offsetHeight}px`)
    }

    applyHeight()
    const observer = new ResizeObserver(applyHeight)
    observer.observe(panel)
    window.addEventListener('resize', applyHeight)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', applyHeight)
    }
  }, [currentScore?.id, strudel, isPortraitMode])

  // Video in un'altra finestra: fermo in precount/pausa, in play segue beat e marker.
  // Al cambio spartito si ricarica il video di quello nuovo, se la finestra è già aperta.
  useEffect(() => {
    if (!currentScore) return undefined
    if (!scoreHasStageMedia(currentScore)) {
      closeScoreVideoWindow()
      loadedVideoScoreIdRef.current = null
      return undefined
    }
    if (loadedVideoScoreIdRef.current !== currentScore.id) {
      if (scoreVideoWindowOpen()) loadScoreVideo(currentScore)
      loadedVideoScoreIdRef.current = currentScore.id
    }
    const videoPlaying = isPlaying && (!isTabSala || phase === 'running')
    syncScoreVideo({
      score: currentScore,
      beat: beat || 1,
      playing: videoPlaying,
      bpm: currentBPM
    })
    return undefined
  }, [currentScore, beat, isPlaying, phase, currentBPM, isTabSala])

  // Keyboard navigation
  useEffect(() => {
    const handleKeyPress = (e) => {
      // Mentre si scrive nell'editor Strudel i tasti restano all'editor
      if (e.target?.closest?.('.cm-editor')) return
      if (e.key === 'ArrowLeft') {
        handlePrevious()
      } else if (e.key === 'ArrowRight') {
        handleNext()
      } else if (e.key === 'Escape') {
        handleExit()
      } else if (e.key === ' ') {
        e.preventDefault()
        handlePlayPause()
      }
    }

    window.addEventListener('keydown', handleKeyPress)
    return () => window.removeEventListener('keydown', handleKeyPress)
  }, [currentScoreIndex, isPlaying])

  if (!currentScore) {
    return (
      <div className="performance-mode-empty">
        <p>Nessuno spartito disponibile</p>
        <button className="btn btn-primary" onClick={handleExit}>
          Torna alla lista
        </button>
      </div>
    )
  }

  return (
    <div
      ref={performanceRef}
      className={`performance-mode ${isPortraitMode ? 'portrait-mode' : ''} ${strudel ? 'with-strudel' : ''}`}
    >
      <div className="performance-header">
        <div className="score-counter">
          {currentScoreIndex + 1} / {scores.length}
        </div>
        <div className="score-title">{currentScore.name}</div>
        <div className="header-actions">
          <GlassesLink
            score={isTabSala ? currentScore : null}
            beat={beat}
            bpm={currentBPM}
            phase={phase}
            countIn={countIn}
          />
          <button 
            className="portrait-button" 
            onClick={togglePortraitMode}
            title={isPortraitMode ? 'Modalità Landscape' : 'Modalità Portrait'}
          >
            {isPortraitMode ? '🔄' : '📱'}
          </button>
          <button className="exit-button" onClick={handleExit}>
            ✕
          </button>
        </div>
      </div>

      <div 
        className={`score-viewer ${isTabSala ? 'tab-sala-viewer' : ''}`}
        ref={scoreViewerRef}
        onMouseDown={handleMouseDown}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        style={{ cursor: !isTabSala && currentZoom > 100 ? (isDragging ? 'grabbing' : 'grab') : 'default' }}
      >
        {countIn !== null && (
          <div className="count-in" key={countIn} aria-live="assertive">
            {countIn}
          </div>
        )}
        {isTabSala ? (
          <div className="tab-sala" ref={tabSalaRef} style={{ width: `${currentZoom}%` }}>
            {currentScore.pages.map((page, pageIndex) => (
              <div
                className="tab-page"
                key={pageIndex}
                ref={el => { pageRefs.current[pageIndex] = el }}
              >
                <img
                  src={page.url}
                  alt={page.name}
                  className="tab-page-image"
                  draggable={false}
                />
                {(page.notes || []).map((note, noteIndex) => (
                  <div
                    key={`note-${noteIndex}`}
                    className="tab-note"
                    style={{
                      left: `${note.x * 100}%`,
                      top: `${note.y * 100}%`,
                      width: `${note.w * 100}%`,
                      height: `${note.h * 100}%`
                    }}
                  >
                    {note.text}
                  </div>
                ))}
                {page.lines.map((line, lineIndex) => (
                  <div
                    key={lineIndex}
                    className={`tab-line ${active && active.pageIndex === pageIndex && active.lineIndex === lineIndex ? 'active' : ''}`}
                    style={{
                      left: `${line.x * 100}%`,
                      top: `${line.y * 100}%`,
                      width: `${line.w * 100}%`,
                      height: `${line.h * 100}%`
                    }}
                    onClick={(e) => handleLineClick(e, pageIndex, lineIndex, line)}
                  />
                ))}
                {active && active.pageIndex === pageIndex && (
                  <>
                    <div
                      className="tab-band"
                      style={{
                        left: `${active.band.x * 100}%`,
                        top: `${active.band.y * 100}%`,
                        width: `${active.band.w * 100}%`,
                        height: `${active.band.h * 100}%`
                      }}
                    />
                    <div
                      className="tab-cursor"
                      style={{
                        left: `${active.cursor.x * 100}%`,
                        top: `${active.cursor.y * 100}%`,
                        height: `${active.cursor.h * 100}%`
                      }}
                    />
                  </>
                )}
              </div>
            ))}
          </div>
        ) : (
        <img
          src={currentScore.base64 || currentScore.url}
          alt={currentScore.name}
          className="score-image"
          style={{
            transform: `scale(${currentZoom / 100}) translate(${imagePosition.x / (currentZoom / 100)}px, ${imagePosition.y / (currentZoom / 100)}px)`,
            transformOrigin: 'center center',
            transition: isDragging ? 'none' : 'transform 0.2s ease'
          }}
          draggable={false}
        />
        )}
      </div>

      <div
        className={`zoom-controls ${zoomBarVisible ? '' : 'zoom-controls-hidden'}`}
        onMouseEnter={() => { zoomBarHoverRef.current = true }}
        onMouseLeave={() => { zoomBarHoverRef.current = false }}
      >
        <button
          className="zoom-button"
          onClick={handleZoomOut}
          title="Zoom Out (-)"
        >
          ➖
        </button>
        <button
          className="zoom-button zoom-reset"
          onClick={handleZoomReset}
          title="Reset Zoom (100%)"
        >
          {Math.round(currentZoom)}%
        </button>
        <button
          className="zoom-button zoom-fit"
          onClick={handleZoomFit}
          title="Fit to Screen"
        >
          🔍
        </button>
        <button
          className="zoom-button"
          onClick={handleZoomIn}
          title="Zoom In (+)"
        >
          ➕
        </button>
      </div>

      <div className="navigation-controls">
        <button
          className="nav-button prev"
          onClick={handlePrevious}
          disabled={currentScoreIndex === 0}
        >
          ⬅️ Precedente
        </button>
        <button
          className="nav-button next"
          onClick={handleNext}
          disabled={currentScoreIndex === scores.length - 1}
        >
          Successivo ➡️
        </button>
      </div>

      {strudel ? (
        <StrudelPanel
          key={currentScore.id}
          code={strudel.code}
          isPlaying={isPlaying}
          startCycle={strudelStart}
          seek={strudelSeek}
          precountCycles={(currentScore.precount || 0) / strudel.beatsPerCycle}
          rotated={isPortraitMode}
          onCycle={handleStrudelCycle}
          onStartedChange={handleStrudelStarted}
          onPlayPause={handlePlayPause}
        />
      ) : (
        <Metronome
          bpm={currentBPM}
          perBar={currentScore.perBar || 4}
          isPlaying={isPlaying}
          onBPMChange={handleBPMChange}
          onPlayPause={handlePlayPause}
          onBeat={isTabSala ? handleBeat : undefined}
        />
      )}
    </div>
  )
}

export default PerformanceMode


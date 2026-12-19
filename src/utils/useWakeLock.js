import { useEffect, useState } from 'react'

// Tiene lo schermo acceso (Screen Wake Lock API) finché `active` è vero.
// Il browser rilascia il blocco quando la pagina va in secondo piano: al ritorno
// lo si richiede di nuovo. Restituisce true quando lo schermo è tenuto acceso.
const useWakeLock = (active = true) => {
  const [locked, setLocked] = useState(false)

  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return undefined
    let sentinel = null
    let cancelled = false

    const request = async () => {
      if (cancelled || document.visibilityState !== 'visible' || sentinel) return
      try {
        sentinel = await navigator.wakeLock.request('screen')
        if (cancelled) {
          sentinel.release()
          return
        }
        setLocked(true)
        sentinel.addEventListener('release', () => {
          sentinel = null
          setLocked(false)
        })
      } catch (err) {
        // Per esempio batteria scarica o pagina non visibile: si riprova al prossimo tocco
        console.warn('Wake lock non disponibile:', err?.message || err)
      }
    }

    const onVisibility = () => { if (document.visibilityState === 'visible') request() }
    // Alcuni browser concedono il blocco solo dopo un gesto dell'utente
    const onGesture = () => { if (!sentinel) request() }

    request()
    document.addEventListener('visibilitychange', onVisibility)
    document.addEventListener('pointerdown', onGesture)
    document.addEventListener('keydown', onGesture)
    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', onVisibility)
      document.removeEventListener('pointerdown', onGesture)
      document.removeEventListener('keydown', onGesture)
      sentinel?.release().catch(() => {})
      sentinel = null
      setLocked(false)
    }
  }, [active])

  return locked
}

export default useWakeLock

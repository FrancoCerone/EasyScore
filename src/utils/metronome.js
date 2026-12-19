import { excludeFromSecondOutput } from './secondAudioOutput'

class Metronome {
  constructor() {
    this.audioContext = null
    this.intervalId = null
    this.bpm = 120
    this.isPlaying = false
    this.onTick = null
    this.audioBuffers = {}
    this.soundType = 'classic' // 'classic', 'wood', 'beep'
  }

  async init() {
    try {
      this.audioContext = new (window.AudioContext || window.webkitAudioContext)()
      // Il metronomo suona solo sull'uscita di sistema, non sulla seconda uscita di Strudel
      excludeFromSecondOutput(this.audioContext)
      await this.createAllSounds()
    } catch (error) {
      console.error('Error initializing metronome:', error)
    }
  }

  async createAllSounds() {
    // Suono classico (click tradizionale)
    this.audioBuffers.classic = this.createClickSound(800, 0.01, 50)
    
    // Suono wood block (legno)
    this.audioBuffers.wood = this.createClickSound(600, 0.015, 30)
    
    // Suono beep elettronico
    this.audioBuffers.beep = this.createClickSound(1000, 0.008, 60)
  }

  createClickSound(frequency, duration, decayRate) {
    const sampleRate = this.audioContext.sampleRate
    const frames = Math.floor(sampleRate * duration)
    
    const buffer = this.audioContext.createBuffer(1, frames, sampleRate)
    const channelData = buffer.getChannelData(0)
    
    for (let i = 0; i < frames; i++) {
      const t = i / sampleRate
      const envelope = Math.exp(-t * decayRate)
      channelData[i] = Math.sin(2 * Math.PI * frequency * t) * envelope * 0.3
    }
    
    return buffer
  }

  setSoundType(type) {
    if (['classic', 'wood', 'beep'].includes(type)) {
      this.soundType = type
    }
  }

  playClick() {
    if (!this.audioContext || !this.audioBuffers[this.soundType]) return

    const source = this.audioContext.createBufferSource()
    const gainNode = this.audioContext.createGain()
    
    source.buffer = this.audioBuffers[this.soundType]
    gainNode.gain.value = 0.5
    
    source.connect(gainNode)
    gainNode.connect(this.audioContext.destination)
    
    source.start(0)
  }

  tick() {
    this.playClick()
    if (this.onTick) {
      this.onTick()
    }
  }

  schedule() {
    if (this.intervalId) {
      clearInterval(this.intervalId)
    }
    const interval = (60 / this.bpm) * 1000 // ms tra i click
    this.intervalId = setInterval(() => this.tick(), interval)
  }

  start(bpm, onTick) {
    this.onTick = onTick

    // Già in esecuzione: aggiorna solo il tempo, senza click extra
    // (altrimenti il conteggio dei beat salterebbe in avanti)
    if (this.isPlaying) {
      this.setBPM(bpm)
      return
    }

    this.bpm = bpm
    this.isPlaying = true
    this.schedule()

    // Primo click immediato
    this.tick()
  }

  stop() {
    if (this.intervalId) {
      clearInterval(this.intervalId)
      this.intervalId = null
    }
    this.isPlaying = false
  }

  setBPM(bpm) {
    if (bpm === this.bpm) return
    this.bpm = bpm
    if (this.isPlaying) {
      this.schedule()
    }
  }

  destroy() {
    this.stop()
    if (this.audioContext) {
      this.audioContext.close()
      this.audioContext = null
    }
  }
}

export default Metronome


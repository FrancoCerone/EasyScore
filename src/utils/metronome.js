import { excludeFromSecondOutput } from './secondAudioOutput'

// Stesso click di EasyScore Configurator: scheduler lookahead sull'AudioContext,
// primo click a +0.06 s, callback quando il click suona (now + 0.02).
class Metronome {
  constructor() {
    this.audioContext = null
    this.timer = null
    this.bpm = 120
    this.perBar = 4
    this.beatIndex = 0
    this.isPlaying = false
    this.onTick = null
    this.nextNote = 0
    this.scheduled = []
    this.audioBuffers = {}
    this.soundType = 'classic'
  }

  async init() {
    try {
      this.ensureAudio()
      this.createAllSounds()
    } catch (error) {
      console.error('Error initializing metronome:', error)
    }
  }

  ensureAudio() {
    if (!this.audioContext) {
      this.audioContext = new (window.AudioContext || window.webkitAudioContext)()
      excludeFromSecondOutput(this.audioContext)
    }
    if (this.audioContext.state === 'suspended') this.audioContext.resume()
    if (!this.audioBuffers.wood) this.createAllSounds()
    return this.audioContext
  }

  createAllSounds() {
    if (!this.audioContext) return
    this.audioBuffers.wood = this.createClickSound(600, 0.015, 30)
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

  setPerBar(perBar) {
    const n = Math.max(1, Math.round(Number(perBar) || 4))
    this.perBar = n
  }

  scheduleClick(time, accent) {
    const ctx = this.audioContext
    if (!ctx) return

    if (this.soundType === 'classic') {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'square'
      osc.frequency.setValueAtTime(accent ? 1640 : 1080, time)
      gain.gain.setValueAtTime(0.0001, time)
      gain.gain.exponentialRampToValueAtTime(accent ? 0.2 : 0.11, time + 0.004)
      gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.05)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(time)
      osc.stop(time + 0.06)
      return
    }

    const buffer = this.audioBuffers[this.soundType]
    if (!buffer) return
    const source = ctx.createBufferSource()
    const gainNode = ctx.createGain()
    source.buffer = buffer
    gainNode.gain.value = accent ? 0.7 : 0.5
    source.connect(gainNode)
    gainNode.connect(ctx.destination)
    source.start(time)
  }

  scheduler() {
    if (!this.isPlaying || !this.audioContext) return
    const spacing = 60 / this.bpm
    while (this.nextNote < this.audioContext.currentTime + 0.12) {
      const accent = this.beatIndex % this.perBar === 0
      this.scheduleClick(this.nextNote, accent)
      this.scheduled.push({ time: this.nextNote, index: this.beatIndex })
      this.nextNote += spacing
      this.beatIndex += 1
    }
  }

  followBeats() {
    if (!this.audioContext) return
    const now = this.audioContext.currentTime
    while (this.scheduled.length && this.scheduled[0].time <= now + 0.02) {
      this.scheduled.shift()
      if (this.onTick) this.onTick()
    }
  }

  start(bpm, onTick) {
    this.onTick = onTick

    if (this.isPlaying) {
      this.setBPM(bpm)
      return
    }

    this.bpm = bpm
    this.isPlaying = true
    this.beatIndex = 0
    this.scheduled = []
    const ctx = this.ensureAudio()
    this.nextNote = ctx.currentTime + 0.06
    this.scheduler()
    this.timer = setInterval(() => {
      this.scheduler()
      this.followBeats()
    }, 25)
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
    this.scheduled = []
    this.isPlaying = false
  }

  setBPM(bpm) {
    if (bpm === this.bpm) return
    this.bpm = bpm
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

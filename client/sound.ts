/** All sounds are made here from simple waves. No audio files. */
let ac: AudioContext | null = null
let out: GainNode
let muted = false
try { muted = localStorage.getItem('mute') === '1' } catch { /* private mode */ }

export const isMuted = () => muted
export function toggleMute() {
  muted = !muted
  try { localStorage.setItem('mute', muted ? '1' : '0') } catch { /* private mode */ }
  if (out) out.gain.value = muted ? 0 : 0.5
}

/** Phones allow sound only after a touch. */
export function unlock() {
  if (!ac) {
    ac = new AudioContext({ latencyHint: 'interactive' })
    out = ac.createGain()
    out.gain.value = muted ? 0 : 0.5
    out.connect(ac.destination)
  }
  if (ac.state !== 'running') void ac.resume()
}

function tone(from: number, to: number, len: number, type: OscillatorType, vol: number, wait = 0) {
  const t = ac!.currentTime + wait
  const o = ac!.createOscillator(), v = ac!.createGain()
  o.type = type
  o.frequency.setValueAtTime(from, t)
  o.frequency.exponentialRampToValueAtTime(to, t + len)
  v.gain.setValueAtTime(vol, t)
  v.gain.exponentialRampToValueAtTime(0.001, t + len)
  o.connect(v).connect(out)
  o.start(t)
  o.stop(t + len)
}
const tune = (notes: number[], step: number, type: OscillatorType = 'triangle') => notes.forEach((n, i) => tone(n, n, step * 1.8, type, 0.5, i * step))

const SOUNDS: Record<string, () => void> = {
  press: () => tone(520, 760, 0.06, 'triangle', 0.35),
  tick: () => tone(440, 440, 0.12, 'square', 0.18),
  go: () => tone(880, 880, 0.35, 'square', 0.22),
  reel: () => tone(300, 340, 0.04, 'square', 0.1),
  reveal: () => tune([523, 659, 784], 0.08),
  eat: () => tone(700, 1250, 0.11, 'triangle', 0.4),
  dash: () => tone(180, 620, 0.16, 'sawtooth', 0.2),
  hit: () => { tone(220, 60, 0.18, 'square', 0.35); tone(900, 200, 0.05, 'triangle', 0.3) },
  out: () => tone(620, 70, 0.5, 'sawtooth', 0.3),
  shoot: () => tone(420, 160, 0.12, 'square', 0.2),
  splash: () => tone(500, 90, 0.35, 'triangle', 0.45),
  flap: () => tone(380, 620, 0.07, 'triangle', 0.3),
  tap: () => tone(600, 900, 0.09, 'triangle', 0.4),
  early: () => { tone(200, 120, 0.3, 'square', 0.3) },
  point: () => tune([784, 1047], 0.09),
  end: () => tune([659, 523, 659, 784], 0.11),
  win: () => tune([523, 523, 659, 784, 659, 784, 1047], 0.13),
}

export function play(name: string) {
  if (!ac || muted || ac.state !== 'running') return
  SOUNDS[name]?.()
}

export function buzz(ms: number) { navigator.vibrate?.(ms) }

import type { WeaponCat } from "../shared/weapons";
import type { Settings } from "./settings";

export type Surface = "grama" | "terra" | "areia" | "piso" | "metal" | "agua";

/** Timbre dos disparos: corpo grave, estalo, duração e cauda. */
const SHOT: Record<WeaponCat, { low: number; band: number; dur: number; gain: number; tail: number }> = {
  pistola: { low: 170, band: 2300, dur: 0.1, gain: 0.5, tail: 0.35 },
  sub: { low: 190, band: 2900, dur: 0.075, gain: 0.42, tail: 0.28 },
  fuzil: { low: 125, band: 2000, dur: 0.12, gain: 0.62, tail: 0.5 },
  metralhadora: { low: 105, band: 1650, dur: 0.13, gain: 0.66, tail: 0.5 },
  escopeta: { low: 82, band: 1050, dur: 0.24, gain: 0.85, tail: 0.75 },
  precisao: { low: 100, band: 1550, dur: 0.18, gain: 0.76, tail: 0.8 },
  sniper: { low: 68, band: 1000, dur: 0.3, gain: 0.95, tail: 1.3 },
  branca: { low: 0, band: 1400, dur: 0.1, gain: 0.3, tail: 0 },
};

/** Motor de áudio: tudo é sintetizado em tempo real, inclusive a trilha. */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfx!: GainNode;
  private musicBus!: GainNode;
  private noise!: AudioBuffer;
  private voices = 0;
  private wind: { gain: GainNode; filter: BiquadFilterNode } | null = null;
  private engine: { gain: GainNode } | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private step16 = 0;
  private nextAt = 0;
  private wantMusic = false;
  private vol = { master: 0.8, sfx: 0.9, music: 0.5 };

  /** Precisa ser chamado dentro de um gesto do usuário. */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") void this.ctx.resume();
      return;
    }
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    const c = new Ctor({ latencyHint: "interactive" });
    this.ctx = c;
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 5;
    comp.attack.value = 0.002;
    comp.release.value = 0.16;
    this.master = c.createGain();
    this.sfx = c.createGain();
    this.musicBus = c.createGain();
    this.sfx.connect(this.master);
    this.musicBus.connect(this.master);
    this.master.connect(comp).connect(c.destination);
    const b = c.createBuffer(1, c.sampleRate * 1.5, c.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.noise = b;
    this.applyVolumes();
    if (this.wantMusic) this.startMusic();
  }

  configure(s: Settings) {
    this.vol = { master: s.master, sfx: s.sfx, music: s.music };
    this.applyVolumes();
  }
  private applyVolumes() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.vol.master, t, 0.05);
    this.sfx.gain.setTargetAtTime(this.vol.sfx, t, 0.05);
    this.musicBus.gain.setTargetAtTime(this.vol.music * 0.55, t, 0.05);
  }

  // ---------------------------------------------------------------- blocos

  private out(pan: number, gain: number): GainNode | null {
    const c = this.ctx;
    if (!c || c.state !== "running" || this.voices > 26 || gain < 0.004) return null;
    const g = c.createGain();
    g.gain.value = gain;
    if (Math.abs(pan) > 0.02 && c.createStereoPanner) {
      const p = c.createStereoPanner();
      p.pan.value = Math.max(-0.9, Math.min(0.9, pan));
      g.connect(p).connect(this.sfx);
    } else g.connect(this.sfx);
    return g;
  }
  private hiss(to: AudioNode, at: number, dur: number, type: BiquadFilterType, f0: number, f1: number, gain: number, q = 0.8, attack = 0.001) {
    const c = this.ctx!;
    const s = c.createBufferSource();
    s.buffer = this.noise;
    const f = c.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, at);
    f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), at + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(gain, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    s.connect(f).connect(g).connect(to);
    this.voices++;
    s.onended = () => this.voices--;
    s.start(at, Math.random() * 0.4, dur + 0.02);
  }
  private tone(to: AudioNode, at: number, dur: number, type: OscillatorType, f0: number, f1: number, gain: number, attack = 0.002) {
    const c = this.ctx!;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, at);
    o.frequency.exponentialRampToValueAtTime(Math.max(18, f1), at + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(gain, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(g).connect(to);
    this.voices++;
    o.onended = () => this.voices--;
    o.start(at);
    o.stop(at + dur + 0.02);
  }

  // --------------------------------------------------------------- efeitos

  shot(cat: WeaponCat, dist = 0, pan = 0) {
    const p = SHOT[cat];
    const near = 1 / (1 + dist * 0.045);
    const o = this.out(pan, p.gain * near);
    if (!o) return;
    const t = this.ctx!.currentTime + Math.min(0.5, dist / 343);
    const dull = 1 / (1 + dist * 0.02);
    this.hiss(o, t, p.dur, "bandpass", p.band * 1.7 * dull, p.band * 0.45 * dull, 1.5, 0.6);
    if (dist < 60) this.hiss(o, t, 0.018, "highpass", 5200, 3600, 0.75);
    this.tone(o, t, p.dur * 1.25, "sine", p.low * 1.9, p.low * 0.42, 1.3);
    if (p.tail > 0) this.hiss(o, t + 0.02, p.tail, "lowpass", 1300 * dull, 170, 0.32, 0.5, 0.012);
  }
  swing() {
    const o = this.out(0, 0.4);
    if (o) this.hiss(o, this.ctx!.currentTime, 0.2, "bandpass", 500, 2600, 0.7, 1.6, 0.06);
  }
  step(surface: Surface, gain: number, pan = 0) {
    const o = this.out(pan, gain);
    if (!o) return;
    const t = this.ctx!.currentTime;
    const v = 0.85 + Math.random() * 0.3;
    if (surface === "grama") this.hiss(o, t, 0.12, "bandpass", 2100 * v, 700, 0.5, 0.7, 0.012);
    else if (surface === "areia") this.hiss(o, t, 0.15, "lowpass", 1500 * v, 400, 0.6, 0.5, 0.02);
    else if (surface === "agua") this.hiss(o, t, 0.28, "bandpass", 900 * v, 2200, 0.8, 1.2, 0.03);
    else if (surface === "metal") {
      this.tone(o, t, 0.12, "triangle", 420 * v, 210, 0.35);
      this.hiss(o, t, 0.06, "bandpass", 3000, 1500, 0.4);
    } else {
      this.tone(o, t, 0.07, "sine", 160 * v, 70, 0.6);
      this.hiss(o, t, 0.06, "bandpass", surface === "piso" ? 1700 * v : 1000 * v, 500, 0.6);
    }
  }
  hit(head: boolean) {
    const o = this.out(0, head ? 0.5 : 0.36);
    if (!o) return;
    const t = this.ctx!.currentTime;
    this.tone(o, t, 0.07, "square", head ? 1900 : 1150, head ? 1500 : 850, 0.35);
    if (head) this.tone(o, t + 0.04, 0.12, "sine", 2850, 2500, 0.4);
  }
  hurt() {
    const o = this.out(0, 0.5);
    if (!o) return;
    const t = this.ctx!.currentTime;
    this.tone(o, t, 0.14, "triangle", 210, 80, 0.9);
    this.hiss(o, t, 0.08, "lowpass", 1100, 300, 0.7);
  }
  kill() {
    const o = this.out(0, 0.42);
    if (!o) return;
    const t = this.ctx!.currentTime;
    [523, 784, 1047].forEach((f, i) => this.tone(o, t + i * 0.07, 0.2, "triangle", f, f, 0.5));
  }
  reload(part: 0 | 1 | 2) {
    const o = this.out(0, 0.36);
    if (!o) return;
    const t = this.ctx!.currentTime;
    this.hiss(o, t, 0.05, "bandpass", [1500, 1100, 2500][part], 700, 0.9, 2.5);
    this.tone(o, t, 0.045, "square", [380, 260, 620][part], 140, 0.28);
    if (part === 2) this.hiss(o, t + 0.09, 0.05, "bandpass", 3000, 1200, 0.9, 2.5);
  }
  empty() {
    const o = this.out(0, 0.3);
    if (o) this.hiss(o, this.ctx!.currentTime, 0.03, "bandpass", 3200, 1800, 0.8, 4);
  }
  pickup() {
    const o = this.out(0, 0.3);
    if (!o) return;
    const t = this.ctx!.currentTime;
    this.tone(o, t, 0.08, "triangle", 420, 640, 0.5);
    this.hiss(o, t, 0.07, "bandpass", 1900, 900, 0.4);
  }
  heal() {
    const o = this.out(0, 0.3);
    if (!o) return;
    const t = this.ctx!.currentTime;
    [392, 494, 587].forEach((f, i) => this.tone(o, t + i * 0.09, 0.3, "sine", f, f, 0.5));
  }
  boom(dist: number, pan: number) {
    const o = this.out(pan, 1.25 / (1 + dist * 0.04));
    if (!o) return;
    const t = this.ctx!.currentTime + Math.min(0.5, dist / 343);
    this.tone(o, t, 0.7, "sine", 110, 26, 1.6);
    this.hiss(o, t, 0.9, "lowpass", 2600, 90, 1.5, 0.5);
    this.hiss(o, t + 0.05, 1.6, "lowpass", 420, 60, 0.6, 0.5, 0.05);
  }
  chute() {
    const o = this.out(0, 0.75);
    if (!o) return;
    const t = this.ctx!.currentTime;
    this.hiss(o, t, 0.5, "lowpass", 2400, 260, 1.2, 0.6, 0.03);
    this.tone(o, t + 0.05, 0.25, "sine", 120, 50, 0.8);
  }
  land() {
    const o = this.out(0, 0.55);
    if (!o) return;
    const t = this.ctx!.currentTime;
    this.tone(o, t, 0.16, "sine", 120, 45, 1);
    this.hiss(o, t, 0.16, "lowpass", 1100, 250, 0.7);
  }
  alarm() {
    const o = this.out(0, 0.32);
    if (!o) return;
    const t = this.ctx!.currentTime;
    for (let i = 0; i < 3; i++) this.tone(o, t + i * 0.34, 0.3, "sawtooth", 330, 440, 0.22, 0.05);
  }
  click(up = false) {
    const o = this.out(0, 0.22);
    if (!o) return;
    const t = this.ctx!.currentTime;
    // batida seca, como goiva na madeira
    this.tone(o, t, 0.05, "triangle", up ? 760 : 520, up ? 980 : 330, 0.7);
    this.hiss(o, t, 0.035, "bandpass", 2600, 1300, 0.5, 2);
  }
  buy() {
    const o = this.out(0, 0.32);
    if (!o) return;
    const t = this.ctx!.currentTime;
    [880, 1174, 1568].forEach((f, i) => this.tone(o, t + i * 0.055, 0.22, "square", f, f, 0.14));
  }
  end(win: boolean) {
    const o = this.out(0, 0.42);
    if (!o) return;
    const t = this.ctx!.currentTime;
    const notes = win ? [392, 494, 587, 698, 784] : [392, 349, 294];
    notes.forEach((f, i) => {
      this.tone(o, t + i * 0.15, 0.5, "triangle", f, f, 0.5);
      this.tone(o, t + i * 0.15, 0.5, "sine", f / 2, f / 2, 0.4);
    });
  }

  /** Vento contínuo da queda (0 a 1). */
  setWind(level: number) {
    const c = this.ctx;
    if (!c) return;
    if (!this.wind) {
      if (level <= 0.01) return;
      const s = c.createBufferSource();
      s.buffer = this.noise;
      s.loop = true;
      const filter = c.createBiquadFilter();
      filter.type = "bandpass";
      filter.Q.value = 0.7;
      const gain = c.createGain();
      gain.gain.value = 0;
      s.connect(filter).connect(gain).connect(this.sfx);
      s.start();
      this.wind = { gain, filter };
    }
    this.wind.gain.gain.setTargetAtTime(level * 0.42, c.currentTime, 0.12);
    this.wind.filter.frequency.setTargetAtTime(260 + level * 900, c.currentTime, 0.12);
  }
  /** Motores do avião (0 a 1). */
  setPlane(level: number) {
    const c = this.ctx;
    if (!c) return;
    if (!this.engine) {
      if (level <= 0.01) return;
      const gain = c.createGain();
      gain.gain.value = 0;
      const f = c.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.value = 340;
      for (const hz of [62, 64.5, 93]) {
        const o = c.createOscillator();
        o.type = "sawtooth";
        o.frequency.value = hz;
        o.connect(f);
        o.start();
      }
      f.connect(gain).connect(this.sfx);
      this.engine = { gain };
    }
    this.engine.gain.gain.setTargetAtTime(level * 0.16, c.currentTime, 0.2);
  }

  // ---------------------------------------------------------------- trilha

  /**
   * Tema original do lobby: baião em 100 bpm. Zabumba, triângulo, baixo e uma
   * viola dedilhada em mixolídio, compostos aqui em graus de escala.
   */
  startMusic() {
    this.wantMusic = true;
    if (!this.ctx || this.timer) return;
    this.step16 = 0;
    this.nextAt = this.ctx.currentTime + 0.1;
    this.timer = setInterval(() => this.schedule(), 60);
  }
  stopMusic() {
    this.wantMusic = false;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
  private schedule() {
    const c = this.ctx;
    if (!c || c.state !== "running") return;
    if (this.nextAt < c.currentTime - 0.5) this.nextAt = c.currentTime + 0.05;
    const s16 = 60 / 100 / 4;
    while (this.nextAt < c.currentTime + 0.22) {
      this.musicStep(this.step16, this.nextAt);
      this.step16 = (this.step16 + 1) % 256;
      this.nextAt += s16;
    }
  }
  private musicStep(i: number, t: number) {
    const bus = this.musicBus;
    const bar = Math.floor(i / 16);
    const s = i % 16;
    const part = Math.floor(bar / 4);
    // zabumba: grave na cabeça e no contratempo; bacalhau na resposta
    if (s === 0 || s === 8) this.tone(bus, t, 0.32, "sine", 118, 44, 0.85);
    if (s === 3 || s === 11) this.tone(bus, t, 0.24, "sine", 98, 46, 0.6);
    if (s === 6 || s === 14) this.hiss(bus, t, 0.05, "bandpass", 1500, 700, 0.42, 1.4);
    // triângulo aberto no fim de cada tempo
    if (part > 0 || bar > 1) {
      const open = s % 4 === 2;
      this.tone(bus, t, open ? 0.2 : 0.035, "square", 5230, 5230, open ? 0.02 : 0.012);
      this.tone(bus, t, open ? 0.2 : 0.035, "sine", 7920, 7920, open ? 0.028 : 0.014);
    }
    const root = 146.83;
    const scale = [0, 2, 4, 6, 7, 9, 10];
    const hz = (deg: number) => root * Math.pow(2, (scale[((deg % 7) + 7) % 7] + 12 * Math.floor(deg / 7)) / 12);
    const chord = [0, 0, -1, 0, 0, 3, -1, 0][bar % 8];
    if (s === 0 || s === 3 || s === 8 || s === 11) this.tone(bus, t, 0.26, "triangle", hz(chord) / 2, hz(chord) / 2, 0.42);
    // viola: arpejo em cordas duplas
    const pick = [0, 4, 7, 4, 2, 7, 4, 9][(i >> 1) % 8];
    if (s % 2 === 0) this.pluck(bus, t, hz(chord + pick) * 2, part === 2 ? 0.1 : 0.14);
    // melodia em frases de quatro compassos, com pausa na primeira passada
    const A = [7, -9, 8, 9, -9, 11, 10, 9, 8, -9, 7, 5, -9, 7, -9, -9, 4, -9, 5, 7, -9, 9, 8, 7, 6, -9, 7, 8, 7, -9, -9, -9];
    const B = [11, 11, -9, 10, 9, -9, 10, 8, 9, 9, -9, 8, 7, -9, 8, 6, 7, -9, 9, 11, 10, 9, 7, -9, 8, 6, 5, 6, 7, -9, -9, -9];
    if (part >= 1 && s % 2 === 0) {
      const n = (part === 2 ? B : A)[((bar % 4) * 8 + s / 2) % 32];
      if (n > -9) {
        this.pluck(bus, t, hz(n) * 2, 0.24);
        this.tone(bus, t, 0.24, "sawtooth", hz(n) * 2, hz(n) * 2, 0.028, 0.03);
      }
    }
  }
  private pluck(to: AudioNode, t: number, f: number, g: number) {
    this.tone(to, t, 0.42, "triangle", f * 1.002, f, g);
    this.tone(to, t + 0.004, 0.3, "sawtooth", f * 2.004, f * 2, g * 0.16);
  }
}

export const audio = new AudioEngine();

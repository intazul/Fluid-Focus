import { AmbientNoiseMode, SoundProfile } from '../types/pomodoro';

let audioCtx: AudioContext | null = null;

interface AmbientEngineSlot {
  sources: AudioBufferSourceNode[];
  oscillators: OscillatorNode[];
  nodes: AudioNode[];
  timers: number[];
  gain: GainNode | null;
  mode: AmbientNoiseMode;
}

const primarySlot: AmbientEngineSlot = {
  sources: [],
  oscillators: [],
  nodes: [],
  timers: [],
  gain: null,
  mode: 'off',
};

const secondarySlot: AmbientEngineSlot = {
  sources: [],
  oscillators: [],
  nodes: [],
  timers: [],
  gain: null,
  mode: 'off',
};

function getAudioContext(): AudioContext | null {
  try {
    const AudioContextCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextCtor) return null;
    if (!audioCtx) {
      audioCtx = new AudioContextCtor();
    }
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume();
    }
    return audioCtx;
  } catch {
    return null;
  }
}

export function resumeAudioContextIfNeeded(): void {
  try {
    if (audioCtx && audioCtx.state === 'suspended') {
      void audioCtx.resume();
    }
  } catch {
    // ignore
  }
}

/**
 * Dual-tone harmonic chime sequencer: rises gently across rounds toward a Long Break.
 */
export function playCompletionChime(
  type: 'focus' | 'break',
  profile: SoundProfile = 'bell',
  volumePercent = 70,
  roundPitchStep = 0,
): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const vol = Math.max(0.01, Math.min(1, volumePercent / 100)) * 0.22;
    const now = ctx.currentTime;
    const pitchMult = Math.pow(2, Math.min(4, Math.max(0, roundPitchStep)) / 12);

    let notes: number[] = [];
    let spacing = 0.14;
    let duration = 0.55;

    if (profile === 'bell') {
      notes = type === 'focus' ? [523.25, 659.25, 783.99] : [659.25, 523.25];
      spacing = 0.14;
      duration = 0.6;
    } else if (profile === 'pulse') {
      notes = type === 'focus' ? [440, 440] : [392];
      spacing = 0.22;
      duration = 0.35;
    } else {
      notes = type === 'focus' ? [587.33, 880] : [880, 587.33];
      spacing = 0.16;
      duration = 0.48;
    }

    notes.forEach((baseFreq, idx) => {
      const freq = type === 'focus' ? baseFreq * pitchMult : baseFreq;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = profile === 'pulse' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * spacing);

      gain.gain.setValueAtTime(0.0001, now + idx * spacing);
      gain.gain.exponentialRampToValueAtTime(vol, now + idx * spacing + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * spacing + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * spacing);
      osc.stop(now + idx * spacing + duration + 0.05);
    });
  } catch {
    // Ignore audio context errors
  }
}

export function playMilestoneChime(quarterIndex: number, volumePercent = 70): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const vol = Math.max(0.008, Math.min(1, volumePercent / 100)) * 0.085;
    const now = ctx.currentTime;
    const freqs =
      quarterIndex === 1 ? [659.25] : quarterIndex === 2 ? [659.25, 880] : [783.99, 1046.5];

    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.09);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.09);
      gain.gain.exponentialRampToValueAtTime(vol, now + idx * 0.09 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.09 + 0.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.09);
      osc.stop(now + idx * 0.09 + 0.28);
    });
  } catch {
    // ignore
  }
}

export function playTickSound(volumePercent = 70, accent = true): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const baseGain = accent ? 0.045 : 0.022;
    const vol = Math.max(0.004, Math.min(1, volumePercent / 100)) * baseGain;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(accent ? 1140 : 1480, now);
    osc.frequency.exponentialRampToValueAtTime(accent ? 320 : 520, now + 0.018);

    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.022);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.028);
  } catch {
    // ignore
  }
}

export function playBreathPhaseCue(
  stage: 'inhale' | 'hold1' | 'exhale' | 'hold2',
  volumePercent = 55,
): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const vol = Math.max(0.008, Math.min(1, volumePercent / 100)) * 0.08;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const freq =
      stage === 'inhale' ? 432 : stage === 'hold1' ? 540 : stage === 'exhale' ? 324 : 288;

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(vol, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.4);
  } catch {
    // ignore
  }
}

export function playPresencePromptChime(volumePercent = 70): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const vol = Math.max(0.015, Math.min(1, volumePercent / 100)) * 0.18;
    const now = ctx.currentTime;
    const notes = [698.46, 880, 698.46, 1046.5];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.11);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.11);
      gain.gain.exponentialRampToValueAtTime(vol, now + idx * 0.11 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.11 + 0.34);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.11);
      osc.stop(now + idx * 0.11 + 0.38);
    });
  } catch {
    // ignore
  }
}

export function playPresenceConfirmChime(volumePercent = 70): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const vol = Math.max(0.012, Math.min(1, volumePercent / 100)) * 0.14;
    const now = ctx.currentTime;
    const notes = [523.25, 783.99];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.07);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.07);
      gain.gain.exponentialRampToValueAtTime(vol, now + idx * 0.07 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.07 + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.07);
      osc.stop(now + idx * 0.07 + 0.32);
    });
  } catch {
    // ignore
  }
}

function stopSlot(slot: AmbientEngineSlot): void {
  try {
    slot.timers.forEach((id) => window.clearTimeout(id));
    slot.timers = [];

    slot.sources.forEach((src) => {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // ignore
      }
    });
    slot.sources = [];

    slot.oscillators.forEach((osc) => {
      try {
        osc.stop();
        osc.disconnect();
      } catch {
        // ignore
      }
    });
    slot.oscillators = [];

    slot.nodes.forEach((node) => {
      try {
        node.disconnect();
      } catch {
        // ignore
      }
    });
    slot.nodes = [];

    if (slot.gain) {
      slot.gain.disconnect();
      slot.gain = null;
    }
    slot.mode = 'off';
  } catch {
    slot.timers = [];
    slot.sources = [];
    slot.oscillators = [];
    slot.nodes = [];
    slot.gain = null;
    slot.mode = 'off';
  }
}

export function stopAmbientNoise(): void {
  stopSlot(primarySlot);
  stopSlot(secondarySlot);
}

function createStereoPinkBuffer(ctx: AudioContext, seconds = 5, scale = 0.055): AudioBuffer {
  const length = ctx.sampleRate * seconds;
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * scale;
      b6 = white * 0.115926;
    }

    const fadeSamples = Math.floor(ctx.sampleRate * 0.15);
    for (let i = 0; i < fadeSamples; i++) {
      const t = i / fadeSamples;
      const startSample = data[i];
      const endIdx = length - fadeSamples + i;
      const endSample = data[endIdx];
      data[i] = startSample * t + endSample * (1 - t);
      data[endIdx] = endSample * t + startSample * (1 - t);
    }
  }
  return buffer;
}

function createBrownBuffer(ctx: AudioContext, seconds = 4): AudioBuffer {
  const bufferSize = ctx.sampleRate * seconds;
  const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let lastOut = 0;
  for (let i = 0; i < bufferSize; i++) {
    const white = Math.random() * 2 - 1;
    lastOut = (lastOut + 0.02 * white) / 1.02;
    data[i] = lastOut * 3.2;
  }
  const fadeSamples = Math.floor(ctx.sampleRate * 0.12);
  for (let i = 0; i < fadeSamples; i++) {
    const t = i / fadeSamples;
    const endIdx = bufferSize - fadeSamples + i;
    const s = data[i];
    const e = data[endIdx];
    data[i] = s * t + e * (1 - t);
    data[endIdx] = e * t + s * (1 - t);
  }
  return buffer;
}

function triggerSoftRaindrop(ctx: AudioContext, destination: AudioNode): void {
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const baseFreq = 680 + Math.random() * 1450;

  osc.type = 'sine';
  osc.frequency.setValueAtTime(baseFreq, now);
  osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.38, now + 0.045);

  const peak = 0.018 + Math.random() * 0.025;
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(peak, now + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);

  if (typeof ctx.createStereoPanner === 'function') {
    const pan = ctx.createStereoPanner();
    pan.pan.value = Math.random() * 1.4 - 0.7;
    osc.connect(gain);
    gain.connect(pan);
    pan.connect(destination);
  } else {
    osc.connect(gain);
    gain.connect(destination);
  }

  osc.start(now);
  osc.stop(now + 0.1);
}

function triggerForestBirdCall(ctx: AudioContext, destination: AudioNode): void {
  const now = ctx.currentTime;
  const panPos = Math.random() * 1.3 - 0.65;

  const panNode =
    typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
  if (panNode) {
    panNode.pan.value = panPos;
    panNode.connect(destination);
  }
  const target = panNode ?? destination;

  const motif = Math.floor(Math.random() * 3);
  const baseNotes =
    motif === 0
      ? [
          { start: 0, dur: 0.13, f0: 2150, f1: 2780, amp: 0.045 },
          { start: 0.18, dur: 0.16, f0: 2550, f1: 2180, amp: 0.05 },
          { start: 0.4, dur: 0.22, f0: 2400, f1: 3050, amp: 0.038 },
        ]
      : motif === 1
        ? [
            { start: 0, dur: 0.1, f0: 2950, f1: 3420, amp: 0.038 },
            { start: 0.14, dur: 0.1, f0: 3120, f1: 3560, amp: 0.042 },
            { start: 0.3, dur: 0.18, f0: 2720, f1: 2290, amp: 0.035 },
          ]
        : [
            { start: 0, dur: 0.26, f0: 1920, f1: 2480, amp: 0.048 },
            { start: 0.34, dur: 0.24, f0: 2620, f1: 2150, amp: 0.04 },
          ];

  baseNotes.forEach((note) => {
    const osc = ctx.createOscillator();
    const vib = ctx.createOscillator();
    const vibGain = ctx.createGain();
    const env = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(note.f0, now + note.start);
    osc.frequency.exponentialRampToValueAtTime(note.f1, now + note.start + note.dur);

    vib.type = 'sine';
    vib.frequency.setValueAtTime(22 + Math.random() * 10, now + note.start);
    vibGain.gain.setValueAtTime(45, now + note.start);
    vib.connect(vibGain);
    vibGain.connect(osc.frequency);

    env.gain.setValueAtTime(0.0001, now + note.start);
    env.gain.linearRampToValueAtTime(note.amp, now + note.start + 0.03);
    env.gain.exponentialRampToValueAtTime(0.0001, now + note.start + note.dur);

    osc.connect(env);
    env.connect(target);

    osc.start(now + note.start);
    vib.start(now + note.start);
    osc.stop(now + note.start + note.dur + 0.04);
    vib.stop(now + note.start + note.dur + 0.04);
  });
}

function triggerMildClockTick(
  ctx: AudioContext,
  destination: AudioNode,
  isTock: boolean,
): void {
  const now = ctx.currentTime;

  const bodyOsc = ctx.createOscillator();
  const bodyGain = ctx.createGain();
  bodyOsc.type = 'triangle';
  bodyOsc.frequency.setValueAtTime(isTock ? 310 : 390, now);
  bodyOsc.frequency.exponentialRampToValueAtTime(isTock ? 140 : 175, now + 0.022);

  bodyGain.gain.setValueAtTime(0.0001, now);
  bodyGain.gain.linearRampToValueAtTime(isTock ? 0.14 : 0.18, now + 0.002);
  bodyGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.028);

  const clickOsc = ctx.createOscillator();
  const clickGain = ctx.createGain();
  clickOsc.type = 'sine';
  clickOsc.frequency.setValueAtTime(isTock ? 880 : 1120, now);
  clickOsc.frequency.exponentialRampToValueAtTime(isTock ? 420 : 540, now + 0.012);

  clickGain.gain.setValueAtTime(0.0001, now);
  clickGain.gain.linearRampToValueAtTime(isTock ? 0.065 : 0.095, now + 0.0015);
  clickGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.016);

  bodyOsc.connect(bodyGain);
  bodyGain.connect(destination);
  clickOsc.connect(clickGain);
  clickGain.connect(destination);

  bodyOsc.start(now);
  clickOsc.start(now);
  bodyOsc.stop(now + 0.035);
  clickOsc.stop(now + 0.024);
}

function triggerFireplaceEmber(ctx: AudioContext, destination: AudioNode): void {
  const now = ctx.currentTime;
  const len = Math.floor(ctx.sampleRate * (0.012 + Math.random() * 0.022));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    const env = Math.pow(1 - i / len, 2.4);
    data[i] = (Math.random() * 2 - 1) * env;
  }

  const src = ctx.createBufferSource();
  src.buffer = buf;

  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 1200 + Math.random() * 2800;
  bp.Q.value = 1.8;

  const popGain = ctx.createGain();
  popGain.gain.value = 0.09 + Math.random() * 0.14;

  if (typeof ctx.createStereoPanner === 'function') {
    const pan = ctx.createStereoPanner();
    pan.pan.value = Math.random() * 1.2 - 0.6;
    src.connect(bp);
    bp.connect(popGain);
    popGain.connect(pan);
    pan.connect(destination);
  } else {
    src.connect(bp);
    bp.connect(popGain);
    popGain.connect(destination);
  }

  src.start(now);
}

function triggerVinylDustTick(ctx: AudioContext, destination: AudioNode): void {
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(1900 + Math.random() * 2200, now);
  osc.frequency.exponentialRampToValueAtTime(700, now + 0.008);

  const amp = 0.02 + Math.random() * 0.035;
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(amp, now + 0.001);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.01);

  osc.connect(gain);
  gain.connect(destination);
  osc.start(now);
  osc.stop(now + 0.014);
}

function triggerLibraryPageTurn(ctx: AudioContext, destination: AudioNode): void {
  const now = ctx.currentTime;
  const len = Math.floor(ctx.sampleRate * 0.24);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    const env = Math.sin((i / len) * Math.PI);
    data[i] = (Math.random() * 2 - 1) * env * 0.25;
  }

  const src = ctx.createBufferSource();
  src.buffer = buf;

  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 1850;
  bp.Q.value = 1.2;

  const gain = ctx.createGain();
  gain.gain.value = 0.08;

  if (typeof ctx.createStereoPanner === 'function') {
    const pan = ctx.createStereoPanner();
    pan.pan.value = Math.random() * 1.1 - 0.55;
    src.connect(bp);
    bp.connect(gain);
    gain.connect(pan);
    pan.connect(destination);
  } else {
    src.connect(bp);
    bp.connect(gain);
    gain.connect(destination);
  }

  src.start(now);
}

function computeTargetGain(mode: AmbientNoiseMode, volumePercent: number, scale = 1): number {
  const norm = Math.max(0.005, Math.min(1, volumePercent / 100));
  const base =
    mode === 'gamma40'
      ? 0.065
      : mode === 'rainBirds'
        ? 0.24
        : mode === 'clockTick'
          ? 0.22
          : mode === 'fireplace'
            ? 0.23
            : mode === 'vinyl'
              ? 0.17
              : mode === 'library'
                ? 0.19
                : 0.16;
  return norm * base * scale;
}

function syncSlot(
  slot: AmbientEngineSlot,
  mode: AmbientNoiseMode,
  isRunning: boolean,
  volumePercent: number,
  layerScale = 1,
): void {
  if (!isRunning || mode === 'off') {
    if (slot.mode !== 'off') {
      stopSlot(slot);
    }
    return;
  }

  const ctx = getAudioContext();
  if (!ctx) return;

  const targetGain = computeTargetGain(mode, volumePercent, layerScale);

  if (slot.mode === mode && slot.gain) {
    slot.gain.gain.setTargetAtTime(targetGain, ctx.currentTime, 0.08);
    return;
  }

  stopSlot(slot);

  try {
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(targetGain, ctx.currentTime + 0.65);
    gain.connect(ctx.destination);

    if (mode === 'clockTick') {
      const tickFilter = ctx.createBiquadFilter();
      tickFilter.type = 'lowpass';
      tickFilter.frequency.value = 1150;
      tickFilter.Q.value = 0.5;
      tickFilter.connect(gain);

      slot.nodes.push(tickFilter);
      slot.gain = gain;
      slot.mode = mode;

      let beatIndex = 0;
      const scheduleTick = () => {
        if (slot.mode !== 'clockTick') return;
        triggerMildClockTick(ctx, tickFilter, beatIndex % 2 === 1);
        beatIndex += 1;
        const id = window.setTimeout(scheduleTick, 1000);
        slot.timers.push(id);
      };
      gain.gain.cancelScheduledValues(ctx.currentTime);
      gain.gain.setValueAtTime(targetGain, ctx.currentTime);
      scheduleTick();
      return;
    }

    if (mode === 'gamma40') {
      const oscL = ctx.createOscillator();
      const oscR = ctx.createOscillator();
      oscL.type = 'sine';
      oscR.type = 'sine';
      oscL.frequency.setValueAtTime(180, ctx.currentTime);
      oscR.frequency.setValueAtTime(220, ctx.currentTime);

      if (typeof ctx.createStereoPanner === 'function') {
        const panL = ctx.createStereoPanner();
        const panR = ctx.createStereoPanner();
        panL.pan.value = -0.65;
        panR.pan.value = 0.65;
        oscL.connect(panL);
        oscR.connect(panR);
        panL.connect(gain);
        panR.connect(gain);
        slot.nodes.push(panL, panR);
      } else {
        oscL.connect(gain);
        oscR.connect(gain);
      }

      oscL.start();
      oscR.start();
      slot.oscillators.push(oscL, oscR);
      slot.gain = gain;
      slot.mode = mode;
      return;
    }

    if (mode === 'fireplace') {
      const rumbleSrc = ctx.createBufferSource();
      rumbleSrc.buffer = createBrownBuffer(ctx, 4);
      rumbleSrc.loop = true;

      const rumbleFilter = ctx.createBiquadFilter();
      rumbleFilter.type = 'lowpass';
      rumbleFilter.frequency.value = 210;

      const rumbleGain = ctx.createGain();
      rumbleGain.gain.value = 0.72;

      rumbleSrc.connect(rumbleFilter);
      rumbleFilter.connect(rumbleGain);
      rumbleGain.connect(gain);
      rumbleSrc.start();

      slot.sources.push(rumbleSrc);
      slot.nodes.push(rumbleFilter, rumbleGain);
      slot.gain = gain;
      slot.mode = mode;

      triggerFireplaceEmber(ctx, gain);
      const scheduleEmber = () => {
        if (slot.mode !== 'fireplace') return;
        triggerFireplaceEmber(ctx, gain);
        const id = window.setTimeout(scheduleEmber, 120 + Math.random() * 520);
        slot.timers.push(id);
      };
      slot.timers.push(window.setTimeout(scheduleEmber, 180));
      return;
    }

    if (mode === 'vinyl') {
      const warmSrc = ctx.createBufferSource();
      warmSrc.buffer = createStereoPinkBuffer(ctx, 4, 0.032);
      warmSrc.loop = true;

      const warmLp = ctx.createBiquadFilter();
      warmLp.type = 'lowpass';
      warmLp.frequency.value = 640;

      warmSrc.connect(warmLp);
      warmLp.connect(gain);
      warmSrc.start();

      slot.sources.push(warmSrc);
      slot.nodes.push(warmLp);
      slot.gain = gain;
      slot.mode = mode;

      triggerVinylDustTick(ctx, gain);
      const scheduleDust = () => {
        if (slot.mode !== 'vinyl') return;
        triggerVinylDustTick(ctx, gain);
        const id = window.setTimeout(scheduleDust, 95 + Math.random() * 440);
        slot.timers.push(id);
      };
      slot.timers.push(window.setTimeout(scheduleDust, 140));
      return;
    }

    if (mode === 'library') {
      const roomSrc = ctx.createBufferSource();
      roomSrc.buffer = createStereoPinkBuffer(ctx, 5, 0.04);
      roomSrc.loop = true;

      const roomLp = ctx.createBiquadFilter();
      roomLp.type = 'lowpass';
      roomLp.frequency.value = 460;

      roomSrc.connect(roomLp);
      roomLp.connect(gain);
      roomSrc.start();

      slot.sources.push(roomSrc);
      slot.nodes.push(roomLp);
      slot.gain = gain;
      slot.mode = mode;

      const schedulePage = () => {
        if (slot.mode !== 'library') return;
        triggerLibraryPageTurn(ctx, gain);
        const id = window.setTimeout(schedulePage, 2800 + Math.random() * 4800);
        slot.timers.push(id);
      };
      slot.timers.push(window.setTimeout(schedulePage, 900));
      return;
    }

    if (mode === 'rainBirds') {
      const rainSource = ctx.createBufferSource();
      rainSource.buffer = createStereoPinkBuffer(ctx, 5);
      rainSource.loop = true;

      const rainLowpass = ctx.createBiquadFilter();
      rainLowpass.type = 'lowpass';
      rainLowpass.frequency.value = 1480;
      rainLowpass.Q.value = 0.35;

      const rainWarmth = ctx.createBiquadFilter();
      rainWarmth.type = 'lowshelf';
      rainWarmth.frequency.value = 240;
      rainWarmth.gain.value = 4.5;

      const rainBedGain = ctx.createGain();
      rainBedGain.gain.value = 0.72;

      rainSource.connect(rainLowpass);
      rainLowpass.connect(rainWarmth);
      rainWarmth.connect(rainBedGain);
      rainBedGain.connect(gain);
      rainSource.start();

      const padBus = ctx.createGain();
      padBus.gain.value = 0.048;

      const padFilter = ctx.createBiquadFilter();
      padFilter.type = 'lowpass';
      padFilter.frequency.value = 520;

      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.type = 'sine';
      lfo.frequency.value = 0.08;
      lfoGain.gain.value = 0.022;
      lfo.connect(lfoGain);
      lfoGain.connect(padBus.gain);
      lfo.start();
      slot.oscillators.push(lfo);

      const chordFreqs = [174.61, 261.63, 329.63, 392.0];
      chordFreqs.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const voiceGain = ctx.createGain();
        osc.type = idx === 0 ? 'sine' : 'triangle';
        osc.frequency.value = freq;
        voiceGain.gain.value = idx === 0 ? 0.5 : 0.25;
        osc.connect(voiceGain);
        voiceGain.connect(padFilter);
        osc.start();
        slot.oscillators.push(osc);
        slot.nodes.push(voiceGain);
      });

      padFilter.connect(padBus);
      padBus.connect(gain);

      const natureBus = ctx.createGain();
      natureBus.gain.value = 0.85;

      const natureFilter = ctx.createBiquadFilter();
      natureFilter.type = 'lowpass';
      natureFilter.frequency.value = 3400;

      const echoDelay = ctx.createDelay(1.0);
      echoDelay.delayTime.value = 0.28;
      const echoFeedback = ctx.createGain();
      echoFeedback.gain.value = 0.26;
      const echoWet = ctx.createGain();
      echoWet.gain.value = 0.34;

      natureBus.connect(natureFilter);
      natureFilter.connect(gain);
      natureFilter.connect(echoDelay);
      echoDelay.connect(echoFeedback);
      echoFeedback.connect(echoDelay);
      echoDelay.connect(echoWet);
      echoWet.connect(gain);

      slot.sources.push(rainSource);
      slot.nodes.push(
        rainLowpass,
        rainWarmth,
        rainBedGain,
        padBus,
        padFilter,
        lfoGain,
        natureBus,
        natureFilter,
        echoDelay,
        echoFeedback,
        echoWet,
      );
      slot.gain = gain;
      slot.mode = mode;

      triggerSoftRaindrop(ctx, natureBus);
      slot.timers.push(
        window.setTimeout(() => {
          if (slot.mode === 'rainBirds') {
            triggerForestBirdCall(ctx, natureBus);
          }
        }, 450),
      );

      const scheduleDrop = () => {
        if (slot.mode !== 'rainBirds') return;
        triggerSoftRaindrop(ctx, natureBus);
        const id = window.setTimeout(scheduleDrop, 160 + Math.random() * 340);
        slot.timers.push(id);
      };
      slot.timers.push(window.setTimeout(scheduleDrop, 260));

      const scheduleBird = () => {
        if (slot.mode !== 'rainBirds') return;
        triggerForestBirdCall(ctx, natureBus);
        const id = window.setTimeout(scheduleBird, 2400 + Math.random() * 3600);
        slot.timers.push(id);
      };
      slot.timers.push(window.setTimeout(scheduleBird, 2600));
      return;
    }

    // Rain or Brown Noise
    const source = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    if (mode === 'brown') {
      source.buffer = createBrownBuffer(ctx, 3);
      filter.type = 'lowpass';
      filter.frequency.value = 340;
    } else {
      source.buffer = createStereoPinkBuffer(ctx, 4, 0.06);
      filter.type = 'bandpass';
      filter.frequency.value = 950;
      filter.Q.value = 0.45;
    }
    source.loop = true;

    source.connect(filter);
    filter.connect(gain);
    source.start();

    slot.nodes.push(filter);
    slot.sources.push(source);
    slot.gain = gain;
    slot.mode = mode;
  } catch {
    stopSlot(slot);
  }
}

export function syncAmbientNoise(
  mode: AmbientNoiseMode,
  isRunning: boolean,
  volumePercent = 40,
  layer2: AmbientNoiseMode = 'off',
): void {
  syncSlot(primarySlot, mode, isRunning, volumePercent, 1);
  const effectiveLayer2 = layer2 !== 'off' && layer2 !== mode ? layer2 : 'off';
  syncSlot(secondarySlot, effectiveLayer2, isRunning, volumePercent, 0.65);
}

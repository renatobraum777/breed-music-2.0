// Camadas sonoras procedurais para o protótipo. Preparado para substituir por gravações finais licenciadas.
export function createGameAudio() {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  let context = null, master = null, ambienceGain = null;
  let enabled = true, lastStep = 0, lastBreath = 0, lastMetal = 0;
  const ensure = async () => {
    if (!AudioContextClass) return null;
    if (!context) {
      context = new AudioContextClass();
      master = context.createGain();
      master.gain.value = .52;
      master.connect(context.destination);
      const length = context.sampleRate * 4;
      const buffer = context.createBuffer(1, length, context.sampleRate);
      const data = buffer.getChannelData(0);
      let low = 0;
      for (let i = 0; i < length; i++) {
        low = low * .985 + (Math.random() * 2 - 1) * .015;
        data[i] = low * .8 + (Math.random() * 2 - 1) * .08;
      }
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 460;
      ambienceGain = context.createGain();
      ambienceGain.gain.value = .012;
      source.connect(filter);
      filter.connect(ambienceGain);
      ambienceGain.connect(master);
      source.start();
    }
    if (context.state === 'suspended') await context.resume();
    return context;
  };
  const envelope = (gain, now, peak, duration, attack = .012) => {
    gain.gain.setValueAtTime(.0001, now);
    gain.gain.exponentialRampToValueAtTime(Math.max(.0002, peak), now + attack);
    gain.gain.exponentialRampToValueAtTime(.0001, now + duration);
  };
  const tone = (frequency, duration, type = 'sine', volume = .1, endFrequency = frequency, delay = 0) => {
    if (!enabled || !context) return;
    const now = context.currentTime + delay;
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, frequency), now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFrequency), now + duration);
    envelope(gain, now, volume, duration);
    osc.connect(gain);
    gain.connect(master);
    osc.start(now);
    osc.stop(now + duration + .04);
  };
  const noise = (duration = .12, volume = .1, cutoff = 1000, type = 'lowpass', delay = 0) => {
    if (!enabled || !context) return;
    const now = context.currentTime + delay;
    const length = Math.max(1, Math.ceil(context.sampleRate * duration));
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      const fade = Math.pow(1 - i / length, 1.35);
      data[i] = (Math.random() * 2 - 1) * fade;
    }
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const gain = context.createGain();
    source.buffer = buffer;
    filter.type = type;
    filter.frequency.setValueAtTime(cutoff, now);
    envelope(gain, now, volume, duration, .004);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    source.start(now);
  };
  const metalRing = (strength = 1) => {
    const now = context?.currentTime || 0;
    if (!context || now - lastMetal < .08) return;
    lastMetal = now;
    tone(1180, .34, 'sine', .045 * strength, 710);
    tone(1860, .22, 'sine', .025 * strength, 1320, .008);
    tone(620, .28, 'triangle', .035 * strength, 390, .012);
  };
  return {
    async start() { await ensure(); },
    setEnabled(value) {
      enabled = !!value;
      if (ambienceGain && context) ambienceGain.gain.setTargetAtTime(enabled ? .012 : 0, context.currentTime, .16);
    },
    step(running = false) {
      if (!context || !enabled) return;
      const now = context.currentTime;
      if (now - lastStep < (running ? .27 : .42)) return;
      lastStep = now;
      // Crunch de neve + impacto grave de bota, com pequenas variações de timbre.
      noise(running ? .16 : .13, running ? .105 : .075, running ? 1050 : 760);
      noise(.08, .025, 240, 'lowpass', .012);
      tone(running ? 112 : 86, .09, 'triangle', .045, running ? 58 : 48, .006);
    },
    breath(running = false) {
      if (!context || !enabled) return;
      const now = context.currentTime;
      if (now - lastBreath < (running ? 1.05 : 3.1)) return;
      lastBreath = now;
      noise(running ? .42 : .62, running ? .052 : .027, running ? 920 : 620);
      tone(running ? 104 : 74, running ? .34 : .52, 'sine', .016, running ? 61 : 48);
    },
    hurt() {
      noise(.28, .13, 760);
      tone(142, .34, 'sawtooth', .035, 58);
      tone(74, .24, 'triangle', .085, 42, .025);
    },
    jump() {
      noise(.12, .045, 1500);
      tone(178, .24, 'sine', .09, 390);
    },
    land() {
      noise(.19, .15, 680);
      tone(74, .2, 'triangle', .095, 38);
    },
    dodge() {
      noise(.25, .105, 2100);
      noise(.16, .035, 4200);
      tone(270, .2, 'sawtooth', .035, 82);
    },
    swing(second = false) {
      const delay = second ? .075 : 0;
      noise(.24, second ? .082 : .115, 2900, 'lowpass', delay);
      noise(.16, second ? .032 : .04, 5200, 'highpass', delay + .018);
      tone(second ? 390 : 480, .2, 'sawtooth', second ? .03 : .04, second ? 118 : 145, delay);
    },
    impact() {
      noise(.2, .19, 560);
      tone(92, .25, 'triangle', .14, 39);
      tone(48, .32, 'sine', .08, 28, .012);
    },
    block() {
      metalRing(.8);
      noise(.09, .065, 3600, 'highpass');
    },
    fire() {
      noise(.28, .075, 1450);
      tone(118, .42, 'sawtooth', .055, 680);
      tone(54, .3, 'sine', .035, 95, .025);
    },
    death() {
      tone(176, .95, 'sine', .11, 38);
      noise(.62, .075, 380);
      tone(52, .75, 'triangle', .06, 26, .12);
    },
    dispose() { if (context) context.close(); }
  };
}

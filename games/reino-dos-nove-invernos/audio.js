// Efeitos sonoros procedurais do protótipo. Não depende de arquivos externos.
export function createGameAudio() {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  let context = null, master = null, ambience = null, ambienceGain = null;
  let enabled = true, lastStep = 0, lastBreath = 0;
  const ensure = async () => {
    if (!AudioContextClass) return null;
    if (!context) {
      context = new AudioContextClass();
      master = context.createGain(); master.gain.value = .42; master.connect(context.destination);
      const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i=0;i<data.length;i++) data[i] = (Math.random()*2-1) * .22;
      ambience = context.createBufferSource(); ambience.buffer = buffer; ambience.loop = true;
      const filter = context.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 380;
      ambienceGain = context.createGain(); ambienceGain.gain.value = .018;
      ambience.connect(filter); filter.connect(ambienceGain); ambienceGain.connect(master); ambience.start();
    }
    if (context.state === 'suspended') await context.resume();
    return context;
  };
  const tone = (frequency, duration, type='sine', volume=.12, endFrequency=frequency) => {
    if (!enabled || !context) return;
    const now=context.currentTime, osc=context.createOscillator(), gain=context.createGain();
    osc.type=type; osc.frequency.setValueAtTime(frequency,now); osc.frequency.exponentialRampToValueAtTime(Math.max(20,endFrequency),now+duration);
    gain.gain.setValueAtTime(.0001,now); gain.gain.exponentialRampToValueAtTime(volume,now+.012); gain.gain.exponentialRampToValueAtTime(.0001,now+duration);
    osc.connect(gain);gain.connect(master);osc.start(now);osc.stop(now+duration+.03);
  };
  const noise = (duration=.12, volume=.1, filterFrequency=900) => {
    if (!enabled || !context) return;
    const now=context.currentTime, length=Math.ceil(context.sampleRate*duration), buffer=context.createBuffer(1,length,context.sampleRate), data=buffer.getChannelData(0);
    for(let i=0;i<length;i++) data[i]=(Math.random()*2-1)*(1-i/length);
    const source=context.createBufferSource(), filter=context.createBiquadFilter(), gain=context.createGain();
    source.buffer=buffer;filter.type='lowpass';filter.frequency.value=filterFrequency;gain.gain.setValueAtTime(volume,now);gain.gain.exponentialRampToValueAtTime(.0001,now+duration);
    source.connect(filter);filter.connect(gain);gain.connect(master);source.start(now);
  };
  return {
    async start(){await ensure()},
    setEnabled(value){enabled=!!value;if(ambienceGain)ambienceGain.gain.setTargetAtTime(enabled ? 0.018 : 0,context.currentTime,.12)},
    step(running=false){if(!context||!enabled)return;const now=context.currentTime;if(now-lastStep<(running?.25:.38))return;lastStep=now;noise(.075,running?.11:.075,520);tone(running?105:82,.07,'triangle',.035,running?68:52)},
    breath(running=false){if(!context||!enabled)return;const now=context.currentTime;if(now-lastBreath<(running?1.15:2.8))return;lastBreath=now;noise(running?.34:.48,running?.045:.025, running?720:520);tone(running?92:68,running?.28:.42,'sine',.018,running?58:44)},
    hurt(){noise(.24,.12,680);tone(118,.32,'triangle',.075,52)},
    jump(){tone(170,.2,'sine',.1,420);noise(.08,.035,1300)},
    dodge(){noise(.22,.1,1700);tone(240,.18,'sawtooth',.035,90)},
    swing(){noise(.28,.13,2400);tone(520,.22,'sawtooth',.045,160)},
    impact(){noise(.16,.18,460);tone(88,.22,'triangle',.12,42)},
    block(){tone(740,.12,'square',.055,360);noise(.07,.08,3200)},
    fire(){tone(130,.34,'sawtooth',.07,620);noise(.2,.08,1100)},
    death(){tone(180,.8,'sine',.12,48);noise(.5,.07,300)},
    dispose(){if(context)context.close()}
  };
}

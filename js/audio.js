/* Sound: synthesised packs (Web Audio), uploaded files, and spoken guidance (Web Speech). No audio files are fetched. */
(() => {
  const S = WL.settings;

  /* w wave ('noise' = filtered noise burst), f Hz, to = glide target, t start, d length, g gain, a attack (seconds) */
  const n = (w, f, t, d, g = 0.5, x = {}) => ({ w, f, t, d, g, ...x });
  const bell = (f, t, d = 0.9, g = 0.4) => [n('sine', f, t, d, g, { a: 0.004 }), n('sine', f * 2.01, t, d * 0.55, g * 0.35, { a: 0.003 }), n('sine', f * 3.9, t, d * 0.2, g * 0.12)];
  const sq = (f, t, d, g = 0.2, x) => n('square', f, t, d, g, { a: 0.002, flat: 1, ...x });
  const tick = (f, t, g = 0.7, d = 0.03) => n('noise', f, t, d, g, { q: 6, a: 0.001 });
  const SOUNDS = {
    chime: {
      start: [...bell(523, 0), ...bell(659, 0.12), ...bell(784, 0.24, 1.2)],
      warn: [...bell(784, 0, 0.7), ...bell(784, 0.2, 0.8)],
      now: [...bell(784, 0, 0.6), ...bell(1175, 0.13, 1)],
      over: [...bell(988, 0, 0.35, 0.5), ...bell(740, 0.16, 0.35, 0.5), ...bell(988, 0.32, 0.35, 0.5), ...bell(740, 0.48, 0.6, 0.5)],
      reroute: [...bell(784, 0, 0.5), ...bell(659, 0.13, 0.5), ...bell(880, 0.3, 0.9)],
      arrive: [...bell(523, 0), ...bell(659, 0.14), ...bell(784, 0.28), ...bell(1047, 0.44, 1.8, 0.5)]
    },
    bit: {
      start: [262, 330, 392, 523, 659, 784].map((f, i) => sq(f, i * 0.07, 0.065)),
      warn: [sq(659, 0, 0.08), sq(659, 0.14, 0.08), sq(880, 0.28, 0.14)],
      now: [sq(988, 0, 0.07), sq(1319, 0.075, 0.28)],
      over: [0, 1, 2, 3].flatMap((i) => [sq(440, i * 0.15, 0.07, 0.24), sq(311, i * 0.15 + 0.075, 0.07, 0.24)]),
      reroute: [sq(880, 0, 0.18, 0.2, { to: 220 }), sq(294, 0.2, 0.07), sq(440, 0.28, 0.07), sq(587, 0.36, 0.14)],
      arrive: [sq(523, 0, 0.09), sq(523, 0.11, 0.09), sq(523, 0.22, 0.09), sq(523, 0.33, 0.22), sq(415, 0.57, 0.2), sq(466, 0.79, 0.2), sq(523, 1.01, 0.14), sq(466, 1.17, 0.08), sq(523, 1.27, 0.5)]
    },
    cockpit: {
      start: [n('sawtooth', 180, 0, 0.5, 0.18, { to: 720, a: 0.05, lp: 1600 }), n('sine', 1480, 0.52, 0.09, 0.4, { flat: 1 }), n('sine', 1480, 0.66, 0.2, 0.4, { flat: 1 })],
      warn: [n('sine', 1000, 0, 0.11, 0.45, { flat: 1 }), n('sine', 1000, 0.2, 0.11, 0.45, { flat: 1 })],
      now: [n('triangle', 1250, 0, 0.07, 0.6, { flat: 1 }), n('triangle', 1870, 0.08, 0.07, 0.6, { flat: 1 }), n('triangle', 1250, 0.16, 0.07, 0.6, { flat: 1 }), n('triangle', 1870, 0.24, 0.12, 0.6, { flat: 1 })],
      over: [0, 0.32, 0.64].map((t) => n('sawtooth', 480, t, 0.27, 0.26, { to: 1150, a: 0.01, lp: 2600, flat: 1 })),
      reroute: [tick(2400, 0, 0.5, 0.12), n('sine', 620, 0.1, 0.1, 0.4, { flat: 1 }), n('sine', 930, 0.24, 0.1, 0.4, { flat: 1 }), tick(2400, 0.36, 0.4, 0.1)],
      arrive: [n('sine', 740, 0, 0.14, 0.4, { flat: 1 }), n('sine', 988, 0.18, 0.14, 0.4, { flat: 1 }), n('sine', 1480, 0.36, 0.5, 0.4), n('sawtooth', 640, 0.4, 0.7, 0.1, { to: 110, lp: 900 })]
    },
    click: {
      start: [tick(1800, 0), tick(2600, 0.09)],
      warn: [tick(2200, 0), tick(2200, 0.16)],
      now: [tick(1500, 0, 0.9), n('sine', 190, 0, 0.07, 0.6), tick(3200, 0.07, 0.7)],
      over: [0, 0.1, 0.2, 0.3, 0.4].map((t) => tick(3400, t, 0.8)),
      reroute: [tick(3000, 0), tick(2100, 0.07), tick(1400, 0.14), tick(2100, 0.26)],
      arrive: [tick(1400, 0), tick(2000, 0.1), tick(2800, 0.2), n('sine', 392, 0.2, 0.35, 0.22)]
    }
  };

  let ctx, out, noiseBuf, current = null, primed = false;
  const buffers = new Map();

  function context() {
    if (ctx) return ctx;
    ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
    out = ctx.createDynamicsCompressor(); // keeps loud uploads from clipping
    out.threshold.value = -8; out.ratio.value = 6;
    out.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return ctx;
  }

  /** Browsers start audio suspended until a user gesture. The listener stays attached because iOS
      suspends again after calls, Siri or a lock screen; resuming a running context costs nothing. */
  function unlock() {
    const c = context();
    if (c.state !== 'running') c.resume().catch(() => {});
    if (primed) return;
    primed = true;
    const s = c.createBufferSource(); s.buffer = c.createBuffer(1, 1, 22050); s.connect(c.destination); s.start();
    if (window.speechSynthesis && !speechSynthesis.speaking) {
      const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u);
    }
  }
  for (const e of ['pointerup', 'touchend', 'keydown', 'click']) window.addEventListener(e, unlock, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && ctx && primed && ctx.state !== 'running') ctx.resume().catch(() => {}); });

  function playNotes(notes, vol) {
    const c = context(), t0 = c.currentTime + 0.015, bus = c.createGain();
    bus.gain.value = vol; bus.connect(out);
    let end = 0;
    for (const x of notes) {
      const t = t0 + x.t, g = c.createGain(); let src, node;
      if (x.w === 'noise') {
        src = c.createBufferSource(); src.buffer = noiseBuf;
        node = c.createBiquadFilter(); node.type = 'bandpass'; node.frequency.value = x.f; node.Q.value = x.q || 1;
        src.connect(node);
      } else {
        src = node = c.createOscillator(); src.type = x.w; src.frequency.setValueAtTime(x.f, t);
        if (x.to) src.frequency.exponentialRampToValueAtTime(x.to, t + x.d);
        if (x.lp) { node = c.createBiquadFilter(); node.type = 'lowpass'; node.frequency.value = x.lp; src.connect(node); }
      }
      const a = x.a || 0.005;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(x.g, t + a);
      if (x.flat) { g.gain.setValueAtTime(x.g, t + Math.max(a, x.d - 0.012)); g.gain.linearRampToValueAtTime(0.0001, t + x.d); }
      else g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(a + 0.01, x.d));
      node.connect(g); g.connect(bus);
      src.start(t); src.stop(t + x.d + 0.03);
      end = Math.max(end, x.t + x.d);
    }
    current = { bus };
    return end;
  }
  async function playAsset(id, vol) {
    const c = context();
    if (!buffers.has(id)) {
      const rec = await S.assets.get(id);
      if (!rec) return 0;
      buffers.set(id, await c.decodeAudioData(await rec.blob.arrayBuffer()));
    }
    const buf = buffers.get(id), src = c.createBufferSource(), bus = c.createGain();
    src.buffer = buf; bus.gain.value = vol; src.connect(bus); bus.connect(out); src.start();
    current = { bus, src };
    return buf.duration;
  }
  function fade(to, sec) {
    if (!current) return;
    const g = current.bus.gain, t = ctx.currentTime;
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(to, t + sec);
  }
  function stop() {
    if (!current) return;
    fade(0, 0.04);
    const s = current.src; if (s) try { s.stop(ctx.currentTime + 0.06); } catch { /* already ended */ }
    current = null;
  }

  /** Play the sound assigned to an event. Returns its length in seconds. */
  async function play(event) {
    const a = S.get('audio'), e = a.events[event], vol = a.master * e.vol;
    stop();
    if (e.src === 'off' || vol <= 0) return 0;
    try {
      if (e.src === 'custom' && e.asset) return await playAsset(e.asset, vol);
      return playNotes(SOUNDS[e.src === 'pack' || e.src === 'custom' ? a.pack : e.src][event], vol);
    } catch { WL.toast('That sound could not be played.', 'bad'); return 0; }
  }

  /* ---------- voice ---------- */
  let utter, speakTimer;
  const voices = () => (window.speechSynthesis ? speechSynthesis.getVoices() : []);
  /* The best voice this device offers. Neural voices are named "Natural", "Neural", "Premium" or "Enhanced";
     the old built-in ones (David, Zira, eSpeak, the novelty voices) are the robotic ones. */
  function score(v) {
    const n = `${v.name} ${v.voiceURI}`, lang = navigator.language || 'en-US';
    let s = /natural|neural|premium/i.test(n) ? 60 : /enhanced|siri/i.test(n) ? 45 : /google/i.test(n) ? 30 : /samantha|ava|allison|zoe|evan|nathan|daniel|karen|moira/i.test(n) ? 20 : 0;
    if (/espeak|compact|albert|bad news|bahh|bells|boing|bubbles|cellos|fred|jester|organ|superstar|trinoids|whisper|wobble|zarvox|junior|ralph|kathy|eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley/i.test(n)) s -= 40;
    if (/aria|jenny|ava|emma|andrew/i.test(n)) s += 5;
    return s + (v.lang.replace('_', '-') === lang ? 8 : /^en[-_]US/i.test(v.lang) ? 4 : 0);
  }
  function defaultVoice() { return voices().filter((v) => /^en/i.test(v.lang)).sort((a, b) => score(b) - score(a))[0] || null; }
  const natural = () => { const v = defaultVoice(); return !!v && score(v) >= 25; };  function speak(text) {
    const v = S.get('audio.voice');
    if (!v.on) return;
    const vol = v.vol * Math.min(1, S.get('audio.master') * 1.25);
    if (WL.bridge?.native) { WL.bridge.post('speak', { text, rate: v.rate, pitch: v.pitch, volume: vol }); return; } // iOS voices are better, and keep working with the screen locked
    if (!window.speechSynthesis) return;
    utter = new SpeechSynthesisUtterance(text); // kept in module scope: Chrome drops callbacks of collected utterances
    const voice = voices().find((x) => x.voiceURI === v.uri) || defaultVoice();
    if (voice) { utter.voice = voice; utter.lang = voice.lang; }
    utter.pitch = v.pitch; utter.rate = v.rate; utter.volume = vol;
    speechSynthesis.cancel();
    speechSynthesis.speak(utter);
  }

  /** Sound first, then speech; a long uploaded clip is ducked under the voice instead of delaying it. */
  async function alert({ event, text }) {
    if (S.get('nav.muted') || WL.bridge?.companion) return; // companion: the car screen is speaking
    clearTimeout(speakTimer);
    hush();
    const len = event && S.get('audio.sfx') ? await play(event) : 0;
    if (!text) return;
    speakTimer = setTimeout(() => { if (len > 1.3) fade(S.get('audio.master') * 0.2, 0.2); speak(text); }, Math.min(len, 1.1) * 1000 * 0.85);
  }

  function hush() { if (WL.bridge?.native) WL.bridge.post('hush'); else if (window.speechSynthesis) speechSynthesis.cancel(); }
  function silence() { clearTimeout(speakTimer); stop(); hush(); }

  async function check(blob) { return (await context().decodeAudioData(await blob.arrayBuffer())).duration; }

  WL.audio = { play, alert, speak, silence, voices, natural, check, unlock, SOUNDS, get state() { return ctx?.state || 'none'; } };
})();

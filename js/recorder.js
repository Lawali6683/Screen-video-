let recorder = null;
let streams = [];
let audioCtx = null;
let stopBeauty = null;
let queue = Promise.resolve();
let startedAt = 0;
let elapsed = 0;
let paused = false;
let ticker = null;

function release() {
  clearInterval(ticker);
  if (stopBeauty) stopBeauty();
  stopBeauty = null;
  streams.forEach((s) => s.getTracks().forEach((t) => t.stop()));
  streams = [];
  if (audioCtx) audioCtx.close().catch(() => {});
  audioCtx = null;
}

function pickMime(hasVideo) {
  const list = hasVideo
    ? ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
    : ['audio/webm;codecs=opus', 'audio/webm'];
  return list.find((m) => MediaRecorder.isTypeSupported(m)) || '';
}

function buildAudio(micStream, sysTracks) {
  const ctx = new AudioContext({ sampleRate: 48000 });
  audioCtx = ctx;
  const dest = ctx.createMediaStreamDestination();
  const mix = ctx.createGain();
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -3;
  limiter.knee.value = 0;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.001;
  limiter.release.value = 0.06;
  mix.connect(limiter);
  limiter.connect(dest);

  if (micStream) {
    const src = ctx.createMediaStreamSource(micStream);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 90;
    const presence = ctx.createBiquadFilter();
    presence.type = 'peaking';
    presence.frequency.value = 3200;
    presence.Q.value = 0.9;
    presence.gain.value = 3;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -48;
    comp.knee.value = 24;
    comp.ratio.value = 8;
    comp.attack.value = 0.003;
    comp.release.value = 0.2;
    const gain = ctx.createGain();
    gain.gain.value = 2.8;
    src.connect(hp);
    hp.connect(presence);
    presence.connect(comp);
    comp.connect(gain);
    gain.connect(mix);
  }

  if (sysTracks.length) {
    const src = ctx.createMediaStreamSource(new MediaStream(sysTracks));
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -50;
    comp.knee.value = 20;
    comp.ratio.value = 6;
    const gain = ctx.createGain();
    gain.gain.value = 2;
    src.connect(comp);
    comp.connect(gain);
    gain.connect(mix);
  }

  ctx.resume();
  return dest.stream.getAudioTracks()[0];
}

async function begin(o) {
  const fps = o.fps || 30;
  const bitrate = o.quality === 'ultra' ? 16000000 : o.quality === 'high' ? 8000000 : 4000000;
  let videoTrack = null;
  let sysTracks = [];
  let micStream = null;

  if (o.screen || o.sysAudio) {
    const s = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: { ideal: fps }, cursor: 'always' },
      audio: !!o.sysAudio
    });
    streams.push(s);
    sysTracks = s.getAudioTracks();
    if (o.screen) {
      videoTrack = s.getVideoTracks()[0];
      videoTrack.addEventListener('ended', () => {
        if (recorder && recorder.state !== 'inactive') recorder.stop();
      });
    } else {
      s.getVideoTracks().forEach((t) => t.stop());
    }
  }

  if (!videoTrack && o.camera) {
    const cs = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false
    });
    streams.push(cs);
    const v = document.getElementById('v');
    const c = document.getElementById('c');
    v.srcObject = cs;
    await v.play();
    stopBeauty = startBeauty(v, c, { enabled: o.beauty });
    await new Promise((r) => setTimeout(r, 400));
    videoTrack = c.captureStream(fps).getVideoTracks()[0];
  }

  if (o.mic) {
    micStream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 }
    });
    streams.push(micStream);
  }

  let audioTrack = null;
  if (micStream || sysTracks.length) audioTrack = buildAudio(micStream, sysTracks);

  const tracks = [];
  if (videoTrack) tracks.push(videoTrack);
  if (audioTrack) tracks.push(audioTrack);
  if (!tracks.length) throw new Error('Nothing is available to record.');

  const mime = pickMime(!!videoTrack);
  const options = { audioBitsPerSecond: 192000 };
  if (mime) options.mimeType = mime;
  if (videoTrack) options.videoBitsPerSecond = bitrate;

  recorder = new MediaRecorder(new MediaStream(tracks), options);

  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size) {
      queue = queue.then(async () => window.api.chunk(await e.data.arrayBuffer()));
    }
  };

  recorder.onstop = async () => {
    await queue;
    release();
    window.api.finished();
  };

  recorder.start(1000);
  startedAt = performance.now();
  elapsed = 0;
  paused = false;
  ticker = setInterval(() => {
    if (!paused) window.api.tick(elapsed + performance.now() - startedAt);
  }, 250);
  window.api.started();
}

window.api.on('rec:start', async (o) => {
  try {
    await begin(o);
  } catch (e) {
    release();
    window.api.failed(e && e.message ? e.message : String(e));
  }
});

window.api.on('rec:toggle', () => {
  if (!recorder) return;
  if (recorder.state === 'recording') {
    recorder.pause();
    elapsed += performance.now() - startedAt;
    paused = true;
    window.api.paused(true);
  } else if (recorder.state === 'paused') {
    recorder.resume();
    startedAt = performance.now();
    paused = false;
    window.api.paused(false);
  }
});

window.api.on('rec:stop', () => {
  if (recorder && recorder.state !== 'inactive') recorder.stop();
});
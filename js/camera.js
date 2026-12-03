(async () => {
  const o = await window.api.getOptions();
  const frame = document.getElementById('frame');
  const video = document.getElementById('v');
  const canvas = document.getElementById('c');
  frame.classList.add(o.shape === 'square' ? 'square' : 'round');
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
      audio: false
    });
    video.srcObject = stream;
    await video.play();
    startBeauty(video, canvas, { enabled: o.beauty });
  } catch (e) {
    frame.classList.add('failed');
  }
})();
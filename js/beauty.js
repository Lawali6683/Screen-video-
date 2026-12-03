function startBeauty(video, canvas, opts) {
  const ctx = canvas.getContext('2d');
  const soft = document.createElement('canvas');
  const sctx = soft.getContext('2d');

  const draw = () => {
    const w = video.videoWidth;
    const h = video.videoHeight;
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      soft.width = w;
      soft.height = h;
    }
    if (!opts.enabled) {
      ctx.filter = 'none';
      ctx.drawImage(video, 0, 0, w, h);
      return;
    }
    sctx.filter = 'blur(7px) brightness(1.2) saturate(1.06)';
    sctx.drawImage(video, 0, 0, w, h);
    ctx.globalAlpha = 1;
    ctx.filter = 'brightness(1.17) contrast(1.04) saturate(1.1)';
    ctx.drawImage(video, 0, 0, w, h);
    ctx.filter = 'none';
    ctx.globalAlpha = 0.5;
    ctx.drawImage(soft, 0, 0, w, h);
    ctx.globalAlpha = 1;
    const g = ctx.createRadialGradient(w / 2, h * 0.45, w * 0.1, w / 2, h * 0.45, w * 0.75);
    g.addColorStop(0, 'rgba(255,238,226,0.12)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  };

  const id = setInterval(draw, 33);
  return () => clearInterval(id);
}
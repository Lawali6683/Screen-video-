const body = document.body;
const timeEl = document.getElementById('time');
const pauseBtn = document.getElementById('pause');
const pauseIcon = pauseBtn.querySelector('i');
const pauseLabel = pauseBtn.querySelector('span');

function fmt(ms) {
  const s = Math.floor(ms / 1000);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
}

window.api.on('bar:state', (s) => {
  body.dataset.state = s;
});

window.api.on('bar:tick', (ms) => {
  timeEl.textContent = fmt(ms);
});

window.api.on('bar:paused', (p) => {
  body.classList.toggle('paused', p);
  pauseIcon.className = p ? 'fa-solid fa-play' : 'fa-solid fa-stop';
  pauseLabel.textContent = p ? 'Resume' : 'Stop';
});

document.getElementById('start').addEventListener('click', () => window.api.startCountdown());
document.getElementById('cancel').addEventListener('click', () => window.api.cancelPrepare());
pauseBtn.addEventListener('click', () => window.api.togglePause());
document.getElementById('save').addEventListener('click', () => window.api.save());
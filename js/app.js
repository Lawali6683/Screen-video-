(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const desktop = !!window.api;
  const api = window.api || {
    on() {},
    list: async () => [],
    getSettings: async () => ({ folder: 'Desktop app only', fps: 30, quality: 'high' }),
    setSettings: async () => ({}),
    chooseFolder: async () => ({ folder: 'Desktop app only' }),
    prepare: async () => true,
    openFolder() {},
    reveal() {},
    remove: async () => true
  };

  const defaults = { screen: true, sysAudio: true, mic: true, camera: true, shape: 'round', camSize: 280, beauty: true };
  let prefs = { ...defaults };
  try {
    prefs = { ...defaults, ...JSON.parse(localStorage.getItem('idt-prefs') || '{}') };
  } catch (e) {}

  const savePrefs = () => localStorage.setItem('idt-prefs', JSON.stringify(prefs));

  function toast(msg, type) {
    const t = $('#toast');
    t.textContent = msg;
    t.className = 'toast show ' + (type || '');
    clearTimeout(toast.id);
    toast.id = setTimeout(() => {
      t.className = 'toast';
    }, 3600);
  }

  function setStep(name) {
    $$('.step').forEach((s) => s.classList.toggle('active', s.id === 'step-' + name));
  }

  function showView(name) {
    $$('.view').forEach((v) => v.classList.toggle('active', v.id === 'view-' + name));
    $$('.nav button').forEach((b) => b.classList.toggle('active', b.dataset.view === name));
    if (name === 'library') loadLibrary();
    if (name === 'settings') loadSettings();
    if (name === 'record') setStep('start');
  }

  function syncUI() {
    $$('.toggle input').forEach((i) => {
      i.checked = !!prefs[i.dataset.key];
    });
    $$('.seg[data-key]').forEach((seg) => {
      $$('button', seg).forEach((b) => b.classList.toggle('on', String(prefs[seg.dataset.key]) === b.dataset.value));
    });
    $('#cam-options').classList.toggle('hidden', !prefs.camera);
  }

  function fmtSize(b) {
    const u = ['B', 'KB', 'MB', 'GB', 'TB'];
    let i = 0;
    let n = b;
    while (n >= 1024 && i < u.length - 1) {
      n /= 1024;
      i += 1;
    }
    return n.toFixed(i ? 1 : 0) + ' ' + u[i];
  }

  function fmtDate(ms) {
    return new Date(ms).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
  }

  function confirmBox(text) {
    return new Promise((resolve) => {
      $('#confirm-text').textContent = text;
      const modal = $('#modal-confirm');
      modal.classList.add('open');
      const close = (v) => {
        modal.classList.remove('open');
        $('#confirm-yes').onclick = null;
        $('#confirm-no').onclick = null;
        resolve(v);
      };
      $('#confirm-yes').onclick = () => close(true);
      $('#confirm-no').onclick = () => close(false);
    });
  }

  function openPlayer(url) {
    const p = $('#player');
    p.src = url;
    p.onloadedmetadata = () => {
      if (p.duration === Infinity) {
        p.currentTime = 1e101;
        p.ontimeupdate = () => {
          p.ontimeupdate = null;
          p.currentTime = 0;
        };
      }
      p.play().catch(() => {});
    };
    $('#modal-player').classList.add('open');
  }

  function closePlayer() {
    const p = $('#player');
    p.pause();
    p.removeAttribute('src');
    p.load();
    $('#modal-player').classList.remove('open');
  }

  async function loadLibrary() {
    const items = await api.list();
    const grid = $('#lib-grid');
    grid.innerHTML = '';
    $('#lib-empty').classList.toggle('hidden', items.length > 0);
    $('#lib-count').textContent = items.length + (items.length === 1 ? ' recording' : ' recordings');
    items.forEach((it) => {
      const card = document.createElement('div');
      card.className = 'rec-card';
      card.innerHTML =
        '<div class="thumb"><video preload="metadata" muted></video><span class="pl"><i class="fa-solid fa-play"></i></span></div>' +
        '<div class="meta"><b></b><small></small></div>' +
        '<div class="row">' +
        '<button class="chip play"><i class="fa-solid fa-play"></i>Play</button>' +
        '<button class="chip show" title="Show in folder"><i class="fa-solid fa-folder-open"></i></button>' +
        '<button class="chip del" title="Delete"><i class="fa-solid fa-trash"></i></button>' +
        '</div>';
      $('video', card).src = it.url + '#t=0.5';
      $('b', card).textContent = it.name;
      $('small', card).textContent = fmtDate(it.mtime) + '  ·  ' + fmtSize(it.size);
      $('.thumb', card).onclick = () => openPlayer(it.url);
      $('.play', card).onclick = () => openPlayer(it.url);
      $('.show', card).onclick = () => api.reveal(it.name);
      $('.del', card).onclick = async () => {
        if (await confirmBox(it.name)) {
          try {
            await api.remove(it.name);
            toast('Recording deleted');
          } catch (e) {
            toast('Could not delete the file', 'warn');
          }
          loadLibrary();
        }
      };
      grid.appendChild(card);
    });
  }

  async function loadSettings() {
    const s = await api.getSettings();
    $('#set-folder').textContent = s.folder;
    $$('#seg-fps button').forEach((b) => b.classList.toggle('on', Number(b.dataset.value) === s.fps));
    $$('#seg-quality button').forEach((b) => b.classList.toggle('on', b.dataset.value === s.quality));
  }

  $$('.nav button').forEach((b) => b.addEventListener('click', () => showView(b.dataset.view)));
  $('#btn-start').addEventListener('click', () => setStep('setup'));
  $('#btn-back').addEventListener('click', () => setStep('start'));

  $$('.toggle input').forEach((i) =>
    i.addEventListener('change', () => {
      prefs[i.dataset.key] = i.checked;
      savePrefs();
      syncUI();
    })
  );

  $$('.seg[data-key] button').forEach((b) =>
    b.addEventListener('click', () => {
      const key = b.parentElement.dataset.key;
      prefs[key] = key === 'camSize' ? Number(b.dataset.value) : b.dataset.value;
      savePrefs();
      syncUI();
    })
  );

  $('#btn-next').addEventListener('click', async () => {
    if (!(prefs.screen || prefs.sysAudio || prefs.mic || prefs.camera)) {
      toast('Switch on at least one option', 'warn');
      return;
    }
    if (!desktop) {
      toast('This is a design preview. Recording works in the Windows desktop app.', 'warn');
      return;
    }
    await api.prepare({ ...prefs });
  });

  $('#btn-open-folder').addEventListener('click', () => api.openFolder());
  $('#btn-folder').addEventListener('click', async () => {
    const s = await api.chooseFolder();
    $('#set-folder').textContent = s.folder;
  });

  $$('#seg-fps button, #seg-quality button').forEach((b) =>
    b.addEventListener('click', async () => {
      const patch = b.parentElement.id === 'seg-fps' ? { fps: Number(b.dataset.value) } : { quality: b.dataset.value };
      await api.setSettings(patch);
      loadSettings();
    })
  );

  $('#player-close').addEventListener('click', closePlayer);
  $('#modal-player').addEventListener('click', (e) => {
    if (e.target.id === 'modal-player') closePlayer();
  });

  api.on('lib:refresh', () => {
    showView('library');
    toast('Recording saved');
  });

  syncUI();
  setStep('start');
})();

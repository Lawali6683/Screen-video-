const { app, BrowserWindow, ipcMain, session, desktopCapturer, screen, dialog, shell, powerSaveBlocker } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

app.setAppUserModelId('com.idt.screenrecorder');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}

const preload = path.join(__dirname, 'preload.js');
const page = (n) => path.join(__dirname, n);
const icon = path.join(__dirname, 'assets', 'logo.png');

let win = null;
let bar = null;
let cam = null;
let cd = null;
let rec = null;
let out = null;
let file = null;
let blocker = null;
let opts = {};
let sysAudio = false;
let settings = null;

const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');

const defaults = () => ({
  folder: path.join(app.getPath('videos'), 'IDT Screen Recorder'),
  fps: 30,
  quality: 'high'
});

function loadSettings() {
  settings = defaults();
  try {
    Object.assign(settings, JSON.parse(fs.readFileSync(settingsFile(), 'utf8')));
  } catch (e) {}
}

function persist() {
  try {
    fs.mkdirSync(path.dirname(settingsFile()), { recursive: true });
    fs.writeFileSync(settingsFile(), JSON.stringify(settings));
  } catch (e) {}
}

function ensureFolder() {
  try {
    fs.mkdirSync(settings.folder, { recursive: true });
  } catch (e) {
    settings.folder = defaults().folder;
    fs.mkdirSync(settings.folder, { recursive: true });
    persist();
  }
}

const kill = (w) => {
  try {
    if (w && !w.isDestroyed()) w.close();
  } catch (e) {}
};

const safeSend = (w, ch, ...a) => {
  if (w && !w.isDestroyed()) w.webContents.send(ch, ...a);
};

function overlay(o) {
  return new BrowserWindow({
    frame: false,
    transparent: true,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    alwaysOnTop: true,
    show: false,
    icon,
    webPreferences: { preload, contextIsolation: true, nodeIntegration: false },
    ...o
  });
}

function createMain() {
  win = new BrowserWindow({
    width: 1180,
    height: 760,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: '#070b18',
    autoHideMenuBar: true,
    show: false,
    icon,
    title: 'IDT Screen Recorder',
    webPreferences: { preload, contextIsolation: true, nodeIntegration: false }
  });
  win.setMenuBarVisibility(false);
  win.loadFile(page('index.html'));
  win.once('ready-to-show', () => win.show());
  win.on('closed', () => {
    win = null;
    app.quit();
  });
}

function openCamera() {
  const wa = screen.getPrimaryDisplay().workArea;
  const s = opts.camSize || 280;
  cam = overlay({ width: s, height: s, x: wa.x + 32, y: wa.y + wa.height - s - 110 });
  cam.setAlwaysOnTop(true, 'screen-saver');
  cam.loadFile(page('camera.html'));
  cam.once('ready-to-show', () => cam && cam.show());
  cam.on('closed', () => {
    cam = null;
  });
}

function openBar(state) {
  const wa = screen.getPrimaryDisplay().workArea;
  const w = 500;
  const h = 76;
  bar = overlay({ width: w, height: h, x: Math.round(wa.x + (wa.width - w) / 2), y: wa.y + wa.height - h - 24 });
  bar.setAlwaysOnTop(true, 'screen-saver');
  bar.setContentProtection(true);
  bar.loadFile(page('bar.html'));
  bar.webContents.once('did-finish-load', () => {
    safeSend(bar, 'bar:state', state);
    if (bar && !bar.isDestroyed()) bar.show();
  });
  bar.on('closed', () => {
    bar = null;
  });
}

function openCountdown() {
  const d = screen.getPrimaryDisplay().bounds;
  cd = overlay({ x: d.x, y: d.y, width: d.width, height: d.height, focusable: false });
  cd.setAlwaysOnTop(true, 'screen-saver');
  cd.setIgnoreMouseEvents(true);
  cd.setContentProtection(true);
  cd.loadFile(page('countdown.html'));
  cd.once('ready-to-show', () => cd && cd.show());
  cd.on('closed', () => {
    cd = null;
  });
}

function teardown() {
  kill(bar);
  kill(cam);
  kill(cd);
  kill(rec);
  bar = null;
  cam = null;
  cd = null;
  rec = null;
  if (blocker !== null) {
    powerSaveBlocker.stop(blocker);
    blocker = null;
  }
}

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `Recording-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}.webm`;
}

function startRecording() {
  ensureFolder();
  file = path.join(settings.folder, stamp());
  out = fs.createWriteStream(file);
  blocker = powerSaveBlocker.start('prevent-display-sleep');
  rec = new BrowserWindow({
    show: false,
    webPreferences: { preload, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false }
  });
  rec.loadFile(page('recorder.html'));
  rec.webContents.once('did-finish-load', () => {
    const payload = JSON.stringify({ ...opts, fps: settings.fps, quality: settings.quality });
    rec.webContents.executeJavaScript(`window.startRecording(${payload})`, true).catch(() => {});
  });
}

function finalize(ok) {
  const done = () => {
    teardown();
    out = null;
    if (!ok && file) {
      try {
        fs.unlinkSync(file);
      } catch (e) {}
    }
    file = null;
    if (win && !win.isDestroyed()) {
      win.show();
      win.focus();
      if (ok) safeSend(win, 'lib:refresh');
    }
  };
  if (out) out.end(done);
  else done();
}

app.whenReady().then(() => {
  loadSettings();
  ensureFolder();

  session.defaultSession.setPermissionRequestHandler((_wc, _perm, cb) => cb(true));
  session.defaultSession.setPermissionCheckHandler(() => true);

  session.defaultSession.setDisplayMediaRequestHandler(
    async (_req, cb) => {
      try {
        const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } });
        const primary = String(screen.getPrimaryDisplay().id);
        const src = sources.find((s) => s.display_id === primary) || sources[0];
        const result = { video: src };
        if (sysAudio) result.audio = 'loopback';
        cb(result);
      } catch (e) {
        cb({});
      }
    },
    { useSystemPicker: false }
  );

  createMain();
});

app.on('second-instance', () => {
  if (win && !win.isDestroyed()) {
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  }
});

app.on('window-all-closed', () => app.quit());

ipcMain.handle('rec:prepare', (_e, o) => {
  opts = o || {};
  sysAudio = !!opts.sysAudio;
  if (win) win.hide();
  if (opts.camera) openCamera();
  openBar('ready');
  return true;
});

ipcMain.handle('rec:options', () => opts);

ipcMain.on('rec:cancel', () => {
  teardown();
  if (win && !win.isDestroyed()) {
    win.show();
    win.focus();
  }
});

ipcMain.on('rec:countdown', () => {
  if (bar && !bar.isDestroyed()) bar.hide();
  openCountdown();
});

ipcMain.on('rec:countdown-done', () => {
  kill(cd);
  cd = null;
  if (opts.camera && !opts.screen) {
    kill(cam);
    cam = null;
  }
  startRecording();
});

ipcMain.on('rec:started', () => {
  safeSend(bar, 'bar:state', 'recording');
  if (bar && !bar.isDestroyed()) bar.show();
});

ipcMain.on('rec:tick', (_e, ms) => safeSend(bar, 'bar:tick', ms));
ipcMain.on('rec:toggle', () => safeSend(rec, 'rec:toggle'));
ipcMain.on('rec:paused', (_e, p) => safeSend(bar, 'bar:paused', p));
ipcMain.on('rec:save', () => safeSend(rec, 'rec:stop'));
ipcMain.on('rec:finished', () => finalize(true));

ipcMain.on('rec:error', (_e, msg) => {
  dialog.showErrorBox('Recording problem', String(msg || 'Unable to start recording.'));
  finalize(false);
});

ipcMain.handle('rec:chunk', (_e, buf) => {
  if (!out) return false;
  return new Promise((resolve) => out.write(Buffer.from(buf), () => resolve(true)));
});

ipcMain.handle('lib:list', async () => {
  ensureFolder();
  const names = await fs.promises.readdir(settings.folder);
  const items = [];
  for (const n of names) {
    if (!/\.(webm|mp4)$/i.test(n)) continue;
    const p = path.join(settings.folder, n);
    try {
      const st = await fs.promises.stat(p);
      items.push({ name: n, size: st.size, mtime: st.mtimeMs, url: pathToFileURL(p).href });
    } catch (e) {}
  }
  return items.sort((a, b) => b.mtime - a.mtime);
});

ipcMain.handle('lib:delete', async (_e, n) => {
  await fs.promises.unlink(path.join(settings.folder, path.basename(n)));
  return true;
});

ipcMain.handle('lib:reveal', (_e, n) => {
  shell.showItemInFolder(path.join(settings.folder, path.basename(n)));
  return true;
});

ipcMain.handle('lib:openFolder', () => {
  ensureFolder();
  return shell.openPath(settings.folder);
});

ipcMain.handle('settings:get', () => settings);

ipcMain.handle('settings:set', (_e, patch) => {
  if (patch && [30, 60].includes(Number(patch.fps))) settings.fps = Number(patch.fps);
  if (patch && ['standard', 'high', 'ultra'].includes(patch.quality)) settings.quality = patch.quality;
  persist();
  return settings;
});

ipcMain.handle('settings:folder', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'] });
  if (!r.canceled && r.filePaths[0]) {
    settings.folder = r.filePaths[0];
    persist();
    ensureFolder();
  }
  return settings;
});

const { contextBridge, ipcRenderer } = require('electron');

const listen = ['rec:start', 'rec:stop', 'rec:toggle', 'bar:state', 'bar:tick', 'bar:paused', 'lib:refresh'];

contextBridge.exposeInMainWorld('api', {
  prepare: (o) => ipcRenderer.invoke('rec:prepare', o),
  getOptions: () => ipcRenderer.invoke('rec:options'),
  startCountdown: () => ipcRenderer.send('rec:countdown'),
  countdownDone: () => ipcRenderer.send('rec:countdown-done'),
  cancelPrepare: () => ipcRenderer.send('rec:cancel'),
  togglePause: () => ipcRenderer.send('rec:toggle'),
  save: () => ipcRenderer.send('rec:save'),
  chunk: (b) => ipcRenderer.invoke('rec:chunk', b),
  started: () => ipcRenderer.send('rec:started'),
  tick: (ms) => ipcRenderer.send('rec:tick', ms),
  paused: (p) => ipcRenderer.send('rec:paused', p),
  finished: () => ipcRenderer.send('rec:finished'),
  failed: (m) => ipcRenderer.send('rec:error', m),
  list: () => ipcRenderer.invoke('lib:list'),
  remove: (n) => ipcRenderer.invoke('lib:delete', n),
  reveal: (n) => ipcRenderer.invoke('lib:reveal', n),
  openFolder: () => ipcRenderer.invoke('lib:openFolder'),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (p) => ipcRenderer.invoke('settings:set', p),
  chooseFolder: () => ipcRenderer.invoke('settings:folder'),
  on: (channel, fn) => {
    if (listen.includes(channel)) {
      ipcRenderer.on(channel, (_e, ...args) => fn(...args));
    }
  }
});
'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('__ANYD_DESKTOP_IPC__', {
  platform: process.platform,
  pickDir: (opts) => ipcRenderer.invoke('fs:pickDir', opts),
  pickSaveFile: (opts) => ipcRenderer.invoke('fs:pickSaveFile', opts),
  saveDirKey: (key, rootId, rel) => ipcRenderer.invoke('fs:saveDirKey', key, rootId, rel),
  loadDirKey: (key) => ipcRenderer.invoke('fs:loadDirKey', key),
  getDirectoryHandle: (rootId, rel, create) => ipcRenderer.invoke('fs:getDirectoryHandle', rootId, rel, create),
  getFileHandle: (rootId, rel, create) => ipcRenderer.invoke('fs:getFileHandle', rootId, rel, create),
  listEntries: (rootId, rel) => ipcRenderer.invoke('fs:listEntries', rootId, rel),
  readFile: (target) => ipcRenderer.invoke('fs:readFile', target),
  writeOpen: (target) => ipcRenderer.invoke('fs:writeOpen', target),
  writeChunk: (writeId, chunk) => ipcRenderer.invoke('fs:writeChunk', writeId, chunk),
  writeCommit: (writeId) => ipcRenderer.invoke('fs:writeCommit', writeId),
  writeAbort: (writeId) => ipcRenderer.invoke('fs:writeAbort', writeId),
  removeEntry: (rootId, rel, recursive) => ipcRenderer.invoke('fs:removeEntry', rootId, rel, recursive),
  isSameEntry: (a, b) => ipcRenderer.invoke('fs:isSameEntry', a, b),
  checkAccess: (target) => ipcRenderer.invoke('fs:checkAccess', target),
  revealDir: (rootId, rel) => ipcRenderer.invoke('fs:revealDir', rootId, rel),
  setActiveWorkspace: (info) => ipcRenderer.invoke('desktop:setActiveWorkspace', info),
  printPdf: () => ipcRenderer.invoke('desktop:printPdf'),
});

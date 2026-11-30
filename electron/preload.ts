// Preload — the renderer's only door into the main process (window.api), fully typed.
import { contextBridge, ipcRenderer } from 'electron'
import type { EzPosApi } from '../src/shared/types/api'

const api: EzPosApi = {
  app: {
    status: () => ipcRenderer.invoke('app:status'),
  },
  printers: {
    list: () => ipcRenderer.invoke('printers:list'),
  },
  print: {
    sampleReceipt: (printerName) => ipcRenderer.invoke('print:sampleReceipt', printerName),
    kickDrawer: (printerName) => ipcRenderer.invoke('print:kickDrawer', printerName),
    labelHtml: (printerName) => ipcRenderer.invoke('print:labelHtml', printerName),
    labelTspl: (printerName) => ipcRenderer.invoke('print:labelTspl', printerName),
  },
  db: {
    snapshot: () => ipcRenderer.invoke('db:snapshot'),
  },
  device: {
    fingerprint: () => ipcRenderer.invoke('device:fingerprint'),
  },
  license: {
    report: () => ipcRenderer.invoke('license:report'),
    revalidate: () => ipcRenderer.invoke('license:revalidate'),
  },
}

contextBridge.exposeInMainWorld('api', api)

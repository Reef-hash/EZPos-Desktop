// Preload — the renderer's only door into the main process (window.api), fully typed.
import { contextBridge, ipcRenderer } from 'electron'
import type { EzPosApi } from '../src/shared/types/api'

const api: EzPosApi = {
  products: {
    list: () => ipcRenderer.invoke('products:list'),
    create: (input) => ipcRenderer.invoke('products:create', input),
    update: (id, input) => ipcRenderer.invoke('products:update', { id, input }),
    delete: (id) => ipcRenderer.invoke('products:delete', id),
    nextBarcode: (id) => ipcRenderer.invoke('products:nextBarcode', id),
  },
  categories: {
    list: () => ipcRenderer.invoke('categories:list'),
    add: (name) => ipcRenderer.invoke('categories:add', name),
    rename: (oldName, newName) => ipcRenderer.invoke('categories:rename', { oldName, newName }),
    delete: (name) => ipcRenderer.invoke('categories:delete', name),
  },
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

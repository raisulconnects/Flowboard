import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { CH } from './channels'
import type { QuickAddApi } from './quickadd-api'

const api: QuickAddApi = {
  submit: (card) => ipcRenderer.invoke(CH.qaSubmit, card),
  hide: () => ipcRenderer.send(CH.qaHide),
  resize: (height) => ipcRenderer.send(CH.qaResize, height),
  onShow: (fn) => {
    const h = (_e: IpcRendererEvent, s: { theme: 'dark' | 'light' }) => fn(s)
    ipcRenderer.on(CH.qaShow, h)
    return () => { ipcRenderer.off(CH.qaShow, h) }
  },
  openMain: () => ipcRenderer.send(CH.qaOpenMain),
}
contextBridge.exposeInMainWorld('quickAdd', api)

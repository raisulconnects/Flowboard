/** IPC channel names shared by the main process and the preloads. */
export const CH = {
  secretGet: 'secret:get', secretSet: 'secret:set',
  settingsGet: 'settings:get', settingsSet: 'settings:set',
  theme: 'theme', notify: 'notify',
  /** The page says which events it is listening to: (kind, on). */
  listening: 'listening',
  action: 'notification:action',
  /** Main asks (id, payload); the page answers on `reply` with (id, result). */
  quickAdd: 'quickadd:request', beforeQuit: 'quit:request', reply: 'reply',
  qaSubmit: 'quickadd:submit', qaHide: 'quickadd:hide', qaResize: 'quickadd:resize', qaShow: 'quickadd:show', qaOpenMain: 'quickadd:open-main',
} as const

export type Kind = 'action' | 'quickAdd' | 'beforeQuit'

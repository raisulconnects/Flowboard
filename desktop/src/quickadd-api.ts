import type { QuickAddCard, QuickAddResult } from '../../src/desktop'

/** `window.quickAdd` inside the quick-add window. */
export interface QuickAddApi {
  submit(card: QuickAddCard): Promise<QuickAddResult>
  hide(): void
  /** Height the content needs, in CSS pixels. */
  resize(height: number): void
  onShow(fn: (s: { theme: 'dark' | 'light' }) => void): () => void
  openMain(): void
}

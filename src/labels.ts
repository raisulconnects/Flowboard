import { createContext } from 'react'

/** Label name → color for the open board. */
export const LabelColors = createContext<Record<string, string>>({})

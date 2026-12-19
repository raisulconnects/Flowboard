import { useEffect, useRef, useState } from 'react'
import { animate } from 'motion/react'
import { TEAM } from './types'

export function Avatar({ id, size = 24 }: { id: string; size?: number }) {
  const m = TEAM.find((t) => t.id === id)
  if (!m) return null
  const initials = m.name.split(' ').map((p) => p[0]).join('')
  return (
    <span
      className="avatar" title={m.name}
      style={{ width: size, height: size, fontSize: size * 0.4, background: m.from }}
    >{initials}</span>
  )
}

export function AvatarStack({ ids, size = 24 }: { ids: string[]; size?: number }) {
  return <span className="avatar-stack">{ids.slice(0, 4).map((i) => <Avatar key={i} id={i} size={size} />)}</span>
}

export function CountUp({ value }: { value: number }) {
  const [v, setV] = useState(0)
  const from = useRef(0)
  useEffect(() => {
    const c = animate(from.current, value, { duration: 0.8, ease: [0.2, 0.8, 0.2, 1], onUpdate: (x) => setV(Math.round(x)) })
    from.current = value
    return () => c.stop()
  }, [value])
  return <>{v}</>
}

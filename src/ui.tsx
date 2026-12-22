import { useEffect, useRef, useState } from 'react'
import { animate } from 'motion/react'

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

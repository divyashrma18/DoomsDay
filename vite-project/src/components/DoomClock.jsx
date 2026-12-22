import { useEffect, useRef, useState } from 'react'

// Opening day, midnight in the visitor's own time zone.
const RELEASE = new Date(2026, 11, 18).getTime()
const TICKS = Array.from({ length: 60 }, (_, i) => i)
const pad = (n) => String(n).padStart(2, '0')

function DoomClock() {
  const cardRef = useRef(null)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])

  const left = Math.max(0, Math.floor((RELEASE - now) / 1000))
  const released = left === 0
  const days = Math.floor(left / 86400)
  const hours = Math.floor(left / 3600) % 24
  const minutes = Math.floor(left / 60) % 60
  const seconds = left % 60

  // The plate tilts toward the cursor and catches light where it points.
  const onMove = (event) => {
    if (event.pointerType !== 'mouse') return
    const card = cardRef.current
    const box = card.getBoundingClientRect()
    const x = (event.clientX - box.left) / box.width
    const y = (event.clientY - box.top) / box.height
    card.style.setProperty('--x', `${x * 100}%`)
    card.style.setProperty('--y', `${y * 100}%`)
    card.style.setProperty('--ry', `${(x - 0.5) * 10}deg`)
    card.style.setProperty('--rx', `${(0.5 - y) * 10}deg`)
  }

  const onLeave = () => {
    for (const name of ['--x', '--y', '--rx', '--ry']) cardRef.current.style.removeProperty(name)
  }

  return (
    <aside
      className="clock"
      ref={cardRef}
      onPointerMove={onMove}
      onPointerLeave={onLeave}
      aria-label="Release countdown"
    >
      <div className="clock__plate">
        <div className="clock__dial">
          <svg viewBox="0 0 200 200" aria-hidden="true">
            {TICKS.map((i) => (
              <path
                key={i}
                d="M98.2 4 L101.8 4 L101 19 L99 19 Z"
                transform={`rotate(${i * 6} 100 100)`}
                className={released || i < seconds ? 'is-lit' : undefined}
              />
            ))}
          </svg>
          <div className="clock__days" role="timer">
            {released ? (
              <strong className="clock__now">Out now</strong>
            ) : (
              <>
                <strong>{days}</strong>
                <span>{days === 1 ? 'day left' : 'days left'}</span>
              </>
            )}
          </div>
        </div>

        {!released && (
          <dl className="clock__time">
            <div><dd>{pad(hours)}</dd><dt>hours</dt></div>
            <div><dd>{pad(minutes)}</dd><dt>minutes</dt></div>
            <div><dd>{pad(seconds)}</dd><dt>seconds</dt></div>
          </dl>
        )}

        <p className="clock__note">
          In theaters December 18, with Robert Downey Jr. as Doctor Doom.
        </p>
      </div>
    </aside>
  )
}

export default DoomClock

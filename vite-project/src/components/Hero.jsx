import { useEffect, useRef, useState } from 'react'
import { createLiquidReveal } from '../lib/liquidReveal'
import Navbar from './Navbar'
import DoomClock from './DoomClock'
import './Hero.css'

const TOP_IMAGE = '/images/top.png'
const BOTTOM_IMAGE = '/images/bottom.png'

// Tells the text where the cursor is, so its color can change around it.
function lightText(event) {
  for (const el of event.currentTarget.querySelectorAll('h1, p')) {
    const box = el.getBoundingClientRect()
    el.style.setProperty('--x', `${event.clientX - box.left}px`)
    el.style.setProperty('--y', `${event.clientY - box.top}px`)
  }
}

function Hero() {
  const heroRef = useRef(null)
  const canvasRef = useRef(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    const stop = createLiquidReveal({
      canvas: canvasRef.current,
      surface: heroRef.current,
      top: TOP_IMAGE,
      bottom: BOTTOM_IMAGE,
      intro: !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      onReady: () => setReady(true),
    })
    return () => stop?.()
  }, [])

  return (
    <section className="hero" ref={heroRef}>
      <div className="hero__stage">
        <img
          className="hero__image"
          src={TOP_IMAGE}
          alt="Doctor Doom in a green hood and steel mask, standing in a burning city"
        />
        <canvas
          ref={canvasRef}
          className={`hero__canvas${ready ? ' is-ready' : ''}`}
          aria-hidden="true"
        />
        <div className="hero__shade" />
      </div>

      <Navbar />

      <div className="hero__body">
        <div className="hero__copy" onPointerMove={lightText}>
          <h1>
            <span>You know the face.</span> <span>Fear the mask.</span>
          </h1>
          <p>
            Heroes from three universes are on a collision course, and Victor von Doom is
            waiting where they meet.
          </p>
          <a className="plate-button" href="https://movies.disney.com/avengers-doomsday">
            Get tickets
          </a>
        </div>
        <DoomClock />
      </div>
    </section>
  )
}

export default Hero

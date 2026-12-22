import { useState } from 'react'

const LINKS = [
  { label: 'Story', href: '#story' },
  { label: 'Heroes', href: '#heroes' },
  { label: 'Doom', href: '#doom' },
  { label: 'Trailer', href: '#trailer' },
]

function Navbar() {
  const [open, setOpen] = useState(false)

  return (
    <header className="nav">
      <a className="nav__logo" href="/" aria-label="Avengers: Doomsday, home">
        <span>Avengers</span>
        <span>Doomsday</span>
      </a>

      <button
        type="button"
        className="nav__toggle"
        aria-expanded={open}
        aria-controls="nav-links"
        onClick={() => setOpen((value) => !value)}
      >
        {open ? 'Close' : 'Menu'}
      </button>

      <nav id="nav-links" className={`nav__links${open ? ' is-open' : ''}`} aria-label="Main">
        {LINKS.map(({ label, href }) => (
          <a key={href} href={href} onClick={() => setOpen(false)}>
            {label}
          </a>
        ))}
      </nav>
    </header>
  )
}

export default Navbar

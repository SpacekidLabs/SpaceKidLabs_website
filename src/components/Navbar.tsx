import { useState, useEffect, useRef } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { Headphones, Menu, X } from 'lucide-react';
import { cn } from '../lib/utils';

export function Navbar() {
  const location = useLocation();
  const [isOpen, setIsOpen] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  // Close the menu when routing occurs
  useEffect(() => {
    setIsOpen(false);
  }, [location]);

  // Prevent background scrolling when menu is open
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }
    return () => {
      document.body.style.overflow = 'unset';
    };
  }, [isOpen]);

  // Keyboard: Esc closes the menu and returns focus to the button; Tab stays inside the open menu.
  useEffect(() => {
    if (!isOpen) return;
    menuRef.current?.querySelector<HTMLElement>('a')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
        toggleRef.current?.focus();
        return;
      }
      if (e.key !== 'Tab' || !menuRef.current) return;
      const items = [toggleRef.current, ...menuRef.current.querySelectorAll<HTMLElement>('a')].filter(Boolean) as HTMLElement[];
      const i = items.indexOf(document.activeElement as HTMLElement);
      const next = e.shiftKey ? (i <= 0 ? items.length - 1 : i - 1) : (i === items.length - 1 ? 0 : i + 1);
      e.preventDefault();
      items[next].focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isOpen]);

  const navLinks = [
    { label: 'ARCHIVE', path: '/archive' },
    { label: 'TOOLS', path: '/tools' },
    { label: 'VIDEOS', path: '/videos' },
    { label: 'SKETCHES', path: '/sketches' },
    { label: 'SAMPLES', path: '/samples' },
    // Only on the local dev server (npm run dev); the live site links /dev from the footer only.
    ...(import.meta.env.DEV ? [{ label: 'DEV', path: '/dev' }] : []),
  ];

  return (
    <>
    <nav aria-label="Main" className="fixed top-0 left-0 right-0 z-50 border-b border-zinc-900 bg-brand-dark/60 backdrop-blur-xl shadow-[0_4px_30px_rgba(0,0,0,0.5)]">
      <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
        <Link to="/" className="flex items-center gap-2 group z-50">
          <Headphones className="w-5 h-5 text-brand-orange group-hover:animate-pulse" aria-hidden="true" />
          <span className="font-display font-bold text-base md:text-xl tracking-widest text-white">
            SPACEKID
          </span>
        </Link>
        
        {/* Desktop Navigation */}
        <div className="hidden md:flex items-center gap-8">
          {navLinks.map(link => (
            <NavLink key={link.label} to={link.path} className={({ isActive }) => cn('text-sm font-mono tracking-wide transition-colors hover:text-brand-orange', isActive ? 'text-brand-orange' : 'text-zinc-400')}>
              {link.label}
            </NavLink>
          ))}
        </div>

        {/* Mobile Navigation Toggle */}
        <div className="flex md:hidden items-center gap-4 z-50">
          <button
            ref={toggleRef}
            onClick={() => setIsOpen(!isOpen)}
            className="p-2 -m-1 text-zinc-400 hover:text-brand-orange transition-colors"
            aria-label={isOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={isOpen}
            aria-controls="mobile-menu"
          >
            {isOpen ? <X className="w-6 h-6" aria-hidden="true" /> : <Menu className="w-6 h-6" aria-hidden="true" />}
          </button>
        </div>
      </div>

    </nav>

      {/* Outside <nav>: the nav's backdrop-blur would make it the box this fixed overlay is positioned in,
          shrinking the overlay to the 64px bar and letting the page show through. */}
      {/* Mobile Drawer Overlay (CSS animations, see .menu-* in index.css) */}
      {isOpen && (
          <div
            ref={menuRef}
            id="mobile-menu"
            className="menu-fade fixed inset-x-0 bottom-0 top-16 bg-black z-40 md:hidden flex flex-col justify-between py-12 px-8"
          >
            <div className="menu-item flex flex-col space-y-6" style={{ animationDelay: '0.1s' }}>
              <div aria-hidden="true" className="text-[10px] font-mono text-zinc-600 tracking-widest uppercase mb-2 border-b border-zinc-900 pb-2">
                INDEX SYSTEM // NAVIGATION
              </div>
              {navLinks.map((link, idx) => (
                <div className="menu-item" style={{ animationDelay: `${0.1 + idx * 0.05}s` }} key={link.label}>
                  <NavLink
                    to={link.path}
                    onClick={() => setIsOpen(false)}
                    className={({ isActive }) => cn('text-2xl font-display font-black tracking-widest hover:text-brand-orange uppercase transition-colors', isActive ? 'text-brand-orange' : 'text-zinc-300')}
                  >
                    {link.label}
                  </NavLink>
                </div>
              ))}
            </div>

            <div className="menu-item border-t border-zinc-900 pt-6 text-center" style={{ animationDelay: '0.4s' }}>
              <div className="text-[9px] font-mono text-zinc-600 tracking-widest">
                SPACEKID CREATIVE PORTFOLIO v2.6 // OFF-GRID RUNTIME
              </div>
            </div>
          </div>
      )}
    </>
  );
}

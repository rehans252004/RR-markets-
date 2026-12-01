import { Menu, X } from 'lucide-react';
import { useState } from 'react';
import type { AuthUser } from '../../shared/types';
import { RRLogoMark } from './RRLogo';

export type AppRoute =
  | 'home'
  | 'markets'
  | 'terminal'
  | 'portfolio'
  | 'alerts'
  | 'news'
  | 'community'
  | 'dashboard'
  | 'checkout'
  | 'payout'
  | 'verify'
  | 'leaderboard'
  | 'affiliate'
  | 'broker'
  | 'settings'
  | 'legal'
  | 'admin'
  | 'ai'
  | 'signup';

interface TopNavProps {
  route: AppRoute;
  user: AuthUser | null;
  onNavigate: (route: AppRoute) => void;
}

const PRIMARY_NAV: { id: AppRoute; label: string }[] = [
  { id: 'home', label: 'Home' },
  { id: 'markets', label: 'Markets' },
  { id: 'terminal', label: 'Terminal' },
  { id: 'portfolio', label: 'Paper Practice' },
  { id: 'community', label: 'Community' },
];

export function TopNav({ route, user, onNavigate }: TopNavProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleNav = (id: AppRoute) => {
    setMobileOpen(false);
    onNavigate(id);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--line)] bg-[var(--bg)]/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-8 px-4 sm:px-6">
        {/* Zone 1: Single-element Brand Wordmark + Custom Mark */}
        <button
          type="button"
          onClick={() => handleNav('home')}
          className="font-display inline-flex cursor-pointer items-center gap-2.5 text-xl font-extrabold tracking-tight text-[var(--text)] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)]"
        >
          <RRLogoMark size={26} />
          <span>
            <span className="rr-gradient-text">RR</span> Markets
          </span>
        </button>

        {/* Zone 2: 5 concise single-line text nav links */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-6 text-sm font-medium"
        >
          {PRIMARY_NAV.map((item) => {
            const active = route === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className={`cursor-pointer whitespace-nowrap shrink-0 border-b-2 py-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)] ${
                  active
                    ? 'border-[var(--brand)] font-semibold text-[var(--text)]'
                    : 'border-transparent text-[var(--mute)] hover:border-[var(--line)] hover:text-[var(--text)]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => handleNav(user ? 'dashboard' : 'signup')}
            className="rr-gradient cursor-pointer rounded-lg px-4 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-90 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)]"
          >
            {user ? user.name.split(' ')[0] : 'Sign In'}
          </button>

          <button
            type="button"
            aria-label="Toggle navigation menu"
            onClick={() => setMobileOpen((v) => !v)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--card)] text-[var(--text)] md:hidden"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="border-t border-[var(--line)] bg-[var(--card)] px-4 py-3 md:hidden">
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ['home', 'Home'],
                ['markets', 'Markets'],
                ['terminal', 'Terminal'],
                ['portfolio', 'Paper Practice'],
                ['alerts', 'Alerts'],
                ['news', 'News & Trade Ideas'],
                ['community', 'Community'],
                ['ai', 'AI Studio'],
                ['dashboard', 'Prop Firm Desk'],
                ['payout', 'Payouts'],
                ['broker', 'MT5 Connect'],
                ['settings', 'Preferences'],
                ['legal', 'Legal'],
              ] as [AppRoute, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => handleNav(id)}
                className={`rounded-lg border px-3 py-2.5 text-left text-sm font-medium ${
                  route === id
                    ? 'border-[var(--brand)] bg-[var(--brand)]/10 text-[var(--text)]'
                    : 'border-[var(--line)] text-[var(--mute)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}
    </header>
  );
}

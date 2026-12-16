import { Component } from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { cn } from '@/lib/cn';
import { NAV_ITEMS } from './nav-items';

export function Sidebar() {
  return (
    <aside className="hidden w-[var(--sidebar-width)] shrink-0 flex-col gap-2 p-2 pl-[max(0.5rem,env(safe-area-inset-left))] md:flex">
      <div className="rounded-xl bg-surface p-4">
        <span className="mb-4 flex items-center gap-2 font-display text-xl font-bold">
          <span aria-hidden className="h-6 w-6 rounded-lg bg-accent-gradient" />
          Sonara
        </span>
        <nav aria-label="Main">
          <ul className="flex flex-col gap-1">
            {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
              <li key={to}>
                <NavLink
                  to={to}
                  end={end}
                  className={({ isActive }) =>
                    cn(
                      'flex min-h-11 items-center gap-4 rounded-lg px-3 font-semibold text-muted transition-colors hover:text-foreground',
                      isActive && 'bg-elevated text-foreground',
                    )
                  }
                >
                  <Icon aria-hidden className="h-5 w-5" />
                  {label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      </div>
      <div className="flex flex-1 flex-col justify-between rounded-xl bg-surface p-4 text-sm text-muted">
        <p>Your playlists will appear here.</p>
        <NavLink
          to="/design-system"
          className="flex min-h-11 items-center gap-2 text-xs font-semibold can-hover:hover:text-foreground"
        >
          <Component aria-hidden className="size-4" />
          Design system
        </NavLink>
      </div>
    </aside>
  );
}

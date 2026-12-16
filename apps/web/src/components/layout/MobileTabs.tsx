import { NavLink } from 'react-router-dom';
import { cn } from '@/lib/cn';
import { NAV_ITEMS } from './nav-items';

export function MobileTabs() {
  return (
    <nav
      aria-label="Main"
      className="glass fixed inset-x-0 bottom-0 z-30 border-x-0 border-b-0 pb-safe-b md:hidden"
    >
      <ul className="grid h-[var(--mobile-tabs-height)] grid-cols-3">
        {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
          <li key={to}>
            <NavLink
              to={to}
              end={end}
              className={({ isActive }) =>
                cn(
                  'flex h-full min-h-11 flex-col items-center justify-center gap-1 text-xs font-medium text-muted',
                  isActive && 'text-foreground',
                )
              }
            >
              <Icon aria-hidden className="h-6 w-6" />
              {label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

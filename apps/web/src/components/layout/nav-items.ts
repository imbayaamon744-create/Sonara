import { Home, Library, Mic2, Search, type LucideIcon } from 'lucide-react';

export interface NavItem {
  to: string;
  /** i18n key under `nav`. */
  labelKey: 'home' | 'search' | 'podcasts' | 'library';
  icon: LucideIcon;
  end?: boolean;
}

export const NAV_ITEMS: NavItem[] = [
  { to: '/', labelKey: 'home', icon: Home, end: true },
  { to: '/search', labelKey: 'search', icon: Search },
  { to: '/podcasts', labelKey: 'podcasts', icon: Mic2 },
  { to: '/library', labelKey: 'library', icon: Library },
];

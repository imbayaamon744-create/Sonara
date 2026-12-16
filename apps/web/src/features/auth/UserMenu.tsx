import {
  ArrowDownCircle,
  Download,
  LogIn,
  LogOut,
  MonitorSmartphone,
  Radio,
  Settings,
  ShieldCheck,
  Sparkles,
  User,
  Users,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { ActionMenuButton } from '@/components/ui/menu';
import { toast } from '@/lib/toast';
import { useJam } from '@/features/jam/jam-client';
import { installApp, useInstall } from '@/features/install/install-store';
import { useLogout, useSession } from './hooks';

/** Top-bar account control: avatar menu when signed in, log-in/sign-up buttons otherwise. */
export function UserMenu() {
  const { user, status } = useSession();
  const logout = useLogout();
  const navigate = useNavigate();
  const location = useLocation();
  const installMode = useInstall((s) => s.mode);
  const { t } = useTranslation();

  if (status === 'loading')
    return <span aria-hidden className="size-9 animate-pulse rounded-full bg-elevated" />;

  if (!user) {
    const next = encodeURIComponent(`${location.pathname}${location.search}`);
    return (
      <div className="flex items-center gap-2">
        <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
          <Link to={`/signup?next=${next}`}>{t('menu.signUp')}</Link>
        </Button>
        <Button asChild variant="secondary" size="sm">
          <Link to={`/login?next=${next}`}>
            <LogIn aria-hidden />
            {t('menu.logIn')}
          </Link>
        </Button>
      </div>
    );
  }

  const signOut = (everywhere: boolean) =>
    logout.mutate(
      { everywhere },
      {
        onSettled: () => {
          navigate('/login', { replace: true });
          toast.success(everywhere ? t('menu.loggedOutAll') : t('menu.loggedOut'));
        },
      },
    );

  return (
    <ActionMenuButton
      label={t('menu.account', { name: user.profile.displayName })}
      variant="glass"
      icon={
        <Avatar name={user.profile.displayName} src={user.profile.avatarUrl} size="sm" decorative />
      }
      items={[
        { kind: 'label', id: 'who', label: user.email },
        { kind: 'separator', id: 's0' },
        {
          id: 'profile',
          label: t('menu.profile'),
          icon: User,
          onSelect: () => navigate(`/user/${user.profile.username}`),
        },
        {
          id: 'friends',
          label: t('menu.friends'),
          icon: Users,
          onSelect: () => navigate('/friends'),
        },
        {
          id: 'downloads',
          label: t('menu.downloads'),
          icon: ArrowDownCircle,
          onSelect: () => navigate('/downloads'),
        },
        {
          id: 'wrapped',
          label: t('menu.wrapped'),
          icon: Sparkles,
          onSelect: () => navigate('/wrapped'),
        },
        {
          id: 'jam',
          label: t('menu.jam'),
          icon: Radio,
          onSelect: () => useJam.getState().setDialogOpen(true),
        },
        {
          id: 'settings',
          label: t('menu.settings'),
          icon: Settings,
          onSelect: () => navigate('/settings'),
        },
        ...(user.role === 'ADMIN'
          ? [
              {
                id: 'admin',
                label: t('menu.admin'),
                icon: ShieldCheck,
                onSelect: () => navigate('/admin'),
              },
            ]
          : []),
        ...(installMode === 'prompt' || installMode === 'ios-guide'
          ? [
              {
                id: 'install',
                label: t('menu.install'),
                icon: Download,
                onSelect: () => void installApp(),
              },
            ]
          : []),
        { kind: 'separator', id: 's1' },
        { id: 'logout', label: t('menu.logout'), icon: LogOut, onSelect: () => signOut(false) },
        {
          id: 'logout-all',
          label: t('menu.logoutAll'),
          icon: MonitorSmartphone,
          onSelect: () => signOut(true),
        },
      ]}
    />
  );
}

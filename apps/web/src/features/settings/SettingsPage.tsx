import { LANGUAGES, QUALITY_PREFERENCES, type Preferences } from '@sonara/shared';
import { Download, Keyboard } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { useLogout, useSession } from '@/features/auth/hooks';
import { EQ_PRESET_IDS, EQ_PRESETS, type EqPresetId } from '@/features/player/eq-presets';
import { MAX_CROSSFADE_S, usePlayer, type QualityPref } from '@/features/player/player-store';
import { AccentPicker, ThemeSwitcher } from '@/features/theme/ThemeControls';
import { env } from '@/lib/env';
import { useUi } from '@/stores/ui';
import { setLanguage } from '@/lib/i18n';
import { installApp, useInstall } from '@/features/install/install-store';
import { useAccountPreferences, useUpdatePreferences } from './use-preferences';

const LANGUAGE_NAMES: Record<(typeof LANGUAGES)[number], string> = {
  en: 'English',
  es: 'Español',
  fr: 'Français',
  de: 'Deutsch',
  pt: 'Português',
  sw: 'Kiswahili',
};
const QUALITY_NAMES: Record<QualityPref, string> = {
  auto: 'Automatic (best for your plan)',
  low: 'Low (~96 kbps)',
  normal: 'Normal (~160 kbps)',
  high: 'High (~256 kbps)',
  very_high: 'Very high (~320 kbps, Premium)',
};

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section
      aria-labelledby={id}
      className="flex flex-col gap-4 border-b border-foreground/10 pb-8"
    >
      <h2 id={id} className="font-display text-xl font-bold">
        {title}
      </h2>
      {children}
    </section>
  );
}

function SelectRow<T extends string>({
  label,
  value,
  options,
  onChange,
  hint,
}: {
  label: string;
  value: T;
  options: readonly T[];
  onChange: (v: T) => void;
  hint?: string;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <label htmlFor={id} className="text-sm font-semibold">
          {label}
        </label>
        {hint && <p className="text-xs text-muted">{hint}</p>}
      </div>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        className="h-11 rounded-lg border border-foreground/15 bg-elevated px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:w-72"
      >
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    </div>
  );
}

export default function SettingsPage() {
  const { user } = useSession();
  const prefs = useAccountPreferences();
  const update = useUpdatePreferences();
  const logout = useLogout();
  const crossfade = usePlayer((s) => s.crossfadeSec);
  const eq = usePlayer((s) => s.eqPreset);
  const openShortcuts = useUi((s) => s.setShortcutsOpen);
  const set = (patch: Preferences) => update.mutate(patch);
  const premium = user?.plan === 'PREMIUM';
  const installMode = useInstall((s) => s.mode);
  const { t } = useTranslation();

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-8 px-4 pb-16 pt-20 sm:px-6">
      <h1 className="font-display text-3xl font-bold">{t('settings.title')}</h1>

      <Section id="account" title={t('settings.account')}>
        <dl className="grid gap-3 text-sm sm:grid-cols-[10rem_1fr]">
          <dt className="text-muted">{t('settings.email')}</dt>
          <dd className="break-all">{user?.email}</dd>
          <dt className="text-muted">{t('settings.displayName')}</dt>
          <dd>
            {user?.profile.displayName}{' '}
            <Link to={`/user/${user?.profile.username}`} className="ml-2 font-semibold underline">
              {t('settings.editProfile')}
            </Link>
          </dd>
          <dt className="text-muted">{t('settings.plan')}</dt>
          <dd className="flex items-center gap-2">
            <Badge variant={premium ? 'accent' : 'neutral'}>
              {premium ? t('settings.premium') : t('settings.free')}
            </Badge>
            <span className="text-muted">
              {premium ? t('settings.premiumPerks') : t('settings.freePerks')}
            </span>
          </dd>
        </dl>
        <div className="flex flex-wrap gap-3">
          <Button variant="outline" size="sm" onClick={() => logout.mutate({ everywhere: false })}>
            {t('menu.logout')}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => logout.mutate({ everywhere: true })}>
            {t('menu.logoutAll')}
          </Button>
        </div>
      </Section>

      <Section id="appearance" title={t('settings.appearance')}>
        <div className="flex flex-col gap-2">
          <span className="text-sm font-semibold">{t('settings.theme')}</span>
          <ThemeSwitcher />
        </div>
        <div className="flex flex-col gap-2">
          <span className="text-sm font-semibold">{t('settings.accent')}</span>
          <AccentPicker />
        </div>
      </Section>

      <Section id="language" title={t('settings.language')}>
        <SelectRow
          label={t('settings.appLanguage')}
          value={prefs.language}
          options={LANGUAGES}
          onChange={(language) => {
            set({ language });
            setLanguage(language);
          }}
          hint={LANGUAGE_NAMES[prefs.language]}
        />
      </Section>

      <Section id="playback" title={t('settings.playback')}>
        <SelectRow
          label={t('settings.streamingQuality')}
          value={prefs.streamingQuality}
          options={QUALITY_PREFERENCES}
          hint={QUALITY_NAMES[prefs.streamingQuality]}
          onChange={(streamingQuality) => {
            set({ streamingQuality });
            usePlayer.getState().setQuality(streamingQuality);
          }}
        />
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between text-sm">
            <span id="crossfade-label" className="font-semibold">
              {t('settings.crossfade')}
            </span>
            <span className="text-muted">
              {crossfade ? `${crossfade} s` : t('settings.crossfadeOff')}
            </span>
          </div>
          <Slider
            label={t('settings.crossfade')}
            value={crossfade}
            max={MAX_CROSSFADE_S}
            step={1}
            getValueText={(v) => (v ? `${v} seconds` : 'Off')}
            onValueChange={(v) => usePlayer.getState().setCrossfade(v)}
          />
        </div>
        <SelectRow
          label={t('settings.equaliser')}
          value={eq}
          options={EQ_PRESET_IDS}
          hint={`${EQ_PRESETS[eq].label}. Some tracks can’t use the equaliser; they play normally.`}
          onChange={(id: EqPresetId) => usePlayer.getState().setEqPreset(id)}
        />
        <Switch
          label={t('settings.explicit')}
          description={t('settings.explicitHint')}
          checked={prefs.allowExplicit}
          onCheckedChange={(allowExplicit) => set({ allowExplicit })}
        />
      </Section>

      <Section id="privacy" title={t('settings.privacy')}>
        <Switch
          label={t('settings.shareActivity')}
          description={t('settings.shareActivityHint')}
          checked={prefs.showListeningActivity}
          onCheckedChange={(showListeningActivity) => set({ showListeningActivity })}
        />
        <Switch
          label={t('settings.showTopArtists')}
          checked={prefs.showRecentlyPlayed}
          onCheckedChange={(showRecentlyPlayed) => set({ showRecentlyPlayed })}
        />
      </Section>

      <Section id="connected" title={t('settings.connected')}>
        <div className="flex items-center justify-between gap-4 text-sm">
          <div>
            <p className="font-semibold">Google</p>
            <p className="text-muted">
              {user?.connectedAccounts.includes('google')
                ? 'Connected — you can sign in with Google.'
                : 'Not connected.'}
            </p>
          </div>
          {!user?.connectedAccounts.includes('google') && (
            <a
              href={`${env.apiUrl}/api/auth/google?next=/settings`}
              className="flex min-h-11 items-center rounded-full border border-foreground/30 px-4 font-bold hover:border-foreground"
            >
              Connect
            </a>
          )}
        </div>
        {!user?.hasPassword && <p className="text-xs text-muted">You sign in with Google only.</p>}
      </Section>

      {installMode !== 'unavailable' && (
        <Section id="install" title={t('settings.app')}>
          {installMode === 'installed' ? (
            <p className="text-sm text-muted">{t('settings.installed')}</p>
          ) : (
            <div className="flex flex-col items-start gap-3">
              <p className="text-sm text-muted">{t('settings.installPitch')}</p>
              <Button variant="outline" size="sm" onClick={() => void installApp()}>
                <Download aria-hidden />{' '}
                {installMode === 'ios-guide' ? t('settings.iosGuide') : t('settings.installApp')}
              </Button>
            </div>
          )}
        </Section>
      )}

      <Section id="help" title={t('settings.help')}>
        <Button
          variant="outline"
          size="sm"
          onClick={() => openShortcuts(true)}
          className="self-start"
        >
          <Keyboard aria-hidden /> {t('settings.shortcuts')}
        </Button>
        <Link to="/design-system" className="text-sm text-muted underline">
          {t('settings.designSystem')}
        </Link>
      </Section>
    </div>
  );
}

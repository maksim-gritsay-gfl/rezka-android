import { useState, type FormEvent } from 'react';
import { Check } from 'lucide-react';
import type { Settings } from '../core/types/types.ts';
import { resolveTmdbCredential } from '../core/tmdb';
import { normalizeMirror } from '../core/source';
import { countryName, countryNames } from '../core/countries';
import { locale, t, translateMessage } from '../core/i18n';
import { focus } from '../core/focus';
import { normalizeSyncServer, type SyncSession } from '../core/plugins/sync';
import { RezkaAccount } from '../components/RezkaAccount';
import { TVButton } from '../components/TVButton';
import { UpdateSection } from '../components/Updates';
import type { AppUpdate } from '../hooks/useAppUpdate';
import { PageTitle } from '../components/PageTitle';

export function SettingsScreen({
                          settings,
                          update,
                          report,
                          onAccountChange,
                          appUpdate,
                          syncSession,
                          syncStatus,
                          onAuthenticate,
                          onSignOut
                        }: {
  settings: Settings;
  update: (p: Partial<Settings>) => void;
  report: (e: unknown) => void;
  onAccountChange: () => void;
  appUpdate: AppUpdate;
  syncSession: SyncSession | null;
  syncStatus: string;
  onAuthenticate: (mode: 'login' | 'register', email: string, password: string) => Promise<void>;
  onSignOut: () => Promise<void>
}) {
  const [mirror, setMirror] = useState(settings.mirror), [countryQuery, setCountryQuery] = useState(''), [countryExpanded, setCountryExpanded] = useState(false);
  const [tmdbCredential, setTmdbCredential] = useState(settings.tmdbReadAccessToken ?? '');
  const activeTmdbCredential = resolveTmdbCredential(settings.tmdbReadAccessToken);
  const [syncMode, setSyncMode] = useState<'login' | 'register'>('login'), [email, setEmail] = useState(''), [password, setPassword] = useState(''), [syncBusy, setSyncBusy] = useState(false), [syncError, setSyncError] = useState(''), [server, setServer] = useState(settings.syncServer);
  const saveServer = async (event: FormEvent) => {
    event.preventDefault();
    setSyncError('');
    let value: string;
    try {
      value = normalizeSyncServer(server);
    } catch (error) {
      setSyncError(error instanceof Error ? translateMessage(error.message) : t('This address cannot be used.'));
      return;
    }
    setServer(value);
    if (value === settings.syncServer) return;
    if (syncSession) {
      setSyncBusy(true);
      try {
        await onSignOut();
      } catch {/* The session is dropped locally even if the old server cannot be reached. */
      } finally {
        setSyncBusy(false);
      }
    }
    update({syncServer: value});
  };
  const submitAccount = async (event: FormEvent) => {
    event.preventDefault();
    setSyncBusy(true);
    setSyncError('');
    try {
      await onAuthenticate(syncMode, email, password);
      setPassword('');
    } catch (error) {
      setSyncError(error instanceof Error ? translateMessage(error.message) : t('The account could not be opened.'));
    } finally {
      setSyncBusy(false);
    }
  };
  const countries = Object.keys(countryNames).map(code => [code, countryName(code)] as const).filter(([code, name]) => settings.excludedCountries.includes(code) || countryQuery && [name, countryNames[code]].some(n => n.toLowerCase().includes(countryQuery.toLowerCase()))).sort((a, b) => a[1].localeCompare(b[1], locale())).slice(0, 40);
  const languageOptions: [Settings['language'], string][] = [['system', t('Device language')], ['en', 'English'], ['ru', 'Русский'], ['uk', 'Українська']];
  return <div className="page settings-page">
    <div className="settings-list">
      <section data-focus-context="true" data-focus-top="true"><PageTitle title={t('Settings')}/>
        <h2>{t('Catalogue')}</h2>
        <div className="setting-row">
          <div><h3>{t('Catalogue mode')}</h3></div>
          <div className="chip-row" data-focus-group="settings-mode" data-focus-axis="row"><TVButton id="mode-live"
                                                                                                     className={settings.mode === 'live' ? 'active' : ''}
                                                                                                     onClick={() => update({mode: 'live'})}>{t('Live catalogue')}</TVButton><TVButton
            id="mode-demo" className={settings.mode === 'demo' ? 'active' : ''}
            onClick={() => update({mode: 'demo'})}>{t('Preview')}</TVButton></div>
        </div>
      </section>
      <section data-focus-context="true"><h2>{t('Language')}</h2>
        <div className="setting-row">
          <div><h3>{t('Interface language')}</h3><p>{t('Choose the language for menus and messages.')}</p></div>
          <div className="chip-row" data-focus-group="settings-language"
               data-focus-axis="row">{languageOptions.map(([value, label]) => <TVButton id={`language-${value}`}
                                                                                        key={value}
                                                                                        lang={value === 'system' ? undefined : value}
                                                                                        aria-pressed={settings.language === value}
                                                                                        className={settings.language === value ? 'active' : ''}
                                                                                        onClick={() => update({language: value})}>{label}</TVButton>)}</div>
        </div>
      </section>
      <section data-focus-context="true"><h2>{t('Mirror domain')}</h2>
        <form className="mirror-form" onSubmit={e => {
          e.preventDefault();
          try {
            const value = normalizeMirror(mirror);
            update({mirror: value});
            setMirror(value);
          } catch (error) {
            report(error);
          }
        }}><p>{t('Choose a source that works on your network.')}</p>
          <div className="mirror-input" data-focus-group="settings-mirror" data-focus-axis="row"><input
            onKeyDown={e => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                focus('mirror-save');
              }
            }} id="mirror" data-focus-id="mirror-input" value={mirror} onChange={e => setMirror(e.target.value)}
            aria-label={t('Mirror domain')}/><TVButton id="mirror-save" type="submit">{t('Apply')}</TVButton></div>
        </form>
        <div className="chip-row" data-focus-group="settings-mirrors"
             data-focus-axis="row">{['omnirezka.tv', 'hdrezka-home.tv', 'hdrezka.ink', 'hdrezka.loan', 'rezka.ag'].map(host =>
          <TVButton id={`mirror-${host}`} key={host} onClick={() => {
            const value = normalizeMirror(host);
            setMirror(value);
            update({mirror: value});
          }}>{host}</TVButton>)}</div>
      </section>
      <RezkaAccount key={settings.mirror} mirror={settings.mirror} report={report} onChange={onAccountChange}/>
      <section data-focus-context="true"><h2>{t('Sync across devices')}</h2><p
        className="secondary">{t('Continue watching on any device. Sync uses a server you host yourself. Leave the address empty to keep your history on this device only.')}</p>
        <form className="mirror-form" onSubmit={event => void saveServer(event)}>
          <div className="mirror-input" data-focus-group="settings-sync-server" data-focus-axis="row"><input
            onKeyDown={e => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                focus('sync-server-save');
              }
            }} id="sync-server" data-focus-id="sync-server-input" type="url" inputMode="url" autoCapitalize="off"
            autoCorrect="off" spellCheck={false} placeholder="https://sync.example.com" value={server}
            onChange={e => setServer(e.target.value)} aria-label={t('Sync server address')}/><TVButton
            id="sync-server-save" type="submit" disabled={syncBusy}>{t('Apply')}</TVButton></div>
        </form>
        {settings.syncServer && (syncSession ?
          <div className="sync-account"><p>{t('Signed in as')} <strong>{syncSession.email}</strong></p><TVButton
            id="sync-sign-out" disabled={syncBusy} onClick={() => {
            setSyncBusy(true);
            void onSignOut().catch(error => setSyncError(error instanceof Error ? translateMessage(error.message) : t('Could not sign out.'))).finally(() => setSyncBusy(false));
          }}>{t('Sign out')}</TVButton></div> :
          <form className="sync-form" onSubmit={submitAccount}><label>{t('Email')}<input data-focus-id="sync-email"
                                                                                         autoComplete="email"
                                                                                         inputMode="email" type="email"
                                                                                         value={email}
                                                                                         onChange={event => setEmail(event.target.value)}
                                                                                         required/></label><label>{t('Password')}<input
            data-focus-id="sync-password" autoComplete={syncMode === 'login' ? 'current-password' : 'new-password'}
            type="password" minLength={10} maxLength={256} value={password}
            onChange={event => setPassword(event.target.value)} required/></label><p
            className="secondary">{t('Use the same account on each device. Passwords stay protected and are never stored in the app.')}</p>
            <div className="action-row" data-focus-group="sync-actions" data-focus-axis="row"><TVButton id="sync-submit"
                                                                                                        type="submit"
                                                                                                        disabled={syncBusy}>{syncBusy ? t('Connecting') : syncMode === 'login' ? t('Sign in') : t('Create account')}</TVButton><TVButton
              id="sync-mode" type="button" disabled={syncBusy} onClick={() => {
              setSyncError('');
              setSyncMode(syncMode === 'login' ? 'register' : 'login');
            }}>{syncMode === 'login' ? t('Create account') : t('I have an account')}</TVButton></div>
          </form>)}{(syncStatus || syncError) &&
          <p className={syncError ? 'sync-error' : 'sync-status'} role="status">{syncError || syncStatus}</p>}</section>
      <UpdateSection update={appUpdate}/>
      <section data-focus-context="true">
        <h2>{t('Episode thumbnails')}</h2>
        <form className="mirror-form" onSubmit={event => {
          event.preventDefault();
          const value = tmdbCredential.trim();
          setTmdbCredential(value);
          update({ tmdbReadAccessToken: value });
        }}>
          <p>{t('Enter a TMDB read access token or API key to load episode stills. Clear the field to use the series image.')}</p>
          <div className="mirror-input" data-focus-group="settings-tmdb" data-focus-axis="row">
            <input data-focus-id="tmdb-token" type="password" autoComplete="off" autoCapitalize="off"
                   spellCheck={false} value={tmdbCredential} onChange={event => setTmdbCredential(event.target.value)}
                   placeholder={settings.tmdbReadAccessToken === undefined && activeTmdbCredential ? t('Configured by this build') : undefined}
                   aria-label={t('TMDB read access token or API key')} onKeyDown={event => {
                     if (event.key === 'ArrowDown') {
                       event.preventDefault();
                       focus('tmdb-save');
                     }
                   }}/>
            <TVButton id="tmdb-save" type="submit">{t('Apply')}</TVButton>
          </div>
        </form>
        {activeTmdbCredential && <div className="setting-row">
          <div><h3>{t('Credits')}</h3>
            <p><img src="https://www.themoviedb.org/assets/2/v4/logos/v2/blue_short-8e7b30f73a4020692ccca9c88bafe5dcb6f8a62a4c6bc55cd9ba82bb2cd95f6c.svg"
                    alt="TMDB" width={76}/></p>
            <p>{t('This product uses the TMDB API but is not endorsed or certified by TMDB.')}</p>
          </div>
        </div>}
      </section>
      <section data-focus-context="true"><h2>{t('Playback')}</h2>
        <div className="setting-row" data-focus-group="settings-autoplay" data-focus-axis="row">
          <div><h3>{t('Play the next episode')}</h3><p>{t('Continue after a five second countdown.')}</p></div>
          <TVButton id="autoplay" aria-pressed={settings.autoplay} className="toggle-button"
                    onClick={() => update({autoplay: !settings.autoplay})}><span
            className={`switch ${settings.autoplay ? 'on' : ''}`}/>{settings.autoplay ? t('On') : t('Off')}</TVButton>
        </div>
        <div className="setting-row">
          <div><h3>{t('Preferred quality')}</h3>
            <p>{t('The best available quality is used if this one is unavailable.')}</p></div>
          <div className="chip-row">{['720p', '1080p', '2160p'].map(q => <TVButton id={`preferred-${q}`} key={q}
                                                                                   className={q === settings.quality ? 'active' : ''}
                                                                                   onClick={() => update({quality: q})}>{q}</TVButton>)}</div>
        </div>
        <div className="setting-row" data-focus-group="settings-motion" data-focus-axis="row">
          <div><h3>{t('Reduce motion')}</h3><p>{t('Use quieter transitions and focus effects.')}</p></div>
          <TVButton id="motion" aria-pressed={settings.reducedMotion} className="toggle-button"
                    onClick={() => update({reducedMotion: !settings.reducedMotion})}><span
            className={`switch ${settings.reducedMotion ? 'on' : ''}`}/>{settings.reducedMotion ? t('On') : t('Off')}
          </TVButton></div>
      </section>
      <section data-focus-context="true"><h2>{t('Country exclusions')}</h2><p
        className="secondary">{t('Hide titles made in selected countries from discovery. Your library stays available.')}</p>
        <div className="chip-row wrap">{['RU', 'SU', 'US', 'GB', 'UA'].map(c => <TVButton id={`exclude-${c}`} key={c}
                                                                                          aria-pressed={settings.excludedCountries.includes(c)}
                                                                                          className={settings.excludedCountries.includes(c) ? 'active' : ''}
                                                                                          onClick={() => update({excludedCountries: settings.excludedCountries.includes(c) ? settings.excludedCountries.filter(x => x !== c) : [...settings.excludedCountries, c]})}>{settings.excludedCountries.includes(c) &&
          <Check size={17}/>} {countryName(c)}</TVButton>)}<TVButton id="all-countries"
                                                                     onClick={() => setCountryExpanded(!countryExpanded)}>{t('More countries')}</TVButton>
        </div>
        {countryExpanded &&
          <div className="country-picker"><input data-focus-id="country-search" aria-label={t('Find a country')}
                                                 placeholder={t('Find a country')} value={countryQuery}
                                                 onChange={e => setCountryQuery(e.target.value)}/>
            <div className="chip-row wrap">{countries.map(([c, name]) => <TVButton id={`country-${c}`} key={c}
                                                                                   className={settings.excludedCountries.includes(c) ? 'active' : ''}
                                                                                   onClick={() => update({excludedCountries: settings.excludedCountries.includes(c) ? settings.excludedCountries.filter(x => x !== c) : [...settings.excludedCountries, c]})}>{name}</TVButton>)}</div>
          </div>}{settings.excludedCountries.length > 0 && <TVButton id="reset-countries"
                                                                     onClick={() => update({excludedCountries: []})}>{t('Show all countries')}</TVButton>}
      </section>
    </div>
  </div>;
}

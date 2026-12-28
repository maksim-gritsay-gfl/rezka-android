import { useEffect, useState } from 'react';
import { rezkaAccount } from '../core/rezkaAccount';
import { TVButton } from './TVButton';
import { t } from '../core/i18n';

interface RezkaAccountProps {
  mirror: string;
  onChange: () => void;
  report: (e: unknown) => void;
}

export function RezkaAccount({ mirror, onChange, report }: RezkaAccountProps) {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');

  useEffect(() => {
    let mounted = true;
    const checkAuth = async () => {
      try {
        const result = await rezkaAccount(mirror);
        if (mounted) setSignedIn(result);
      } catch (e) {
        if (mounted) { setSignedIn(false); report(e); }
      }
    };
    checkAuth();
    return () => {
      mounted = false;
    };
  }, [mirror, report]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setPassword('');
    try {
      const result = await rezkaAccount(mirror, signedIn ? 'logout' : { login, password });
      setSignedIn(result);
      setLogin('');
      onChange();
    } catch (e) {
      report(e);
    } finally {
      setBusy(false);
    }
  };

  if (signedIn === null) {
    return (
      <section data-focus-context="true">
        <h2>{t('Rezka account')}</h2>
        <p>{t('Connecting')}</p>
      </section>
    );
  }

  return (
    <section data-focus-context="true">
      <h2>{t('Rezka account')}</h2>
      <p className="secondary">{mirror}</p>
      {signedIn ? (
        <form className="sync-account" onSubmit={handleSubmit}>
          <p>{t('Signed in')}</p>
          <TVButton id="rezka-submit" type="submit" disabled={busy}>{t('Sign out')}</TVButton>
        </form>
      ) : (
        <form className="sync-form" onSubmit={handleSubmit}>
          <p className="secondary">{t('Sign in only on a mirror you trust. Each mirror has its own session.')}</p>
          <label>
            <span>{t('Email or username')}</span>
            <input
              data-focus-id="rezka-login"
              type="text" autoComplete="username" autoCapitalize="off" spellCheck={false} disabled={busy}
              value={login}
              onChange={(e) => setLogin(e.target.value)}
              required
            />
          </label>
          <label>
            <span>{t('Password')}</span>
            <input
              data-focus-id="rezka-password"
              type="password" autoComplete="current-password" disabled={busy}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </label>
          <TVButton id="rezka-submit" type="submit" disabled={busy}>
            {busy ? t('Connecting') : t('Sign in')}
          </TVButton>
        </form>
      )}
    </section>
  );
}

import { useCallback, useEffect, useState } from 'react';
import { isNative, TV } from '../core/plugins/native';
import { findUpdate, type Release } from '../core/update';
import { t, translateMessage } from '../core/i18n';

export interface AppUpdate {
  version: string; enabled: boolean; release?: Release; status: string; progress?: number; prompt: boolean;
  check(): Promise<void>; install(): Promise<void>; dismiss(): void;
}

const fetchText = async (url: string) => { const reply = await TV.request({ url, method: 'GET', timeout: 15000 }); if (reply.status !== 200) throw new Error(t('GitHub answered {status}.', { status: reply.status })); return reply.text; };

/** Checks GitHub for a newer release once at launch, and on demand from Settings. */
export function useAppUpdate(): AppUpdate {
  const [info, setInfo] = useState({ version: '', repo: '' }), [release, setRelease] = useState<Release>(), [status, setStatus] = useState('');
  const [progress, setProgress] = useState<number>(), [prompt, setPrompt] = useState(false);
  const check = useCallback(async (manual = true, current = info) => {
    if (!current.version || !current.repo) return;
    if (manual) setStatus(t('Checking for updates…'));
    try {
      const found = await findUpdate(current.version, current.repo, fetchText);
      setRelease(found || undefined);
      if (found && !manual) setPrompt(true);
      if (manual) setStatus(found ? t('Version {version} is available.', { version: found.version }) : t('You have the latest version.'));
    } catch { if (manual) setStatus(t('Updates could not be checked. Try again later.')); }
  }, [info]);
  useEffect(() => {
    if (!isNative) return;
    void TV.appInfo().then(value => { const current = { version: value.version, repo: value.updateRepo }; setInfo(current); void check(false, current); }).catch(() => undefined);
  }, []);
  const install = useCallback(async () => {
    if (!release || progress !== undefined) return;
    const listener = await TV.addListener('updateProgress', value => setProgress(value.progress));
    setProgress(0); setStatus(t('Downloading the update…'));
    try { await TV.installUpdate({ url: release.apk }); setStatus(t('Confirm the installation on the system screen.')); }
    catch (error) { setStatus(error instanceof Error ? translateMessage(error.message) : t('The update could not be downloaded.')); }
    finally { setProgress(undefined); await listener.remove(); }
  }, [release, progress]);
  return { version: info.version, enabled: !!info.version && !!info.repo, release, status, progress, prompt, check: () => check(true), install, dismiss: () => setPrompt(false) };
}

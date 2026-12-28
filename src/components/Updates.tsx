import { Download as DownloadIcon } from 'lucide-react';
import { t } from '../core/i18n';
import type { AppUpdate } from '../hooks/useAppUpdate';
import { TVButton } from './TVButton';

const progressLabel = (progress: number) => progress < 0 ? t('Downloading…') : t('Downloading {progress}%', { progress });

export function UpdateDialog({ update }: { update: AppUpdate }) {
  if (!update.prompt || !update.release) return null;
  return <div className="modal-backdrop"><section className="modal" data-focus-scope="active" role="dialog" aria-modal="true" aria-labelledby="update-title">
    <p className="eyebrow">{t('Rezka {version}', { version: update.version })}</p><h2 id="update-title">{t('Version {version} is available', { version: update.release.version })}</h2>
    <p>{update.status && update.progress === undefined ? update.status : t('A new version of the app is ready to download. Your history, watchlist and downloads are kept.')}</p>
    <div className="action-row"><TVButton id="update-install" data-focus-default="true" className="primary" disabled={update.progress !== undefined} onClick={() => void update.install()}><DownloadIcon size={20}/>{update.progress !== undefined ? progressLabel(update.progress) : t('Update now')}</TVButton><TVButton id="update-later" onClick={update.dismiss}>{t('Later')}</TVButton></div>
  </section></div>;
}

export function UpdateSection({ update }: { update: AppUpdate }) {
  if (!update.enabled) return null;
  return <section data-focus-context="true"><h2>{t('App updates')}</h2><div className="setting-row" data-focus-group="settings-update" data-focus-axis="row"><div><h3>{t('Rezka {version}', { version: update.version })}</h3><p>{update.progress !== undefined ? progressLabel(update.progress) : update.status || t('New versions are checked when the app starts.')}</p></div>
    {update.release ? <TVButton id="update-install-settings" className="primary" disabled={update.progress !== undefined} onClick={() => void update.install()}><DownloadIcon size={20}/>{t('Install {version}', { version: update.release.version })}</TVButton> : <TVButton id="update-check" onClick={() => void update.check()}>{t('Check for updates')}</TVButton>}
  </div></section>;
}

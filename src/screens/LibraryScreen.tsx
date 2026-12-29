import { useState } from 'react';
import { FolderOpen, LoaderCircle, Plus } from 'lucide-react';
import type { Download, Item } from '../core/types/types.ts';
import { locale, t } from '../core/i18n';
import { mergeViewingHistory } from '../core/continueWatching';
import { clock, type SavedState } from '../stores/store';
import { isNative } from '../core/plugins/native';
import { isTouch } from '../core/device';
import { Card } from '../components/Cards';
import { TVButton } from '../components/TVButton';
import type { WebsiteView, Route } from './types';
import { catalogueModeItem } from './catalogueModeItem';
import { PageTitle } from '../components/PageTitle';
import { Grid } from '../components/Grid';
import { Empty } from '../components/Empty';

const libraryTabs = ['Watchlist', 'History', 'Downloads', 'Personal videos'] as const;

type LibraryTab = typeof libraryTabs[number];

export function LibraryScreen({website, state, records, progress, open, go, addFile, remove, clear, commit}: {
  website: WebsiteView;
  state: SavedState;
  records: Download[];
  progress: Record<string, number>;
  open: (i: Item) => void;
  go: (r: Route) => void;
  addFile: () => void;
  remove: (id: string) => void;
  clear: () => void;
  commit: (change: (s: SavedState) => SavedState) => void
}) {
  const [tab, setTab] = useState<LibraryTab>('History'), [addLink, setAddLink] = useState(false), [link, setLink] = useState(''), [name, setName] = useState(''), [confirmClear, setConfirmClear] = useState(false), [linkError, setLinkError] = useState('');
  const favorites = state.favorites.filter(i => catalogueModeItem(i, state.settings.mode)),
    downloads = records.filter(r => catalogueModeItem(r.item, state.settings.mode));
  const {rows, failed} = website;
  const local = state.history.filter(r => catalogueModeItem(r.item, state.settings.mode));
  const history = mergeViewingHistory(local, rows);
  const custom = [...state.custom, ...records.filter(r => r.id.startsWith('local-')).map(r => ({
    ...r.item,
    stream: r.url
  }))];
  return <div className="page"><PageTitle title={t('Library')}/>
    <div className="library-toolbar" data-focus-group="library-toolbar" data-focus-axis="row">
      <div className="library-tabs">{libraryTabs.map(name => <TVButton key={name} aria-pressed={tab === name}
                                                                       id={`library-${name}`}
                                                                       className={tab === name ? 'active' : ''}
                                                                       onClick={() => {
                                                                         setConfirmClear(false);
                                                                         setTab(name);
                                                                       }}>{({
        Watchlist: t('Watchlist'),
        History: t('History'),
        Downloads: t('Downloads'),
        'Personal videos': t('Personal videos')
      } satisfies Record<LibraryTab, string>)[name]}</TVButton>)}</div>
      {tab === 'History' && local.length > 0 && <TVButton id="clear-history"
                                                          onClick={() => setConfirmClear(true)}>{t('Clear app history')}</TVButton>}{tab === 'Personal videos' &&
      <div className="library-actions"><TVButton id="add-file" onClick={addFile}><FolderOpen/>{t('Add video file')}
      </TVButton><TVButton id="add-link" onClick={() => setAddLink(!addLink)}><Plus/>{t('Add video link')}</TVButton>
      </div>}</div>
    {confirmClear && <div className="inline-confirm" data-focus-group="clear-confirmation" data-focus-axis="row">
      <p>{t('Clear app history, including synced records? Your Rezka account history will remain.')}</p><TVButton
      id="confirm-clear" onClick={() => {
      clear();
      setConfirmClear(false);
    }}>{t('Clear app history')}</TVButton><TVButton id="cancel-clear"
                                                    onClick={() => setConfirmClear(false)}>{t('Keep history')}</TVButton>
    </div>}
    {addLink &&
      <form className="add-link-form" data-focus-group="personal-form" data-focus-axis="column" onSubmit={e => {
        e.preventDefault();
        try {
          const url = new URL(link);
          if (!['https:', 'http:'].includes(url.protocol)) throw new Error();
          commit(s => ({
            ...s,
            custom: [{
              id: `personal-${crypto.randomUUID()}`,
              title: name.trim() || t('Personal video'),
              kind: 'movie',
              genre: t('Personal video'),
              synopsis: t('Your own video link.'),
              stream: url.href
            }, ...s.custom]
          }));
          setAddLink(false);
          setLink('');
          setName('');
          setLinkError('');
        } catch {
          setLinkError(t('Enter a valid video address.'));
        }
      }}><label>{t('Video name')}<input data-focus-id="link-name" value={name} onChange={e => setName(e.target.value)}
                                        placeholder={t('A name you will recognize')}/></label><label>{t('Video address')}<input
        data-focus-id="link-url" value={link} onChange={e => setLink(e.target.value)}
        placeholder={t('Paste a video link')}/></label><TVButton id="link-save"
                                                                 type="submit">{t('Save video')}</TVButton>{linkError &&
        <p>{linkError}</p>}</form>}
    {tab === 'Watchlist' && (favorites.length ? <Grid items={favorites} open={open}/> :
      <Empty title={t('Your watchlist is empty')} caption={t('Add a title to your watchlist from its detail page.')}
             action={t('Explore titles')} onAction={() => go({type: 'browse'})}/>)}
    {tab === 'History' && <>
      {failed && <div className="action-row" role="status"><p>{t('Could not load Rezka history.')}</p>
        <TVButton id="history-retry" onClick={website.refresh}>{t('Try again')}</TVButton></div>}
      {history.length > 0 ? <div className="history-grid">{history.map(({item, record, updatedAt, info, watched}) =>
        <div key={item.id}>
          <Card item={item} id={`history-${item.id}`} watched={watched || record?.completed} record={record}
                onOpen={() => open(item)}/>
          <p className="history-date">
            {record ? (record.completed ? t('Finished watching') : t('Saved at {time}', {time: clock(record.position)})) : watched ? t('Watched') : info || t('Rezka account')}
            <br/>{new Date(updatedAt).toLocaleDateString(locale(), {
            month: 'long',
            day: 'numeric', ...(!record ? {timeZone: 'UTC'} : {})
          })}
          </p>
        </div>)}</div> : !failed &&
        <Empty title={t('No viewing history')} caption={t('Play a title and your viewing history will appear here.')}
               action={t('Browse titles')} onAction={() => go({type: 'browse'})}/>}
    </>}
    {tab === 'Downloads' && <>{Object.entries(progress).map(([id, p]) => <div key={id} className="download-pending">
      <LoaderCircle
        className="spinner"/><span>{t('Saving video')}</span><span>{t('{n} percent', {n: Math.round(p * 100)})}</span>
    </div>)}{downloads.filter(r => !r.id.startsWith('local-')).length ?
      <div className="downloads-grid" data-focus-group="downloads"
           data-focus-axis="grid">{downloads.filter(r => !r.id.startsWith('local-')).map(r => <article key={r.id}
                                                                                                       className="download-card"
                                                                                                       data-focus-context="true">
        <Card item={{...r.item, stream: r.url, page: undefined}} id={`download-${r.id}`} onOpen={() => {
          if (r.state === 'completed') open({
            ...r.item,
            id: `offline-${r.id}`,
            title: r.selection.season ? t('{title}, season {season} episode {episode}', {
              title: r.item.title,
              season: r.selection.season,
              episode: r.selection.episode || ''
            }) : r.item.title,
            stream: r.url,
            page: undefined,
            kind: 'movie',
            isSeries: false,
            seasons: [],
            translators: r.item.translators?.filter(t => t.id === r.selection.translator).map(t => ({
              ...t,
              selected: true
            }))
          });
        }}/>
        <p>{r.state === 'completed' ? t('Available offline') : r.state === 'failed' ? t('Download failed') : t('Downloading. {n} percent', {n: Math.round(r.progress * 100)})}</p>
        <TVButton id={`remove-${r.id}`} onClick={() => remove(r.id)}>{t('Remove download')}</TVButton>
      </article>)}</div> : !Object.keys(progress).length && <Empty title={t('No saved videos')}
                                                                   caption={t('Download a film or episode from its detail page to watch without a connection.')}
                                                                   action={t('Explore titles')}
                                                                   onAction={() => go({type: 'browse'})}/>}</>}
    {tab === 'Personal videos' && (custom.length ? <><Grid items={custom} open={open} prefix="personal"/>
      <div className="personal-removals" data-focus-group="personal-removals" data-focus-axis="grid">{custom.map(i =>
        <TVButton id={`personal-remove-${i.id}`} key={i.id} onClick={() => {
          if (i.id.startsWith('local-') && !isNative) remove(i.id); else commit(s => ({
            ...s,
            custom: s.custom.filter(c => c.id !== i.id)
          }));
        }}>{t('Remove {title}', {title: i.title})}</TVButton>)}</div>
    </> : <Empty title={t('Add personal videos')}
                 caption={isTouch ? t('Add a video link or import a file to watch on this device.') : t('Add a video link or import a file to watch it on the big screen.')}
                 action={t('Add video file')} onAction={addFile}/>)}
  </div>;
}

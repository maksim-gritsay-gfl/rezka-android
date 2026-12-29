import { useEffect, useState } from 'react';
import type { Person } from '../core/types/types.ts';
import { t } from '../core/i18n';
import { TVButton } from '../components/TVButton';
import type { PageProps } from './types';
import { PageTitle } from '../components/PageTitle';
import { Grid } from '../components/Grid';
import { Loading } from '../components/Loading';

export function PersonScreen({source, visible, report, open, go, url}: PageProps & { url: string }) {
  const [person, setPerson] = useState<Person>();
  useEffect(() => {
    let active = true;
    source.person(url).then(async p => ({...p, filmography: await visible(p.filmography)})).then(p => {
      if (active) setPerson(p);
    }).catch(report);
    return () => {
      active = false;
    };
  }, [source, visible, url]);
  return <div className="page">{person ? <>
      <div className="person-heading">{person.image &&
        <img src={person.image} loading="lazy" decoding="async" fetchPriority="low" alt=""/>}<PageTitle
        eyebrow={person.jobs.join(', ')} title={person.name}
        caption={[person.originalName, person.birthDate, ...person.jobs].filter(Boolean).join(', ')}/></div>
      {!!person.careers.length &&
        <div className="chip-row wrap person-careers">{person.careers.map((c, i) => <TVButton key={c.url}
                                                                                              id={`career-${i}`}
                                                                                              onClick={() => go({
                                                                                                type: 'person',
                                                                                                url: c.url
                                                                                              })}>{c.name}</TVButton>)}</div>}
      <h2 className="section-heading">{t('Filmography')}</h2><Grid items={person.filmography} open={open}/></> :
    <Loading/>}</div>;
}

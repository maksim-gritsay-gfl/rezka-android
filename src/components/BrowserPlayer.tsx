import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type Hls from 'hls.js';
import { Captions, ChevronLeft, FastForward, Gauge, LoaderCircle, Pause, Play, Rewind, SkipBack, SkipForward } from 'lucide-react';
import type { Item, Selection, Source } from '../core/types/types.ts';
import { adjacentEpisode, clock, nextEpisode } from '../stores/store';
import { focus } from '../core/focus';
import { locale, t, tn } from '../core/i18n';
import { playbackHeading } from '../core/playbackHeading';
import { TVButton } from './TVButton';
type SettingsSection = 'quality' | 'subtitles' | 'speed';

export function BrowserPlayer({item,selection,source,position,quality,autoplay,onProgress,onClose,onEpisode}:{item:Item;selection:Selection;source:Source;position:number;quality:string;autoplay:boolean;onProgress:(position:number,duration:number,force:boolean)=>void;onClose:()=>void;onEpisode:(selection:Selection)=>void}) {
  const video=useRef<HTMLVideoElement>(null),initialPosition=useRef(position),sourceIndex=useRef(0);
  const [stream,setStream]=useState(source.streams.find(s=>s.quality===quality)||source.streams[0]);
  const [playing,setPlaying]=useState(false),[time,setTime]=useState(position),[duration,setDuration]=useState(0),[error,setError]=useState(''),[controls,setControls]=useState(true),[settingsSection,setSettingsSection]=useState<SettingsSection>(),[speed,setSpeed]=useState(1),[countdown,setCountdown]=useState<number>(),[buffering,setBuffering]=useState(true);
  const progressRef=useRef(onProgress);progressRef.current=onProgress;
  const closeRef=useRef(onClose);closeRef.current=onClose;
  const [subtitle,setSubtitle]=useState(source.subtitles.find(track=>track.language===source.defaultSubtitle||track.label===source.defaultSubtitle)?.label||'Off');
  const next=nextEpisode(item,selection),lastInput=useRef(Date.now()),restorePlaying=useRef(true);
  const previous = adjacentEpisode(item, selection, 'previous');
  const heading = playbackHeading(item, selection);
  const settingsAnchor = useRef('player-toggle');
  const overlayVisible = controls || !!settingsSection || !!error || countdown !== undefined;
  const seekDuration = Number.isFinite(duration) && duration > 0 ? duration : 0;
  const flush=()=>{const v=video.current;if(v)progressRef.current(v.currentTime,v.duration,true);};
  const reveal=()=>{lastInput.current=Date.now();setControls(true);};
  useEffect(()=>{
    const v=video.current!;let hls:Hls|undefined;let disposed=false;
    const urls=[stream.url,...stream.alternatives];sourceIndex.current=0;setError('');
    const load=async()=>{
      hls?.destroy();const url=urls[sourceIndex.current];
      if(/\.m3u8(?:\?|$)/i.test(url)) {
        try {
          const HlsPlayer=(await import('hls.js')).default;
          if(disposed)return;
          if(HlsPlayer.isSupported()) {hls=new HlsPlayer();hls.loadSource(url);hls.attachMedia(v);hls.on(HlsPlayer.Events.ERROR,(_,data)=>{if(data.fatal)failure();});return;}
        } catch { if(disposed)return; }
      }
      v.src=url;
    };
    const failure=()=>{if(disposed)return;if(sourceIndex.current+1<urls.length){initialPosition.current=v.currentTime||initialPosition.current;sourceIndex.current++;load();}else{setBuffering(false);setError(t('This video could not be played. Try another quality or return to the title.'));}};
    const loaded=()=>{v.currentTime=Math.min(initialPosition.current,Math.max(0,v.duration-1));setDuration(v.duration);v.playbackRate=speed;if(restorePlaying.current)v.play().catch(()=>{setPlaying(false);reveal();});};
    v.addEventListener('loadedmetadata',loaded);v.addEventListener('error',failure);load();
    return ()=>{disposed=true;progressRef.current(v.currentTime,v.duration,true);v.pause();hls?.destroy();v.removeEventListener('loadedmetadata',loaded);v.removeEventListener('error',failure);v.removeAttribute('src');v.load();};
  },[stream]);
  useEffect(()=>{
    const v=video.current!;let lastSave=Date.now();const timer=setInterval(()=>{if(Date.now()-lastSave>=5000){progressRef.current(v.currentTime,v.duration,false);lastSave=Date.now();}if(v.paused||settingsSection||Date.now()-lastInput.current<5000)return;setControls(false);},1000);
    const lifecycle=()=>{if(document.hidden){flush();v.pause();setCountdown(undefined);}};
    const key=(event:KeyboardEvent)=>{
      reveal();
      if (event.key === 'Enter' && !overlayVisible) {
        event.preventDefault();
        settingsAnchor.current = 'player-toggle';
        return;
      }
      if(event.key==='MediaPlayPause'||(event.key===' '&&!(event.target instanceof HTMLElement&&event.target.closest('button,input')))){event.preventDefault();v.paused?v.play().catch(()=>{}):v.pause();}
      if (event.key === 'MediaFastForward' || event.key === 'MediaRewind') {
        event.preventDefault();
        skip(event.key === 'MediaFastForward' ? 10 : -10);
      }
      if (['Escape', 'BrowserBack', 'GoBack'].includes(event.key)) {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (settingsSection) setSettingsSection(undefined);
        else { flush(); closeRef.current(); }
      }
    };
    window.addEventListener('keydown',key,true);window.addEventListener('pagehide',flush);document.addEventListener('visibilitychange',lifecycle);
    return ()=>{clearInterval(timer);window.removeEventListener('keydown',key,true);window.removeEventListener('pagehide',flush);document.removeEventListener('visibilitychange',lifecycle);};
  },[settingsSection, overlayVisible, seekDuration]);
  useEffect(() => {
    if (!overlayVisible) return;
    const initialOption = settingsSection === 'quality' ? `quality-${stream.quality}`
      : settingsSection === 'speed' ? `speed-${speed}`
      : settingsSection === 'subtitles' ? 'subtitle-0'
      : settingsAnchor.current;
    focus(initialOption);
  }, [settingsSection, overlayVisible]);
  useEffect(()=>{if(video.current)video.current.playbackRate=speed;},[speed,stream]);
  useEffect(()=>{const tracks=video.current?.textTracks;if(tracks)for(const track of tracks)track.mode=track.label===subtitle?'showing':'disabled';},[subtitle,stream]);
  useEffect(()=>{if(countdown===undefined)return;if(countdown===0){if(next)onEpisode(next);return;}const timer=setTimeout(()=>setCountdown(countdown-1),1000);return ()=>clearTimeout(timer);},[countdown]);
  const seek = (seconds: number) => {
    const v = video.current;
    if (!v || !seekDuration) return;
    v.currentTime = Math.max(0, Math.min(seekDuration, seconds));
    setTime(v.currentTime);
    progressRef.current(v.currentTime, v.duration, false);
    reveal();
  };
  const skip = (seconds: number) => seek((video.current?.currentTime ?? 0) + seconds);
  const openSettings = (section: SettingsSection) => {
    settingsAnchor.current = `player-${section}`;
    reveal();
    setSettingsSection(section);
  };
  const closeSettings = () => { reveal(); setSettingsSection(undefined); };
  const selectEpisode = (episode: Selection) => { flush(); onEpisode(episode); };
  const settingsTitle = settingsSection === 'quality' ? t('Video quality')
    : settingsSection === 'subtitles' ? t('Subtitles') : t('Playback speed');

  return <div className="player" data-focus-scope="active" onPointerMove={event => {
    if (event.pointerType === 'mouse') reveal();
  }}>
    <video ref={video} onClick={reveal} onTimeUpdate={()=>setTime(video.current?.currentTime||0)} onPlay={()=>setPlaying(true)} onPause={()=>{setPlaying(false);flush();}} onEnded={()=>{flush();setBuffering(false);if(autoplay&&next)setCountdown(5);else reveal();}} onLoadStart={()=>setBuffering(true)} onWaiting={()=>setBuffering(true)} onSeeking={()=>setBuffering(true)} onSeeked={()=>setBuffering(false)} onCanPlay={()=>setBuffering(false)} onPlaying={()=>setBuffering(false)} playsInline>
      {source.subtitles.map(track=><track key={track.url} src={track.url} kind="subtitles" label={track.label} srcLang={track.language} default={track.language===source.defaultSubtitle||track.label===source.defaultSubtitle}/>)}
    </video>
    {buffering&&!error&&<div className="player-buffering" role="status" aria-label={t('Loading video')}><LoaderCircle className="spinner" size={64} strokeWidth={1.6}/></div>}
    <div className={`player-ui ${overlayVisible ? 'visible' : ''}`} inert={!overlayVisible || !!settingsSection}>
      <div className="player-back"><TVButton id="player-back" aria-label={t('Back to title')} onClick={() => { flush(); onClose(); }}><ChevronLeft /></TVButton></div>
      {error && <div className="player-error"><h2>{t('Playback needs attention')}</h2><p>{error}</p><TVButton id="player-retry" onClick={() => { initialPosition.current=time;setStream({...stream}); }}>{t('Retry video')}</TVButton></div>}
      <div className="player-bottom" onClick={reveal}>
        <div className="player-heading">
          <h2>{heading.title}</h2>
          {heading.metadata && <p>{heading.metadata}</p>}
        </div>
        <div className="player-actions" data-focus-group="player-transport" data-focus-down={seekDuration ? 'player-timeline' : 'player-options'}>
          <TVButton id="player-toggle" data-focus-default="true" aria-label={playing ? t('Pause') : t('Play')} onClick={() => {
            const v = video.current!;
            if (v.paused) v.play().catch(() => setError(t('Press Play to start the video.')));
            else v.pause();
          }}>{playing ? <Pause /> : <Play />}</TVButton>
          <TVButton id="player-rewind" aria-label={t('Back ten seconds')} onClick={() => skip(-10)}><Rewind /></TVButton>
          <TVButton id="player-forward" aria-label={t('Forward ten seconds')} onClick={() => skip(10)}><FastForward /></TVButton>
          {selection.episode && <>
            <TVButton id="player-previous" disabled={!previous} aria-label={t('Previous episode')} onClick={() => previous && selectEpisode(previous)}><SkipBack /></TVButton>
            <TVButton id="player-next" disabled={!next} aria-label={t('Next episode')} onClick={() => next && selectEpisode(next)}><SkipForward /></TVButton>
          </>}
        </div>
        <div className="player-timeline" data-focus-group="player-timeline" data-focus-up="player-transport" data-focus-down="player-options">
          <input className="timeline" type="range" min={0} max={seekDuration} step="any" value={seekDuration ? Math.min(time, seekDuration) : 0}
                 aria-label={t('Seek video')} aria-valuetext={`${clock(time)} / ${clock(seekDuration)}`}
                 data-focus-id="player-seek" disabled={!seekDuration}
                 style={{'--played': `${seekDuration ? Math.min(time / seekDuration, 1) * 100 : 0}%`} as CSSProperties}
                 onChange={event => seek(event.currentTarget.valueAsNumber)}
                 onKeyDown={event => {
                   if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
                     event.preventDefault();
                     skip(event.key === 'ArrowLeft' ? -10 : 10);
                   }
                 }} />
        </div>
        <div className="player-options">
          <div className="player-actions" data-focus-group="player-options" data-focus-up={seekDuration ? 'player-timeline' : 'player-transport'}>
            <TVButton id="player-subtitles" aria-label={t('Subtitles')} onClick={() => openSettings('subtitles')}><Captions /></TVButton>
            <TVButton id="player-quality" aria-label={t('Video quality')} onClick={() => openSettings('quality')}>HQ</TVButton>
            <TVButton id="player-speed" aria-label={t('Playback speed')} onClick={() => openSettings('speed')}><Gauge /></TVButton>
          </div>
          <span className="player-time">{clock(time)} / {clock(seekDuration)}</span>
        </div>
      </div>
    </div>
    {settingsSection && <div className="player-settings-backdrop" onClick={closeSettings}>
      <section className="player-settings" data-focus-scope="active" role="dialog" aria-modal="true" aria-label={settingsTitle} onClick={event => event.stopPropagation()}>
        <h2>{settingsTitle}</h2>
        <div className="player-settings-choices" data-focus-group="player-settings" data-focus-axis="column">
          {settingsSection==='quality'&&source.streams.map(s=><TVButton id={`quality-${s.quality}`} key={s.quality} aria-pressed={s.quality===stream.quality} onClick={() => {
            if (s !== stream) {
              initialPosition.current = video.current!.currentTime;
              restorePlaying.current = !video.current!.paused;
              setStream(s);
            }
            closeSettings();
          }}>{s.quality}</TVButton>)}
          {settingsSection==='subtitles'&&['Off',...source.subtitles.map(track=>track.label)].map((label,i)=><TVButton id={`subtitle-${i}`} key={label} aria-pressed={subtitle===label} onClick={() => { setSubtitle(label); closeSettings(); }}>{label==='Off'?t('Off'):label}</TVButton>)}
          {settingsSection==='speed'&&[.5,.75,1,1.25,1.5,2].map(value=><TVButton id={`speed-${value}`} key={value} aria-pressed={speed===value} onClick={() => { setSpeed(value); closeSettings(); }}>{value===1?t('Normal'):t('{speed} times',{speed:value.toLocaleString(locale())})}</TVButton>)}
          <TVButton id="settings-close" onClick={closeSettings}>{t('Close')}</TVButton>
        </div>
      </section>
    </div>}
    {countdown!==undefined&&next&&<div className="next-episode"><p>{tn(countdown,'Next episode in {n} second','Next episode in {n} seconds')}</p><h2>{t('Season {season}, episode {episode}',{season:next.season||'',episode:next.episode||''})}</h2><TVButton id="next-now" onClick={()=>onEpisode(next)}>{t('Play now')}</TVButton><TVButton id="next-cancel" onClick={()=>{setCountdown(undefined);reveal();}}>{t('Stay here')}</TVButton></div>}
  </div>;
}

import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { BrowserPlayer } from '../src/components/BrowserPlayer';
import { demoItems } from '../src/core/demo';

let root: Root;

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  vi.spyOn(HTMLMediaElement.prototype, 'paused', 'get').mockReturnValue(false);
  vi.stubGlobal('CSS', { escape: (id: string) => id });
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  document.body.innerHTML = '<div id="player-test"></div>';
  root = createRoot(document.getElementById('player-test')!);
});

afterEach(async () => {
  await act(async () => root.unmount());
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function openPlayer(episode: string) {
  const onEpisode = vi.fn();
  await act(async () => root.render(createElement(BrowserPlayer, {
    item: demoItems[0],
    selection: { season: '1', episode, translator: 'original' },
    source: { streams: [{ url: '/preview.mp4', quality: '720p', alternatives: [] }], subtitles: [], headers: {} },
    position: 0,
    quality: '720p',
    autoplay: false,
    onClose: vi.fn(),
    onProgress: vi.fn(),
    onEpisode
  })));
  return onEpisode;
}

function control(id: string) {
  return document.querySelector<HTMLButtonElement>(`[data-focus-id="${id}"]`)!;
}

it('reveals the controls on a video click after they auto-hide, without pausing', async () => {
  await openPlayer('1');
  const overlay = document.querySelector('.player-ui')!;
  const video = document.querySelector('video')!;

  await act(async () => vi.advanceTimersByTime(6000));
  expect(overlay.classList.contains('visible')).toBe(false);
  await act(async () => video.click());
  expect(overlay.classList.contains('visible')).toBe(true);
  expect(video.pause).not.toHaveBeenCalled();
  expect(video.play).not.toHaveBeenCalled();

  await act(async () => control('player-quality').click());
  expect(document.querySelector('[role="dialog"]')?.getAttribute('aria-label')).toBe('Video quality');
  await act(async () => control('quality-720p').click());
  expect(document.querySelector('[role="dialog"]')).toBeNull();
  expect(document.activeElement).toBe(control('player-quality'));
});

it('skips between seasons and disables the previous control on the first episode', async () => {
  const firstEpisode = await openPlayer('1');
  expect(control('player-previous').disabled).toBe(true);
  await act(async () => control('player-next').click());
  expect(firstEpisode).toHaveBeenCalledWith({ season: '1', episode: '2', translator: 'original' });

  const lastEpisodeOfSeason = await openPlayer('2');
  await act(async () => control('player-next').click());
  expect(lastEpisodeOfSeason).toHaveBeenCalledWith({ season: '2', episode: '1', translator: 'original' });
});

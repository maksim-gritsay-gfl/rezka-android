import type { Item, Settings } from '../core/types/types.ts';

export function catalogueModeItem(item: Item, mode: Settings['mode']) {
  return mode === 'demo' ? item.id.startsWith('preview-') || !item.page : !item.id.startsWith('preview-');
}

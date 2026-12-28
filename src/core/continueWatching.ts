import type { Item, WatchRecord } from './types/types.ts';

export interface WebsiteEntry { item: Item; updatedAt: number; info?: string; watched?: boolean }
interface ContinueEntry extends WebsiteEntry { record?: WatchRecord }

export function mergeContinueWatching(local: WatchRecord[], remote: WebsiteEntry[]) {
  return mergeViewingHistory(local, remote, 'continue');
}

export function mergeViewingHistory(local: WatchRecord[], remote: WebsiteEntry[], view: 'history' | 'continue' = 'history'): ContinueEntry[] {
  const latest = new Map<string, WatchRecord>();
  for (const record of local) {
    const previous = latest.get(record.item.id);
    if (!previous || previous.updatedAt < record.updatedAt) latest.set(record.item.id, record);
  }

  const result = new Map<string, ContinueEntry>();
  for (const record of latest.values()) {
    if (view === 'history' || (!record.completed && record.position > 0)) {
      result.set(record.item.id, {item: record.item, updatedAt: record.updatedAt, record});
    }
  }
  for (const row of remote) {
    const id = row.item.id;
    const existing = result.get(id);
    // Keep the precise local position even if the website shows a later visit.
    // A newer completion on this device hides older website saves.
    if ((existing?.updatedAt ?? latest.get(id)?.updatedAt ?? -1) >= row.updatedAt) continue;
    if (view === 'continue' && row.watched && !existing?.record) continue;
    result.set(id, existing?.record && !existing.record.completed && existing.record.position > 0 ? {...existing, updatedAt: row.updatedAt} : row);
  }
  return [...result.values()].sort((a, b) => b.updatedAt - a.updatedAt);
}

import type { Item, Kind, Settings } from '../core/types/types.ts';
import type { ContentSource } from '../core/source';
import type { useWebsiteHistory } from '../hooks/useWebsiteHistory';

export type Route = {
  type: 'home' | 'search' | 'library' | 'settings' | 'collections' | 'categories' | 'browse' | 'detail' | 'person';
  item?: Item;
  path?: string;
  name?: string;
  url?: string;
  categoryKind?: Kind
};

export interface PageProps {
  source: ContentSource;
  visible: (items: Item[]) => Promise<Item[]>;
  report: (e: unknown) => void;
  open: (item: Item) => void;
  go: (route: Route) => void;
  settings: Settings;
  audioChoices: Record<string, string>;
  rememberAudio: (item: Item, translator: string) => void
}

export type WebsiteView = ReturnType<typeof useWebsiteHistory>;

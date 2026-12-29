import type { Item } from '../core/types/types.ts';
import { Card } from './Cards';

export function Grid({items, open, prefix = 'grid'}: { items: Item[]; open: (item: Item) => void; prefix?: string }) {
  return <div className="media-grid" data-focus-group={prefix} data-focus-axis="grid">{items.map(item => <Card
    key={item.id} item={item} id={`${prefix}-${item.id}`} onOpen={() => open(item)} poster/>)}</div>;
}

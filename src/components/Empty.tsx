import { Tv } from 'lucide-react';
import { TVButton } from './TVButton';

export function Empty({title, caption, action, onAction}: {
  title: string;
  caption: string;
  action?: string;
  onAction?: () => void
}) {
  return <div className="empty-state"><Tv size={48}/><h2>{title}</h2><p>{caption}</p>{action &&
    <TVButton id="empty-action" onClick={onAction}>{action}</TVButton>}</div>;
}

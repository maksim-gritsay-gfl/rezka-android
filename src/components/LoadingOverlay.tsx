import { LoaderCircle, type Film } from 'lucide-react';

export function LoadingOverlay({icon: Icon, title, caption}: { icon: typeof Film; title: string; caption: string }) {
  return <div className="loading-overlay" data-focus-id="blocking-loader" data-focus-scope="active" tabIndex={-1}
              role="status" aria-live="polite" aria-busy="true">
    <div className="loading-card"><span className="loading-icon"><Icon size={26}/></span><LoaderCircle
      className="spinner loading-spinner" size={28}/><strong>{title}</strong><span
      className="loading-caption">{caption}</span></div>
  </div>;
}

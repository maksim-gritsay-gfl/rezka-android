import { LoaderCircle } from 'lucide-react';
import { t } from '../core/i18n';

export function Loading() {
  return <div className="loading"><LoaderCircle className="spinner"/><span>{t('Loading titles')}</span></div>;
}

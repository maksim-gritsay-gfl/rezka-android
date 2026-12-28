import { t } from './i18n';
export class VerificationRequired extends Error {
  constructor(public url: string) { super(t('Complete website verification to load the catalogue.')); }
}
export { isChallenge } from './isChallenge';

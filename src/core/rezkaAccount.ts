import { normalizeMirror } from './mirrors';
import { isNative, TV } from './plugins/native';
import { t } from './i18n';
import { VerificationRequired } from './challenge';

export async function rezkaAccount(
  mirror: string,
  input?: { login: string; password: string } | 'logout'
): Promise<boolean> {
  const url = normalizeMirror(mirror);
  const action = !input ? 'status' : input === 'logout' ? 'logout' : 'login';
  let body: string | undefined;
  if (input && input !== 'logout') {
    const { login, password } = input;
    if (!login.trim() || !password) {
      throw new Error(t('Sign-in failed. Check your login and password.'));
    }
    body = new URLSearchParams({
      login_name: login.trim(),
      login_password: password,
      login_not_save: '0',
    }).toString();
  }

  let response: Awaited<ReturnType<typeof TV.account>>;
  try {
    if (isNative) {
      response = await TV.account({ url, action, body });
    } else {
      const result = await fetch(`/api/rezka?url=${encodeURIComponent(url)}`, {
        method: 'POST', body, redirect: 'error',
        headers: { 'X-Rezka-Account': action, 'Content-Type': 'application/x-www-form-urlencoded' },
      });
      if (!result.ok) throw new Error();
      response = await result.json();
    }
    if (typeof response?.signedIn !== 'boolean' || (action === 'logout' && response.signedIn)) throw new Error();
  } catch {
    throw new Error(t('Could not update the Rezka session.'));
  }

  if (response.challenge === true) {
    throw new VerificationRequired(url);
  }

  const signedIn = response.signedIn === true;
  if (action === 'login' && !signedIn) {
    throw new Error(t('Sign-in failed. Check your login and password.'));
  }

  if (action !== 'status') {
    try { localStorage.removeItem('rezka.collections.index.v1:' + new URL(url).host); } catch { /* Optional cache */ }
  }
  return signedIn;
}

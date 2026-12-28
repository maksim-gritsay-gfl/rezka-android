import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { RezkaAccount } from '../src/components/RezkaAccount';

it('signs in and out from Settings without keeping a password in the form', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true);
  const fetch = vi.fn(async (_url:string, options:RequestInit) => {
    const action = new Headers(options.headers).get('X-Rezka-Account');
    return Response.json({signedIn:action==='login'});
  });
  vi.stubGlobal('fetch',fetch);
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const report = vi.fn(), onChange = vi.fn();
  try {
    await act(async () => root.render(createElement(RezkaAccount,{mirror:'https://example.org/',report,onChange})));
    const fill = (id:string, value:string) => {
      const field = container.querySelector<HTMLInputElement>(`[data-focus-id="rezka-${id}"]`)!;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(field,value);
      field.dispatchEvent(new Event('input',{bubbles:true}));
    };
    await act(async () => { fill('login','demo'); fill('password','sample'); });
    const submit = () => act(async () => { container.querySelector('button')!.click(); });
    await submit();
    expect(report).not.toHaveBeenCalled();
    expect(container.textContent).toContain('Sign out');
    expect(container.querySelector('input[type=password]')).toBeNull();
    await submit();
    expect(container.querySelector<HTMLInputElement>('input[type=password]')?.value).toBe('');
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(fetch.mock.calls.map(([,options])=>options.body)).toEqual([
      undefined, 'login_name=demo&login_password=sample&login_not_save=0', undefined
    ]);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

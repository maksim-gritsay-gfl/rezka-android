import { describe, expect, it, vi, beforeEach } from 'vitest';
import { rezkaAccount } from '../src/core/rezkaAccount';
import { TV } from '../src/core/plugins/native';

import { VerificationRequired } from '../src/core/challenge';
vi.mock('../src/core/plugins/native', () => ({
  isNative: true,
  TV: {
    account: vi.fn(),
  },
}));

describe('rezkaAccount', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('should call TV.account with correct parameters for status check', async () => {
    const mockUrl = 'https://example.com/';
    const mockResponse = { signedIn: true };
    vi.mocked(TV.account).mockResolvedValue(mockResponse);

    const result = await rezkaAccount(mockUrl);
    expect(result).toBe(true);
    expect(vi.mocked(TV.account)).toHaveBeenCalledWith({ url: mockUrl, action: 'status', body: undefined });
  });

  it('should call TV.account with correct parameters for login', async () => {
    const mockUrl = 'https://example.com/';
    const mockInput = { login: ' user ', password: 'p&ss +' };
    const mockResponse = { signedIn: true };
    vi.mocked(TV.account).mockResolvedValue(mockResponse);

    const result = await rezkaAccount(mockUrl, mockInput);
    expect(result).toBe(true);
    expect(vi.mocked(TV.account)).toHaveBeenCalledWith({
      url: mockUrl,
      action: 'login',
      body: 'login_name=user&login_password=p%26ss+%2B&login_not_save=0',
    });
  });

  it('should call TV.account with correct parameters for logout', async () => {
    const mockUrl = 'https://example.com/';
    const mockResponse = { signedIn: false };
    vi.mocked(TV.account).mockResolvedValue(mockResponse);

    const result = await rezkaAccount(mockUrl, 'logout');
    expect(result).toBe(false);
    expect(vi.mocked(TV.account)).toHaveBeenCalledWith({ url: mockUrl, action: 'logout', body: undefined });
  });

  it('should throw an error for invalid login/password', async () => {
    const mockUrl = 'https://example.com/';
    await expect(rezkaAccount(mockUrl, { login: '', password: 'pass' })).rejects.toThrow('Sign-in failed. Check your login and password.');
  });

  it('should throw VerificationRequired when challenge is true', async () => {
    const mockUrl = 'https://example.com/';
    const mockResponse = { signedIn:false, challenge: true };
    vi.mocked(TV.account).mockResolvedValue(mockResponse);

    await expect(rezkaAccount(mockUrl, { login: 'user', password: 'pass' })).rejects.toThrow(VerificationRequired);
    expect(TV.account).toHaveBeenCalledTimes(1);
  });

  it('should throw an error for failed login', async () => {
    const mockUrl = 'https://example.com/';
    const mockResponse = { signedIn: false };
    vi.mocked(TV.account).mockResolvedValue(mockResponse);

    await expect(rezkaAccount(mockUrl, { login: 'user', password: 'pass' })).rejects.toThrow('Sign-in failed. Check your login and password.');
  });

  it('rejects insecure mirrors before sending credentials', async () => {
    const mockUrl = 'http://example.com';
    await expect(rezkaAccount(mockUrl, { login:'user', password:'demo' })).rejects.toThrow();
    expect(TV.account).not.toHaveBeenCalled();
  });
});

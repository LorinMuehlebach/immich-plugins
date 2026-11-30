import { describe, expect, it } from 'vitest';
import { detectPlatform, installHelp } from './platform.ts';

const UA = {
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1',
  ipad: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15',
  android: 'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
  chrome: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
  edge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0',
  firefox: 'Mozilla/5.0 (X11; Linux x86_64; rv:145.0) Gecko/20100101 Firefox/145.0',
  safari: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15',
};

describe('detectPlatform', () => {
  it('tells the platforms apart', () => {
    expect(detectPlatform(UA.iphone)).toBe('ios');
    expect(detectPlatform(UA.ipad, 5)).toBe('ios');
    expect(detectPlatform(UA.safari, 0)).toBe('desktop-safari');
    expect(detectPlatform(UA.android)).toBe('android');
    expect(detectPlatform(UA.chrome)).toBe('desktop-chromium');
    expect(detectPlatform(UA.edge)).toBe('desktop-chromium');
    expect(detectPlatform(UA.firefox)).toBe('desktop-firefox');
    expect(detectPlatform('curl/8')).toBe('other');
  });
});

describe('installHelp', () => {
  const base = { secure: true, installed: false, canPrompt: false };
  it('says when it is already installed, before anything else', () => {
    expect(installHelp('ios', { ...base, installed: true, secure: false })).toEqual({ kind: 'installed' });
  });
  it('asks for HTTPS on a plain-HTTP page', () => {
    expect(installHelp('android', { ...base, secure: false, canPrompt: true })).toEqual({ kind: 'needs-https' });
  });
  it('offers the browser prompt when there is one', () => {
    expect(installHelp('desktop-chromium', { ...base, canPrompt: true })).toEqual({ kind: 'prompt' });
  });
  it('gives steps per platform', () => {
    for (const p of ['ios', 'android', 'desktop-chromium', 'desktop-safari', 'other'] as const) {
      const help = installHelp(p, base);
      expect(help.kind).toBe('steps');
    }
    expect(installHelp('desktop-firefox', base).kind).toBe('unsupported');
  });
});

import { describe, expect, it } from 'vitest';
import { androidChromeIntentUrl, detectInAppBrowser } from '@/lib/in-app-browser';

const UA = {
  whatsappAndroid:
    'Mozilla/5.0 (Linux; Android 13; SM-A135F Build/TP1A.220624.014; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.6099.144 Mobile Safari/537.36 WhatsApp/2.23.20.0',
  messengerAndroid:
    'Mozilla/5.0 (Linux; Android 12; Infinix X669 Build/SP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/119.0 Mobile Safari/537.36 [FB_IAB/MESSENGER;FBAV/430.0.0.37.109;]',
  facebookAndroid:
    'Mozilla/5.0 (Linux; Android 11; Redmi Note 9 Build/RP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/118.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/440.0.0.30.109;]',
  instagramAndroid:
    'Mozilla/5.0 (Linux; Android 13; Pixel 6 Build/TQ3A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0 Mobile Safari/537.36 Instagram 310.0.0.37.109 Android',
  facebookIos:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/21B74 [FBAN/FBIOS;FBAV/440.0.0.30.109;FBBV/500;FBDV/iPhone14,2;FBMD/iPhone;FBSN/iOS;FBSV/17.1;FBSS/3;FBID/phone;FBLC/en_US]',
  instagramIos:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/21B74 Instagram 310.1.0.30.109 (iPhone14,2; iOS 17_1; en_US; en; scale=3.00)',
  // An unknown webview host: no brand token at all.
  unknownIosWebview:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
  chromeAndroid:
    'Mozilla/5.0 (Linux; Android 13; SM-A135F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
  safariIos:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Mobile/15E148 Safari/604.1',
  chromeIos:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0.6099.119 Mobile/15E148 Safari/604.1',
  desktop:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
};

describe('detectInAppBrowser', () => {
  it.each([
    ['whatsappAndroid', 'WhatsApp', 'android'],
    ['messengerAndroid', 'Messenger', 'android'],
    ['facebookAndroid', 'Facebook', 'android'],
    ['instagramAndroid', 'Instagram', 'android'],
    ['facebookIos', 'Facebook', 'ios'],
    ['instagramIos', 'Instagram', 'ios'],
  ] as const)('%s is an in-app browser', (key, app, platform) => {
    expect(detectInAppBrowser(UA[key])).toEqual({ inApp: true, app, platform });
  });

  it('flags unknown iOS webviews (no Safari token)', () => {
    expect(detectInAppBrowser(UA.unknownIosWebview)).toMatchObject({ inApp: true, platform: 'ios' });
  });

  it.each(['chromeAndroid', 'safariIos', 'chromeIos', 'desktop'] as const)('%s is a real browser', (key) => {
    expect(detectInAppBrowser(UA[key]).inApp).toBe(false);
  });

  it('handles an empty user agent', () => {
    expect(detectInAppBrowser('').inApp).toBe(false);
    expect(detectInAppBrowser(undefined).inApp).toBe(false);
  });

  it('builds an Android intent:// link to Chrome for the same URL', () => {
    expect(androidChromeIntentUrl('https://progressly-app.vercel.app/invite/ABC234?d=3&n=Zayed')).toBe(
      'intent://progressly-app.vercel.app/invite/ABC234?d=3&n=Zayed#Intent;scheme=https;package=com.android.chrome;end'
    );
  });
});

import { describe, expect, it } from 'vitest';
import { filePickerAvailable } from './native';

describe('filePickerAvailable (fork)', () => {
  it('is off in a plain Android WebView such as the kitchen frame kiosk', () => {
    expect(filePickerAvailable('Mozilla/5.0 (Linux; Android 8.1.0; Frame Build/OPM8; wv) AppleWebKit/537.36 Chrome/106.0.5249.126 Safari/537.36')).toBe(false);
  });

  it('is on in Chrome on a phone, on desktops and in the Beacon Android shell', () => {
    expect(filePickerAvailable('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36')).toBe(true);
    expect(filePickerAvailable('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15')).toBe(true);
    expect(filePickerAvailable('Mozilla/5.0 (Linux; Android 14; wv) Chrome/131.0 BeaconAndroidShell')).toBe(true);
  });
});

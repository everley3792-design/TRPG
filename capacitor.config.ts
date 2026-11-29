import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.arcana.livingacademy',
  appName: 'ARCANA',
  webDir: 'dist',
  backgroundColor: '#171820',
  android: {
    // Saves and content are local; no cleartext or mixed content is ever needed.
    allowMixedContent: false,
    captureInput: false,
    webContentsDebuggingEnabled: false,
  },
};

export default config;

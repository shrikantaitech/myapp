import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.kryacha.myapp',
  appName: 'ShrikantAI Growth OS',
  server: { androidScheme: 'http', cleartext: true },
  webDir: 'dist'
};

export default config;

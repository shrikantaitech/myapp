import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.kryacha.myapp',
  appName: 'myapp',
  server: { androidScheme: 'http', cleartext: true },
  webDir: 'dist'
};

export default config;

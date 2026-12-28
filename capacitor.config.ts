import type { CapacitorConfig } from '@capacitor/cli';
const config: CapacitorConfig = {
  appId: 'app.rezka.tv', appName: 'Rezka', webDir: 'dist',
  // The bridge includes plugin arguments in debug logs, including login forms.
  android: { loggingBehavior: 'none', backgroundColor: '#101114', allowMixedContent: false },
};
export default config;

import { existsSync } from 'node:fs';
import type { ExpoConfig } from 'expo/config';

/**
 * Real Firebase config (git-ignored) when the founder has added it; otherwise a
 * fake `demo-anvaddya` config that only works against the local emulators.
 */
const googleServicesFile = existsSync('./google-services.json')
  ? './google-services.json'
  : './google-services.demo.json';

const isDev = process.env.APP_VARIANT !== 'production';

const config: ExpoConfig = {
  name: 'Anvaddya Farms',
  slug: 'anvaddya-farms',
  scheme: 'anvaddya',
  version: '0.1.0',
  orientation: 'portrait',
  userInterfaceStyle: 'light',
  platforms: ['android'],
  android: {
    package: 'in.anvaddya.app',
    googleServicesFile,
  },
  plugins: [
    'expo-router',
    'expo-font',
    'expo-status-bar',
    'expo-splash-screen',
    '@react-native-firebase/app',
    '@react-native-firebase/auth',
    '@react-native-firebase/messaging',
    '@react-native-google-signin/google-signin',
    [
      'expo-build-properties',
      {
        // The emulators on 10.0.2.2 speak plain HTTP; only dev builds allow it.
        android: { usesCleartextTraffic: isDev },
      },
    ],
  ],
  experiments: { typedRoutes: true },
  extra: { usingDemoFirebase: googleServicesFile.endsWith('.demo.json') },
};

export default config;

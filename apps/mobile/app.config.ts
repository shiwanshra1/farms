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

/** packages/tokens leaf[600] and cream[100]: config files cannot import the TS tokens package. */
const BRAND = { leaf: '#3B712D', cream: '#FBF7EE' };

const config: ExpoConfig = {
  name: 'Anvaddya Farms',
  slug: 'anvaddya-farms',
  scheme: 'anvaddya',
  version: '0.3.0',
  orientation: 'portrait',
  userInterfaceStyle: 'light',
  icon: './assets/brand/icon.png',
  platforms: ['android'],
  android: {
    package: 'in.anvaddya.app',
    versionCode: 4,
    // Android 14+ predictive back: the screen previews where back will go as the thumb drags.
    predictiveBackGestureEnabled: true,
    adaptiveIcon: {
      foregroundImage: './assets/brand/adaptive-icon.png',
      backgroundColor: BRAND.leaf,
    },
    googleServicesFile,
  },
  plugins: [
    './plugins/withReleaseSigning',
    // Home-screen widget (free library, no service): 2x2 crop card, redrawn every 30 min and when Home opens.
    [
      'react-native-android-widget',
      {
        widgets: [
          {
            name: 'CropCard',
            label: 'Anvaddya crop',
            description: 'Your crop, today\'s weather and the plant.',
            minWidth: '110dp',
            minHeight: '110dp',
            targetCellWidth: 2,
            targetCellHeight: 2,
            resizeMode: 'horizontal|vertical',
            widgetCategory: 'home_screen',
            updatePeriodMillis: 1800000,
          },
        ],
      },
    ],
    'expo-router',
    'expo-font',
    'expo-status-bar',
    [
      'expo-splash-screen',
      {
        image: './assets/brand/splash.png',
        imageWidth: 220,
        resizeMode: 'contain',
        backgroundColor: BRAND.cream,
      },
    ],
    '@react-native-firebase/app',
    '@react-native-firebase/auth',
    '@react-native-firebase/messaging',
    '@react-native-google-signin/google-signin',
    '@maplibre/maplibre-react-native',
    // A10 stage alerts: local notifications only (no push server here; FCM stays in messaging).
    'expo-notifications',
    // U11 voice navigation: the phone's own recogniser; audio never reaches our servers.
    [
      'expo-speech-recognition',
      {
        microphonePermission: 'To understand what you say and open the right screen.',
        androidSpeechServicePackages: [
          'com.google.android.googlequicksearchbox',
          'com.google.android.as',
        ],
      },
    ],
    [
      'expo-location',
      {
        // F05 walk mode: only while the app is open. No background location.
        locationWhenInUsePermission:
          'Anvaddya Farms uses your location to mark your field on the map.',
        isAndroidBackgroundLocationEnabled: false,
      },
    ],
    [
      'expo-build-properties',
      {
        // The emulators on 10.0.2.2 speak plain HTTP; only dev builds allow it.
        android: {
          usesCleartextTraffic: isDev,
          // Firebase Android libraries (BoM used by RN Firebase 27.2) are built with Kotlin 2.4;
          // Expo SDK 58 defaults to 2.2, which cannot read them. 2.3 can.
          kotlinVersion: '2.3.21',
        },
      },
    ],
  ],
  experiments: { typedRoutes: true },
  extra: { usingDemoFirebase: googleServicesFile.endsWith('.demo.json') },
};

export default config;

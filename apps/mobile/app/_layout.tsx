import '../global.css';
import { useEffect } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts } from 'expo-font';
import {
  NotoSans_400Regular,
  NotoSans_500Medium,
  NotoSans_700Bold,
} from '@expo-google-fonts/noto-sans';
import {
  NotoSansDevanagari_400Regular,
  NotoSansDevanagari_500Medium,
  NotoSansDevanagari_700Bold,
} from '@expo-google-fonts/noto-sans-devanagari';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { I18nProvider } from '@/i18n/context';
import { ToastProvider } from '@/components/motion/Toast';
import { SettingsProvider } from '@/features/settings/settings';
import { SessionProvider } from '@/features/auth/session';
import { RemindersSync } from '@/features/alerts/RemindersSync';

void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  // Names match the font families in packages/tokens.
  const [loaded, error] = useFonts({
    NotoSans: NotoSans_400Regular,
    'NotoSans-Medium': NotoSans_500Medium,
    'NotoSans-Bold': NotoSans_700Bold,
    NotoSansDevanagari: NotoSansDevanagari_400Regular,
    'NotoSansDevanagari-Medium': NotoSansDevanagari_500Medium,
    'NotoSansDevanagari-Bold': NotoSansDevanagari_700Bold,
  });

  useEffect(() => {
    if (loaded || error) void SplashScreen.hideAsync();
  }, [loaded, error]);

  if (!loaded && !error) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <I18nProvider>
        <SettingsProvider>
          <SessionProvider>
            <ToastProvider>
              <StatusBar style="dark" />
              <RemindersSync />
              {/* Apple-style push: the new screen slides over and the old one parallaxes behind. */}
              <Stack screenOptions={{ headerShown: false, animation: 'ios_from_right', gestureEnabled: true }}>
                <Stack.Screen name="menu" options={{ presentation: 'modal', animation: 'slide_from_left' }} />
                <Stack.Screen name="voice" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
              </Stack>
            </ToastProvider>
          </SessionProvider>
        </SettingsProvider>
      </I18nProvider>
    </GestureHandlerRootView>
  );
}

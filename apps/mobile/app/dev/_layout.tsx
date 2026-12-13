import { Redirect, Stack } from 'expo-router';
import { devToolsOn } from '@/lib/devTools';

/** U1: guards every developer screen. In a release build `anvaddya://dev/...` lands on Home. */
export default function DevLayout() {
  if (!devToolsOn()) return <Redirect href="/" />;
  return <Stack screenOptions={{ headerShown: false }} />;
}

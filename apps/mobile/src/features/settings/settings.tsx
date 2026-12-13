import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

/** UX 1.1 §5.8 "App" and "Notifications" settings: on the phone only (AsyncStorage), never Firestore. */
export interface Settings {
  textSize: 'normal' | 'large';
  reduceMotion: boolean;
  units: 'local' | 'acre';
  /** Speaker buttons on cards. */
  voice: boolean;
  /** Hour (IST) of the daily task reminder. */
  reminderHour: number;
}
export const DEFAULT_SETTINGS: Settings = { textSize: 'normal', reduceMotion: false, units: 'local', voice: true, reminderHour: 7 };
export const REMINDER_HOURS = [5, 6, 7, 8, 9, 18, 19, 20] as const;
const KEY = 'settings:v1';

export async function loadSettings(): Promise<Settings> {
  const raw = await AsyncStorage.getItem(KEY).catch(() => null);
  if (!raw) return DEFAULT_SETTINGS;
  try {
    const v = JSON.parse(raw) as Partial<Settings>;
    return {
      textSize: v.textSize === 'large' ? 'large' : 'normal',
      reduceMotion: v.reduceMotion === true,
      units: v.units === 'acre' ? 'acre' : 'local',
      voice: v.voice !== false,
      reminderHour: typeof v.reminderHour === 'number' && v.reminderHour >= 0 && v.reminderHour <= 23 ? Math.round(v.reminderHour) : 7,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export async function saveSettings(s: Settings): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify(s)).catch(() => undefined);
}

interface Ctx {
  settings: Settings;
  update: (patch: Partial<Settings>) => void;
}
const SettingsContext = createContext<Ctx>({ settings: DEFAULT_SETTINGS, update: () => undefined });

export function SettingsProvider({ children, initial }: { children: ReactNode; initial?: Partial<Settings> }) {
  const [settings, setSettings] = useState<Settings>({ ...DEFAULT_SETTINGS, ...initial });
  useEffect(() => {
    if (initial) return;
    void loadSettings().then(setSettings);
  }, []);
  const update = useCallback((patch: Partial<Settings>) => {
    setSettings((cur) => {
      const next = { ...cur, ...patch };
      void saveSettings(next);
      return next;
    });
  }, []);
  const value = useMemo(() => ({ settings, update }), [settings, update]);
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export const useSettings = () => useContext(SettingsContext);

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import Animated, { SlideInDown, SlideOutDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { color, feel } from '@/theme';
import { haptic } from '@/lib/haptics';
import { useT } from '@/i18n/context';
import { AppText } from '../AppText';
import { Icon, type IconName } from '../Icon';
import { tap } from '../tap';
import { PressScale } from './PressScale';

interface ToastInput {
  message: string;
  icon?: IconName;
  /** Shows an Undo button; called if tapped before the toast goes. */
  onUndo?: () => void;
}
interface ToastState extends ToastInput {
  id: number;
}

const Ctx = createContext<(t: ToastInput) => void>(() => undefined);

/** `const toast = useToast(); toast({ message, onUndo })`. */
export const useToast = () => useContext(Ctx);

/** One toast at a time above the tab bar; a new one replaces the old. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastState | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const insets = useSafeAreaInsets();
  const { t } = useT();
  const show = useCallback((input: ToastInput) => {
    if (timer.current) clearTimeout(timer.current);
    setToast({ ...input, id: Date.now() });
    timer.current = setTimeout(() => setToast(null), feel.toastMs);
  }, []);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  const value = useMemo(() => show, [show]);
  return (
    <Ctx.Provider value={value}>
      {children}
      {toast ? (
        <Animated.View
          key={toast.id}
          entering={SlideInDown.springify().damping(18)}
          exiting={SlideOutDown.duration(180)}
          pointerEvents="box-none"
          style={{ position: 'absolute', left: 16, right: 16, bottom: insets.bottom + 96 }}
        >
          <View accessibilityLiveRegion="polite" className="flex-row items-center gap-3 rounded-tile bg-header px-4 py-3" style={{ minHeight: 56, elevation: 6 }}>
            <Icon name={toast.icon ?? 'check-circle-outline'} size={22} color={color.onHeader} />
            <AppText tone="inverse" className="flex-1">
              {toast.message}
            </AppText>
            {toast.onUndo ? (
              <PressScale
                accessibilityRole="button"
                accessibilityLabel={t('ui.undo')}
                onPress={() => {
                  haptic('tap');
                  toast.onUndo?.();
                  setToast(null);
                }}
                style={tap}
                className="items-center justify-center px-2"
              >
                <AppText weight="bold" style={{ color: color.primarySoft }}>
                  {t('ui.undo')}
                </AppText>
              </PressScale>
            ) : null}
          </View>
        </Animated.View>
      ) : null}
    </Ctx.Provider>
  );
}

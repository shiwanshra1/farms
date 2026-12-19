import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import * as Location from 'expo-location';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated from 'react-native-reanimated';
import { BOOKING_SERVICES, PARTNER_RADII_KM } from '@anvaddya/shared';
import { useT } from '@/i18n/context';
import { AppText, BigButton, Card, ChoiceRow, TextField, useShake } from '@/components';
import { useSession } from '@/features/auth/session';
import { currentFarmerId } from '@/features/auth/api';
import { loadPlots, type SavedPlot } from '@/features/plots/api';
import { farmerPlace } from '@/features/profile/api';
import { MACHINES } from '@/features/bookings/bookings';
import { applyPartner } from '@/features/partner/api';
import { buildApplication, emptyApply, toggle, type ApplyError, type ApplyForm } from '@/features/partner/partner';

/**
 * A28 Become a partner (§10.2 onboarding): name, phone, skills, machines, where (a field or here)
 * and how far, UPI ID. Sent to the Worker, which saves it `pending` with its service cells; staff
 * verify by phone (C17). Cost: cached profile and plots, 1 call.
 */
export default function PartnerApplyScreen() {
  const { t } = useT();
  const session = useSession();
  const user = session.status === 'signedIn' ? session.user : null;
  const uid = user?.uid;
  const [form, setForm] = useState<ApplyForm>(emptyApply);
  const set = (patch: Partial<ApplyForm>) => setForm((f) => ({ ...f, ...patch }));
  const [plots, setPlots] = useState<SavedPlot[]>([]);
  const [where, setWhere] = useState<string | null>(null);
  const [error, setError] = useState<ApplyError | 'send' | null>(null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!user) return;
    void (async () => {
      const id = await currentFarmerId(user);
      if (!id) return;
      const [p, list] = await Promise.all([farmerPlace(id).catch(() => null), loadPlots(id).catch(() => [])]);
      setPlots(list);
      if (p?.phone) setForm((f) => ({ ...f, phone: f.phone || p.phone!.replace(/^\+91/, '') }));
    })();
    // Only a new sign-in should reload; the user object changes on token refresh.
  }, [uid]);

  const here = async () => {
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) return;
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      set({ centre: { lat: pos.coords.latitude, lng: pos.coords.longitude } });
      setWhere('here');
    } catch {
      // No location: the farmer can pick a field instead.
    }
  };
  const { style: shakeStyle, shake } = useShake();
  const send = async () => {
    const built = buildApplication(form);
    if (!built.ok) {
      shake();
      return setError(built.error);
    }
    setError(null);
    setSending(true);
    try {
      await applyPartner(built.data);
      router.replace('/partner');
    } catch {
      setError('send');
    } finally {
      setSending(false);
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="partner-apply" contentContainerClassName="gap-4 p-4 pb-12" keyboardShouldPersistTaps="handled">
        <View className="gap-1">
          <AppText variant="headline" accessibilityRole="header">
            {t('partner.applyTitle')}
          </AppText>
          <AppText tone="muted">{t('partner.applyIntro')}</AppText>
        </View>
        <Card title={t('partner.name')} speak={t('partner.name')}>
          <TextField testID="partner-name" label={t('partner.name')} value={form.name} onChangeText={(v) => set({ name: v })} maxLength={80} autoCapitalize="words" />
          <TextField testID="partner-phone" label={t('partner.phone')} value={form.phone} onChangeText={(v) => set({ phone: v })} keyboardType="number-pad" maxLength={10} />
        </Card>
        <Card title={t('partner.skills')} speak={t('partner.skills')}>
          <View className="flex-row flex-wrap gap-2">
            {BOOKING_SERVICES.map((s) => (
              <View key={s} className="min-w-[45%] flex-1">
                <ChoiceRow kind="checkbox" testID={`partner-skill-${s}`} label={t(`request.types.${s}`)} selected={form.skills.includes(s)} onPress={() => set({ skills: toggle(form.skills, s) })} />
              </View>
            ))}
          </View>
          {form.skills.includes('equipment') ? (
            <>
              <AppText weight="bold">{t('partner.machines')}</AppText>
              <View className="flex-row flex-wrap gap-2">
                {MACHINES.map((m) => (
                  <View key={m} className="min-w-[45%] flex-1">
                    <ChoiceRow kind="checkbox" testID={`partner-machine-${m}`} label={t(`book.machines.${m}`)} selected={form.machines.includes(m)} onPress={() => set({ machines: toggle(form.machines, m) })} />
                  </View>
                ))}
              </View>
            </>
          ) : null}
        </Card>
        <Card title={t('partner.area')} speak={t('partner.area')}>
          {plots.map((p) => (
            <ChoiceRow
              key={p.id}
              testID={`partner-area-${p.id}`}
              label={t('partner.usePlot', { name: p.name })}
              selected={where === p.id}
              onPress={() => {
                set({ centre: p.centroid });
                setWhere(p.id);
              }}
            />
          ))}
          <ChoiceRow testID="partner-area-here" label={t('partner.useHere')} selected={where === 'here'} onPress={() => void here()} />
          <AppText weight="bold">{t('partner.radius')}</AppText>
          <View className="flex-row gap-2">
            {PARTNER_RADII_KM.map((km) => (
              <View key={km} className="flex-1">
                <ChoiceRow testID={`partner-radius-${km}`} label={t('partner.radiusKm', { km })} selected={form.radiusKm === km} onPress={() => set({ radiusKm: km })} />
              </View>
            ))}
          </View>
        </Card>
        <Card title={t('partner.upi')} speak={t('partner.upi')}>
          <TextField testID="partner-upi" label={t('partner.upi')} value={form.upiId} onChangeText={(v) => set({ upiId: v })} autoCapitalize="none" maxLength={80} />
        </Card>
        {error ? (
          <AppText tone="danger" testID="partner-apply-error" accessibilityLiveRegion="polite">
            {t(`partner.errors.${error}`)}
          </AppText>
        ) : null}
        <Animated.View style={shakeStyle}>
          <BigButton testID="partner-apply-send" label={sending ? t('partner.sending') : t('partner.send')} icon="send" loading={sending} disabled={sending} onPress={() => void send()} />
        </Animated.View>
      </ScrollView>
    </SafeAreaView>
  );
}

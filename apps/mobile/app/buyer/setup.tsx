import { useEffect, useState } from 'react';
import { ScrollView } from 'react-native';
import * as Location from 'expo-location';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fallbackChain } from '@anvaddya/i18n';
import type { ContentBundle } from '@anvaddya/shared';
import { useT } from '@/i18n/context';
import { AppText, BigButton, Card, ChoiceRow, TextField } from '@/components';
import { useSession } from '@/features/auth/session';
import { loadContent } from '@/features/content/api';
import { localName } from '@/features/farm/farm';
import { NOTICE_VERSION } from '@/features/onboarding/consent';
import { clearPending, loadPending } from '@/features/onboarding/storage';
import { buildBuyerProfile, emptyBuyerForm, type BuyerForm } from '@/features/buyer/buyer';
import { loadBuyerProfile, saveBuyerProfile } from '@/features/buyer/api';

/**
 * A39 buyer sign-up (§9.1): name, phone, village, district and "Use my location" (only the map
 * cell is kept). The consent agreed before sign-in is stored on the profile. 1 write.
 */
export default function BuyerSetup() {
  const { t, lang } = useT();
  const chain = fallbackChain(lang);
  const session = useSession();
  const user = session.status === 'signedIn' ? session.user : null;
  const [form, setForm] = useState<BuyerForm>(emptyBuyerForm);
  const set = (patch: Partial<BuyerForm>) => setForm((f) => ({ ...f, ...patch }));
  const [districts, setDistricts] = useState<ContentBundle['districts']>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(false);
  const [existing, setExisting] = useState<Awaited<ReturnType<typeof loadBuyerProfile>>>(null);

  // Editing: start from the saved profile (its cell stands in for the location).
  useEffect(() => {
    if (!user) return;
    void loadBuyerProfile(user.uid)
      .then((p) => {
        setExisting(p);
        if (p) setForm({ name: p.name, phone: p.phone.replace(/^\+91/, ''), villageName: p.villageName, districtId: p.districtId, stateId: p.stateId, point: null });
      })
      .catch(() => null);
  }, [user?.uid]);

  useEffect(() => {
    loadContent().then(
      (c) => setDistricts(c.bundle.districts),
      () => setDistricts([]),
    );
  }, []);

  const locate = async () => {
    setLocating(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) return setError('buyer.err.location');
      const p = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      set({ point: { lat: p.coords.latitude, lng: p.coords.longitude } });
      setError(null);
    } catch {
      setError('buyer.err.location');
    } finally {
      setLocating(false);
    }
  };

  const save = async () => {
    if (!user) return;
    const pending = await loadPending();
    const r = buildBuyerProfile(form.point || !existing ? form : { ...form, point: { lat: 0, lng: 0 } }, { noticeVersion: pending?.noticeVersion ?? NOTICE_VERSION, at: pending ? new Date(pending.agreedAt) : new Date(), language: pending?.language ?? lang });
    if (!r.ok) return setError(r.error);
    // No new location while editing: keep the saved cell and consent.
    const doc = existing && !form.point ? { ...r.doc, cell: existing.cell, consent: existing.consent } : r.doc;
    setSaving(true);
    setError(null);
    try {
      await saveBuyerProfile(user.uid, doc, !existing);
      await clearPending();
      router.replace('/buyer');
    } catch {
      setError('buyer.err.save');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="buyer-setup" contentContainerClassName="gap-4 p-4 pb-12" keyboardShouldPersistTaps="handled">
        <AppText variant="headline" weight="bold" accessibilityRole="header">
          {t('buyer.setupTitle')}
        </AppText>
        <AppText tone="muted">{t('buyer.setupIntro')}</AppText>
        <TextField testID="buyer-name" label={t('buyer.name')} value={form.name} onChangeText={(v) => set({ name: v })} maxLength={80} />
        <TextField testID="buyer-phone" label={t('buyer.phone')} value={form.phone} onChangeText={(v) => set({ phone: v })} keyboardType="phone-pad" maxLength={14} />
        <TextField testID="buyer-village" label={t('buyer.village')} value={form.villageName} onChangeText={(v) => set({ villageName: v })} maxLength={80} />
        <Card title={t('buyer.district')} speak={t('buyer.district')}>
          {districts.map((d) => (
            <ChoiceRow key={d.id} testID={`buyer-district-${d.id}`} label={localName(d.name, chain)} selected={form.districtId === d.id} onPress={() => set({ districtId: d.id, stateId: d.stateId })} />
          ))}
        </Card>
        <Card title={t('buyer.where')} speak={`${t('buyer.where')}. ${t('buyer.whereHint')}`}>
          <AppText tone="muted">{form.point || existing ? t('buyer.located') : t('buyer.whereHint')}</AppText>
          <BigButton testID="buyer-locate" label={t('buyer.useLocation')} icon="crosshairs-gps" variant="secondary" loading={locating} onPress={() => void locate()} />
        </Card>
        {error ? (
          <AppText tone="danger" testID="buyer-error" accessibilityLiveRegion="polite">
            {t(error)}
          </AppText>
        ) : null}
        <BigButton testID="buyer-save" label={t('buyer.save')} icon="check" loading={saving} disabled={saving} onPress={() => void save()} />
      </ScrollView>
    </SafeAreaView>
  );
}

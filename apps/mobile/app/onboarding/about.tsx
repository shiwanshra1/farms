import { useCallback, useEffect, useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { District } from '@anvaddya/shared';
import { useT } from '@/i18n/context';
import { AppText, BigButton, Card, ChoiceRow, Skeleton, TextField } from '@/components';
import { useSession } from '@/features/auth/session';
import { currentFarmerId } from '@/features/auth/api';
import { loadContent } from '@/features/content/api';
import { saveFarmer } from '@/features/profile/api';
import {
  districtName,
  farmerDoc,
  findDistricts,
  missingFields,
  statesWithDistricts,
  type AboutField,
  type AboutForm,
} from '@/features/profile/profile';
import { settle } from '@/lib/offline';
import { markProfiled } from '@/features/onboarding/storage';

const FIELD_LABEL: Record<AboutField, string> = {
  name: 'onboarding.yourName',
  state: 'about.state',
  district: 'about.district',
  village: 'onboarding.village',
  adult: 'about.adult',
};

/** Above this many districts in a state, a search box is shown. */
const SEARCH_FROM = 8;

/**
 * F04 About you: name, state, district (from the content bundle), village, 18+.
 * Cost: 0 Firestore reads (districts come from the bundle), 1 write (farmers/{farmerId}).
 */
export default function AboutScreen() {
  const { lang, t } = useT();
  const session = useSession();
  const user = session.status === 'signedIn' ? session.user : null;
  const [districts, setDistricts] = useState<District[] | null>(null);
  const [contentFailed, setContentFailed] = useState(false);
  const [form, setForm] = useState<AboutForm>({
    name: user?.displayName ?? '',
    stateId: null,
    districtId: null,
    villageName: '',
    adult: false,
  });
  const [search, setSearch] = useState('');
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);

  const load = useCallback(() => {
    setContentFailed(false);
    loadContent()
      .then(({ bundle }) => setDistricts(bundle.districts))
      .catch(() => setContentFailed(true));
  }, []);
  useEffect(load, [load]);

  const set = (patch: Partial<AboutForm>) => setForm((f) => ({ ...f, ...patch }));
  const missing = districts ? missingFields(form, districts) : [];
  const states = useMemo(() => statesWithDistricts(districts ?? []), [districts]);
  const inState = districts ? findDistricts(districts, form.stateId, '', lang) : [];
  const shown = districts ? findDistricts(districts, form.stateId, search, lang) : [];
  const show = (f: AboutField) => tried && missing.includes(f);

  async function next() {
    setTried(true);
    if (!districts || !user || missing.length) return;
    setSaving(true);
    setSaveFailed(false);
    try {
      const farmerId = await currentFarmerId(user);
      if (!farmerId) throw new Error('no farmerId');
      // Offline the profile waits in the phone's queue; onboarding goes on (TRD §11).
      await settle(saveFarmer(farmerId, farmerDoc(farmerId, form, { uid: user.uid, email: user.email }, lang, districts)));
      await markProfiled(user.uid, form.stateId ?? '');
      router.replace('/');
    } catch {
      setSaveFailed(true);
    } finally {
      setSaving(false);
    }
  }

  if (!districts) {
    return (
      <SafeAreaView className="flex-1 justify-center gap-4 bg-background p-4">
        {contentFailed ? (
          <>
            <AppText tone="danger" testID="about-content-failed">
              {t('about.contentFailed')}
            </AppText>
            <BigButton testID="about-retry" label={t('common.retry')} icon="refresh" variant="secondary" onPress={load} />
          </>
        ) : (
          <Skeleton />
        )}
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="about" contentContainerClassName="gap-5 p-4 pb-12" keyboardShouldPersistTaps="handled">
        <Card title={t('onboarding.aboutYou')} speak={`${t('onboarding.aboutYou')}. ${t('about.hint')}`}>
          <AppText tone="muted">{t('about.hint')}</AppText>
        </Card>

        <TextField
          testID="about-name"
          label={t('onboarding.yourName')}
          placeholder={t('about.namePlaceholder')}
          value={form.name}
          onChangeText={(name) => set({ name })}
          autoCapitalize="words"
          autoComplete="name"
          maxLength={80}
          error={show('name') ? t('about.fillAll', { fields: t('onboarding.yourName') }) : undefined}
        />

        <View className="gap-2">
          <AppText weight="medium">{t('about.state')}</AppText>
          <AppText variant="caption" tone="muted">
            {t('about.launchAreas')}
          </AppText>
          {states.map((s) => (
            <ChoiceRow
              key={s}
              testID={`state-${s}`}
              label={t(`states.${s}`)}
              selected={form.stateId === s}
              onPress={() => {
                set({ stateId: s, districtId: null });
                setSearch('');
              }}
            />
          ))}
          {show('state') ? <AppText tone="danger">{t('about.fillAll', { fields: t('about.state') })}</AppText> : null}
        </View>

        <View className="gap-2">
          <AppText weight="medium">{t('about.district')}</AppText>
          {!form.stateId ? (
            <AppText tone="muted">{t('about.chooseStateFirst')}</AppText>
          ) : (
            <>
              {inState.length > SEARCH_FROM ? (
                <TextField testID="district-search" label={t('about.searchDistrict')} value={search} onChangeText={setSearch} />
              ) : null}
              {shown.map((d) => (
                <ChoiceRow
                  key={d.id}
                  testID={`district-${d.id}`}
                  label={districtName(d, lang)}
                  selected={form.districtId === d.id}
                  onPress={() => set({ districtId: d.id })}
                />
              ))}
              {shown.length === 0 ? <AppText tone="muted">{t('about.noMatch')}</AppText> : null}
            </>
          )}
          {show('district') && form.stateId ? (
            <AppText tone="danger">{t('about.fillAll', { fields: t('about.district') })}</AppText>
          ) : null}
        </View>

        <TextField
          testID="about-village"
          label={t('onboarding.village')}
          placeholder={t('about.villagePlaceholder')}
          value={form.villageName}
          onChangeText={(villageName) => set({ villageName })}
          autoCapitalize="words"
          maxLength={120}
          error={show('village') ? t('about.fillAll', { fields: t('onboarding.village') }) : undefined}
        />

        <View className="gap-2">
          <ChoiceRow testID="about-adult" kind="checkbox" label={t('about.adult')} selected={form.adult} onPress={() => set({ adult: !form.adult })} />
          {show('adult') ? (
            <AppText tone="danger" testID="about-adult-needed">
              {t('about.adultNeeded')}
            </AppText>
          ) : null}
        </View>

        {tried && missing.length ? (
          <AppText tone="danger" testID="about-missing">
            {t('about.fillAll', { fields: missing.map((f) => t(FIELD_LABEL[f])).join(', ') })}
          </AppText>
        ) : null}
        {saveFailed ? (
          <AppText tone="danger" testID="about-save-failed">
            {t('about.saveFailed')}
          </AppText>
        ) : null}
        <BigButton testID="about-next" label={t('common.next')} icon="arrow-right" onPress={() => void next()} loading={saving} />
      </ScrollView>
    </SafeAreaView>
  );
}

import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useT } from '@/i18n/context';
import { AppText, BigButton, Card, ChoiceRow, Skeleton, TextField } from '@/components';
import { useSession } from '@/features/auth/session';
import { currentFarmerId } from '@/features/auth/api';
import { NOMINEE_RELATIONS } from '@anvaddya/shared';
import { fileNomination, loadRecords, nomineeChanged, recordsPatch, saveRecords, type FarmRecords } from '@/features/me/api';
import { istToday } from '@/features/plan/plan';
import { toE164 } from '@/features/requests/requests';

type Problem = 'badUpi' | 'badKisanId' | 'badNomineePhone' | 'failed';

/**
 * P01 Farm records + Family and nominee + UPI (UX 1.1 §5.8, decision D7): every field optional,
 * covered by the core purpose; no bank account numbers. Load = cache first; Save = 1 write.
 */
export default function FarmRecordsScreen() {
  const { t } = useT();
  const session = useSession();
  const user = session.status === 'signedIn' ? session.user : null;
  const uid = user?.uid;
  const [farmerId, setFarmerId] = useState<string | null>(null);
  const [r, setR] = useState<FarmRecords | null>(null);
  const [saved, setSaved] = useState<FarmRecords | null>(null);
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | Problem>('idle');

  useEffect(() => {
    if (!user) return;
    void (async () => {
      const id = await currentFarmerId(user);
      if (!id) return;
      setFarmerId(id);
      const loaded = await loadRecords(id).catch(() => null);
      setSaved(loaded);
      setR(
        loaded ?? ({
          kisanId: '',
          kccHolder: null,
          pmKisan: null,
          upiId: '',
          nomineeName: '',
          nomineePhone: '',
          nomineeRelation: '',
        } satisfies FarmRecords),
      );
    })();
    // Only a new sign-in should reload; the user object changes on token refresh.
  }, [uid]);

  const set = (patch: Partial<FarmRecords>) => {
    setR((cur) => (cur ? { ...cur, ...patch } : cur));
    setState('idle');
  };
  const save = async () => {
    if (!farmerId || !r) return;
    const patch = recordsPatch(r, toE164);
    if (typeof patch === 'string') return setState(patch);
    setState('saving');
    try {
      await saveRecords(farmerId, patch);
      // A35: a new or changed nominee is a DPDP nomination, tracked to its due date.
      if (nomineeChanged(saved, r)) await fileNomination(farmerId, istToday());
      setSaved(r);
      setState('saved');
    } catch {
      setState('failed');
    }
  };
  const yesNo = (testID: string, value: boolean | null, onPick: (v: boolean) => void) => (
    <View className="flex-row gap-2">
      {([true, false] as const).map((v) => (
        <View key={String(v)} className="flex-1">
          <ChoiceRow
            testID={`${testID}-${v ? 'yes' : 'no'}`}
            label={v ? t('records.yes') : t('records.no')}
            selected={value === v}
            onPress={() => onPick(v)}
          />
        </View>
      ))}
    </View>
  );

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView
        testID="farm-records"
        contentContainerClassName="gap-4 p-4 pb-12"
        keyboardShouldPersistTaps="handled"
      >
        <AppText variant="headline">{t('records.title')}</AppText>
        <AppText tone="muted">{t('records.hint')}</AppText>
        {!r ? (
          <Skeleton />
        ) : (
          <>
            <Card
              title={t('me11.sectionRecords')}
              speak={`${t('me11.sectionRecords')}. ${t('records.hint')}`}
            >
              <TextField
                testID="records-kisan-id"
                label={t('records.kisanId')}
                value={r.kisanId}
                onChangeText={(v) => set({ kisanId: v })}
                maxLength={32}
                error={state === 'badKisanId' ? t('records.badKisanId') : undefined}
              />
              <AppText weight="medium">{t('records.kcc')}</AppText>
              {yesNo('records-kcc', r.kccHolder, (v) => set({ kccHolder: v }))}
              <AppText weight="medium">{t('records.pmKisan')}</AppText>
              {yesNo('records-pm-kisan', r.pmKisan, (v) => set({ pmKisan: v }))}
            </Card>
            <Card title={t('me11.nominee')} speak={t('me11.nominee')}>
              <TextField
                testID="records-nominee-name"
                label={t('records.nomineeName')}
                value={r.nomineeName}
                onChangeText={(v) => set({ nomineeName: v })}
                maxLength={80}
              />
              <TextField
                testID="records-nominee-phone"
                label={t('records.nomineePhone')}
                value={r.nomineePhone.replace(/^\+91/, '')}
                onChangeText={(v) => set({ nomineePhone: v })}
                keyboardType="phone-pad"
                maxLength={16}
                error={state === 'badNomineePhone' ? t('records.badNomineePhone') : undefined}
              />
              <AppText weight="medium">{t('records.nomineeRelation')}</AppText>
              <View className="flex-row flex-wrap gap-2">
                {NOMINEE_RELATIONS.map((rel) => (
                  <View key={rel} className="min-w-[45%] flex-1">
                    <ChoiceRow testID={`records-relation-${rel}`} label={t(`records.relation.${rel}`)} selected={r.nomineeRelation === rel} onPress={() => set({ nomineeRelation: rel })} />
                  </View>
                ))}
              </View>
              <AppText tone="muted">{t('records.nominationNote')}</AppText>
            </Card>
            <Card title={t('records.upi')} speak={`${t('records.upi')}. ${t('records.bankSoon')}`}>
              <TextField
                testID="records-upi"
                label={t('records.upiHint')}
                value={r.upiId}
                onChangeText={(v) => set({ upiId: v })}
                autoCapitalize="none"
                maxLength={120}
                error={state === 'badUpi' ? t('records.badUpi') : undefined}
              />
              <AppText tone="muted" testID="records-bank-soon">
                {t('records.bankSoon')}
              </AppText>
            </Card>
            {state === 'saved' ? (
              <AppText testID="records-saved" tone="success">
                {t('records.saved')}
              </AppText>
            ) : state === 'failed' ? (
              <AppText testID="records-failed" tone="danger">
                {t('records.failed')}
              </AppText>
            ) : null}
            <BigButton
              testID="records-save"
              label={t('records.save')}
              icon="content-save"
              loading={state === 'saving'}
              onPress={() => void save()}
            />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

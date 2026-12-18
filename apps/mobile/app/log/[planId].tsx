import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useT } from '@/i18n/context';
import { AppText, BigButton, Card, ChoiceRow, OfflineBanner, Skeleton, TextField } from '@/components';
import { useSession } from '@/features/auth/session';
import { currentFarmerId } from '@/features/auth/api';
import { loadPlan, saveLog } from '@/features/crops/api';
import { addDays, istToday } from '@/features/plan/plan';
import {
  ACTION_CHIPS,
  FEEDBACK_CHIPS,
  PROBLEM_CHIPS,
  SOLD_WHERE,
  buildLog,
  type LogForm,
  type LogKind,
} from '@/features/logs/logs';
import { requestHomeRebuild } from '@/features/home/api';

const SAVE_WAIT_MS = 2500;
const toggle = (all: string[], v: string) => (all.includes(v) ? all.filter((x) => x !== v) : [...all, v]);

/**
 * A24 Log action · problem · harvest · feedback (§8.1–8.3). Each save writes exactly one `logs`
 * doc (the last picking also marks the plan harvested in the same batch); offline it is queued and
 * syncs later. Cost: 1 plan read to open; 1 write per log.
 */
export default function LogScreen() {
  const { t } = useT();
  const { planId, kind: kindParam, crop } = useLocalSearchParams<{ planId: string; kind: string; crop?: string }>();
  const kind = (['action', 'problem', 'harvest', 'feedback'].includes(kindParam) ? kindParam : 'action') as LogKind;
  const session = useSession();
  const user = session.status === 'signedIn' ? session.user : null;
  const [ctx, setCtx] = useState<{ farmerId: string; plotId: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const today = istToday();
  const [f, setF] = useState<LogForm>({ date: today, qtyUnit: kind === 'harvest' ? 'qtl' : undefined, wentWrong: [] });
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ text: string; bad?: boolean } | null>(null);
  const [saved, setSaved] = useState(false);
  const set = (patch: Partial<LogForm>) => setF((x) => ({ ...x, ...patch }));

  useEffect(() => {
    if (!user) return;
    (async () => {
      const farmerId = await currentFarmerId(user);
      const plan = farmerId ? await loadPlan(farmerId, planId) : null;
      if (!farmerId || !plan) throw new Error('no plan');
      setCtx({ farmerId, plotId: plan.plotId });
    })().catch(() => setFailed(true));
  }, [user, planId]);

  if (failed) {
    return (
      <SafeAreaView className="flex-1 justify-center bg-background p-4">
        <AppText tone="danger" testID="log-failed">
          {t('plots.loadFailed')}
        </AppText>
      </SafeAreaView>
    );
  }
  if (!ctx) {
    return (
      <SafeAreaView className="flex-1 justify-center bg-background p-4">
        <Skeleton />
      </SafeAreaView>
    );
  }

  const title = t(`log.title_${kind}`, { crop: crop ?? '' });
  const save = async () => {
    const log = buildLog(kind, planId, ctx.plotId, f);
    if (!log) {
      setMessage({ text: t('log.missing'), bad: true });
      return;
    }
    setSaving(true);
    setMessage(null);
    const close = kind === 'harvest' && f.lastPicking ? planId : undefined;
    const { written } = saveLog(ctx.farmerId, log, close);
    if (close) written.then(() => requestHomeRebuild(ctx.farmerId), () => undefined);
    const how = await Promise.race([
      written.then(() => 'synced' as const, () => 'failed' as const),
      new Promise<'queued'>((r) => setTimeout(() => r('queued'), SAVE_WAIT_MS)),
    ]);
    setSaving(false);
    if (how === 'failed') {
      setMessage({ text: t('log.failed'), bad: true });
      return;
    }
    setSaved(true);
    setMessage({ text: how === 'queued' ? t('log.savedOffline') : t('log.saved') });
    // §8.3: after the last picking, ask for feedback straight away.
    if (close) router.replace({ pathname: '/log/[planId]', params: { planId, kind: 'feedback', crop: crop ?? '' } });
  };

  const chips = kind === 'action' ? ACTION_CHIPS : kind === 'problem' ? PROBLEM_CHIPS : [];
  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="log" contentContainerClassName="gap-5 p-4 pb-12">
        <OfflineBanner />
        <Card title={title} speak={`${title}. ${t('log.date')}: ${f.date}`}>
          <AppText weight="medium">{t('log.date')}</AppText>
          <AppText variant="title" testID="log-date">
            {f.date}
          </AppText>
          <View className="flex-row gap-2">
            <View className="flex-1">
              <BigButton testID="log-earlier" label={t('plan.earlier')} icon="chevron-left" variant="secondary" disabled={f.date <= addDays(today, -60)} onPress={() => set({ date: addDays(f.date, -1) })} />
            </View>
            <View className="flex-1">
              <BigButton testID="log-later" label={t('plan.later')} icon="chevron-right" variant="secondary" disabled={f.date >= today} onPress={() => set({ date: addDays(f.date, 1) })} />
            </View>
          </View>
        </Card>

        {chips.length ? (
          <Card title={t(`log.what_${kind}`)} speak={t(`log.what_${kind}`)}>
            {chips.map((c) => (
              <ChoiceRow key={c} testID={`log-chip-${c}`} label={t(`log.${kind}_${c}`)} selected={f.chip === c} onPress={() => set({ chip: c })} />
            ))}
          </Card>
        ) : null}

        {kind === 'action' ? (
          <Card title={t('log.details')} speak={t('log.details')}>
            <TextField testID="log-qty" label={t('log.qty')} keyboardType="numeric" value={f.qty ?? ''} onChangeText={(v) => set({ qty: v })} />
            <TextField testID="log-unit" label={t('log.unit')} value={f.qtyUnit ?? ''} maxLength={20} onChangeText={(v) => set({ qtyUnit: v })} />
            <TextField testID="log-cost" label={t('log.cost')} keyboardType="numeric" value={f.costRs ?? ''} onChangeText={(v) => set({ costRs: v })} />
            <AppText tone="muted">{t('log.costHint')}</AppText>
          </Card>
        ) : null}

        {kind === 'problem' ? (
          <Card title={t('log.details')} speak={t('log.details')}>
            <AppText weight="medium">{t('log.severity')}</AppText>
            {([1, 2, 3] as const).map((n) => (
              <ChoiceRow key={n} testID={`log-severity-${n}`} label={t(`log.severity_${n}`)} selected={f.severity === n} onPress={() => set({ severity: n })} />
            ))}
            <TextField testID="log-affected" label={t('log.affected')} keyboardType="numeric" value={f.affectedPct ?? ''} onChangeText={(v) => set({ affectedPct: v })} />
          </Card>
        ) : null}

        {kind === 'harvest' ? (
          <Card title={t('log.details')} speak={t('log.details')}>
            <TextField testID="log-qty" label={t('log.harvestQty')} keyboardType="numeric" value={f.qty ?? ''} onChangeText={(v) => set({ qty: v })} />
            {(['qtl', 'kg'] as const).map((u) => (
              <ChoiceRow key={u} testID={`log-unit-${u}`} label={t(`log.unit_${u}`)} selected={f.qtyUnit === u} onPress={() => set({ qtyUnit: u })} />
            ))}
            <ChoiceRow kind="checkbox" testID="log-sold" label={t('log.soldNow')} selected={!!f.soldNow} onPress={() => set({ soldNow: !f.soldNow })} />
            {f.soldNow ? (
              <>
                <TextField testID="log-price" label={t('log.price')} keyboardType="numeric" value={f.priceRsPerQtl ?? ''} onChangeText={(v) => set({ priceRsPerQtl: v })} />
                {SOLD_WHERE.map((w) => (
                  <ChoiceRow key={w} testID={`log-where-${w}`} label={t(`log.where_${w}`)} selected={f.soldWhere === w} onPress={() => set({ soldWhere: w })} />
                ))}
              </>
            ) : null}
            <ChoiceRow kind="checkbox" testID="log-last" label={t('log.lastPicking')} selected={!!f.lastPicking} onPress={() => set({ lastPicking: !f.lastPicking })} />
            <AppText tone="muted">{t('log.lastPickingHint')}</AppText>
          </Card>
        ) : null}

        {kind === 'feedback' ? (
          <Card title={t('log.details')} speak={t('log.feedbackIntro')}>
            <AppText weight="medium">{t('log.overall')}</AppText>
            {[1, 2, 3, 4, 5].map((n) => (
              <ChoiceRow key={n} testID={`log-overall-${n}`} label={t(`log.overall_${n}`)} selected={f.overall === n} onPress={() => set({ overall: n })} />
            ))}
            <AppText weight="medium">{t('log.adviceRight')}</AppText>
            {(['yes', 'partly', 'no'] as const).map((a) => (
              <ChoiceRow key={a} testID={`log-advice-${a}`} label={t(`log.advice_${a}`)} selected={f.adviceRight === a} onPress={() => set({ adviceRight: a })} />
            ))}
            <AppText weight="medium">{t('log.growAgain')}</AppText>
            {([true, false] as const).map((g) => (
              <ChoiceRow key={String(g)} testID={`log-again-${g ? 'yes' : 'no'}`} label={t(g ? 'log.yes' : 'log.no')} selected={f.growAgain === g} onPress={() => set({ growAgain: g })} />
            ))}
            <AppText weight="medium">{t('log.wentWrong')}</AppText>
            {FEEDBACK_CHIPS.map((c) => (
              <ChoiceRow key={c} kind="checkbox" testID={`log-wrong-${c}`} label={t(`log.wrong_${c}`)} selected={(f.wentWrong ?? []).includes(c)} onPress={() => set({ wentWrong: toggle(f.wentWrong ?? [], c) })} />
            ))}
          </Card>
        ) : null}

        <TextField testID="log-note" label={t('log.note')} maxLength={300} value={f.note ?? ''} onChangeText={(v) => set({ note: v })} />

        {message ? (
          <AppText tone={message.bad ? 'danger' : 'ink'} testID="log-message">
            {message.text}
          </AppText>
        ) : null}
        {!saved ? (
          <BigButton testID="log-save" label={t('log.save')} icon="content-save" loading={saving} disabled={saving} onPress={save} />
        ) : null}
        {saved && kind === 'problem' ? (
          <BigButton testID="log-book" label={t('log.bookVisit')} icon="account-hard-hat" variant="secondary" onPress={() => router.push({ pathname: '/request', params: { type: 'expert_visit' } })} />
        ) : null}
        <BigButton testID="log-back" label={t('plan.back')} icon="arrow-left" variant="secondary" onPress={() => router.back()} />
      </ScrollView>
    </SafeAreaView>
  );
}

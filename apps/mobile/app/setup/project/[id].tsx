import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fallbackChain } from '@anvaddya/i18n';
import { formatINR, serviceRequestType } from '@anvaddya/shared';
import { useT } from '@/i18n/context';
import { AppText, Badge, BigButton, Card, Skeleton, StatusTimeline, TextField } from '@/components';
import { loadContent } from '@/features/content/api';
import { markSetupPaid } from '@/features/pay/api';
import { setupDue, setupPay } from '@/features/pay/pay';
import { PayCard } from '@/features/pay/PayCard';
import { localName } from '@/features/farm/farm';
import { answerQuote, useProject } from '@/features/setup/api';
import { paidSoFar, quoteRows, STAGE_STEPS, stageIndex } from '@/features/setup/setup';

/**
 * A29 Setup project (§10.3): stages Survey → Design → Quote → Finance → Build → Care, the quote lines
 * with subsidy, Accept quote (1 write) and Ask a question. The team drives everything else from the
 * console (C19). Cost: 1 listener on this project's doc.
 */
export default function SetupProjectScreen() {
  const { t, lang } = useT();
  const chain = fallbackChain(lang);
  const { id } = useLocalSearchParams<{ id: string }>();
  const { project: p, loading } = useProject(id);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [payTo, setPayTo] = useState<{ upiId: string; name: string } | undefined>(undefined);
  const [amount, setAmount] = useState('');
  useEffect(() => {
    loadContent().then(
      (c) => setPayTo(c.bundle.payTo),
      () => setPayTo(undefined),
    );
  }, []);

  if (loading) {
    return (
      <SafeAreaView className="flex-1 justify-center bg-background p-4">
        <Skeleton lines={4} />
      </SafeAreaView>
    );
  }
  if (!p || !id) {
    return (
      <SafeAreaView className="flex-1 justify-center bg-background p-4">
        <AppText testID="setup-missing">{t('setup.missing')}</AppText>
      </SafeAreaView>
    );
  }

  const name = t(`setup.kinds.${p.kind}`);
  const stageWord = t(`setup.stage.${p.stage}`);
  const steps = STAGE_STEPS.map((s) => ({ key: s, label: t(`setup.stage.${s}`) }));
  const q = p.quote ? quoteRows(p.quote) : null;
  const paid = paidSoFar(p);
  const answer = async (status: 'accepted' | 'declined') => {
    if (!p.quote) return;
    setBusy(true);
    setFailed(false);
    try {
      await answerQuote(id, p.quote, status);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  const askType = serviceRequestType.safeParse(p.kind).success ? p.kind : 'other';

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="setup-project" contentContainerClassName="gap-4 p-4 pb-12">
        <AppText variant="headline" accessibilityRole="header">
          {name}
        </AppText>
        <Card title={t('setup.stageNow', { stage: stageWord })} speak={`${name}. ${t('setup.stageNow', { stage: stageWord })}`} testID="setup-stage">
          <AppText testID="setup-stage-word" weight="bold">
            {t('setup.stageNow', { stage: stageWord })}
          </AppText>
          {p.stage === 'closed' ? null : <StatusTimeline testID="setup-timeline" steps={steps} current={stageIndex(p.stage)} />}
          {p.nextStep ? (
            <AppText testID="setup-next">
              {t('setup.next')}: {localName(p.nextStep, chain)}
            </AppText>
          ) : null}
        </Card>

        <Card title={t('setup.quote')} speak={q ? `${t('setup.quote')}. ${t('setup.youPay')} ${formatINR(q.payRs)}` : t('setup.noQuote')} testID="setup-quote">
          {!p.quote || !q ? (
            <AppText tone="muted">{t('setup.noQuote')}</AppText>
          ) : (
            <View className="gap-2">
              <View className="flex-row">
                <Badge tone={p.quote.status === 'accepted' ? 'success' : p.quote.status === 'declined' ? 'neutral' : 'todo'} icon={p.quote.status === 'accepted' ? 'check-circle' : 'file-document-outline'} label={t(`setup.quoteStatus.${p.quote.status}`)} testID="setup-quote-status" />
              </View>
              {q.rows.map((r, i) => (
                <View key={i} className="gap-0.5" testID={`setup-line-${i}`}>
                  <AppText weight="bold">{r.item}</AppText>
                  <AppText tone="muted">{t('setup.line', { qty: r.qty, unit: formatINR(r.unitRs), amount: formatINR(r.amountRs) })}</AppText>
                  {r.subsidyRs ? <AppText tone="muted">{t('setup.lineSubsidy', { amount: `−${formatINR(r.subsidyRs)}` })}</AppText> : null}
                </View>
              ))}
              <AppText testID="setup-total">
                {t('setup.total')}: {formatINR(q.totalRs)}
              </AppText>
              <AppText testID="setup-subsidy">
                {t('setup.subsidy')}: −{formatINR(q.subsidyRs)}
              </AppText>
              <AppText weight="bold" testID="setup-pay">
                {t('setup.youPay')}: {formatINR(q.payRs)}
              </AppText>
              <AppText tone="muted">{t('setup.validTill', { date: p.quote.validTill.split('-').reverse().join('/') })}</AppText>
              {p.quote.status === 'sent' ? (
                <>
                  <BigButton testID="setup-accept" label={t('setup.accept')} icon="check-circle-outline" loading={busy} disabled={busy} onPress={() => void answer('accepted')} />
                  <BigButton testID="setup-decline" label={t('setup.decline')} icon="close-circle-outline" variant="secondary" disabled={busy} onPress={() => void answer('declined')} />
                </>
              ) : null}
              {failed ? <AppText tone="danger">{t('setup.answerFailed')}</AppText> : null}
            </View>
          )}
          {paid ? <AppText testID="setup-paid">{t('setup.paid', { amount: formatINR(paid) })}</AppText> : null}
        </Card>

        {(() => {
          // A30 Pay by UPI to the company, in parts if the farmer wants (§12.1).
          const due = setupDue(p);
          if (!due) return null;
          if (!payTo?.upiId) {
            return (
              <AppText testID="setup-pay-ask" tone="muted">
                {t('pay.askTeam')}
              </AppText>
            );
          }
          const want = amount.trim() ? Number(amount) : due;
          const pay = setupPay(p, payTo, Number.isInteger(want) ? want : 0);
          const marked = !!p.payerMark && !(p.payments ?? []).some((x) => markMs(x.at) >= markMs(p.payerMark!.at));
          return (
            <>
              <AppText testID="setup-due" weight="bold">
                {t('pay.due', { amount: formatINR(due) })}
              </AppText>
              <TextField testID="setup-pay-amount" label={t('pay.amount')} value={amount} placeholder={String(due)} onChangeText={setAmount} keyboardType="number-pad" maxLength={9} />
              {pay ? (
                <PayCard testID="setup-upi" pay={pay} marked={marked} onPaid={(ref) => markSetupPaid(id, pay.amountRs, ref)} />
              ) : (
                <AppText tone="danger" testID="setup-pay-amount-error">
                  {t('pay.errors.amount')}
                </AppText>
              )}
            </>
          );
        })()}

        <BigButton testID="setup-ask" label={t('setup.ask')} icon="account-voice" variant="secondary" onPress={() => router.push({ pathname: '/request', params: { type: askType } })} />
      </ScrollView>
    </SafeAreaView>
  );
}

/** Milliseconds of a Firestore Timestamp, Date or ISO string (0 when unknown). */
function markMs(x: unknown): number {
  if (x instanceof Date) return x.getTime();
  if (typeof x === 'string') return Date.parse(x) || 0;
  const t = x as { toMillis?: () => number; seconds?: number } | null;
  return t?.toMillis?.() ?? (typeof t?.seconds === 'number' ? t.seconds * 1000 : 0);
}

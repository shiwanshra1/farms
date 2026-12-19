import { useState } from 'react';
import { Linking, ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { groupIndian } from '@anvaddya/shared';
import { useT } from '@/i18n/context';
import { AppText, BigButton, Card, ChoiceRow, EmptyState, Skeleton, StatusTimeline, TextField } from '@/components';
import { cancelBooking, rateBooking, useBooking } from '@/features/bookings/api';
import { cancelRule, canRate, RATING_CHIPS, STATUS_STEPS, stepIndex } from '@/features/bookings/bookings';
import { markBookingPaid } from '@/features/pay/api';
import { bookingPay } from '@/features/pay/pay';
import { PayCard } from '@/features/pay/PayCard';

/**
 * A27 Booking status (§10.1 steps 5–6): live status from the booking's own doc (the feature's one
 * listener, closed when the screen closes), partner and call button once assigned, cancel (free
 * before assigned, with a reason after, not once started) and rate 1–5 with chips.
 */
export default function BookingScreen() {
  const { t } = useT();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { booking: b, loading, missing } = useBooking(id);
  const [reason, setReason] = useState('');
  const [askCancel, setAskCancel] = useState(false);
  const [stars, setStars] = useState(0);
  const [chips, setChips] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  if (loading) {
    return (
      <SafeAreaView className="flex-1 bg-background p-4">
        <Skeleton lines={4} />
      </SafeAreaView>
    );
  }
  if (!b || missing) {
    return (
      <SafeAreaView className="flex-1 bg-background p-4">
        <EmptyState testID="booking-missing" icon="clipboard-alert-outline" title={t('book.notFound')} />
      </SafeAreaView>
    );
  }

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setFailed(false);
    try {
      await fn();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  const rule = cancelRule(b.status);
  const statusWord = t(`book.status.${b.status}`);
  const line = b.status === 'requested' || b.status === 'dispatch' || b.status === 'cancelled' ? t(`book.statusLine.${b.status}`) : null;
  const steps = STATUS_STEPS.map((s) => ({ key: s, label: t(`book.status.${s}`) }));
  const firstName = b.partnerName ?? '';

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="booking" contentContainerClassName="gap-4 p-4 pb-12" keyboardShouldPersistTaps="handled">
        <AppText variant="headline" accessibilityRole="header">
          {t(`book.title.${b.service}`)}
        </AppText>
        <Card title={statusWord} speak={`${statusWord}. ${line ?? ''}`} testID="booking-status">
          <AppText testID="booking-status-word" weight="bold">
            {statusWord}
          </AppText>
          {line ? <AppText tone="muted">{line}</AppText> : null}
          <AppText tone="muted">
            {t(`book.work_types.${b.workType}`, { defaultValue: b.workType })} · {b.date.slice(5).split('-').reverse().join('/')} · {t(`book.slots.${b.slot}`)}
          </AppText>
          {b.status === 'cancelled' ? null : <StatusTimeline testID="booking-timeline" steps={steps} current={stepIndex(b.status)} />}
        </Card>

        {b.partnerName && b.status !== 'cancelled' ? (
          <Card title={t('book.partner')} speak={`${t('book.partner')}: ${firstName}`} testID="booking-partner">
            <AppText variant="title" weight="bold" testID="booking-partner-name">
              {firstName}
            </AppText>
            {b.priceRs !== undefined ? <AppText>{t('book.price', { price: groupIndian(b.priceRs) })}</AppText> : null}
            {b.partnerPhone ? (
              <BigButton testID="booking-call" label={t('book.call', { name: firstName })} icon="phone" variant="secondary" onPress={() => void Linking.openURL(`tel:${b.partnerPhone}`)} />
            ) : null}
          </Card>
        ) : null}

        {(() => {
          // A30: pay the partner by UPI once the work is done (§12.1).
          const pay = bookingPay(b);
          return pay ? <PayCard testID="booking-pay" pay={pay} marked={!!b.payerMark} onPaid={(ref) => markBookingPaid(b.id, ref)} /> : null;
        })()}
        {b.status === 'paid' || b.status === 'rated' ? (
          <AppText testID="booking-paid" weight="bold">
            {t('pay.received')}
          </AppText>
        ) : null}

        {b.estimate && b.status !== 'cancelled' && b.priceRs === undefined ? (
          <Card title={t('book.estimate')} speak={`${t('book.estimate')}: ${t('book.estimateRange', { min: groupIndian(b.estimate.minRs), max: groupIndian(b.estimate.maxRs) })}`}>
            <AppText weight="bold">{t('book.estimateRange', { min: groupIndian(b.estimate.minRs), max: groupIndian(b.estimate.maxRs) })}</AppText>
            <AppText tone="muted">{t('book.fee', { fee: groupIndian(b.estimate.feeRs) })}</AppText>
          </Card>
        ) : null}

        {canRate(b.status) ? (
          <Card title={t('book.rateTitle')} speak={t('book.rateTitle')} testID="booking-rate">
            <View className="flex-row flex-wrap gap-2">
              {[1, 2, 3, 4, 5].map((n) => (
                <View key={n} className="min-w-[18%] flex-1">
                  <ChoiceRow testID={`booking-star-${n}`} label={`${n}★`} selected={stars === n} onPress={() => setStars(n)} />
                </View>
              ))}
            </View>
            <View className="flex-row flex-wrap gap-2">
              {RATING_CHIPS.map((c) => (
                <View key={c} className="min-w-[45%] flex-1">
                  <ChoiceRow
                    kind="checkbox"
                    testID={`booking-chip-${c}`}
                    label={t(`book.chips.${c}`)}
                    selected={chips.includes(c)}
                    onPress={() => setChips((cur) => (cur.includes(c) ? cur.filter((x) => x !== c) : [...cur, c]))}
                  />
                </View>
              ))}
            </View>
            <BigButton testID="booking-rate-send" label={t('book.rateSend')} icon="star-outline" disabled={!stars || busy} loading={busy} onPress={() => void run(() => rateBooking(b.id, stars, chips))} />
          </Card>
        ) : null}
        {b.status === 'rated' ? <AppText testID="booking-rated">{t('book.rated')}</AppText> : null}

        {rule === 'free' ? (
          <BigButton testID="booking-cancel" label={t('book.cancel')} icon="close-circle-outline" variant="danger" disabled={busy} onPress={() => void run(() => cancelBooking(b.id))} />
        ) : null}
        {rule === 'reason' ? (
          askCancel ? (
            <Card title={t('book.cancelReason')} speak={t('book.cancelReason')} testID="booking-cancel-form">
              <TextField testID="booking-cancel-reason" label={t('book.cancelReason')} value={reason} onChangeText={setReason} maxLength={200} />
              <BigButton testID="booking-cancel-send" label={t('book.cancelSend')} icon="close-circle-outline" variant="danger" disabled={!reason.trim() || busy} onPress={() => void run(() => cancelBooking(b.id, reason.trim()))} />
              <BigButton testID="booking-cancel-keep" label={t('book.cancelKeep')} icon="arrow-left" variant="secondary" onPress={() => setAskCancel(false)} />
            </Card>
          ) : (
            <BigButton testID="booking-cancel" label={t('book.cancel')} icon="close-circle-outline" variant="secondary" onPress={() => setAskCancel(true)} />
          )
        ) : null}
        {rule === 'no' && (b.status === 'started' || b.status === 'done') ? <AppText tone="muted">{t('book.noCancel')}</AppText> : null}
        {failed ? (
          <AppText tone="danger" testID="booking-failed">
            {t('book.failed')}
          </AppText>
        ) : null}
        <BigButton testID="booking-mine" label={t('book.mine')} icon="clipboard-list-outline" variant="secondary" onPress={() => router.push('/bookings')} />
      </ScrollView>
    </SafeAreaView>
  );
}

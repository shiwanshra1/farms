import { useState } from 'react';
import { Linking, ScrollView, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { groupIndian, partnerNextStep } from '@anvaddya/shared';
import { useT } from '@/i18n/context';
import { AppText, BigButton, Card, ChoiceRow, EmptyState, Skeleton, StatusTimeline, TextField, QrCode } from '@/components';
import { useBooking } from '@/features/bookings/api';
import { STATUS_STEPS, stepIndex } from '@/features/bookings/bookings';
import { moveJob, rateFarmer } from '@/features/partner/api';
import { bookingPay } from '@/features/pay/pay';

/**
 * A28 My job (§10.2): the assigned partner sees the farmer's phone and place (rules let only them
 * read it), one button for the next step (forward only), the price at "Work done" and a hidden
 * rating of the farmer. One listener, on this job only.
 */
export default function PartnerJobScreen() {
  const { t } = useT();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { booking: b, loading, missing } = useBooking(id);
  const [price, setPrice] = useState('');
  const [stars, setStars] = useState(0);
  const [rated, setRated] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<'failed' | 'priceNeeded' | null>(null);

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
        <EmptyState testID="partner-job-missing" icon="clipboard-alert-outline" title={t('book.notFound')} />
      </SafeAreaView>
    );
  }
  const next = partnerNextStep(b.status);
  const go = async () => {
    if (!next) return;
    let priceRs: number | undefined;
    if (next === 'done') {
      const n = Math.round(Number(price));
      if (!price.trim() || !Number.isFinite(n) || n < 0) return setErr('priceNeeded');
      priceRs = n;
    }
    setBusy(true);
    setErr(null);
    try {
      await moveJob(b.id, next, priceRs);
    } catch {
      setErr('failed');
    } finally {
      setBusy(false);
    }
  };
  const line = t('partner.offerLine', { work: t(`book.work_types.${b.workType}`, { defaultValue: b.workType }), date: b.date.slice(5).split('-').reverse().join('/'), slot: t(`book.slots.${b.slot}`) });
  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="partner-job" contentContainerClassName="gap-4 p-4 pb-12" keyboardShouldPersistTaps="handled">
        <AppText variant="headline" accessibilityRole="header">
          {t(`book.title.${b.service}`)}
        </AppText>
        <Card title={t(`book.status.${b.status}`)} speak={`${t(`book.status.${b.status}`)}. ${line}`} testID="partner-job-status">
          <AppText weight="bold">{line}</AppText>
          {b.quantity?.workers ? <AppText>{t('partner.workers', { n: b.quantity.workers })}</AppText> : null}
          {b.quantity?.acres ? <AppText>{t('partner.acres', { n: b.quantity.acres })}</AppText> : null}
          {b.problem ? <AppText tone="muted">{b.problem}</AppText> : null}
          {b.status === 'cancelled' ? <AppText tone="danger">{t('book.statusLine.cancelled')}</AppText> : <StatusTimeline steps={STATUS_STEPS.map((s) => ({ key: s, label: t(`book.status.${s}`) }))} current={stepIndex(b.status)} />}
        </Card>
        {b.status !== 'cancelled' ? (
          <Card title={t('partner.farmer')} speak={t('partner.farmer')}>
            <BigButton testID="partner-job-call" label={t('partner.callFarmer')} icon="phone" variant="secondary" onPress={() => void Linking.openURL(`tel:${b.callPhone}`)} />
            <BigButton testID="partner-job-map" label={t('partner.openMap')} icon="map-marker-outline" variant="secondary" onPress={() => void Linking.openURL(`geo:${b.location.lat},${b.location.lng}?q=${b.location.lat},${b.location.lng}`)} />
          </Card>
        ) : null}
        {b.priceRs !== undefined ? <AppText testID="partner-job-price">{t('book.price', { price: groupIndian(b.priceRs) })}</AppText> : null}
        {b.status === 'done' ? (
          <>
            {b.payerMark ? (
              <AppText testID="partner-job-payer-mark" weight="bold">
                {t('pay.farmerSaysPaid', { ref: b.payerMark.upiRef ? ` (${b.payerMark.upiRef})` : '' })}
              </AppText>
            ) : null}
            {(() => {
              // A30: the partner can show a UPI QR with the amount for the farmer to scan.
              const pay = bookingPay(b);
              return pay ? (
                <Card title={t('pay.collect')} speak={t('pay.collect')} testID="partner-job-collect">
                  <QrCode testID="partner-job-qr" value={pay.intent} label={t('pay.qrLabel', { amount: `₹${groupIndian(pay.amountRs)}`, name: pay.payee })} />
                </Card>
              ) : null;
            })()}
          </>
        ) : null}
        {next && b.status !== 'cancelled' ? (
          <Card title={t(`partner.next.${next}`)} speak={t(`partner.next.${next}`)}>
            {next === 'done' ? <TextField testID="partner-job-price-input" label={t('partner.price')} value={price} onChangeText={setPrice} keyboardType="number-pad" maxLength={7} /> : null}
            <BigButton testID="partner-job-next" label={t(`partner.next.${next}`)} icon="arrow-right-circle-outline" loading={busy} disabled={busy} onPress={() => void go()} />
          </Card>
        ) : null}
        {err ? (
          <AppText tone="danger" testID="partner-job-error" accessibilityLiveRegion="polite">
            {t(`partner.${err}`)}
          </AppText>
        ) : null}
        {['done', 'paid', 'rated'].includes(b.status) && b.partnerRatingOfFarmer === undefined && !rated ? (
          <Card title={t('partner.rateFarmer')} speak={t('partner.rateFarmer')} testID="partner-job-rate">
            <View className="flex-row flex-wrap gap-2">
              {[1, 2, 3, 4, 5].map((n) => (
                <View key={n} className="min-w-[18%] flex-1">
                  <ChoiceRow testID={`partner-job-star-${n}`} label={`${n}★`} selected={stars === n} onPress={() => setStars(n)} />
                </View>
              ))}
            </View>
            <BigButton testID="partner-job-rate-send" label={t('partner.rateSend')} icon="star-outline" disabled={!stars} onPress={() => void rateFarmer(b.id, stars).then(() => setRated(true), () => setErr('failed'))} />
          </Card>
        ) : null}
        {rated ? <AppText testID="partner-job-rated">{t('partner.rated')}</AppText> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

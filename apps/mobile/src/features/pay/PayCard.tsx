import { useState } from 'react';
import { Linking } from 'react-native';
import { groupIndian } from '@anvaddya/shared';
import { useT } from '@/i18n/context';
import { AppText, BigButton, Card, QrCode, TextField } from '@/components';
import { cleanRef, type PayInfo } from './pay';

/**
 * §12.1 Pay by UPI: open the farmer's UPI app with the intent, or show a QR for another phone, then
 * "I paid" with the optional UPI ref. The payee (or the team) confirms with Payment received.
 */
export function PayCard({ pay, marked, onPaid, testID = 'pay' }: { pay: PayInfo; marked: boolean; onPaid: (ref?: string) => Promise<void>; testID?: string }) {
  const { t } = useT();
  const [showQr, setShowQr] = useState(false);
  const [asking, setAsking] = useState(false);
  const [ref, setRef] = useState('');
  const [error, setError] = useState<'ref' | 'noApp' | 'save' | null>(null);
  const [busy, setBusy] = useState(false);
  const amount = `₹${groupIndian(pay.amountRs)}`;
  const title = t('pay.title', { amount });

  const open = async () => {
    setError(null);
    try {
      await Linking.openURL(pay.intent);
    } catch {
      setError('noApp');
      setShowQr(true);
    }
  };
  const confirm = async () => {
    const r = cleanRef(ref);
    if (!r.ok) return setError('ref');
    setBusy(true);
    setError(null);
    try {
      await onPaid(r.ref);
      setAsking(false);
    } catch {
      setError('save');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title={title} speak={`${title}. ${t('pay.to', { name: pay.payee })}`} testID={testID}>
      <AppText>{t('pay.to', { name: pay.payee })}</AppText>
      {marked ? (
        <AppText testID={`${testID}-marked`} weight="bold">
          {t('pay.marked', { name: pay.payee })}
        </AppText>
      ) : null}
      <BigButton testID={`${testID}-upi`} label={t('pay.openUpi')} icon="cellphone-arrow-down" onPress={() => void open()} />
      <BigButton testID={`${testID}-qr`} label={showQr ? t('pay.hideQr') : t('pay.showQr')} icon="qrcode" variant="secondary" onPress={() => setShowQr((v) => !v)} />
      {showQr ? <QrCode testID={`${testID}-qrcode`} value={pay.intent} label={t('pay.qrLabel', { amount, name: pay.payee })} /> : null}
      {!marked && !asking ? <BigButton testID={`${testID}-ipaid`} label={t('pay.iPaid')} icon="check-circle-outline" variant="secondary" onPress={() => setAsking(true)} /> : null}
      {asking ? (
        <>
          <TextField testID={`${testID}-ref`} label={t('pay.ref')} value={ref} onChangeText={setRef} maxLength={40} autoCapitalize="characters" />
          <BigButton testID={`${testID}-confirm`} label={t('pay.confirm')} icon="send" loading={busy} disabled={busy} onPress={() => void confirm()} />
        </>
      ) : null}
      {error ? (
        <AppText tone="danger" testID={`${testID}-error`} accessibilityLiveRegion="polite">
          {t(`pay.errors.${error}`)}
        </AppText>
      ) : null}
    </Card>
  );
}

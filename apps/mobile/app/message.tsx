import { useEffect, useState } from 'react';
import { Linking, ScrollView } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useT } from '@/i18n/context';
import { AppText, BigButton, Card, TextField } from '@/components';
import { useSession } from '@/features/auth/session';
import { currentFarmerId } from '@/features/auth/api';
import { istToday } from '@/features/plan/plan';
import { loadPlots } from '@/features/plots/api';
import { farmerPlace, type FarmerPlace } from '@/features/profile/api';
import { LimitError, sendRequest } from '@/features/requests/api';
import { buildRequest } from '@/features/requests/requests';

const MESSAGE_TYPES = ['contact', 'privacy_access', 'privacy_erasure', 'privacy_grievance'] as const;
type MessageType = (typeof MESSAGE_TYPES)[number];
/** F38 Call us · WhatsApp us: shown only when the founder has set the numbers (app config, not secrets). */
const TEAM_PHONE = process.env.EXPO_PUBLIC_TEAM_PHONE ?? '';
const TEAM_WHATSAPP = (process.env.EXPO_PUBLIC_TEAM_WHATSAPP ?? '').replace(/[^0-9]/g, '');
const isMessageType = (v: unknown): v is MessageType => MESSAGE_TYPES.includes(v as MessageType);
/** A complaint or a contact message needs words; download and delete do not. */
const needsDetails = (t: MessageType) => t === 'contact' || t === 'privacy_grievance';

/**
 * F38 Contact us and the F37 privacy buttons (Download my data · Delete my account · Raise a
 * complaint): a service request of that type through the email route (PRD §6.4A).
 * The request's location is the farmer's first plot (data we already hold; no GPS asked).
 * Cost: 1–2 reads (profile from cache, plots), 1 write.
 */
export default function MessageScreen() {
  const { t } = useT();
  const params = useLocalSearchParams<{ type?: string }>();
  const type: MessageType = isMessageType(params.type) ? params.type : 'contact';
  const session = useSession();
  const user = session.status === 'signedIn' ? session.user : null;
  const uid = user?.uid;
  const [farmerId, setFarmerId] = useState<string | null>(null);
  const [place, setPlace] = useState<FarmerPlace | null>(null);
  const [where, setWhere] = useState<{ lat: number; lng: number; accuracyM: number; plotId?: string } | null>(null);
  const [details, setDetails] = useState('');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<'phone' | 'details' | 'where' | 'limit' | 'failed' | null>(null);
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!user) return;
    void (async () => {
      const id = await currentFarmerId(user);
      if (!id) return;
      setFarmerId(id);
      const [p, plots] = await Promise.all([farmerPlace(id), loadPlots(id).catch(() => [])]);
      setPlace(p);
      if (p.phone) setPhone(p.phone.replace(/^\+91/, ''));
      const first = plots[0];
      if (first) setWhere({ lat: first.centroid.lat, lng: first.centroid.lng, accuracyM: 0, plotId: first.id });
    })();
    // Only a new sign-in should reload; the user object changes on token refresh.
  }, [uid]);

  async function send() {
    if (!farmerId) return;
    if (needsDetails(type) && !details.trim()) {
      setError('details');
      return;
    }
    const built = buildRequest(
      { type, where, date: null, flexible: true, hours: '', workers: '', acres: '', details, phone },
      { farmerId, zoneId: place?.zoneId, districtId: place?.districtId, stateId: place?.stateId },
    );
    if (!built.ok) {
      setError(built.error);
      return;
    }
    setSending(true);
    setError(null);
    try {
      await sendRequest(farmerId, istToday(), built.data);
      setDone(true);
    } catch (e) {
      setError(e instanceof LimitError ? 'limit' : 'failed');
    } finally {
      setSending(false);
    }
  }

  const back = () => (router.canGoBack() ? router.back() : router.replace('/profile'));

  if (done) {
    return (
      <SafeAreaView className="flex-1 bg-background">
        <ScrollView testID="message-done" contentContainerClassName="gap-4 p-4 pb-12">
          <Card title={t('message.doneTitle')} speak={`${t('message.doneTitle')}. ${t(`message.done.${type}`)}`}>
            <AppText>{t(`message.done.${type}`)}</AppText>
          </Card>
          <BigButton testID="message-ok" label={t('message.ok')} icon="check" onPress={back} />
        </ScrollView>
      </SafeAreaView>
    );
  }

  const errText =
    error === 'where'
      ? t('message.errWhere')
      : error === 'limit'
        ? t('message.errLimit')
        : error === 'failed'
          ? t('message.errFailed')
          : error === 'details'
            ? t('message.errDetails')
            : null;

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="message" contentContainerClassName="gap-4 p-4 pb-12">
        <AppText variant="headline">{t(`message.title.${type}`)}</AppText>
        <Card title={t(`message.title.${type}`)} speak={`${t(`message.title.${type}`)}. ${t(`message.intro.${type}`)}`}>
          <AppText>{t(`message.intro.${type}`)}</AppText>
        </Card>
        {type === 'contact' && TEAM_PHONE ? (
          <BigButton testID="contact-call" label={t('message.call')} icon="phone" variant="secondary" onPress={() => void Linking.openURL(`tel:${TEAM_PHONE}`)} />
        ) : null}
        {type === 'contact' && TEAM_WHATSAPP ? (
          <BigButton testID="contact-whatsapp" label={t('message.whatsapp')} icon="whatsapp" variant="secondary" onPress={() => void Linking.openURL(`https://wa.me/${TEAM_WHATSAPP}`)} />
        ) : null}
        <TextField
          testID="message-details"
          label={needsDetails(type) ? t('message.details') : t('message.detailsOptional')}
          value={details}
          onChangeText={setDetails}
          maxLength={500}
          error={error === 'details' ? t('message.errDetails') : undefined}
        />
        <TextField
          testID="message-phone"
          label={t('message.phone')}
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
          maxLength={16}
          error={error === 'phone' ? t('message.errPhone') : undefined}
        />
        {errText && error !== 'details' ? (
          <AppText testID="message-error" tone="danger">
            {errText}
          </AppText>
        ) : null}
        <BigButton testID="message-send" label={sending ? t('message.sending') : t('message.send')} icon="send" loading={sending} disabled={!farmerId} onPress={() => void send()} />
        <BigButton testID="message-cancel" label={t('message.cancel')} icon="close" variant="secondary" onPress={back} />
      </ScrollView>
    </SafeAreaView>
  );
}

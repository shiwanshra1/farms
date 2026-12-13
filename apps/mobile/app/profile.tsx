import { useCallback, useEffect, useState } from 'react';
import { Linking, ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LANGUAGES } from '@anvaddya/shared';
import { useT } from '@/i18n/context';
import { AppText, Badge, BigButton, Card, IconTile, Skeleton, type IconName } from '@/components';
import { useSession } from '@/features/auth/session';
import {
  currentFarmerId,
  linkedLogins,
  linkGoogle,
  signOut,
  SignInFailure,
} from '@/features/auth/api';
import { loadDetails, type MyDetails } from '@/features/me/api';
import { whatsappLoginOn } from '@/features/auth/whatsapp';
import { SoonRow } from '@/features/me/components/SoonRow';

type Logins = { google: boolean; whatsapp: boolean };

const TEAM_PHONE = process.env.EXPO_PUBLIC_TEAM_PHONE ?? '';
const TEAM_WHATSAPP = process.env.EXPO_PUBLIC_TEAM_WHATSAPP ?? TEAM_PHONE;

/**
 * F36 Profile & settings: my details (edit = "Correct my data"), alert channels, linked logins
 * (Link Google · Link WhatsApp), My requests, My data and privacy, Contact us, the Me Coming soon
 * entries, Sign out. Cost: 2 reads (farmers/{id}, users/{uid}).
 */
export default function ProfileScreen() {
  const { lang, t } = useT();
  const session = useSession();
  const user = session.status === 'signedIn' ? session.user : null;
  const uid = user?.uid;
  const params = useLocalSearchParams<{ linked?: string }>();
  const [logins, setLogins] = useState<Logins | null>(null);
  const [me, setMe] = useState<MyDetails | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ tone: 'danger' | 'muted'; text: string } | null>(
    params.linked === 'whatsapp' ? { tone: 'muted', text: t('profile.linkedWhatsapp') } : null,
  );

  const load = useCallback(async () => {
    if (!user) return;
    const [l, id] = await Promise.all([linkedLogins(user), currentFarmerId(user)]);
    setLogins(l);
    if (id) setMe(await loadDetails(id).catch(() => null));
    // Only a new sign-in should reload; the user object changes on token refresh.
  }, [uid]);

  useEffect(() => {
    void load();
  }, [load]);

  async function addGoogle() {
    if (!user) return;
    setBusy(true);
    setNote(null);
    try {
      await linkGoogle(user, lang);
      setNote({ tone: 'muted', text: t('profile.linkedGoogle') });
      // The cached users doc is older than this link; show what just happened.
      setLogins((l) => (l ? { ...l, google: true } : l));
    } catch (e) {
      const reason = e instanceof SignInFailure ? e.reason : 'failed';
      setNote({
        tone: 'danger',
        text:
          reason === 'inUse'
            ? t('profile.googleInUse')
            : reason === 'cancelled'
              ? t('start.cancelled')
              : t('profile.linkFailed'),
      });
    } finally {
      setBusy(false);
    }
  }

  async function leave() {
    await signOut();
    router.replace('/');
  }

  const row = (testID: string, name: string, on: boolean) => (
    <Badge
      testID={testID}
      tone={on ? 'success' : 'neutral'}
      icon={on ? 'check-circle' : 'minus-circle-outline'}
      label={`${name}: ${on ? t('profile.linked') : t('profile.notLinked')}`}
    />
  );
  type Row = [testID: string, icon: IconName, label: string, onPress: () => void];
  const section = (key: string, title: string, rows: Row[]) => (
    <View className="gap-2" testID={`profile-section-${key}`}>
      <AppText variant="title">{title}</AppText>
      {rows.map(([id, icon, label, onPress]) => (
        <IconTile key={id} testID={id} icon={icon} label={label} onPress={onPress} />
      ))}
    </View>
  );
  const language = LANGUAGES.find((l) => l.code === (me?.language ?? lang));
  const channelWords = (me?.channels ?? []).map((c) =>
    t(`profile.channel.${c === 'whatsapp' ? 'whatsapp' : c === 'sms' ? 'sms' : 'app'}`),
  );

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="profile" contentContainerClassName="gap-4 p-4 pb-12">
        <AppText variant="headline">{t('profile.title')}</AppText>
        {!me ? (
          <Skeleton />
        ) : (
          <Card
            title={me.name || t('profile.noName')}
            speak={[
              me.name,
              me.villageName,
              language?.native,
              t('profile.alertsOn', { list: channelWords.join(', ') }),
            ]
              .filter(Boolean)
              .join('. ')}
            testID="profile-details"
          >
            {me.villageName ? (
              <AppText testID="profile-village">
                {t('profile.village', { name: me.villageName })}
              </AppText>
            ) : null}
            <AppText testID="profile-language">
              {t('profile.language', { name: language?.native ?? '' })}
            </AppText>
            {me.phone ? <AppText>{t('profile.phone', { phone: me.phone })}</AppText> : null}
            <AppText testID="profile-channels">
              {t('profile.alertsOn', { list: channelWords.join(', ') })}
            </AppText>
            <BigButton
              testID="profile-edit"
              label={t('profile.edit')}
              icon="account-edit-outline"
              variant="secondary"
              onPress={() => router.push('/profile-edit')}
            />
          </Card>
        )}
        {!logins ? null : (
          <Card
            title={t('profile.logins')}
            speak={[
              t('profile.logins'),
              `Google: ${logins.google ? t('profile.linked') : t('profile.notLinked')}`,
              `WhatsApp: ${logins.whatsapp ? t('profile.linked') : t('profile.notLinked')}`,
            ].join('. ')}
          >
            {row('login-google', 'Google', logins.google)}
            {whatsappLoginOn() || logins.whatsapp
              ? row('login-whatsapp', 'WhatsApp', logins.whatsapp)
              : null}
            {!logins.google ? (
              <BigButton
                testID="link-google"
                label={t('profile.linkGoogle')}
                icon="google"
                loading={busy}
                onPress={() => void addGoogle()}
              />
            ) : null}
            {!logins.whatsapp && whatsappLoginOn() ? (
              <BigButton
                testID="link-whatsapp"
                label={t('profile.linkWhatsapp')}
                icon="whatsapp"
                onPress={() => router.push('/link-whatsapp')}
              />
            ) : null}
          </Card>
        )}
        {note ? (
          <AppText testID="profile-note" tone={note.tone}>
            {note.text}
          </AppText>
        ) : null}
        {/* UX 1.1 §5.8 sections: each row opens its screen. */}
        {section('farm', t('me11.sectionFarm'), [
          ['profile-farms', 'sprout-outline', t('me11.myFarms'), () => router.push('/farm')],
          ['profile-crops', 'leaf', t('me11.myCrops'), () => router.push('/farm')],
        ])}
        {section('records', t('me11.sectionRecords'), [
          [
            'profile-records',
            'card-account-details-outline',
            t('me11.farmRecords'),
            () => router.push('/farm-records'),
          ],
          [
            'profile-nominee',
            'account-heart-outline',
            t('me11.nominee'),
            () => router.push('/farm-records'),
          ],
        ])}
        <SoonRow place="me" title={t('profile.soonTitle')} />
        {section('more', t('me11.sectionMore'), [
          [
            'profile-requests',
            'clipboard-list-outline',
            t('profile.myRequests'),
            () => router.push('/requests'),
          ],
          [
            'profile-schemes',
            'file-document-multiple-outline',
            t('me11.schemes'),
            () => router.push('/schemes'),
          ],
          [
            'profile-insurance',
            'shield-check-outline',
            t('me11.insurance'),
            () => router.push('/insurance'),
          ],
          ...(TEAM_PHONE
            ? [
                [
                  'profile-call',
                  'phone',
                  t('me11.callUs'),
                  () => void Linking.openURL(`tel:${TEAM_PHONE}`),
                ] as Row,
              ]
            : []),
          ...(TEAM_WHATSAPP
            ? [
                [
                  'profile-whatsapp',
                  'whatsapp',
                  t('me11.whatsappUs'),
                  () => void Linking.openURL(`https://wa.me/${TEAM_WHATSAPP.replace(/\D/g, '')}`),
                ] as Row,
              ]
            : []),
          [
            'profile-contact',
            'message-text-outline',
            t('profile.contact'),
            () => router.push({ pathname: '/message', params: { type: 'contact' } }),
          ],
          [
            'profile-report',
            'alert-circle-outline',
            t('me11.report'),
            () => router.push({ pathname: '/message', params: { type: 'contact' } }),
          ],
        ])}
        {section('app', t('me11.sectionApp'), [
          [
            'profile-settings',
            'format-size',
            t('me11.appSettings'),
            () => router.push('/settings'),
          ],
          [
            'profile-privacy',
            'shield-account-outline',
            t('profile.privacy'),
            () => router.push('/privacy'),
          ],
          ['profile-about', 'information-outline', t('me11.about'), () => router.push('/about')],
        ])}
        <SoonRow place="about" title={t('profile.aboutTitle')} />
        <BigButton
          testID="sign-out"
          label={t('start.signOut')}
          icon="logout"
          variant="secondary"
          onPress={() => void leave()}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

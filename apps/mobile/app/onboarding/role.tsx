import { useState } from 'react';
import { ScrollView } from 'react-native';
import { Redirect, router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { SignUpAs } from '@anvaddya/shared';
import { useT } from '@/i18n/context';
import { AppText, BigButton, ChoiceRow, SpeakerButton } from '@/components';
import { useSession } from '@/features/auth/session';
import { chooseRoles, writeConsent } from '@/features/auth/api';
import { clearPending, loadPending, markConsented } from '@/features/onboarding/storage';
import { ROLE_CHOICES, firstActive, toggle } from '@/features/roles/roles';

/**
 * 0.3.1 Who are you? Asked once after Google sign-in and consent (founder, 19 Dec): farmer, buyer
 * and/or farm worker; one person can be all three. Switch or add later in More → My roles.
 * 1 call (POST /v1/auth/roles); joining as a farmer also writes the pending consent (1 write).
 */
export default function RoleScreen() {
  const { t } = useT();
  const session = useSession();
  const [picked, setPicked] = useState<SignUpAs[]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  if (session.status === 'signedOut') return <Redirect href="/onboarding/consent" />;

  const go = async () => {
    const active = firstActive(picked);
    if (!active || session.status !== 'signedIn') return;
    setBusy(true);
    setFailed(false);
    try {
      const out = await chooseRoles(session.user, picked, active);
      const pending = await loadPending();
      if (out.farmerId && pending) {
        await writeConsent(out.farmerId, pending);
        await markConsented(session.user.uid);
        // A buyer or worker keeps the pending consent for their own sign-up form.
        if (!out.roles.some((r) => r !== 'farmer')) await clearPending();
      }
      router.replace('/');
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="role-screen" contentContainerClassName="gap-4 p-4 pb-12">
        <AppText variant="headline" weight="bold" accessibilityRole="header">
          {t('role.title')}
        </AppText>
        <AppText tone="muted">{t('role.pickHint')}</AppText>
        <SpeakerButton
          testID="role-speak"
          text={[
            t('role.title'),
            t('role.pickHint'),
            ...ROLE_CHOICES.map((c) => `${t(`role.${c.as}`)}: ${t(`role.${c.as}Body`)}`),
          ].join('. ')}
        />
        {ROLE_CHOICES.map((c) => (
          <ChoiceRow
            key={c.as}
            kind="checkbox"
            testID={`role-${c.as}`}
            label={`${t(`role.${c.as}`)}: ${t(`role.${c.as}Body`)}`}
            selected={picked.includes(c.as)}
            onPress={() => setPicked((p) => toggle(p, c.as))}
          />
        ))}
        {picked
          .filter((as) => as !== 'farmer')
          .map((as) => (
            <AppText key={as} testID={`role-notice-${as}`} tone="muted">
              {t(`role.${as}Notice`)}
            </AppText>
          ))}
        {failed ? (
          <AppText testID="role-error" tone="danger">
            {t('role.failed')}
          </AppText>
        ) : null}
        <BigButton
          testID="role-continue"
          label={t('role.continue')}
          icon="arrow-right"
          onPress={() => void go()}
          disabled={!picked.length}
          disabledReason={t('role.pickOne')}
          loading={busy}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, View } from 'react-native';
import type { WaStartRes } from '@anvaddya/shared';
import { useT } from '@/i18n/context';
import { AppText, BigButton, Card } from '@/components';
import { useSession } from '@/features/auth/session';
import { secondsLeft, startWa, waStatus, WaStartError, WA_POLL_MS, type WaError, type WaMode } from '@/features/auth/whatsapp';

type State =
  | { step: 'starting' }
  | { step: 'waiting'; session: WaStartRes }
  | { step: 'finishing' }
  | { step: 'expired' }
  | { step: 'conflict' }
  | { step: 'error'; reason: WaError | 'finish' };

type Props = {
  mode: WaMode;
  /** Gets the custom token once the farmer's message arrived. Throw to show a retry. */
  onVerified: (customToken: string) => Promise<void>;
  onCancel: () => void;
};

/**
 * F03 / F36 Verify on WhatsApp (PRD §6.12): get a session, show "LOGIN <code>", open wa.me,
 * then ask every 2 s until the webhook marked it verified (10 minutes at most).
 */
export function WaVerify({ mode, onVerified, onCancel }: Props) {
  const { t } = useT();
  const session = useSession();
  const user = session.status === 'signedIn' ? session.user : undefined;
  const [state, setState] = useState<State>({ step: 'starting' });
  const [now, setNow] = useState(() => Date.now());
  const alive = useRef(true);

  const begin = useCallback(async () => {
    setState({ step: 'starting' });
    try {
      const s = await startWa(mode, user);
      if (alive.current) setState({ step: 'waiting', session: s });
    } catch (e) {
      if (alive.current) setState({ step: 'error', reason: e instanceof WaStartError ? e.reason : 'failed' });
    }
    // Start once per screen; the user object changes on token refresh.
  }, [mode]);

  useEffect(() => {
    alive.current = true;
    void begin();
    return () => {
      alive.current = false;
    };
  }, [begin]);

  const sid = state.step === 'waiting' ? state.session.sid : null;
  const expiresAt = state.step === 'waiting' ? state.session.expiresAt : null;

  useEffect(() => {
    if (!sid || !expiresAt) return;
    let busy = false;
    const timer = setInterval(() => {
      setNow(Date.now());
      if (busy) return;
      if (secondsLeft(expiresAt, Date.now()) === 0) {
        setState({ step: 'expired' });
        return;
      }
      busy = true;
      void waStatus(sid)
        .then(async (r) => {
          if (!alive.current) return;
          if (r.status === 'expired') setState({ step: 'expired' });
          else if (r.status === 'conflict') setState({ step: 'conflict' });
          else if (r.status === 'verified') {
            setState({ step: 'finishing' });
            try {
              await onVerified(r.customToken);
            } catch {
              if (alive.current) setState({ step: 'error', reason: 'finish' });
            }
          }
        })
        .finally(() => {
          busy = false;
        });
    }, WA_POLL_MS);
    return () => clearInterval(timer);
  }, [sid, expiresAt, onVerified]);

  const left = expiresAt ? secondsLeft(expiresAt, now) : 0;
  const clock = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;

  return (
    <View className="gap-4">
      <AppText variant="headline" weight="bold">
        {t(mode === 'link' ? 'wa.linkTitle' : 'wa.title')}
      </AppText>
      {state.step === 'starting' ? <AppText tone="muted">{t('wa.starting')}</AppText> : null}
      {state.step === 'waiting' ? (
        <>
          <Card title={t('wa.sendThis')} speak={`${t('wa.sendThis')}. LOGIN ${state.session.code.split('').join(' ')}. ${t('wa.howTo')}`}>
            <AppText testID="wa-code" variant="headline" weight="bold">
              {`LOGIN ${state.session.code}`}
            </AppText>
            <AppText tone="muted">{t('wa.howTo')}</AppText>
          </Card>
          <BigButton testID="wa-open" label={t('wa.open')} icon="whatsapp" onPress={() => void Linking.openURL(state.session.waLink)} />
          <AppText testID="wa-waiting" tone="muted">
            {t('wa.waiting', { time: clock })}
          </AppText>
        </>
      ) : null}
      {state.step === 'finishing' ? <AppText testID="wa-finishing">{t('wa.verified')}</AppText> : null}
      {state.step === 'expired' || state.step === 'conflict' || state.step === 'error' ? (
        <>
          <AppText testID="wa-problem" tone="danger">
            {state.step === 'expired'
              ? t('wa.expired')
              : state.step === 'conflict'
                ? t('wa.conflict')
                : state.reason === 'tooMany'
                  ? t('wa.tooMany')
                  : t('wa.failed')}
          </AppText>
          {state.step !== 'conflict' ? <BigButton testID="wa-again" label={t('wa.newCode')} icon="refresh" onPress={() => void begin()} /> : null}
        </>
      ) : null}
      <BigButton testID="wa-cancel" label={t('wa.cancel')} icon="close" variant="secondary" onPress={onCancel} />
    </View>
  );
}

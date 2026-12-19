import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import type { SignUpAs } from '@anvaddya/shared';
import { useT } from '@/i18n/context';
import { AppText, Badge, BigButton, Card, Icon } from '@/components';
import { color } from '@/theme';
import { useSession } from '@/features/auth/session';
import { bootstrap, chooseRoles, loginRole } from '@/features/auth/api';
import { loadMyRoles, type MyRole } from '@/features/onboarding/storage';
import { ROLE_CHOICES } from './roles';

/**
 * 0.3.1 Me → My roles (founder, 19 Dec): the role in use, switch to another role this person has,
 * or join one more. One person can be farmer, buyer and farm worker. Reads: none (roles kept on the
 * phone; one bootstrap call only if the phone has never seen them). Switching: 1 call.
 */
export function RoleSwitcher() {
  const { t, lang } = useT();
  const session = useSession();
  const [roles, setRoles] = useState<MyRole[] | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const [busy, setBusy] = useState<SignUpAs | null>(null);
  const [failed, setFailed] = useState(false);
  const user = session.status === 'signedIn' ? session.user : null;

  useEffect(() => {
    if (!user) return;
    let live = true;
    void (async () => {
      const saved = await loadMyRoles(user.uid);
      const list = saved?.length
        ? saved
        : ((await bootstrap(user, lang).catch(() => null))?.roles ?? []);
      const now = await loginRole(user);
      if (live) {
        setRoles(list);
        setActive(now);
      }
    })().catch(() => undefined); // No roles to show: the card stays hidden.
    return () => {
      live = false;
    };
  }, [user, lang]);

  // Team logins (agents, staff) have no roles to switch.
  if (!user || !roles || !roles.length) return null;

  const use = async (as: SignUpAs, join: boolean) => {
    setBusy(as);
    setFailed(false);
    try {
      await chooseRoles(user, join ? [as] : [], as);
      router.replace('/');
    } catch {
      setFailed(true);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card
      title={t('role.myRoles')}
      speak={`${t('role.myRoles')}. ${t('role.myRolesHint')}`}
      testID="my-roles"
    >
      <AppText tone="muted">{t('role.myRolesHint')}</AppText>
      {ROLE_CHOICES.map((c) => {
        const has = roles.includes(c.role);
        const inUse = active === c.role;
        return (
          <View
            key={c.as}
            testID={`my-role-${c.as}`}
            className="gap-2 rounded-tile border-2 border-border bg-surface p-3"
          >
            <View className="flex-row items-center gap-3">
              <Icon name={c.icon} size={28} color={color.primary} />
              <AppText weight="bold" className="flex-1">
                {t(`role.${c.as}`)}
              </AppText>
              {inUse ? (
                <Badge testID={`my-role-${c.as}-inuse`} tone="success" label={t('role.using')} />
              ) : null}
            </View>
            {inUse ? null : (
              <BigButton
                testID={`my-role-${c.as}-${has ? 'switch' : 'join'}`}
                label={has ? t('role.switch') : t('role.join')}
                icon={has ? 'account-switch-outline' : 'plus-circle-outline'}
                variant="secondary"
                loading={busy === c.as}
                disabled={busy !== null}
                onPress={() => void use(c.as, !has)}
              />
            )}
          </View>
        );
      })}
      {failed ? (
        <AppText testID="my-roles-error" tone="danger">
          {t('role.failed')}
        </AppText>
      ) : null}
    </Card>
  );
}

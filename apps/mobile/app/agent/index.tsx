import { useCallback, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { color } from '@/theme';
import { useT } from '@/i18n/context';
import { AppText, Badge, BigButton, Card, ChoiceRow, EmptyState, Icon, PressScale, Skeleton, TextField } from '@/components';
import type { IconName } from '@/components/Icon';
import { useSession } from '@/features/auth/session';
import { agentZones, signOut } from '@/features/auth/api';
import { filterFarmers, type AgentFarmer } from '@/features/agent/agent';
import { loadMyFarmers, loadMyTasks, markTaskDone, type LiveTask } from '@/features/agent/api';

type Tab = 'farmers' | 'tasks' | 'me';
const TABS: { key: Tab; icon: IconName }[] = [
  { key: 'farmers', icon: 'account-group-outline' },
  { key: 'tasks', icon: 'clipboard-check-outline' },
  { key: 'me', icon: 'account-circle-outline' },
];

/**
 * A36 field agent mode (PRD §6.8): Farmers · Tasks · Me. Cost on open: 1 farmers query (my zones,
 * ≤ 100) and 1 tasks query (mine, open, ≤ 30); no listeners. A08 Partner mode stays Coming soon.
 */
export default function AgentHome() {
  const { t } = useT();
  const session = useSession();
  const user = session.status === 'signedIn' ? session.user : null;
  const [tab, setTab] = useState<Tab>('farmers');
  const [farmers, setFarmers] = useState<AgentFarmer[] | null>(null);
  const [tasks, setTasks] = useState<LiveTask[] | null>(null);
  const [search, setSearch] = useState('');
  const [village, setVillage] = useState<string | null>(null);

  const reload = useCallback(() => {
    if (!user) return;
    void (async () => {
      const zones = (await agentZones(user)) ?? [];
      const [f, tk] = await Promise.all([loadMyFarmers(zones).catch(() => []), loadMyTasks(user.uid).catch(() => [])]);
      setFarmers(f);
      setTasks(tk);
    })();
    // Reload on focus and for a new sign-in only.
  }, [user?.uid]);
  useFocusEffect(reload);

  const done = async (id: string) => {
    await markTaskDone(id).catch(() => undefined);
    setTasks((list) => (list ?? []).filter((x) => x.id !== id));
  };
  const villages = [...new Set((farmers ?? []).map((f) => f.villageName).filter(Boolean))].sort();
  const shown = filterFarmers(farmers ?? [], search, village);
  const nameOf = (id?: string) => (farmers ?? []).find((f) => f.id === id)?.name;

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID={`agent-screen-${tab}`} contentContainerClassName="gap-4 p-4 pb-12" keyboardShouldPersistTaps="handled">
        <AppText variant="headline" accessibilityRole="header">
          {t(`agent.tab.${tab}`)}
        </AppText>
        {tab === 'farmers' ? (
          <>
            <BigButton testID="agent-add" label={t('agent.add')} icon="account-plus-outline" onPress={() => router.push('/agent/add-farmer')} />
            <BigButton testID="agent-group" label={t('agent.group')} icon="account-multiple-plus-outline" variant="secondary" onPress={() => router.push('/agent/group')} />
            <TextField testID="agent-search" label={t('agent.search')} value={search} maxLength={60} onChangeText={setSearch} />
            {villages.length > 1 ? (
              <View className="gap-2">
                <ChoiceRow testID="agent-village-all" label={t('agent.allVillages')} selected={village === null} onPress={() => setVillage(null)} />
                {villages.map((v) => (
                  <ChoiceRow key={v} testID={`agent-village-${v}`} label={v} selected={village === v} onPress={() => setVillage(v)} />
                ))}
              </View>
            ) : null}
            {farmers === null ? <Skeleton lines={4} /> : null}
            {farmers && !shown.length ? <EmptyState testID="agent-farmers-none" icon="account-search-outline" title={t('agent.tab.farmers')} body={t('agent.noFarmers')} /> : null}
            {shown.map((f) => (
              <Card key={f.id} testID={`agent-farmer-${f.id}`} title={f.name} speak={`${f.name}, ${f.villageName}`}>
                <AppText tone="muted">{f.villageName}</AppText>
                <Badge label={f.hasLogin ? t('agent.onApp') : t('agent.notOnApp')} tone={f.hasLogin ? 'success' : 'todo'} icon={f.hasLogin ? 'cellphone-check' : 'cellphone-off'} />
                <BigButton testID={`agent-visit-${f.id}`} label={t('agent.logVisit')} icon="map-marker-check-outline" variant="secondary" onPress={() => router.push({ pathname: '/agent/visit/[farmerId]', params: { farmerId: f.id, name: f.name } })} />
                <BigButton testID={`agent-request-${f.id}`} label={t('agent.raise')} icon="hand-heart-outline" variant="secondary" onPress={() => router.push({ pathname: '/agent/request/[farmerId]', params: { farmerId: f.id } })} />
              </Card>
            ))}
          </>
        ) : null}
        {tab === 'tasks' ? (
          <>
            {tasks === null ? <Skeleton lines={3} /> : null}
            {tasks && !tasks.length ? <EmptyState testID="agent-tasks-none" icon="clipboard-check-outline" title={t('agent.tab.tasks')} body={t('agent.noTasks')} /> : null}
            {tasks?.map((k) => (
              <Card key={k.id} testID={`agent-task-${k.id}`} title={t(`agent.taskKind.${k.kind}`)} speak={`${t(`agent.taskKind.${k.kind}`)}. ${k.note}`}>
                <AppText>{k.note}</AppText>
                {nameOf(k.farmerId) ? <AppText tone="muted">{nameOf(k.farmerId)}</AppText> : null}
                <Badge label={t('agent.due', { date: k.dueOn })} tone="todo" icon="calendar-clock" />
                <BigButton testID={`agent-task-${k.id}-done`} label={t('agent.done')} icon="check" onPress={() => void done(k.id)} />
              </Card>
            ))}
          </>
        ) : null}
        {tab === 'me' ? (
          <>
            <Card testID="agent-me" title={t('agent.me')} speak={t('agent.me')}>
              <AppText>{user?.email ?? user?.phoneNumber ?? ''}</AppText>
              <Badge label={t('agent.partnerSoon')} tone="neutral" icon="clock-outline" />
            </Card>
            <BigButton testID="agent-sign-out" label={t('agent.signOut')} icon="logout" variant="secondary" onPress={() => void signOut().then(() => router.replace('/'))} />
          </>
        ) : null}
      </ScrollView>
      <View accessibilityRole="tablist" className="flex-row border-t border-border bg-surface px-1 pb-2">
        {TABS.map(({ key, icon }) => (
          <PressScale key={key} testID={`agent-tab-${key}`} accessibilityRole="tab" accessibilityState={{ selected: tab === key }} accessibilityLabel={t(`agent.tab.${key}`)} onPress={() => setTab(key)} className="min-h-14 flex-1 items-center justify-center gap-1 pt-2">
            <Icon name={icon} size={24} color={tab === key ? color.primary : color.inkSubtle} />
            <AppText variant="caption" weight={tab === key ? 'bold' : 'regular'}>
              {t(`agent.tab.${key}`)}
            </AppText>
          </PressScale>
        ))}
      </View>
    </SafeAreaView>
  );
}

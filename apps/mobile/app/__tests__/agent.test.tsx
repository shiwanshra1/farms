import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import AgentHome from '../agent/index';
import GroupOnboarding from '../agent/group';
import AddFarmer from '../agent/add-farmer';
import LogVisit from '../agent/visit/[farmerId]';
import RaiseRequest from '../agent/request/[farmerId]';
import { I18nProvider } from '@/i18n/context';
import { loadMyFarmers, loadMyTasks, markTaskDone, raiseRequest, saveNewFarmer, saveVisit } from '@/features/agent/api';

let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<{ useEffect: (cb: () => void, deps: unknown[]) => void }>('react');
  return {
    router: { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: () => true },
    useLocalSearchParams: () => mockParams,
    useFocusEffect: (cb: () => void) => useEffect(cb, [cb]),
  };
});
jest.mock('@/features/auth/session', () => {
  const user = { uid: 'u-agent', email: 'agent@example.test' };
  return { useSession: () => ({ status: 'signedIn', user }) };
});
jest.mock('@/features/auth/api', () => ({ agentZones: jest.fn(async () => ['zone-ballia-1']), signOut: jest.fn(async () => undefined) }));
jest.mock('@/features/content/api', () => ({
  loadContent: jest.fn(async () => ({ bundle: { districts: [{ id: 'up-ballia', stateId: 'UP', name: { en: 'Ballia', hi: 'बलिया' }, agroRegionId: 'r' }] } })),
}));
jest.mock('@/features/agent/api', () => ({
  loadMyFarmers: jest.fn(async () => []),
  loadMyTasks: jest.fn(async () => []),
  markTaskDone: jest.fn(async () => undefined),
  saveNewFarmer: jest.fn(async () => undefined),
  saveVisit: jest.fn(async () => undefined),
  raiseRequest: jest.fn(async () => 'sent'),
  loadFarmerForAgent: jest.fn(async () => ({ id: 'f1', name: 'Sita', villageName: 'Sonpur', phone: '+919811111111', hasLogin: true, zoneId: 'zone-ballia-1', districtId: 'up-ballia', stateId: 'UP' })),
}));

const wrap = (el: React.ReactElement) => render(<I18nProvider initial="en">{el}</I18nProvider>);
const farmer = (id: string, name: string, villageName: string) => ({ id, name, villageName, phone: null, hasLogin: false, zoneId: 'zone-ballia-1', districtId: 'up-ballia', stateId: 'UP' });

beforeEach(() => {
  mockParams = {};
  jest.clearAllMocks();
});

describe('A36 field agent mode', () => {
  it('Farmers: my zone list with search and village filter; Tasks: Done marks one; Me: sign out', async () => {
    jest.mocked(loadMyFarmers).mockResolvedValue([farmer('a', 'Sita', 'Sonpur'), farmer('b', 'Ramesh', 'Rampur')]);
    jest.mocked(loadMyTasks).mockResolvedValue([{ id: 't1', agentUid: 'u-agent', farmerId: 'a', kind: 'call', note: 'Ask about the drip quote', dueOn: '2026-12-20', status: 'open' }] as never);
    await wrap(<AgentHome />);
    expect(await screen.findByTestId('agent-farmer-a')).toBeTruthy();
    expect(loadMyFarmers).toHaveBeenCalledWith(['zone-ballia-1']);
    await fireEvent.press(screen.getByTestId('agent-village-Rampur'));
    expect(screen.queryByTestId('agent-farmer-a')).toBeNull();
    await fireEvent.press(screen.getByTestId('agent-visit-b'));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/agent/visit/[farmerId]', params: { farmerId: 'b', name: 'Ramesh' } });
    await fireEvent.press(screen.getByTestId('agent-tab-tasks'));
    expect(screen.getByTestId('agent-task-t1')).toHaveTextContent(/Sita/);
    await fireEvent.press(screen.getByTestId('agent-task-t1-done'));
    await waitFor(() => expect(markTaskDone).toHaveBeenCalledWith('t1'));
    expect(screen.queryByTestId('agent-task-t1')).toBeNull();
    await fireEvent.press(screen.getByTestId('agent-tab-me'));
    expect(screen.getByTestId('agent-me')).toHaveTextContent(/Partner mode: coming soon/);
  });

  it('group onboarding pre-fills the village and keeps it for the next farmer', async () => {
    await wrap(<GroupOnboarding />);
    await fireEvent.changeText(screen.getByTestId('agent-group-village'), 'Rampur');
    await fireEvent.changeText(screen.getByTestId('agent-group-fpo'), 'Rampur FPO');
    await fireEvent.press(screen.getByTestId('agent-group-start'));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/agent/add-farmer', params: { village: 'Rampur', group: 'Rampur FPO' } });
  });

  it('add farmer: not without the farmer agreeing; saves farmer + consent; village stays for the next', async () => {
    mockParams = { village: 'Rampur', group: 'Rampur FPO' };
    await wrap(<AddFarmer />);
    expect(screen.getByTestId('agent-village').props.value).toBe('Rampur');
    expect(screen.getByTestId('agent-add-group')).toHaveTextContent('Group: Rampur FPO');
    await fireEvent.changeText(screen.getByTestId('agent-name'), 'Ramesh');
    await fireEvent.press(await screen.findByTestId('agent-district-up-ballia'));
    await fireEvent.press(screen.getByTestId('agent-smartphone-no'));
    await fireEvent.press(screen.getByTestId('agent-save'));
    expect(await screen.findByTestId('agent-error')).toHaveTextContent('The farmer must agree before you save.');
    expect(saveNewFarmer).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('agent-agreed'));
    await fireEvent.press(screen.getByTestId('agent-save'));
    await waitFor(() => expect(saveNewFarmer).toHaveBeenCalledTimes(1));
    const w = jest.mocked(saveNewFarmer).mock.calls[0]![0];
    expect(w.farmer).toMatchObject({ name: 'Ramesh', villageName: 'Rampur', zoneId: 'zone-ballia-1' });
    expect(w.consent).toMatchObject({ method: 'agent_verbal', witnessUid: 'u-agent' });
    expect(await screen.findByTestId('agent-added')).toHaveTextContent(/Saved Ramesh/);
    expect(screen.getByTestId('agent-village').props.value).toBe('Rampur');
    expect(screen.getByTestId('agent-name').props.value).toBe('');
  });

  it('log visit writes 1 doc; raise request sends it for the farmer', async () => {
    mockParams = { farmerId: 'f1', name: 'Sita' };
    await wrap(<LogVisit />);
    await fireEvent.press(screen.getByTestId('agent-visit-save'));
    expect(await screen.findByTestId('agent-visit-error')).toHaveTextContent('Choose why you visited.');
    await fireEvent.press(screen.getByTestId('agent-purpose-advice'));
    await fireEvent.press(screen.getByTestId('agent-visit-save'));
    await waitFor(() => expect(saveVisit).toHaveBeenCalledTimes(1));
    expect(saveVisit).toHaveBeenCalledWith('f1', expect.objectContaining({ kind: 'visit', agentUid: 'u-agent', purpose: 'advice' }));
  });

  it('raise request for a farmer', async () => {
    mockParams = { farmerId: 'f1' };
    await wrap(<RaiseRequest />);
    await fireEvent.press(await screen.findByTestId('agent-type-scheme_help'));
    await fireEvent.press(screen.getByTestId('agent-raise-send'));
    await waitFor(() => expect(raiseRequest).toHaveBeenCalledWith(expect.objectContaining({ id: 'f1', phone: '+919811111111' }), 'scheme_help', ''));
    expect(await screen.findByTestId('agent-raise-note')).toHaveTextContent(/team will call/);
  });
});

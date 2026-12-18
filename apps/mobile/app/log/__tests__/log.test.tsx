import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import LogScreen from '../[planId]';
import { I18nProvider } from '@/i18n/context';
import { saveLog } from '@/features/crops/api';
import { buildLog, needsFeedback, num } from '@/features/logs/logs';
import { istToday } from '@/features/plan/plan';

let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  router: { replace: jest.fn(), push: jest.fn(), back: jest.fn() },
  useLocalSearchParams: () => mockParams,
}));
jest.mock('@/features/auth/session', () => {
  const user = { uid: 'u1' };
  return { useSession: () => ({ status: 'signedIn', user }) };
});
jest.mock('@/features/auth/api', () => ({ currentFarmerId: jest.fn(async () => 'f1') }));
jest.mock('@/features/home/api', () => ({ requestHomeRebuild: jest.fn(async () => undefined) }));
jest.mock('@/features/crops/api', () => ({
  loadPlan: jest.fn(async () => ({ id: 'cp1', plotId: 'p1', cropId: 'maize', status: 'active' })),
  saveLog: jest.fn(() => ({ id: 'l1', written: Promise.resolve() })),
}));

const wrap = (el: React.ReactElement) => render(<I18nProvider initial="en">{el}</I18nProvider>);
const press = (id: string) => fireEvent.press(screen.getByTestId(id));

beforeEach(() => jest.clearAllMocks());

describe('A24 log builders', () => {
  it('numbers typed with commas and ₹; empty is skipped', () => {
    expect(num('₹1,400')).toBe(1400);
    expect(num('')).toBeUndefined();
    expect(num('-3')).toBeUndefined();
  });
  it('builds valid docs and refuses missing answers', () => {
    expect(buildLog('action', 'cp1', 'p1', { date: '2026-12-19', chip: 'fertiliser', costRs: '1,400', qty: '50', qtyUnit: 'kg' })).toEqual({
      kind: 'action', planId: 'cp1', plotId: 'p1', date: '2026-12-19', chip: 'fertiliser', qty: 50, qtyUnit: 'kg', costRs: 1400, schemaVersion: 1,
    });
    expect(buildLog('harvest', 'cp1', 'p1', { date: '2026-12-19' })).toBeNull();
    expect(buildLog('feedback', 'cp1', 'p1', { date: '2026-12-19', overall: 4 })).toBeNull();
    expect(buildLog('problem', 'cp1', 'p1', { date: '2026-12-19', chip: 'pest', severity: 2, affectedPct: '150' })).toBeNull();
  });
  it('feedback is asked for once the crop is harvested', () => {
    expect(needsFeedback('harvested', [{ kind: 'harvest' }])).toBe(true);
    expect(needsFeedback('harvested', [{ kind: 'feedback' }])).toBe(false);
    expect(needsFeedback('active', [])).toBe(false);
  });
});

describe('A24 log screen', () => {
  it('an action with a cost writes exactly one log', async () => {
    mockParams = { planId: 'cp1', kind: 'action', crop: 'Maize' };
    await wrap(<LogScreen />);
    await screen.findByTestId('log-save');
    await press('log-chip-spray');
    await fireEvent.changeText(screen.getByTestId('log-cost'), '850');
    await press('log-earlier');
    await press('log-save');
    expect(saveLog).toHaveBeenCalledTimes(1);
    const [fid, log, close] = (saveLog as jest.Mock).mock.calls[0];
    expect(fid).toBe('f1');
    expect(log).toMatchObject({ kind: 'action', planId: 'cp1', plotId: 'p1', chip: 'spray', costRs: 850 });
    expect(log.date < istToday()).toBe(true);
    expect(close).toBeUndefined();
    expect(await screen.findByTestId('log-message')).toHaveTextContent('Saved.');
  });

  it('the last picking closes the plan and opens feedback', async () => {
    mockParams = { planId: 'cp1', kind: 'harvest', crop: 'Maize' };
    await wrap(<LogScreen />);
    await screen.findByTestId('log-save');
    await fireEvent.changeText(screen.getByTestId('log-qty'), '12');
    await press('log-sold');
    await fireEvent.changeText(screen.getByTestId('log-price'), '2,150');
    await press('log-where-mandi');
    await press('log-last');
    await press('log-save');
    const [, log, close] = (saveLog as jest.Mock).mock.calls[0];
    expect(log).toMatchObject({ kind: 'harvest', qty: 12, qtyUnit: 'qtl', soldNow: true, priceRsPerQtl: 2150, soldWhere: 'mandi', lastPicking: true });
    expect(close).toBe('cp1');
    await screen.findByTestId('log-message');
    expect(router.replace).toHaveBeenCalledWith({ pathname: '/log/[planId]', params: { planId: 'cp1', kind: 'feedback', crop: 'Maize' } });
  });

  it('feedback needs the three answers; a problem then offers an expert visit', async () => {
    mockParams = { planId: 'cp1', kind: 'feedback', crop: 'Maize' };
    const { unmount } = await wrap(<LogScreen />);
    await screen.findByTestId('log-save');
    await press('log-save');
    expect(saveLog).not.toHaveBeenCalled();
    expect(screen.getByTestId('log-message')).toHaveTextContent(/Please answer/);
    await press('log-overall-4');
    await press('log-advice-partly');
    await press('log-again-yes');
    await press('log-wrong-weather');
    await press('log-save');
    expect((saveLog as jest.Mock).mock.calls[0][1]).toMatchObject({ kind: 'feedback', overall: 4, adviceRight: 'partly', growAgain: true, wentWrong: ['weather'] });
    unmount();
  });

  it('a problem then offers an expert visit', async () => {
    mockParams = { planId: 'cp1', kind: 'problem', crop: 'Maize' };
    await wrap(<LogScreen />);
    await screen.findByTestId('log-save');
    await press('log-chip-pest');
    await press('log-severity-3');
    await press('log-save');
    expect(await screen.findByTestId('log-message')).toHaveTextContent('Saved.');
    await press('log-book');
    expect(router.push).toHaveBeenCalledWith({ pathname: '/request', params: { type: 'expert_visit' } });
  });

  it('offline: the write is queued and the farmer is told', async () => {
    (saveLog as jest.Mock).mockReturnValueOnce({ id: 'l1', written: new Promise(() => undefined) });
    mockParams = { planId: 'cp1', kind: 'problem', crop: 'Maize' };
    await wrap(<LogScreen />);
    await screen.findByTestId('log-save');
    await press('log-save');
    expect(await screen.findByText(/Saved on your phone/, {}, { timeout: 4000 })).toBeTruthy();
  });
});

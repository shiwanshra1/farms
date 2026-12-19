import { fireEvent, render, screen } from '@testing-library/react-native';
import { Share } from 'react-native';
import { router } from 'expo-router';
import OrganicScreen from '../index';
import RecipeScreen from '../[recipeId]';
import OrganicMoveScreen from '../move/[plotId]';
import { I18nProvider } from '@/i18n/context';
import { saveOrganicStart } from '@/features/plots/api';
import { organicCareTasks, organicTasks, recipeText, soilActionsFor } from '@/features/organic/organic';

const L = (en: string) => ({ hi: en, en });
const mockOrganic = {
  recipes: [
    { id: 'jeevamrut', title: L('Jeevamrut'), use: L('Feeds soil life.'), readyInDays: 7, ingredients: [L('Cow dung'), L('Jaggery')], steps: [L('Mix in a drum.'), L('Stir twice a day.')] },
  ],
  plan: [
    { id: 'org-stop', dayOffset: 0, phase: 'conversion', title: L('Stop chemicals'), howTo: L('Note the date.') },
    { id: 'org-jeev', dayOffset: 20, phase: 'bio_inputs', title: L('Use jeevamrut'), howTo: L('With water.'), recipeId: 'jeevamrut' },
    { id: 'org-y3', dayOffset: 1095, phase: 'conversion', title: L('Year 3'), howTo: L('Done.') },
  ],
  soilActions: [
    { id: 'all', when: {}, text: L('Add compost.') },
    { id: 'sandy', when: { soils: ['sandy'] }, text: L('Mulch sandy soil.') },
    { id: 'after-cereal', when: { afterFamily: 'cereal' }, text: L('Grow a pulse.') },
  ],
};
let mockParams: Record<string, string> = {};
let mockPlot: Record<string, unknown> = {};
jest.mock('expo-router', () => ({ router: { push: jest.fn(), back: jest.fn() }, useLocalSearchParams: () => mockParams }));
jest.mock('@/features/auth/session', () => {
  const user = { uid: 'u1' };
  return { useSession: () => ({ status: 'signedIn', user }) };
});
jest.mock('@/features/auth/api', () => ({ currentFarmerId: jest.fn(async () => 'f1') }));
jest.mock('@/features/plan/plan', () => ({
  istToday: () => '2026-12-19',
  addDays: (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10),
}));
jest.mock('@/features/content/api', () => ({
  loadContent: jest.fn(async () => ({ bundle: { organic: mockOrganic, crops: [{ id: 'wheat', family: 'cereal' }] } })),
}));
jest.mock('@/features/plots/usePlots', () => ({ usePlots: () => ({ data: { plots: [{ id: 'p1', name: 'North field' }] } }) }));
jest.mock('@/features/plots/api', () => ({
  loadPlotCached: jest.fn(async () => mockPlot),
  harvestedPlans: jest.fn(async () => [{ cropId: 'wheat', sowDate: '2026-11-01' }]),
  loadHistory: jest.fn(async () => []),
  saveOrganicStart: jest.fn(async () => undefined),
}));

const wrap = (el: React.ReactElement) => render(<I18nProvider initial="en">{el}</I18nProvider>);
const press = (id: string) => fireEvent.press(screen.getByTestId(id));
beforeEach(() => {
  jest.clearAllMocks();
  mockPlot = { id: 'p1', name: 'North field', soilType: 'alluvial', waterSources: ['tubewell'] };
});

describe('A26 organic helpers', () => {
  it('dates the 3-year plan from the start day; care plan gets the tasks due now', () => {
    const tasks = organicTasks(mockOrganic.plan as never, '2026-12-01', '2026-12-19');
    expect(tasks.map((x) => [x.id, x.due, x.when])).toEqual([
      ['org-stop', '2026-12-01', 'now'],
      ['org-jeev', '2026-12-21', 'now'],
      ['org-y3', '2029-11-30', 'later'],
    ]);
    expect(organicCareTasks(mockOrganic.plan as never, undefined, '2026-12-19')).toEqual([]);
    expect(organicCareTasks(mockOrganic.plan as never, '2026-12-01', '2026-12-19').map((x) => x.id)).toEqual(['org-stop', 'org-jeev']);
  });
  it('soil actions match the plot; the share text has numbered steps', () => {
    expect(soilActionsFor(mockOrganic.soilActions as never, { soilType: 'sandy' }, 'cereal').map((a) => a.id)).toEqual(['all', 'sandy', 'after-cereal']);
    expect(soilActionsFor(mockOrganic.soilActions as never, { soilType: 'clay' }, 'pulse').map((a) => a.id)).toEqual(['all']);
    expect(recipeText(mockOrganic.recipes[0] as never, ['en'], { ingredients: 'You need', steps: 'Steps' })).toBe(
      'Jeevamrut\n\nFeeds soil life.\n\nYou need:\n• Cow dung\n• Jaggery\n\nSteps:\n1. Mix in a drum.\n2. Stir twice a day.',
    );
  });
});

describe('A26 organic screens', () => {
  it('hub: recipes, move per plot, organic_help request, certification is Coming soon', async () => {
    await wrap(<OrganicScreen />);
    await screen.findByTestId('organic');
    await press('organic-recipe-jeevamrut');
    expect(router.push).toHaveBeenLastCalledWith({ pathname: '/organic/[recipeId]', params: { recipeId: 'jeevamrut' } });
    await press('organic-move-p1');
    expect(router.push).toHaveBeenLastCalledWith({ pathname: '/organic/move/[plotId]', params: { plotId: 'p1' } });
    await press('organic-help');
    expect(router.push).toHaveBeenLastCalledWith({ pathname: '/request', params: { type: 'organic_help' } });
    await press('organic-cert');
    expect(router.push).toHaveBeenLastCalledWith({ pathname: '/soon/[key]', params: { key: 'certification' } });
  });

  it('recipe: numbered steps from content, Listen on the cards, Share sends the text', async () => {
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction', activityType: undefined });
    mockParams = { recipeId: 'jeevamrut' };
    await wrap(<RecipeScreen />);
    await screen.findByTestId('recipe');
    expect(screen.getByTestId('recipe-step-2')).toHaveTextContent('2. Stir twice a day.');
    expect(screen.getAllByLabelText(/Listen|Read aloud|Speak/i).length).toBeGreaterThan(0);
    await press('recipe-share');
    expect(share).toHaveBeenCalledWith({ message: expect.stringContaining('1. Mix in a drum.') });
  });

  it('move: Start writes the start day once; the plan shows tagged Organic; soil tips fit the plot', async () => {
    mockParams = { plotId: 'p1' };
    await wrap(<OrganicMoveScreen />);
    await screen.findByTestId('move');
    expect(screen.getByTestId('move-soil-after-cereal')).toHaveTextContent('• Grow a pulse.');
    expect(screen.queryByTestId('move-soil-sandy')).toBeNull();
    await press('move-start');
    expect(saveOrganicStart).toHaveBeenCalledWith('f1', 'p1', '2026-12-19');
    expect(screen.getByTestId('move-task-org-jeev')).toHaveTextContent(/Organic.*Now · 2027-01-08/);
    await press('move-recipe-org-jeev');
    expect(router.push).toHaveBeenLastCalledWith({ pathname: '/organic/[recipeId]', params: { recipeId: 'jeevamrut' } });
  });
});

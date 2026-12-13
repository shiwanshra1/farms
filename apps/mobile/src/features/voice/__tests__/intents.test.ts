import { matchIntent, normalise, type CropName } from '../intents';

const crops: CropName[] = [
  { id: 'wheat', names: ['Wheat', 'गेहूँ', 'गेहूं', 'gehu'] },
  { id: 'mustard', names: ['Mustard', 'सरसों', 'sarson'] },
  { id: 'paddy', names: ['Paddy', 'Rice', 'धान', 'चावल'] },
  { id: 'potato', names: ['Potato', 'आलू', 'aloo'] },
];

describe('voice intents (hi + en)', () => {
  it.each([
    ['गेहूँ का भाव', { kind: 'crop_price', cropId: 'wheat' }],
    ['गेहूं का भाव बताओ', { kind: 'crop_price', cropId: 'wheat' }],
    ['सरसों का दाम क्या है', { kind: 'crop_price', cropId: 'mustard' }],
    ['What is the price of potato?', { kind: 'crop_price', cropId: 'potato' }],
    ['rice rate', { kind: 'crop_price', cropId: 'paddy' }],
    ['आलू', { kind: 'crop_price', cropId: 'potato' }],
    ['मंडी', { kind: 'route', key: 'mandi' }],
    ['मौसम', { kind: 'route', key: 'weather' }],
    ['कल बारिश होगी क्या', { kind: 'route', key: 'weather' }],
    ['weather tomorrow', { kind: 'route', key: 'weather' }],
    ['अगला काम', { kind: 'route', key: 'next_task' }],
    ['next task', { kind: 'route', key: 'next_task' }],
    ['आज क्या करना है', { kind: 'route', key: 'next_task' }],
    ['बीमा', { kind: 'route', key: 'insurance' }],
    ['crop insurance', { kind: 'route', key: 'insurance' }],
    ['मदद चाहिए', { kind: 'route', key: 'help' }],
    ['help', { kind: 'route', key: 'help' }],
    ['सरकारी योजना', { kind: 'route', key: 'schemes' }],
    ['ट्रैक्टर चाहिए', { kind: 'route', key: 'seva' }],
    ['ज़मीन बेचनी है', { kind: 'route', key: 'land' }],
    ['मेरा खेत', { kind: 'route', key: 'farm' }],
    ['show my alerts', { kind: 'route', key: 'alerts' }],
  ])('%s', (phrase, intent) => {
    expect(matchIntent(phrase, crops)).toEqual(intent);
  });

  it('unknown or empty phrases match nothing (→ Coming soon)', () => {
    expect(matchIntent('गाना सुनाओ', crops)).toEqual({ kind: 'none' });
    expect(matchIntent('tell me a joke', crops)).toEqual({ kind: 'none' });
    expect(matchIntent('   ', crops)).toEqual({ kind: 'none' });
  });

  it('English words match whole words only', () => {
    expect(matchIntent('farmhouse plans', crops)).toEqual({ kind: 'none' });
  });

  it('normalises nukta, case and punctuation', () => {
    expect(normalise('  ज़मीन, Price!  ')).toBe('जमीन price');
  });
});

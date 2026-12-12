import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import * as Speech from 'expo-speech';
import { tapTarget } from '@anvaddya/tokens';
import { I18nProvider, type AppLanguage } from '@/i18n/context';
import { en } from '@/i18n/en';
import { hi } from '@/i18n/hi';
import KitchenSink from '../../../app/dev/kitchen-sink';
import { Badge, ComingSoon, SpeakerButton, StatusTimeline } from '..';

const renderIn = async (lang: AppLanguage, ui: React.ReactElement) => render(<I18nProvider initial={lang}>{ui}</I18nProvider>);

/** Every leaf path in a messages object, e.g. "ui.listen". */
const keys = (o: object, prefix = ''): string[] =>
  Object.entries(o).flatMap(([k, v]) => (typeof v === 'string' ? [`${prefix}${k}`] : keys(v as object, `${prefix}${k}.`)));

function tappables() {
  return [...screen.queryAllByRole('button'), ...screen.queryAllByRole('switch')];
}

describe('kitchen sink', () => {
  it.each([
    ['en', 'Design system', 'Irrigate wheat today'],
    ['hi', 'डिज़ाइन सिस्टम', 'आज गेहूँ में पानी दें'],
  ] as const)('renders in %s with no untranslated keys', async (lang, title, card) => {
    await renderIn(lang, <KitchenSink />);
    expect(screen.getAllByText(title).length).toBeGreaterThan(0);
    expect(screen.getAllByText(card).length).toBeGreaterThan(0);
    const raw = screen.queryAllByText(/^(ui|kitchen|dev)\.[a-zA-Z.]+$/);
    expect(raw).toHaveLength(0);
  });

  it('switches language live', async () => {
    await renderIn('hi', <KitchenSink />);
    await fireEvent.press(screen.getByTestId('lang-en'));
    expect(screen.getAllByText('Design system').length).toBeGreaterThan(0);
  });

  it.each(['en', 'hi'] as const)('every tap target is at least 56 dp (%s)', async (lang) => {
    await renderIn(lang, <KitchenSink />);
    const targets = tappables();
    expect(targets.length).toBeGreaterThan(15);
    for (const el of targets) {
      const s = StyleSheet.flatten(el.props.style) ?? {};
      const label = el.props.accessibilityLabel ?? el.props.testID;
      expect({ label, minHeight: s.minHeight ?? 0 }).toEqual({ label, minHeight: expect.any(Number) });
      expect(s.minHeight).toBeGreaterThanOrEqual(tapTarget);
      expect(s.minWidth).toBeGreaterThanOrEqual(tapTarget);
    }
  });
});

describe('components', () => {
  beforeEach(() => jest.clearAllMocks());

  it('SpeakerButton speaks in the current language and can stop', async () => {
    await renderIn('hi', <SpeakerButton text="नमस्ते" testID="spk" />);
    await fireEvent.press(screen.getByTestId('spk'));
    expect(Speech.speak).toHaveBeenCalledWith('नमस्ते', expect.objectContaining({ language: 'hi-IN' }));
    expect(screen.getByLabelText('रोकें')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('spk'));
    expect(Speech.stop).toHaveBeenCalled();
  });

  it('Badge always shows a word, not just a colour', async () => {
    await renderIn('en', <Badge label="Danger" tone="danger" testID="b" />);
    expect(screen.getByText('Danger')).toBeTruthy();
  });

  it('StatusTimeline names each step state in words', async () => {
    await renderIn('en', (
      <StatusTimeline current={1} steps={[{ key: 'a', label: 'Sent' }, { key: 'b', label: 'Seen' }, { key: 'c', label: 'Done' }]} />
    ));
    expect(screen.getByLabelText('Sent: Done')).toBeTruthy();
    expect(screen.getByLabelText('Seen: Now')).toBeTruthy();
    expect(screen.getByLabelText('Done: Next')).toBeTruthy();
  });

  it('ComingSoon toggles Notify me from the whole row', async () => {
    const onChange = jest.fn();
    await renderIn('en', <ComingSoon icon="leaf" name="Crop Doctor" description="Soon" notify={false} onNotifyChange={onChange} testID="cs" />);
    await fireEvent.press(screen.getByTestId('cs-notify'));
    expect(onChange).toHaveBeenCalledWith(true);
  });
});

describe('strings', () => {
  it('hi has exactly the en keys', () => {
    expect(keys(hi).sort()).toEqual(keys(en).sort());
  });
});

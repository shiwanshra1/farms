import { fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';
import { I18nProvider } from '@/i18n/context';
import { BottomBar, Countdown, Counter, CurvedHeader, PagerDots, SkyScene, StatTile } from '..';
import { scalePoints } from '../charts';

const wrap = (el: React.ReactElement, lang: 'en' | 'hi' = 'en') => render(<I18nProvider initial={lang}>{el}</I18nProvider>);

describe('U2 SkyScene and Reduce motion', () => {
  afterEach(() => jest.restoreAllMocks());
  it.each(['sunny', 'cloudy', 'rain', 'storm', 'night'] as const)('%s moves when motion is allowed', async (sky) => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
    await wrap(<SkyScene sky={sky} testID="sky" />);
    expect(await screen.findByTestId('sky-moving', { includeHiddenElements: true })).toBeTruthy();
  });
  it('shows still frames when the phone asks for less motion', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    await wrap(<SkyScene sky="rain" testID="sky" />);
    expect(await screen.findByTestId('sky-still', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.queryByTestId('sky-moving', { includeHiddenElements: true })).toBeNull();
  });
});

describe('U2 components', () => {
  it('CurvedHeader: greeting, place, labelled menu/bell/voice, unread badge', async () => {
    const onBell = jest.fn();
    await wrap(<CurvedHeader greeting="Namaste, Ramesh" place="Rasra, Ballia" unread={12} onMenu={() => undefined} onBell={onBell} onVoice={() => undefined} />);
    expect(screen.getByText('Namaste, Ramesh')).toBeTruthy();
    expect(screen.getByLabelText('Menu')).toBeTruthy();
    expect(screen.getByLabelText('Speak')).toBeTruthy();
    expect(screen.getByLabelText('Alerts, 12 unread')).toBeTruthy();
    expect(screen.getByTestId('header-bell-badge')).toHaveTextContent('9+');
    await fireEvent.press(screen.getByTestId('header-bell'));
    expect(onBell).toHaveBeenCalled();
  });
  it('CurvedHeader in Hindi, no badge when nothing is unread', async () => {
    await wrap(<CurvedHeader greeting="नमस्ते" onBell={() => undefined} />, 'hi');
    expect(screen.getByLabelText('मेन्यू')).toBeTruthy();
    expect(screen.getByLabelText('सूचनाएँ')).toBeTruthy();
    expect(screen.queryByTestId('header-bell-badge')).toBeNull();
    expect(screen.queryByTestId('header-voice')).toBeNull();
  });
  it('BottomBar: icon + word on every tab, selected state, raised centre button', async () => {
    const centre = jest.fn();
    await wrap(
      <BottomBar
        items={[
          { key: 'home', icon: 'home-variant-outline', label: 'Home', selected: true },
          { key: 'mandi', icon: 'store-outline', label: 'Mandi' },
          { key: 'seva', icon: 'hand-heart-outline', label: 'Seva' },
          { key: 'more', icon: 'dots-horizontal', label: 'More' },
        ]}
        centre={{ icon: 'camera-outline', label: 'Crop doctor', onPress: centre }}
      />,
    );
    for (const w of ['Home', 'Mandi', 'Seva', 'More', 'Crop doctor']) expect(screen.getByText(w)).toBeTruthy();
    expect(screen.getByTestId('tab-home').props.accessibilityState).toEqual({ selected: true });
    expect(screen.getByTestId('tab-mandi').props.accessibilityState).toEqual({ selected: false });
    await fireEvent.press(screen.getByTestId('tab-centre'));
    expect(centre).toHaveBeenCalled();
  });
  it('Counter and PagerDots', async () => {
    await wrap(
      <>
        <Counter index={0} count={5} label="Crop 1 of 5" testID="c" />
        <PagerDots index={2} count={5} testID="d" />
      </>,
    );
    expect(screen.getByTestId('c')).toHaveTextContent('01 / 05');
    expect(screen.getByLabelText('Crop 1 of 5')).toBeTruthy();
    expect(screen.getByTestId('d-2-on', { includeHiddenElements: true })).toBeTruthy();
  });
  it('Countdown speaks its sentence; StatTile reads label, value and change', async () => {
    await wrap(
      <>
        <Countdown icon="spray" text="Spray in 3 days" daysLeft={3} interval={10} testID="cd" />
        <StatTile label="Wheat price" value="₹2,150" delta={{ dir: 'up', text: 'Up 4%' }} testID="st" />
      </>,
    );
    expect(screen.getByLabelText('Spray in 3 days')).toBeTruthy();
    expect(screen.getByLabelText('Wheat price, ₹2,150, Up 4%')).toBeTruthy();
  });
});

describe('U2 chart helpers', () => {
  it('scales into the box, flat series in the middle', () => {
    const pts = scalePoints([10, 20, 30], { width: 100, height: 50, pad: 5 });
    expect(pts[0]).toEqual({ x: 5, y: 45 });
    expect(pts[2]).toEqual({ x: 95, y: 5 });
    expect(scalePoints([7, 7], { width: 100, height: 50, pad: 5 })[0]!.y).toBe(25);
  });
});

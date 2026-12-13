import { render, screen } from '@testing-library/react-native';
import type { devToolsOn } from '@/lib/devTools';
import DevLayout from '../_layout';

const mockDevTools = jest.fn<boolean, []>();
jest.mock('@/lib/devTools', () => ({ ...jest.requireActual('@/lib/devTools'), devToolsOn: () => mockDevTools() }));
jest.mock('expo-router', () => {
  const { Text } = jest.requireActual('react-native');
  return {
    Redirect: ({ href }: { href: string }) => <Text testID="redirect">{href}</Text>,
    Stack: () => <Text testID="dev-stack">dev</Text>,
  };
});

describe('U1 developer screens guard', () => {
  it('release build (no dev tools): any dev route redirects to Home', async () => {
    mockDevTools.mockReturnValue(false);
    await render(<DevLayout />);
    expect(screen.getByTestId('redirect')).toHaveTextContent('/');
    expect(screen.queryByTestId('dev-stack')).toBeNull();
  });

  it('dev build: dev screens open', async () => {
    mockDevTools.mockReturnValue(true);
    await render(<DevLayout />);
    expect(screen.getByTestId('dev-stack')).toBeTruthy();
  });

  it('devToolsOn: only __DEV__ or EXPO_PUBLIC_DEV_TOOLS=1', () => {
    const real = jest.requireActual<{ devToolsOn: typeof devToolsOn }>('@/lib/devTools').devToolsOn;
    expect(real(false, undefined)).toBe(false);
    expect(real(false, '')).toBe(false);
    expect(real(false, '0')).toBe(false);
    expect(real(false, '1')).toBe(true);
    expect(real(true, undefined)).toBe(true);
  });
});

import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Pressable, Text } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { I18nProvider } from '@/i18n/context';
import { BigButton, HoldToConfirm, RollingNumber, Sheet, SlideToConfirm, ToastProvider, useToast } from '..';

const Wrap = ({ children }: { children: React.ReactNode }) => (
  <GestureHandlerRootView style={{ flex: 1 }}>
    <I18nProvider initial="en">{children}</I18nProvider>
  </GestureHandlerRootView>
);
const wrap = (ui: React.ReactElement) => render(<Wrap>{ui}</Wrap>);

describe('motion building blocks', () => {
  it('a grey button with a reason explains itself instead of doing nothing', async () => {
    const onPress = jest.fn();
    await wrap(<BigButton label="Send" icon="send" disabled disabledReason="Add your phone number first." onPress={onPress} testID="b" />);
    expect(screen.queryByText('Add your phone number first.')).toBeNull();
    await fireEvent.press(screen.getByTestId('b'));
    expect(onPress).not.toHaveBeenCalled();
    expect(screen.getByText('Add your phone number first.')).toBeTruthy();
  });

  it('a plain disabled button stays inert; done shows its done label', async () => {
    const onPress = jest.fn();
    const { rerender } = await wrap(<BigButton label="Send" icon="send" disabled onPress={onPress} testID="b" />);
    await fireEvent.press(screen.getByTestId('b'));
    expect(onPress).not.toHaveBeenCalled();
    await rerender(
      <Wrap>
        <BigButton label="Send" icon="send" done doneLabel="Sent" testID="b" />
      </Wrap>,
    );
    expect(screen.getByText('Sent')).toBeTruthy();
  });

  it('hold and slide to confirm are plain buttons for screen readers', async () => {
    const hold = jest.fn();
    const slide = jest.fn();
    await wrap(
      <>
        <HoldToConfirm label="Delete my data" holdLabel="Keep holding" onConfirm={hold} testID="h" />
        <SlideToConfirm label="Slide to send" onConfirm={slide} testID="s" />
      </>,
    );
    await fireEvent(screen.getByTestId('h'), 'accessibilityTap');
    await fireEvent(screen.getByTestId('s'), 'accessibilityTap');
    expect(hold).toHaveBeenCalledTimes(1);
    expect(slide).toHaveBeenCalledTimes(1);
  });

  it('a rolling number reads as the whole value', async () => {
    await wrap(<RollingNumber value="₹1,25,000" />);
    expect(screen.getByLabelText('₹1,25,000')).toBeTruthy();
  });

  it('the undo toast calls back when Undo is tapped', async () => {
    jest.useFakeTimers();
    const undo = jest.fn();
    function Trigger() {
      const toast = useToast();
      return (
        <Pressable onPress={() => toast({ message: 'Task done', onUndo: undo })}>
          <Text>go</Text>
        </Pressable>
      );
    }
    await wrap(
      <ToastProvider>
        <Trigger />
      </ToastProvider>,
    );
    await fireEvent.press(screen.getByText('go'));
    expect(screen.getByText('Task done')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Undo'));
    expect(undo).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Task done')).toBeNull();
    await act(() => jest.runOnlyPendingTimers());
    jest.useRealTimers();
  });

  it('a sheet shows its title and content only while open', async () => {
    const { rerender } = await wrap(
      <Sheet open={false} onClose={() => undefined} title="Coming soon">
        <Text>Crop doctor</Text>
      </Sheet>,
    );
    expect(screen.queryByText('Coming soon')).toBeNull();
    await rerender(
      <Wrap>
        <Sheet open onClose={() => undefined} title="Coming soon">
          <Text>Crop doctor</Text>
        </Sheet>
      </Wrap>,
    );
    expect(screen.getByText('Coming soon')).toBeTruthy();
    expect(screen.getByText('Crop doctor')).toBeTruthy();
  });
});

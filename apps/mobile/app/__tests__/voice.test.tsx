import { fireEvent, render, screen } from '@testing-library/react-native';
import { act } from 'react';
import { router } from 'expo-router';
import * as Speech from 'expo-speech';
import { ExpoSpeechRecognitionModule } from 'expo-speech-recognition';
import VoiceScreen from '../voice';
import { I18nProvider } from '@/i18n/context';

type Handler = (e: unknown) => void;
const mockHandlers: Record<string, Handler> = {};
jest.mock('expo-speech-recognition', () => ({
  ExpoSpeechRecognitionModule: {
    isRecognitionAvailable: jest.fn(() => true),
    supportsOnDeviceRecognition: jest.fn(() => true),
    requestPermissionsAsync: jest.fn(async () => ({ granted: true })),
    start: jest.fn(),
    abort: jest.fn(),
  },
  useSpeechRecognitionEvent: (name: string, h: Handler) => {
    mockHandlers[name] = h;
  },
}));
jest.mock('expo-router', () => ({ router: { replace: jest.fn(), push: jest.fn() } }));
jest.mock('@/features/content/api', () => {
  const c = jest.requireActual('@anvaddya/content');
  return { loadContent: jest.fn(async () => ({ bundle: { ...c, version: 'v1' }, from: 'cache', raw: '{}' })) };
});

const wrap = (lang: 'hi' | 'en' = 'hi') => render(<I18nProvider initial={lang}>{<VoiceScreen />}</I18nProvider>);
const say = async (transcript: string, isFinal = true) => {
  await act(async () => mockHandlers.result!({ isFinal, results: [{ transcript }] }));
};

beforeEach(() => jest.clearAllMocks());

it('U11 asks for the microphone on open, listens in Hindi on the phone, and opens wheat prices', async () => {
  await wrap('hi');
  expect(ExpoSpeechRecognitionModule.requestPermissionsAsync).toHaveBeenCalledTimes(1);
  expect(ExpoSpeechRecognitionModule.start).toHaveBeenCalledWith(expect.objectContaining({ lang: 'hi-IN', requiresOnDeviceRecognition: true }));
  expect(screen.getByTestId('voice-reason')).toHaveTextContent(/इसी फ़ोन पर/);
  await say('गेहूँ', false);
  expect(router.replace).not.toHaveBeenCalled();
  await say('गेहूँ का भाव');
  expect(router.replace).toHaveBeenCalledWith({ pathname: '/mandi/[commodity]', params: { commodity: 'wheat' } });
  expect(Speech.speak).toHaveBeenCalledWith(expect.stringMatching(/खोल रहे हैं/), expect.objectContaining({ language: 'hi-IN' }));
});

it('U11 English: "weather" opens Weather', async () => {
  await wrap('en');
  expect(ExpoSpeechRecognitionModule.start).toHaveBeenCalledWith(expect.objectContaining({ lang: 'en-IN' }));
  await say('weather tomorrow');
  expect(router.replace).toHaveBeenCalledWith('/weather');
});

it('U11 not understood → Coming soon with the assistant and Speak again', async () => {
  await wrap('en');
  await say('tell me a joke');
  expect(router.replace).not.toHaveBeenCalled();
  expect(screen.getByTestId('voice-message')).toHaveTextContent(/coming soon/i);
  await fireEvent.press(screen.getByTestId('voice-soon'));
  expect(router.push).toHaveBeenCalledWith({ pathname: '/soon/[key]', params: { key: 'assistant' } });
  await fireEvent.press(screen.getByTestId('voice-again'));
  expect(ExpoSpeechRecognitionModule.start).toHaveBeenCalledTimes(2);
});

it('U11 microphone refused → a message and no listening', async () => {
  (ExpoSpeechRecognitionModule.requestPermissionsAsync as jest.Mock).mockResolvedValueOnce({ granted: false });
  await wrap('en');
  expect(await screen.findByText(/Allow the microphone/)).toBeTruthy();
  expect(ExpoSpeechRecognitionModule.start).not.toHaveBeenCalled();
});

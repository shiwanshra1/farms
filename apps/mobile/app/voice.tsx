import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView } from 'react-native';
import * as Speech from 'expo-speech';
import { router, type Href } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import { fallbackChain } from '@anvaddya/i18n';
import { useT } from '@/i18n/context';
import { AppText, BigButton, Card, IconTile } from '@/components';
import { loadContent } from '@/features/content/api';
import { localName } from '@/features/farm/farm';
import { matchIntent, ROUTES, type CropName } from '@/features/voice/intents';

type State = 'listening' | 'heard' | 'none' | 'noPermission' | 'unavailable' | 'failed';
const SPEECH_LANG = { hi: 'hi-IN', en: 'en-IN' } as const;

/**
 * U11 voice navigation (UX 1.1 §5.9): the phone's recogniser (on-device where supported), a
 * keyword matcher, a spoken "Opening …", then the screen. The microphone permission is asked on
 * the first tap (this screen opens from that tap). No audio is stored or sent to our servers.
 */
export default function VoiceScreen() {
  const { t, lang } = useT();
  const chain = fallbackChain(lang);
  const [state, setState] = useState<State>('listening');
  const [text, setText] = useState('');
  const crops = useRef<CropName[]>([]);
  const names = useRef<Record<string, string>>({});
  const done = useRef(false);

  useEffect(() => {
    void loadContent()
      .then(({ bundle }) => {
        crops.current = bundle.crops.map((c) => ({
          id: c.id,
          names: [...Object.values(c.name).filter((x): x is string => typeof x === 'string'), c.id],
        }));
        names.current = Object.fromEntries(
          bundle.crops.map((c) => [c.id, localName(c.name, chain)]),
        );
      })
      .catch(() => undefined);
  }, [lang]);

  const listen = useCallback(async () => {
    done.current = false;
    setText('');
    if (!ExpoSpeechRecognitionModule.isRecognitionAvailable()) return setState('unavailable');
    const perm = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
    if (!perm.granted) return setState('noPermission');
    setState('listening');
    ExpoSpeechRecognitionModule.start({
      lang: lang === 'en' ? SPEECH_LANG.en : SPEECH_LANG.hi,
      interimResults: true,
      // Keep audio on the phone when the phone can do it; matching itself never needs the network.
      requiresOnDeviceRecognition: ExpoSpeechRecognitionModule.supportsOnDeviceRecognition(),
    });
  }, [lang]);

  useEffect(() => {
    void listen();
    return () => ExpoSpeechRecognitionModule.abort();
  }, [listen]);

  useSpeechRecognitionEvent('result', (e) => {
    const said = e.results[0]?.transcript ?? '';
    setText(said);
    if (!e.isFinal || done.current) return;
    done.current = true;
    const intent = matchIntent(said, crops.current);
    if (intent.kind === 'none') return setState('none');
    setState('heard');
    const what =
      intent.kind === 'crop_price'
        ? t('voiceNav.priceOf', { crop: names.current[intent.cropId] ?? intent.cropId })
        : t(`voiceNav.what.${intent.key}`);
    Speech.speak(t('voiceNav.opening', { what }), {
      language: lang === 'en' ? SPEECH_LANG.en : SPEECH_LANG.hi,
    });
    const to: Href =
      intent.kind === 'crop_price'
        ? { pathname: '/mandi/[commodity]', params: { commodity: intent.cropId } }
        : (ROUTES[intent.key] as Href);
    router.replace(to);
  });
  useSpeechRecognitionEvent('error', (e) => {
    if (done.current) return;
    done.current = true;
    setState(
      e.error === 'not-allowed'
        ? 'noPermission'
        : e.error === 'service-not-allowed' || e.error === 'language-not-supported'
          ? 'unavailable'
          : e.error === 'no-speech'
            ? 'none'
            : 'failed',
    );
  });

  const message =
    state === 'listening'
      ? t('voiceNav.listening')
      : state === 'heard'
        ? t('voiceNav.heard', { text })
        : state === 'none'
          ? t('voiceNav.notUnderstood')
          : t(`voiceNav.${state}`);
  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="voice" contentContainerClassName="gap-4 p-4 pb-12">
        <AppText variant="headline">{t('voiceNav.title')}</AppText>
        <AppText tone="muted" testID="voice-reason">
          {t('voiceNav.reason')}
        </AppText>
        <Card testID="voice-state" speak={message}>
          {text ? <AppText testID="voice-text">{t('voiceNav.heard', { text })}</AppText> : null}
          <AppText weight="bold" testID="voice-message">
            {message}
          </AppText>
        </Card>
        {state === 'none' ? (
          <IconTile
            testID="voice-soon"
            icon="microphone"
            label={t('voiceNav.soon')}
            onPress={() => router.push({ pathname: '/soon/[key]', params: { key: 'assistant' } })}
          />
        ) : null}
        {state !== 'listening' && state !== 'heard' && state !== 'unavailable' ? (
          <BigButton
            testID="voice-again"
            label={t('voiceNav.tryAgain')}
            icon="microphone"
            onPress={() => void listen()}
          />
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

import { ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useT } from '@/i18n/context';
import { AppText, Card } from '@/components';

/** F25 Request a service: a placeholder until A14 builds the form (Today's Help buttons open it). */
export default function RequestScreen() {
  const { t } = useT();
  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="request" contentContainerClassName="gap-5 p-4 pb-12">
        <Card title={t('request.title')} speak={`${t('request.title')}. ${t('request.soon')}`}>
          <AppText>{t('request.soon')}</AppText>
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

import { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LANGUAGES, type LanguageCode } from '@anvaddya/shared';
import { useT } from '@/i18n/context';
import { AppText, BigButton, Skeleton, tap, TextField } from '@/components';
import { useSession } from '@/features/auth/session';
import { currentFarmerId } from '@/features/auth/api';
import { loadDetails, saveDetails } from '@/features/me/api';

/** F36 Edit my details ("Correct my data", PRD §6.6): name, village, language. 1 read, 1 write. */
export default function ProfileEditScreen() {
  const { lang, setLang, t } = useT();
  const session = useSession();
  const user = session.status === 'signedIn' ? session.user : null;
  const uid = user?.uid;
  const [farmerId, setFarmerId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [village, setVillage] = useState('');
  const [language, setLanguage] = useState<LanguageCode>(lang);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<'name' | 'failed' | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!user) return;
    void (async () => {
      const id = await currentFarmerId(user);
      if (!id) return;
      setFarmerId(id);
      const d = await loadDetails(id);
      setName(d.name);
      setVillage(d.villageName);
      if (d.language) setLanguage(d.language);
      setLoaded(true);
    })();
    // Only a new sign-in should reload; the user object changes on token refresh.
  }, [uid]);

  async function save() {
    if (!farmerId) return;
    if (!name.trim()) {
      setError('name');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await saveDetails(farmerId, { name, villageName: village, language });
      setLang(language);
      router.back();
    } catch {
      setError('failed');
    } finally {
      setSaving(false);
    }
  }

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView testID="profile-edit-screen" contentContainerClassName="gap-4 p-4 pb-12">
        <AppText variant="headline">{t('profile.edit')}</AppText>
        {!loaded ? (
          <Skeleton />
        ) : (
          <>
            <TextField testID="edit-name" label={t('profile.nameLabel')} value={name} onChangeText={setName} maxLength={80} error={error === 'name' ? t('profile.errName') : undefined} />
            <TextField testID="edit-village" label={t('profile.villageLabel')} value={village} onChangeText={setVillage} maxLength={80} />
            <AppText weight="medium">{t('profile.languageLabel')}</AppText>
            <View className="flex-row flex-wrap gap-2">
              {LANGUAGES.map((l) => {
                const on = l.code === language;
                return (
                  <Pressable
                    key={l.code}
                    testID={`edit-lang-${l.code}`}
                    onPress={() => setLanguage(l.code)}
                    accessibilityRole="button"
                    accessibilityLabel={`${l.native}, ${l.name}`}
                    accessibilityState={{ selected: on }}
                    style={tap}
                    className={`justify-center rounded-pill py-2 border-2 px-4 ${on ? 'border-primary bg-primary-soft' : 'border-border bg-surface'}`}
                  >
                    <AppText weight={on ? 'bold' : 'regular'}>{l.native}</AppText>
                  </Pressable>
                );
              })}
            </View>
            {error === 'failed' ? (
              <AppText testID="edit-error" tone="danger">
                {t('profile.saveFailed')}
              </AppText>
            ) : null}
            <BigButton testID="edit-save" label={t('profile.save')} icon="content-save-outline" loading={saving} onPress={() => void save()} />
          </>
        )}
        <BigButton testID="edit-cancel" label={t('profile.cancel')} icon="close" variant="secondary" onPress={() => router.back()} />
      </ScrollView>
    </SafeAreaView>
  );
}

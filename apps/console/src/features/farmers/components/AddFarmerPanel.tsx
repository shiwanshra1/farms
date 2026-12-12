'use client';

import { districts } from '@anvaddya/content';
import { CHANNELS, LANGUAGES, STATES, type Channel, type LanguageCode } from '@anvaddya/shared';
import { Save, X } from 'lucide-react';
import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { useConsole } from '@/components/providers/ConsoleProviders';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { importFarmersBatch } from '../api';
import { buildFarmerWriteBundle } from '../csv';

export function AddFarmerPanel({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const { t, i18n } = useTranslation();
  const { access } = useConsole();
  const lang = i18n.language === 'hi' ? 'hi' : 'en';

  const [name, setName] = React.useState('');
  const [phone, setPhone] = React.useState('+91');
  const [language, setLanguage] = React.useState<LanguageCode>('hi');
  const [stateId, setStateId] = React.useState('UP');
  const [districtId, setDistrictId] = React.useState('up-ballia');
  const [villageName, setVillageName] = React.useState('');
  const [hasSmartphone, setHasSmartphone] = React.useState(true);
  const [channels, setChannels] = React.useState<Channel[]>(['app', 'whatsapp']);
  const [isAdultConfirmed, setIsAdultConfirmed] = React.useState(false);
  const [consentNote, setConsentNote] = React.useState('');
  const [whatsappAlerts, setWhatsappAlerts] = React.useState(false);
  const [errors, setErrors] = React.useState<string[]>([]);
  const [saving, setSaving] = React.useState(false);

  const stateDistricts = React.useMemo(
    () => districts.filter((d) => d.stateId === stateId),
    [stateId],
  );

  React.useEffect(() => {
    const first = stateDistricts[0];
    if (first && !stateDistricts.some((d) => d.id === districtId)) {
      setDistrictId(first.id);
    }
  }, [districtId, stateDistricts]);

  const toggleChannel = (c: Channel) => {
    setChannels((prev) => (prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const actor =
      access.status === 'authorized'
        ? { uid: access.uid, role: access.role }
        : { uid: 'staff_preview', role: 'admin' as const };

    const built = buildFarmerWriteBundle(
      {
        name,
        phone,
        language,
        stateId,
        districtId,
        villageName,
        hasSmartphone,
        channels,
        isAdultConfirmed,
        consentNote,
        whatsappAlerts,
      },
      actor,
    );

    if (!built.ok) {
      setErrors(built.errors);
      return;
    }

    setErrors([]);
    setSaving(true);
    try {
      await importFarmersBatch([built.data]);
      onSaved();
      onClose();
    } catch {
      setErrors(['Failed to save farmer record']);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle>{t('farmers.addFormTitle')}</CardTitle>
        <Button variant="ghost" size="icon" onClick={onClose} aria-label={t('farmers.cancel')}>
          <X className="h-4 w-4" />
        </Button>
      </CardHeader>
      <CardContent>
        <form onSubmit={(e) => void handleSubmit(e)} className="grid gap-4 md:grid-cols-2">
          <label className="space-y-1 text-xs font-medium text-ink-muted">
            <span>{t('farmers.fieldName')}</span>
            <Input value={name} onChange={(e) => setName(e.target.value)} required />
          </label>

          <label className="space-y-1 text-xs font-medium text-ink-muted">
            <span>{t('farmers.fieldPhone')}</span>
            <Input value={phone} onChange={(e) => setPhone(e.target.value)} required />
          </label>

          <label className="space-y-1 text-xs font-medium text-ink-muted">
            <span>{t('farmers.fieldState')}</span>
            <select
              value={stateId}
              onChange={(e) => setStateId(e.target.value)}
              className="h-9 w-full rounded-md border border-input bg-surface px-3 text-sm text-ink"
            >
              {STATES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.id})
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1 text-xs font-medium text-ink-muted">
            <span>{t('farmers.fieldDistrict')}</span>
            <select
              value={districtId}
              onChange={(e) => setDistrictId(e.target.value)}
              className="h-9 w-full rounded-md border border-input bg-surface px-3 text-sm text-ink"
            >
              {(stateDistricts.length > 0 ? stateDistricts : districts).map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name[lang]}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1 text-xs font-medium text-ink-muted">
            <span>{t('farmers.fieldVillage')}</span>
            <Input value={villageName} onChange={(e) => setVillageName(e.target.value)} required />
          </label>

          <label className="space-y-1 text-xs font-medium text-ink-muted">
            <span>{t('farmers.fieldLanguage')}</span>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as LanguageCode)}
              className="h-9 w-full rounded-md border border-input bg-surface px-3 text-sm text-ink"
            >
              {LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.native} ({l.name})
                </option>
              ))}
            </select>
          </label>

          <div className="space-y-1.5 text-xs font-medium text-ink-muted">
            <span>{t('farmers.fieldChannels')}</span>
            <div className="flex flex-wrap gap-3 pt-1">
              {CHANNELS.map((c) => (
                <label key={c} className="inline-flex items-center gap-1.5 text-sm text-ink">
                  <input
                    type="checkbox"
                    checked={channels.includes(c)}
                    onChange={() => toggleChannel(c)}
                  />
                  <span>{c}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="flex items-center pt-5">
            <label className="inline-flex items-center gap-2 text-sm text-ink">
              <input
                type="checkbox"
                checked={hasSmartphone}
                onChange={(e) => setHasSmartphone(e.target.checked)}
              />
              <span>{t('farmers.fieldSmartphone')}</span>
            </label>
          </div>

          <div className="space-y-1 text-xs font-medium text-ink-muted md:col-span-2">
            <span>
              {t('farmers.fieldConsentMethod')}:{' '}
              <strong className="text-ink">{t('farmers.consentMethodVerbal')}</strong>
            </span>
          </div>

          <label className="space-y-1 text-xs font-medium text-ink-muted md:col-span-2">
            <span>{t('farmers.fieldConsentNote')}</span>
            <Input value={consentNote} onChange={(e) => setConsentNote(e.target.value)} required />
          </label>

          <div className="space-y-2 md:col-span-2">
            <label className="flex items-center gap-2 text-sm font-medium text-ink">
              <input
                type="checkbox"
                checked={isAdultConfirmed}
                onChange={(e) => setIsAdultConfirmed(e.target.checked)}
              />
              <span>{t('farmers.fieldAdult')}</span>
            </label>

            <label className="flex items-center gap-2 text-xs text-ink-muted">
              <input
                type="checkbox"
                checked={whatsappAlerts}
                onChange={(e) => setWhatsappAlerts(e.target.checked)}
              />
              <span>{t('farmers.fieldWhatsappAlerts')}</span>
            </label>
          </div>

          {errors.length > 0 && (
            <div className="rounded-md border border-danger-100 bg-danger-soft p-3 text-xs text-danger md:col-span-2">
              <ul className="list-disc pl-4">
                {errors.map((err) => (
                  <li key={err}>{err}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex justify-end gap-2 md:col-span-2">
            <Button type="button" variant="outline" onClick={onClose}>
              {t('farmers.cancel')}
            </Button>
            <Button type="submit" disabled={saving}>
              <Save className="h-4 w-4" />
              <span>{saving ? t('farmers.saving') : t('farmers.saveFarmer')}</span>
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

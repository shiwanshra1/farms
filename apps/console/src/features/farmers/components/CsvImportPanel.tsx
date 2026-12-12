'use client';

import { FileSpreadsheet, Upload, X } from 'lucide-react';
import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { useConsole } from '@/components/providers/ConsoleProviders';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { importFarmersBatch } from '../api';
import { parseAndValidateFarmersCsv } from '../csv';
import type { CsvImportReport } from '../types';

const DEMO_CSV_SAMPLE = `name,phone,language,stateId,districtId,villageName,hasSmartphone,channels,isAdultConfirmed,consentMethod,consentNote,whatsappAlerts
Rameshwar Yadav,+919000000001,hi,UP,up-ballia,Bansdih,true,app|whatsapp,true,agent_verbal,Verbal consent recorded at Bansdih chaupal (PLACEHOLDER),false
Sunita Devi,+919000000002,hi,UP,up-ballia,Reoti,false,whatsapp|voice,true,agent_verbal,Verbal consent witnessed by field team (PLACEHOLDER),true
Mahendra Singh,+919000000003,hi,UP,up-ballia,Rasra,true,app|whatsapp,true,agent_verbal,Verbal consent at Rasra demo camp (PLACEHOLDER),false
Kamlesh Chauhan,+919000000004,hi,UP,up-ballia,Sikanderpur,false,voice,true,agent_verbal,Verbal consent over village visit (PLACEHOLDER),false
Geeta Pandey,+919000000005,hi,UP,up-ballia,Bairia,true,app,true,agent_verbal,Verbal consent at Bairia panchayat (PLACEHOLDER),false
Shivraj Verma,+919000000006,hi,UP,up-ballia,Belthara Road,true,app|whatsapp,true,agent_verbal,Verbal consent during flood prep drive (PLACEHOLDER),true
Anita Kushwaha,+919000000007,hi,UP,up-ballia,Phephna,false,whatsapp|voice,true,agent_verbal,Verbal consent at Phephna haat (PLACEHOLDER),false
Harpreet Singh,+919000000008,pa,HR,hr-karnal,Nilokheri,true,app|whatsapp,true,agent_verbal,Verbal consent at Nilokheri mandi (PLACEHOLDER),true
Rajbir Malik,+919000000009,hi,HR,hr-karnal,Gharaunda,true,app|whatsapp,true,agent_verbal,Verbal consent at Gharaunda FPO meet (PLACEHOLDER),false
Kavita Hooda,+919000000010,hi,HR,hr-karnal,Assandh,true,app,true,agent_verbal,Verbal consent at Assandh farm visit (PLACEHOLDER),false
Sukhbir Gill,+919000000011,pa,HR,hr-karnal,Indri,false,whatsapp|voice,true,agent_verbal,Verbal consent recorded at Indri (PLACEHOLDER),true
Narender Sharma,+919000000012,hi,HR,hr-karnal,Taraori,true,app|whatsapp,true,agent_verbal,Verbal consent at Taraori seed centre (PLACEHOLDER),false
Meenakshi Devi,+919000000013,hi,HR,hr-karnal,Nissing,false,voice,true,agent_verbal,Verbal consent during village survey (PLACEHOLDER),false
Prakash Deshmukh,+919000000014,mr,MH,mh-nagpur,Katol,true,app|whatsapp,true,agent_verbal,Verbal consent at Katol orange cluster (PLACEHOLDER),true
Savita Wankhede,+919000000015,mr,MH,mh-nagpur,Kalmeshwar,true,app|whatsapp,true,agent_verbal,Verbal consent at Kalmeshwar FPO (PLACEHOLDER),false
Vilasrao Patil,+919000000016,mr,MH,mh-nagpur,Saoner,false,whatsapp|voice,true,agent_verbal,Verbal consent at Saoner gram sabha (PLACEHOLDER),true
Archana Meshram,+919000000017,mr,MH,mh-nagpur,Hingna,true,app,true,agent_verbal,Verbal consent at Hingna farm visit (PLACEHOLDER),false
Dnyaneshwar Raut,+919000000018,mr,MH,mh-nagpur,Ramtek,true,app|whatsapp,true,agent_verbal,Verbal consent at Ramtek demo plot (PLACEHOLDER),false
Sanjay Thakre,+919000000019,mr,MH,mh-nagpur,Umred,false,voice,true,agent_verbal,Verbal consent recorded at Umred (PLACEHOLDER),false
Rekha Bawankule,+919000000020,en,MH,mh-nagpur,Narkhed,true,app|whatsapp,true,agent_verbal,Verbal consent at Narkhed citrus meet (PLACEHOLDER),true`;

export function CsvImportPanel({
  onClose,
  onImported,
}: {
  onClose: () => void;
  onImported: () => void;
}) {
  const { t } = useTranslation();
  const { access } = useConsole();
  const fileRef = React.useRef<HTMLInputElement>(null);

  const [report, setReport] = React.useState<CsvImportReport | null>(null);
  const [importing, setImporting] = React.useState(false);
  const [doneCount, setDoneCount] = React.useState<number | null>(null);

  const runValidation = React.useCallback(
    (text: string) => {
      const actor =
        access.status === 'authorized'
          ? { uid: access.uid, role: access.role }
          : { uid: 'staff_preview', role: 'admin' as const };
      setDoneCount(null);
      setReport(parseAndValidateFarmersCsv(text, actor));
    },
    [access],
  );

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    runValidation(text);
  };

  const handleImport = async () => {
    if (!report) return;
    const validItems = report.rows.filter((r) => r.valid && r.prepared).map((r) => r.prepared!);
    if (validItems.length === 0) return;
    setImporting(true);
    try {
      const res = await importFarmersBatch(validItems);
      setDoneCount(res.imported);
      onImported();
    } finally {
      setImporting(false);
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4">
        <div>
          <CardTitle>{t('farmers.csvTitle')}</CardTitle>
          <CardDescription>{t('farmers.csvHelp')}</CardDescription>
        </div>
        <Button variant="ghost" size="icon" onClick={onClose} aria-label={t('farmers.cancel')}>
          <X className="h-4 w-4" />
        </Button>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(e) => void handleFile(e)}
          />
          <Button variant="outline" onClick={() => fileRef.current?.click()}>
            <Upload className="h-4 w-4" />
            <span>{t('farmers.uploadCsv')}</span>
          </Button>
          <Button variant="secondary" onClick={() => runValidation(DEMO_CSV_SAMPLE)}>
            <FileSpreadsheet className="h-4 w-4" />
            <span>{t('farmers.loadDemoCsv')}</span>
          </Button>
        </div>

        {report && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-medium text-ink">
                {t('farmers.csvSummary', {
                  total: report.totalRows,
                  valid: report.validCount,
                  invalid: report.invalidCount,
                })}
              </div>
              {report.validCount > 0 && (
                <Button disabled={importing} onClick={() => void handleImport()}>
                  <span>
                    {importing
                      ? t('farmers.importing')
                      : t('farmers.importValid', { count: report.validCount })}
                  </span>
                </Button>
              )}
            </div>

            {doneCount !== null && (
              <div className="rounded-md border border-leaf-200 bg-primary-soft p-3 text-sm text-primary">
                {t('farmers.importDone', { count: doneCount })}
              </div>
            )}

            <div className="max-h-64 overflow-y-auto rounded-md border border-border">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="border-b border-border bg-surface-muted font-semibold text-ink-muted">
                  <tr>
                    <th className="px-3 py-2">{t('farmers.csvRowCol')}</th>
                    <th className="px-3 py-2">{t('farmers.colName')}</th>
                    <th className="px-3 py-2">{t('farmers.colPhone')}</th>
                    <th className="px-3 py-2">{t('farmers.csvStatusCol')}</th>
                    <th className="px-3 py-2">{t('farmers.csvReasonCol')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {report.rows.map((r) => (
                    <tr key={r.rowNumber}>
                      <td className="px-3 py-1.5 font-mono">{r.rowNumber}</td>
                      <td className="px-3 py-1.5">{r.name || '—'}</td>
                      <td className="px-3 py-1.5 font-mono">{r.phone || '—'}</td>
                      <td className="px-3 py-1.5">
                        <Badge variant={r.valid ? 'default' : 'danger'}>
                          {r.valid ? t('farmers.csvValid') : t('farmers.csvInvalid')}
                        </Badge>
                      </td>
                      <td className="px-3 py-1.5 text-ink-muted">
                        {r.valid ? 'OK' : r.errors.join('; ')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

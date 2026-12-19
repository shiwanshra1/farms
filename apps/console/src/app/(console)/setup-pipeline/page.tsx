'use client';

import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { setup as catalogue } from '@anvaddya/content';
import { formatINR, type Payment, type SetupProject } from '@anvaddya/shared';
import { useConsole } from '@/components/providers/ConsoleProviders';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { listProjects, patchProject, type Cursor } from '@/features/ops/api';
import { BoardStatus } from '@/features/ops/BoardStatus';
import { buildQuote, emptyLine, groupProjects, nextStage, PIPELINE_COLUMNS, quoteLink, type BoardProject, type QuoteLineForm } from '@/features/ops/ops';
import { usePaged } from '@/features/ops/usePaged';

const select = 'h-9 rounded-md border border-input bg-surface px-2 text-sm text-ink';
type QuoteError = 'lines' | 'date' | 'subsidy' | 'save';

/**
 * C19 Setup pipeline: board by stage with ₹ value (25 per page, Load more); quote builder (catalogue
 * items, quantities, subsidy lines); share quote link; record payment; next stage; next-step note.
 * Cost: ≤ 25 reads per page; 1 write per action.
 */
export default function SetupPipelinePage() {
  const { t, i18n } = useTranslation();
  const { access } = useConsole();
  const load = React.useMemo(() => (access.status === 'authorized' ? (after: Cursor) => listProjects(access, after) : null), [access]);
  const board = usePaged<BoardProject>(load);
  const [openId, setOpenId] = React.useState<string | null>(null);
  const [saveError, setSaveError] = React.useState(false);
  const cols = groupProjects(board.items);

  const save = async (id: string, patch: Partial<Pick<SetupProject, 'stage' | 'quote' | 'payments' | 'nextStep'>>) => {
    setSaveError(false);
    try {
      await patchProject(id, patch);
      board.patch(id, patch as Partial<BoardProject>);
      return true;
    } catch {
      setSaveError(true);
      return false;
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('ops.pipeline.title')}</CardTitle>
        <CardDescription>{t('ops.pipeline.body')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <BoardStatus isDemo={board.isDemo} loading={board.loading} error={board.error} hasMore={!!board.next} onRetry={() => void board.reload()} onMore={() => void board.more()} />
        {saveError && <p className="text-sm text-danger">{t('ops.saveError')}</p>}
        <div className="grid gap-3 lg:grid-cols-7">
          {PIPELINE_COLUMNS.map((s) => (
            <section key={s} className="space-y-2 rounded-md bg-surface-sunken p-2" data-testid={`stage-${s}`}>
              <h3 className="px-1 text-sm font-semibold text-ink">
                {t(`ops.pipeline.stages.${s}`)} ({cols[s].items.length})
              </h3>
              <p className="px-1 text-xs text-ink-muted">{t('ops.pipeline.value', { amount: formatINR(cols[s].valueRs) })}</p>
              {cols[s].items.map((p) => (
                <article key={p.id} className="space-y-1 rounded-md border border-border bg-surface p-2 text-sm" data-testid={`project-${p.id}`}>
                  <div className="font-medium text-ink">{t(`ops.pipeline.kinds.${p.kind}`)}</div>
                  {p.quote && <Badge variant={p.quote.status === 'accepted' ? 'default' : p.quote.status === 'declined' ? 'danger' : 'todo'}>{t(`ops.pipeline.quoteStatus.${p.quote.status}`)}</Badge>}
                  {p.quote && <p className="text-xs">{formatINR(p.quote.totalRs)}</p>}
                  <Button size="sm" variant="outline" onClick={() => setOpenId(openId === p.id ? null : p.id)} data-testid={`open-${p.id}`}>
                    {openId === p.id ? t('ops.pipeline.close') : t('ops.pipeline.open')}
                  </Button>
                </article>
              ))}
            </section>
          ))}
        </div>
        {openId && board.items.some((p) => p.id === openId) && <ProjectPanel key={openId} p={board.items.find((x) => x.id === openId)!} lang={i18n.language} onSave={save} />}
      </CardContent>
    </Card>
  );
}

function ProjectPanel({ p, lang, onSave }: { p: BoardProject; lang: string; onSave: (id: string, patch: Partial<Pick<SetupProject, 'stage' | 'quote' | 'payments' | 'nextStep'>>) => Promise<boolean> }) {
  const { t } = useTranslation();
  const [lines, setLines] = React.useState<QuoteLineForm[]>(() => (p.quote ? p.quote.lines.map((l) => ({ item: l.item, qty: String(l.qty), unitRs: String(l.unitRs), subsidyRs: l.subsidyRs ? String(l.subsidyRs) : '' })) : [emptyLine()]));
  const [validTill, setValidTill] = React.useState(p.quote?.validTill ?? '');
  const [quoteError, setQuoteError] = React.useState<QuoteError | null>(null);
  const [amount, setAmount] = React.useState(p.payerMark ? String(p.payerMark.amountRs) : '');
  const [method, setMethod] = React.useState<Payment['method']>('upi');
  const [upiRef, setUpiRef] = React.useState(p.payerMark?.upiRef ?? '');
  const [hiStep, setHiStep] = React.useState(p.nextStep?.hi ?? '');
  const [enStep, setEnStep] = React.useState(p.nextStep?.en ?? '');
  const [copied, setCopied] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const preview = buildQuote(lines, validTill || '2099-01-01');
  const next = nextStage(p.stage);
  const paid = (p.payments ?? []).reduce((s, x) => s + x.amountRs, 0);
  const setLine = (i: number, patch: Partial<QuoteLineForm>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  const sendQuote = () =>
    run(async () => {
      const r = buildQuote(lines, validTill);
      if (!r.ok) return setQuoteError(r.error);
      setQuoteError(null);
      if (!(await onSave(p.id, { quote: r.quote, ...(p.stage === 'survey' || p.stage === 'design' ? { stage: 'quote' } : {}) }))) setQuoteError('save');
    });
  const recordPayment = () =>
    run(async () => {
      const n = Number(amount);
      if (!Number.isInteger(n) || n <= 0) return;
      const pay: Payment = { amountRs: n, at: new Date(), method, ...(upiRef.trim() ? { upiRef: upiRef.trim().slice(0, 40) } : {}), confirmedBy: 'staff' };
      if (await onSave(p.id, { payments: [...(p.payments ?? []), pay].slice(-50) })) {
        setAmount('');
        setUpiRef('');
      }
    });

  return (
    <section className="space-y-4 rounded-md border border-border p-3" data-testid="project-panel">
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="text-base font-semibold">{t(`ops.pipeline.kinds.${p.kind}`)}</h3>
        <Badge variant="secondary">{t(`ops.pipeline.stages.${p.stage}`)}</Badge>
        {p.preferredDates?.length ? <span className="text-xs text-ink-muted">{t('ops.pipeline.preferred', { dates: p.preferredDates.join(', ') })}</span> : null}
        {next && (
          <Button size="sm" disabled={busy} onClick={() => void run(() => onSave(p.id, { stage: next }))} data-testid="next-stage">
            {t('ops.pipeline.nextStage', { stage: t(`ops.pipeline.stages.${next}`) })}
          </Button>
        )}
      </div>
      {p.notes && <p className="text-sm text-ink-muted">{p.notes}</p>}

      <div className="space-y-2">
        <h4 className="text-sm font-semibold">{t('ops.pipeline.quoteTitle')}</h4>
        <div className="grid grid-cols-12 gap-1 text-xs text-ink-muted">
          <span className="col-span-5">{t('ops.pipeline.item')}</span>
          <span className="col-span-2">{t('ops.pipeline.qty')}</span>
          <span className="col-span-2">{t('ops.pipeline.unitRs')}</span>
          <span className="col-span-3">{t('ops.pipeline.subsidyRs')}</span>
        </div>
        {lines.map((l, i) => (
          <div key={i} className="grid grid-cols-12 gap-1">
            <Input className="col-span-5" value={l.item} maxLength={80} onChange={(e) => setLine(i, { item: e.target.value })} data-testid={`line-item-${i}`} />
            <Input className="col-span-2" inputMode="decimal" value={l.qty} onChange={(e) => setLine(i, { qty: e.target.value })} data-testid={`line-qty-${i}`} />
            <Input className="col-span-2" inputMode="numeric" value={l.unitRs} onChange={(e) => setLine(i, { unitRs: e.target.value })} data-testid={`line-unit-${i}`} />
            <Input className="col-span-3" inputMode="numeric" value={l.subsidyRs} onChange={(e) => setLine(i, { subsidyRs: e.target.value })} data-testid={`line-subsidy-${i}`} />
          </div>
        ))}
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => setLines((ls) => [...ls, emptyLine()].slice(0, 50))}>
            {t('ops.pipeline.addLine')}
          </Button>
          <select
            className={select}
            value=""
            onChange={(e) => {
              const it = catalogue.find((c) => c.kind === e.target.value);
              if (it) setLines((ls) => [...ls.filter((l) => l.item || l.unitRs), { ...emptyLine((it.title as Record<string, string>)[lang] ?? it.title.en), unitRs: String(it.costRs.min) }].slice(0, 50));
            }}
            aria-label={t('ops.pipeline.fromCatalogue')}
          >
            <option value="">{t('ops.pipeline.fromCatalogue')}</option>
            {catalogue.map((c) => (
              <option key={c.kind} value={c.kind}>
                {(c.title as Record<string, string>)[lang] ?? c.title.en}
              </option>
            ))}
          </select>
          <label className="flex items-center gap-2 text-sm">
            {t('ops.pipeline.validTill')}
            <Input type="date" value={validTill} onChange={(e) => setValidTill(e.target.value)} data-testid="valid-till" />
          </label>
        </div>
        {preview.ok && <p className="text-sm">{t('ops.pipeline.total', { total: formatINR(preview.quote.totalRs), subsidy: formatINR(preview.quote.subsidyRs), pay: formatINR(preview.quote.totalRs - preview.quote.subsidyRs) })}</p>}
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" disabled={busy} onClick={() => void sendQuote()} data-testid="send-quote">
            {t('ops.pipeline.sendQuote')}
          </Button>
          {p.quote && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => void navigator.clipboard?.writeText(quoteLink(p.id)).then(() => setCopied(true), () => setCopied(false))}
              data-testid="share-quote"
            >
              {copied ? t('ops.pipeline.copied') : t('ops.pipeline.share')}
            </Button>
          )}
          {quoteError && <span className="text-sm text-danger">{quoteError === 'save' ? t('ops.saveError') : t(`ops.pipeline.quoteErrors.${quoteError}`)}</span>}
        </div>
      </div>

      <div className="space-y-2">
        <h4 className="text-sm font-semibold">{t('ops.pipeline.payment')}</h4>
        {paid ? <p className="text-sm">{t('ops.pipeline.paid', { amount: formatINR(paid) })}</p> : null}
        {p.payerMark && (
          <p className="text-sm text-todo-fg" data-testid="payer-mark">
            {t('ops.pipeline.payerMark', { amount: formatINR(p.payerMark.amountRs), ref: p.payerMark.upiRef ? ` (${p.payerMark.upiRef})` : '' })}
          </p>
        )}
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-sm">
            {t('ops.pipeline.amount')}
            <Input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} data-testid="pay-amount" />
          </label>
          <label className="text-sm">
            {t('ops.pipeline.method')}
            <select className={`${select} block`} value={method} onChange={(e) => setMethod(e.target.value as Payment['method'])}>
              {(['upi', 'cash', 'bank'] as const).map((m) => (
                <option key={m} value={m}>
                  {t(`ops.pipeline.methods.${m}`)}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            {t('ops.pipeline.upiRef')}
            <Input value={upiRef} maxLength={40} onChange={(e) => setUpiRef(e.target.value)} />
          </label>
          <Button size="sm" disabled={busy || !amount} onClick={() => void recordPayment()} data-testid="record-payment">
            {t('ops.pipeline.payment')}
          </Button>
        </div>
      </div>

      <div className="space-y-2">
        <h4 className="text-sm font-semibold">{t('ops.pipeline.nextStep')}</h4>
        <div className="grid gap-2 sm:grid-cols-2">
          <Input value={hiStep} maxLength={200} onChange={(e) => setHiStep(e.target.value)} placeholder="हिंदी" />
          <Input value={enStep} maxLength={200} onChange={(e) => setEnStep(e.target.value)} placeholder="English" />
        </div>
        <Button size="sm" variant="outline" disabled={busy || !hiStep.trim() || !enStep.trim()} onClick={() => void run(() => onSave(p.id, { nextStep: { hi: hiStep.trim(), en: enStep.trim() } }))}>
          {t('ops.pipeline.saveStep')}
        </Button>
      </div>
    </section>
  );
}

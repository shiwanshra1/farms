'use client';

import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { PAGE_SIZE } from './ops';

/** Demo note, loading, error with retry, and Load more: the same on every ops board. */
export function BoardStatus({ isDemo, loading, error, hasMore, onRetry, onMore }: { isDemo: boolean; loading: boolean; error: boolean; hasMore: boolean; onRetry: () => void; onMore: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="space-y-2">
      {isDemo && <p className="text-xs text-todo-fg">{t('ops.demo')}</p>}
      {loading && <p className="text-sm text-ink-muted">{t('ops.loading')}</p>}
      {error && (
        <div className="flex items-center gap-3 text-sm text-danger">
          {t('ops.loadError')}
          <Button size="sm" variant="outline" onClick={onRetry}>
            {t('ops.retry')}
          </Button>
        </div>
      )}
      {hasMore && !loading && (
        <div className="flex items-center gap-3">
          <Button size="sm" variant="outline" onClick={onMore} data-testid="load-more">
            {t('ops.more')}
          </Button>
          <span className="text-xs text-ink-muted">{t('ops.pageNote', { count: PAGE_SIZE })}</span>
        </div>
      )}
    </div>
  );
}

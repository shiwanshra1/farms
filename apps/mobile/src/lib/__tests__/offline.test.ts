import { fetchWithTimeout, settle } from '../offline';

describe('offline helpers (A17)', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('settle says synced when the server confirms in time', async () => {
    await expect(settle(Promise.resolve(), 2500)).resolves.toBe('synced');
  });

  it('settle says queued when offline (the write never confirms) and does not wait for it', async () => {
    const p = settle(new Promise(() => undefined), 2500);
    jest.advanceTimersByTime(2500);
    await expect(p).resolves.toBe('queued');
  });

  it('a write rejected later does not crash after settle moved on', async () => {
    let fail!: (e: Error) => void;
    const write = new Promise((_, rej) => (fail = rej));
    const p = settle(write, 100);
    jest.advanceTimersByTime(100);
    await expect(p).resolves.toBe('queued');
    fail(new Error('permission-denied'));
    await Promise.resolve();
  });

  it('fetchWithTimeout aborts a hanging request', async () => {
    const hang = jest.fn(
      (_: string, init?: RequestInit) =>
        new Promise<Response>((_r, rej) => init?.signal?.addEventListener('abort', () => rej(new Error('aborted')))),
    );
    const p = fetchWithTimeout('http://x', {}, 8000, hang as unknown as typeof fetch);
    jest.advanceTimersByTime(8000);
    await expect(p).rejects.toThrow('aborted');
  });
});

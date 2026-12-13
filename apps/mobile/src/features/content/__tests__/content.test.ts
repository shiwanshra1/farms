import AsyncStorage from '@react-native-async-storage/async-storage';
import { loadContent } from '../api';

const bundle = {
  version: 'v1',
  publishedAt: '2026-12-12T00:00:00Z',
  crops: [],
  variants: [],
  careTemplates: [],
  playbooks: [],
  riskCalendar: [],
  schemes: [],
  agroRegions: [],
  districts: [],
};
const reply = (status: number, body?: unknown) =>
  ({ ok: status >= 200 && status < 300, status, text: async () => JSON.stringify(body) }) as unknown as Response;

beforeEach(() => AsyncStorage.clear());

describe('content bundle on the phone', () => {
  it('downloads, validates and caches the bundle', async () => {
    const f = jest.fn(async () => reply(200, bundle));
    await expect(loadContent(f)).resolves.toMatchObject({ from: 'network', bundle: { version: 'v1' } });
    expect(f).toHaveBeenCalledWith(expect.stringMatching(/\/v1\/content\/bundle$/), expect.objectContaining({ headers: {} }));
  });

  it('sends the cached version and uses the cache on 304', async () => {
    await loadContent(async () => reply(200, bundle));
    const f = jest.fn(async () => reply(304));
    await expect(loadContent(f)).resolves.toMatchObject({ from: 'cache', bundle: { version: 'v1' } });
    expect(f).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ headers: { 'if-none-match': '"v1"' } }));
  });

  it('works offline from the cache, and fails without one', async () => {
    const offline = async () => {
      throw new Error('offline');
    };
    await expect(loadContent(offline)).rejects.toThrow('offline');
    await loadContent(async () => reply(200, bundle));
    await expect(loadContent(offline)).resolves.toMatchObject({ from: 'cache' });
  });

  it('rejects a bundle that does not match the shared schema', async () => {
    await expect(loadContent(async () => reply(200, { version: 'x' }))).rejects.toThrow();
  });
});

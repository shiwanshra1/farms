import { deviceId, secondsLeft, startWa, toLocalClock, waStatus, WaStartError } from '../whatsapp';

jest.mock('@react-native-firebase/auth', () => ({ getIdToken: jest.fn(async () => 'id-token') }));

const session = { sid: 'a'.repeat(32), code: '4821', waLink: 'https://wa.me/911234567890?text=LOGIN%204821', expiresAt: '2026-12-13T10:10:00.000Z' };
const reply = (status: number, body: unknown) => ({ status, ok: status < 300, json: async () => body }) as Response;
let fetchMock: jest.Mock;

beforeEach(() => {
  fetchMock = jest.fn();
  global.fetch = fetchMock;
});

describe('WhatsApp login client', () => {
  it('counts down and never goes below zero', () => {
    const now = Date.parse('2026-12-13T10:00:00.000Z');
    expect(secondsLeft(session.expiresAt, now)).toBe(600);
    expect(secondsLeft(session.expiresAt, now + 700_000)).toBe(0);
  });

  it('moves the deadline onto the phone clock when the phone is minutes off', () => {
    const phoneNow = Date.parse('2026-12-13T10:02:30.000Z'); // phone runs 2.5 min fast
    const local = toLocalClock(session.expiresAt, 'Sun, 13 Dec 2026 10:00:00 GMT', phoneNow);
    expect(local).toBe('2026-12-13T10:12:30.000Z');
    expect(secondsLeft(local, phoneNow)).toBe(600);
    expect(toLocalClock(session.expiresAt, null, phoneNow)).toBe(session.expiresAt);
    expect(toLocalClock(session.expiresAt, 'garbage', phoneNow)).toBe(session.expiresAt);
  });

  it('keeps one device id per phone', async () => {
    const a = await deviceId();
    expect(a).toMatch(/^[0-9a-f]{24}$/);
    expect(await deviceId()).toBe(a);
  });

  it('starts a login without a token and a link with one', async () => {
    fetchMock.mockResolvedValue(reply(200, session));
    expect(await startWa('login')).toEqual(session);
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/v1\/auth\/wa\/start$/);
    expect(fetchMock.mock.calls[0][1].headers.authorization).toBeUndefined();
    await startWa('link', { uid: 'u1' } as never);
    expect(fetchMock.mock.calls[1][0]).toMatch(/\/v1\/auth\/wa\/link\/start$/);
    expect(fetchMock.mock.calls[1][1].headers.authorization).toBe('Bearer id-token');
  });

  it('reports the rate limit and network failures', async () => {
    fetchMock.mockResolvedValueOnce(reply(429, {}));
    await expect(startWa('login')).rejects.toEqual(new WaStartError('tooMany'));
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    await expect(startWa('login')).rejects.toEqual(new WaStartError('failed'));
  });

  it('reads status, treating blips as pending and 409 as a conflict', async () => {
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    expect(await waStatus('s')).toEqual({ status: 'pending' });
    fetchMock.mockResolvedValueOnce(reply(500, {}));
    expect(await waStatus('s')).toEqual({ status: 'pending' });
    fetchMock.mockResolvedValueOnce(reply(409, { status: 'conflict' }));
    expect(await waStatus('s')).toEqual({ status: 'conflict' });
    fetchMock.mockResolvedValueOnce(reply(200, { status: 'verified', customToken: 't', isNewUser: true }));
    expect(await waStatus('s')).toEqual({ status: 'verified', customToken: 't', isNewUser: true });
  });
});

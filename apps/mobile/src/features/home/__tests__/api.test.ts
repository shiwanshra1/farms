import { getIdToken } from '@react-native-firebase/auth';
import { auth } from '@/lib/firebase';
import { requestHomeRebuild } from '../api';

jest.mock('@/lib/firebase', () => ({ auth: jest.fn() }));
jest.mock('@react-native-firebase/auth', () => ({ getIdToken: jest.fn() }));

describe('requestHomeRebuild', () => {
  const fetchMock = jest.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock as unknown as typeof fetch;
    (getIdToken as jest.Mock).mockResolvedValue('tok');
  });

  it('posts to the rebuild route for the farmer with the ID token', async () => {
    (auth as unknown as jest.Mock).mockReturnValue({ currentUser: { uid: 'u1' } });
    fetchMock.mockResolvedValue({ ok: true });
    await requestHomeRebuild('f1');
    expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/\/v1\/home\/rebuild\/f1$/), {
      method: 'POST',
      headers: { authorization: 'Bearer tok' },
    });
  });

  it('does nothing when signed out, and never throws', async () => {
    (auth as unknown as jest.Mock).mockReturnValue({ currentUser: null });
    await requestHomeRebuild('f1');
    expect(fetchMock).not.toHaveBeenCalled();
    (auth as unknown as jest.Mock).mockReturnValue({ currentUser: { uid: 'u1' } });
    fetchMock.mockRejectedValue(new Error('offline'));
    await expect(requestHomeRebuild('f1')).resolves.toBeUndefined();
  });
});

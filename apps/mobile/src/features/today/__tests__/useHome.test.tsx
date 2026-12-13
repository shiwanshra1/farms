import { renderHook, act } from '@testing-library/react-native';

type Snap = { exists: () => boolean; data: () => unknown; metadata: { fromCache: boolean } };
let mockEmit: (s: Snap) => void = () => undefined;
jest.mock('@react-native-firebase/firestore', () => ({
  doc: jest.fn(() => ({})),
  onSnapshot: jest.fn((_ref: unknown, _opts: unknown, next: (s: Snap) => void) => {
    mockEmit = next;
    return () => undefined;
  }),
}));
jest.mock('@/lib/firebase', () => ({ firestore: () => ({}) }));
jest.mock('@/features/home/api', () => ({ requestHomeRebuild: jest.fn(async () => undefined) }));

import { requestHomeRebuild } from '@/features/home/api';
import { useHome } from '../api';

const missing = (fromCache: boolean): Snap => ({ exists: () => false, data: () => undefined, metadata: { fromCache } });

describe('useHome (A17)', () => {
  it('asks the server to build a missing home doc once, only when the server (not the cache) says it is missing', async () => {
    await renderHook(() => useHome('f9'));
    await act(async () => mockEmit(missing(true)));
    expect(requestHomeRebuild).not.toHaveBeenCalled();
    await act(async () => mockEmit(missing(false)));
    await act(async () => mockEmit(missing(false)));
    expect(requestHomeRebuild).toHaveBeenCalledTimes(1);
    expect(requestHomeRebuild).toHaveBeenCalledWith('f9');
  });
});

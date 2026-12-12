import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { onAuthStateChanged, type User } from '@react-native-firebase/auth';
import { auth } from '@/lib/firebase';

type Session = { status: 'loading' } | { status: 'signedOut' } | { status: 'signedIn'; user: User };

const SessionContext = createContext<Session>({ status: 'loading' });

/** Firebase sign-in state for the whole app (one listener, no reads). */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session>({ status: 'loading' });
  useEffect(
    () => onAuthStateChanged(auth(), (user) => setSession(user ? { status: 'signedIn', user } : { status: 'signedOut' })),
    [],
  );
  return <SessionContext.Provider value={session}>{children}</SessionContext.Provider>;
}

export const useSession = () => useContext(SessionContext);

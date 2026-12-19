import { useEffect, useState } from 'react';
import { collection, doc, getDocs, limit, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where } from '@react-native-firebase/firestore';
import { col, path, setupProject, type SetupProject } from '@anvaddya/shared';
import { firestore } from '@/lib/firebase';
import { settle } from '@/lib/offline';
import type { Quote } from './setup';

/** Ask for a survey (§10.3): 1 write. Works offline (queued). */
export async function requestSurvey(data: Record<string, unknown>): Promise<string> {
  const ref = doc(collection(firestore(), col.setupProjects));
  await settle(setDoc(ref, { ...data, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
  return ref.id;
}

export type LiveProject = SetupProject & { id: string };
const loose = setupProject.partial({ createdAt: true, updatedAt: true });

export interface MyProject {
  id: string;
  kind: SetupProject['kind'];
  stage: SetupProject['stage'];
  quoteStatus: 'sent' | 'accepted' | 'declined' | null;
}
/** My setup projects: up to 20, 1 read each (equality only, no index). No listener. */
export async function loadMyProjects(farmerId: string): Promise<MyProject[]> {
  const snap = await getDocs(query(collection(firestore(), col.setupProjects), where('farmerId', '==', farmerId), limit(20)));
  return snap.docs.flatMap((d) => {
    const r = loose.safeParse(d.data());
    return r.success ? [{ id: d.id, kind: r.data.kind, stage: r.data.stage, quoteStatus: r.data.quote?.status ?? null }] : [];
  });
}

/** The one listener of this feature: the open project's own doc, so a new stage or quote shows at once. */
export function useProject(id: string | undefined): { project: LiveProject | null; loading: boolean } {
  const [state, setState] = useState<{ project: LiveProject | null; loading: boolean }>({ project: null, loading: true });
  useEffect(() => {
    if (!id) return;
    return onSnapshot(
      doc(firestore(), path.setupProject(id)),
      (snap) => {
        const r = snap.exists() ? loose.safeParse(snap.data()) : null;
        setState({ project: r?.success ? ({ ...(r.data as SetupProject), id }) : null, loading: false });
      },
      () => setState((s) => ({ ...s, loading: false })),
    );
  }, [id]);
  return state;
}

/** Accept or decline the sent quote: 1 write; the rules allow only the status to change. */
export function answerQuote(id: string, quote: Quote, status: 'accepted' | 'declined'): Promise<void> {
  return updateDoc(doc(firestore(), path.setupProject(id)), { quote: { ...quote, status }, updatedAt: serverTimestamp() });
}

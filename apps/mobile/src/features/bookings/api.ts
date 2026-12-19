import { useEffect, useState } from 'react';
import { getIdToken } from '@react-native-firebase/auth';
import { collection, doc, getDocs, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, updateDoc, where } from '@react-native-firebase/firestore';
import { booking as bookingSchema, col, path, rateCard, type Booking, type BookingService, type RateCard } from '@anvaddya/shared';
import { auth, firestore } from '@/lib/firebase';
import { fetchWithTimeout, settle } from '@/lib/offline';

const API = process.env.EXPO_PUBLIC_API_BASE_URL ?? 'http://10.0.2.2:8787';

/** Rate cards for this zone and service: 1 read per card (a handful), no index (equality only). */
export async function loadRateCards(zoneId: string | null | undefined, service: BookingService): Promise<RateCard[]> {
  if (!zoneId) return [];
  const snap = await getDocs(query(collection(firestore(), col.rateCards), where('zoneId', '==', zoneId), where('service', '==', service)));
  return snap.docs.flatMap((d) => {
    const r = rateCard.safeParse(d.data());
    return r.success ? [r.data] : [];
  });
}

/**
 * Confirm booking (§10.1 steps 3–4): 1 write, then POST /v1/bookings/:id/broadcast to ring round 0
 * now. If that call fails (offline, Worker down) the 5-minute dispatcher rings it instead.
 */
export async function createBooking(data: Record<string, unknown>): Promise<{ id: string; rung: boolean }> {
  const ref = doc(collection(firestore(), col.bookings));
  const how = await settle(setDoc(ref, { ...data, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
  if (how === 'queued') return { id: ref.id, rung: false };
  try {
    const user = auth().currentUser;
    if (!user) return { id: ref.id, rung: false };
    const res = await fetchWithTimeout(`${API}/v1/bookings/${ref.id}/broadcast`, {
      method: 'POST',
      headers: { authorization: `Bearer ${await getIdToken(user)}` },
    });
    return { id: ref.id, rung: res.ok };
  } catch {
    return { id: ref.id, rung: false };
  }
}

export type LiveBooking = Booking & { id: string };
const loose = bookingSchema.partial({ createdAt: true, updatedAt: true, roundEndsAt: true });

/** The one listener of this feature: the open booking's own doc (§10.1 live status). */
export function useBooking(id: string | undefined): { booking: LiveBooking | null; loading: boolean; missing: boolean } {
  const [state, setState] = useState<{ booking: LiveBooking | null; loading: boolean; missing: boolean }>({ booking: null, loading: true, missing: false });
  useEffect(() => {
    if (!id) return;
    return onSnapshot(
      doc(firestore(), path.booking(id)),
      (snap) => {
        const r = snap.exists() ? loose.safeParse(snap.data()) : null;
        setState({ booking: r?.success ? ({ ...(r.data as Booking), id }) : null, loading: false, missing: !snap.exists() });
      },
      () => setState((s) => ({ ...s, loading: false })),
    );
  }, [id]);
  return state;
}

export function cancelBooking(id: string, reason?: string): Promise<void> {
  return updateDoc(doc(firestore(), path.booking(id)), {
    status: 'cancelled',
    ...(reason ? { cancelReason: reason.slice(0, 200) } : {}),
    updatedAt: serverTimestamp(),
  });
}

export function rateBooking(id: string, rating: number, chips: string[]): Promise<void> {
  return updateDoc(doc(firestore(), path.booking(id)), {
    status: 'rated',
    farmerRating: rating,
    ...(chips.length ? { ratingChips: chips.slice(0, 6) } : {}),
    updatedAt: serverTimestamp(),
  });
}

export interface MyBooking {
  id: string;
  service: BookingService;
  workType: string;
  date: string;
  status: Booking['status'];
}
const listFields = bookingSchema.pick({ service: true, workType: true, date: true, status: true });

/** My bookings: the 20 newest, 1 read each (index farmerId + createdAt desc). No listener. */
export async function loadMyBookings(farmerId: string): Promise<MyBooking[]> {
  const snap = await getDocs(query(collection(firestore(), col.bookings), where('farmerId', '==', farmerId), orderBy('createdAt', 'desc'), limit(20)));
  return snap.docs.flatMap((d) => {
    const r = listFields.safeParse(d.data());
    return r.success ? [{ id: d.id, ...r.data }] : [];
  });
}

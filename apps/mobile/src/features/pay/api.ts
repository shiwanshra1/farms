import { doc, serverTimestamp, updateDoc } from '@react-native-firebase/firestore';
import { path } from '@anvaddya/shared';
import { firestore } from '@/lib/firebase';

/** "I paid" on a done booking: 1 write (rules: payerMark only). */
export function markBookingPaid(id: string, upiRef?: string): Promise<void> {
  return updateDoc(doc(firestore(), path.booking(id)), { payerMark: { at: new Date(), ...(upiRef ? { upiRef } : {}) }, updatedAt: serverTimestamp() });
}

/** "I paid" on an accepted setup quote: 1 write; the team records the payment when it arrives. */
export function markSetupPaid(id: string, amountRs: number, upiRef?: string): Promise<void> {
  return updateDoc(doc(firestore(), path.setupProject(id)), { payerMark: { amountRs, at: new Date(), ...(upiRef ? { upiRef } : {}) }, updatedAt: serverTimestamp() });
}

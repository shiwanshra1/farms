import { deleteAuthUser, type FirebaseConfig, type Firestore } from '@anvaddya/server';
import { col, path } from '@anvaddya/shared';

/**
 * A39: privacy for a login without a farm (a buyer or a farm worker). Farmers use farmerData.ts.
 * What we hold: users/{uid}, buyerProfiles/{uid}, partners/{uid}, the buyer copies on their orders
 * (orders/{id}/private/buyer and the shared contact), land interests they sent, email index rows.
 */
async function ordersBought(fs: Firestore, uid: string) {
  return fs.query(col.orders, { where: [['buyerUid', 'EQUAL', uid]] });
}

/** Everything about one login as JSON. Reads: 3 docs + 2–3 queries. */
export async function exportLogin(fs: Firestore, uid: string, now = new Date()) {
  const [user, buyerProfile, partner] = await Promise.all([fs.get(path.user(uid)), fs.get(path.buyerProfile(uid)), fs.get(path.partner(uid))]);
  const orders = await ordersBought(fs, uid);
  const landInterests = await fs.query(col.landInterests, { where: [['interestedUid', 'EQUAL', uid]] });
  const { fcmTokens: _tokens, ...userData } = (user?.data ?? {}) as Record<string, unknown>;
  return {
    exportedAt: now.toISOString(),
    uid,
    user: user ? userData : null,
    buyerProfile: buyerProfile?.data ?? null,
    partner: partner?.data ?? null,
    orders: orders.map((o) => ({ id: o.id, ...o.data })),
    landInterests: landInterests.map((i) => ({ id: i.id, ...i.data })),
  };
}

/** Deletes the login's personal data and the Auth user; orders stay for the seller without the buyer's name or phone. */
export async function eraseLogin(fs: Firestore, cfg: FirebaseConfig, uid: string): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  const orders = await ordersBought(fs, uid);
  for (const o of orders) {
    await fs.delete(`${o.path}/private/buyer`);
    await fs.delete(`${o.path}/private/contact`);
  }
  counts.orderContacts = orders.length;
  const interests = await fs.query(col.landInterests, { where: [['interestedUid', 'EQUAL', uid]], select: [] });
  for (const i of interests) {
    await fs.delete(`${i.path}/private/interested`);
    await fs.delete(`${i.path}/private/contact`);
  }
  counts.landInterests = interests.length;
  const emails = await fs.query(col.emailIndex, { where: [['uid', 'EQUAL', uid]], select: [] });
  for (const e of emails) await fs.delete(e.path);
  counts.buyerProfile = (await fs.get(path.buyerProfile(uid))) ? 1 : 0;
  await fs.delete(path.buyerProfile(uid));
  await fs.delete(path.partner(uid));
  await fs.delete(path.user(uid));
  await deleteAuthUser(cfg, uid);
  return counts;
}

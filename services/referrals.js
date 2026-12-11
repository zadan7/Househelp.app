export const referralCodeFor = ({ id, firstname, lastname, email }) => {
  const name = [firstname, lastname].filter(Boolean).join('').replace(/[^a-z0-9]/gi, '').toUpperCase();
  const source = id || email || name || 'MEMBER';
  const suffix = String(source).replace(/[^a-z0-9]/gi, '').toUpperCase().slice(-5);
  return `HH-${(name.slice(0, 4) || 'MEMBER')}-${suffix.padStart(5, 'X')}`;
};

export const normalizeReferralCode = (code) => String(code || '').trim().toUpperCase().replace(/\s+/g, '');

export const REFERRAL_RATE = 0.01;

/**
 * Credit the referrer once for a confirmed transaction.
 * Uses a deterministic payout document so repeated confirmations cannot pay twice.
 */
export const creditReferralEarnings = async (db, member, sourceType, sourceId, confirmedAmount) => {
  const referredCode = normalizeReferralCode(member?.referredBy || member?.referredByCode);
  if (!referredCode) return null;

  let referral = null;
  let snapshots;
  try {
    snapshots = await db.collection('referrals').where('referredId', '==', member.id).limit(1).get();
  } catch (_e) {
    return null;
  }
  if (!snapshots.empty) referral = { id: snapshots.docs[0].id, ...snapshots.docs[0].data() };

  if (!referral) {
    try {
      for (const collectionName of ['clients', 'househelps']) {
        const memberSnap = await db.collection(collectionName).where('referralCode', '==', referredCode).limit(1).get();
        if (!memberSnap.empty) {
          const doc = memberSnap.docs[0];
          referral = { referrerId: doc.id, referrerRole: collectionName === 'househelps' ? 'househelp' : 'client' };
          break;
        }
      }
    } catch (_e) {
      return null;
    }
  }

  if (!referral?.referrerId) return null;

  const payoutId = `${sourceType}_${sourceId}_${member.id}`;
  const reward = Math.round((Number(confirmedAmount) || 0) * REFERRAL_RATE * 100) / 100;
  if (reward <= 0) return null;

  const payoutRef = db.collection('referralPayouts').doc(payoutId);
  const walletCollection = referral.referrerRole === 'househelp' ? 'provider_wallets' : 'wallets';
  const walletRef = db.collection(walletCollection).doc(referral.referrerId);

  await db.runTransaction(async (tx) => {
    const payoutSnap = await tx.get(payoutRef);
    if (payoutSnap.exists) return;

    const walletSnap = await tx.get(walletRef);
    const current = walletSnap.exists ? (walletSnap.data()?.balance || 0) : 0;
    tx.set(walletRef, { balance: current + reward, ...(walletCollection === 'provider_wallets' ? { pendingBalance: walletSnap.data()?.pendingBalance || 0, totalEarned: (walletSnap.data()?.totalEarned || 0) + reward } : {}) }, { merge: true });
    tx.set(payoutRef, {
      referrerId: referral.referrerId,
      referredId: member.id,
      sourceType,
      sourceId,
      amount: reward,
      baseAmount: Number(confirmedAmount) || 0,
      status: 'paid',
      createdAt: Date.now(),
    });
    tx.set(db.collection('transactions').doc(), {
      userId: referral.referrerId,
      type: 'Inflow',
      title: 'Referral earning',
      amount: reward,
      date: new Date().toISOString(),
      details: `1% referral reward for confirmed ${sourceType}`,
      status: 'Confirmed',
    });
  });

  return reward;
};

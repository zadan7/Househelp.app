import firestore from '@react-native-firebase/firestore';
import { db } from '../pages/firebase';
import { authFetch } from './authFetch';

/**
 * The job lifecycle, enforced in ONE place so the client and the househelp can never
 * move a job to a state the other side has not reached.
 *
 *   pending ──accept──> accepted ──client confirms──> confirmed ──client starts──> in-progress ──pay──> completed
 *      └────────────── cancel (client) ───────────────┘            └─ restart (either side) -> back to accepted/pending
 *
 * Every change runs in a Firestore transaction that re-checks the live status first, so two
 * people acting at the same moment cannot both win, and old screens cannot overwrite newer state.
 */

const NOTIFY_URL = 'https://househelp-app-h28t.vercel.app/sendNotificationToUser';
const MIN = 60 * 1000;

// When one side has gone quiet, the other side is allowed to restart the job.
export const LIMITS = {
  PENDING_NO_RESPONSE: 30 * MIN, // nobody accepted: offer to re-alert / widen the search
  AWAIT_CONFIRM: 20 * MIN, // househelp accepted, client has not chosen: offer to withdraw
  NO_SHOW: 45 * MIN, // client confirmed a househelp who has not shown up: offer to pick another
};

export class FlowError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

const ref = (id) => db.collection('partimeRequest').doc(id);
const norm = (j) => ({ ...j, status: j.status || 'pending' });

const run = (jobId, fn) =>
  db.runTransaction(async (tx) => {
    const snap = await tx.get(ref(jobId));
    if (!snap.exists) throw new FlowError('gone', 'This request no longer exists.');
    const job = norm({ id: snap.id, ...snap.data() });
    const { patch, result } = fn(job);
    tx.update(ref(jobId), patch);
    return { job, result };
  });

const stateMessage = (job) => {
  switch (job.status) {
    case 'cancelled': return 'The client cancelled this request.';
    case 'completed': return 'This job has already been completed.';
    case 'in-progress': return 'This job has already started.';
    default: return 'This job is no longer available.';
  }
};

export const notifyUser = (token, title, body, jobId, screen) => {
  if (!token) return Promise.resolve();
  return authFetch(NOTIFY_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, title, body, jobId, screen }),
  }).catch(() => {});
};

/** Househelp applies for a job. Only while it is still open and unassigned. */
export const acceptJob = async (jobId, helper) => {
  const { job } = await run(jobId, (job) => {
    if (!['pending', 'accepted'].includes(job.status) || job.househelpId) {
      throw new FlowError('taken', stateMessage(job));
    }
    const list = job.acceptedHelpers || [];
    if (list.some((h) => h.househelpId === helper.househelpId)) {
      return { patch: { status: 'accepted' }, result: 'already' };
    }
    return {
      patch: {
        status: 'accepted',
        acceptedHelpers: [...list, { ...helper, acceptedAt: Date.now() }],
      },
    };
  });
  // Tell the client someone applied (they may be on the map or on another screen).
  notifyUser(job.clientData?.fcmtoken, 'A househelp accepted your job', 'Open the map to choose your househelp.', jobId, 'requestconfirmation');
};

/** Househelp changes their mind before being chosen. */
export const withdrawAcceptance = (jobId, househelpId) =>
  run(jobId, (job) => {
    if (job.househelpId || !['pending', 'accepted'].includes(job.status)) return { patch: {} };
    const rest = (job.acceptedHelpers || []).filter((h) => h.househelpId !== househelpId);
    return { patch: { acceptedHelpers: rest, status: rest.length ? 'accepted' : 'pending' } };
  });

/** Client picks one of the househelps who accepted. */
export const confirmHousehelp = async (jobId, chosen) => {
  const { job } = await run(jobId, (job) => {
    if (!['pending', 'accepted'].includes(job.status) || job.househelpId) {
      throw new FlowError('taken', job.househelpId ? 'You already chose a househelp for this job.' : stateMessage(job));
    }
    if (!(job.acceptedHelpers || []).some((h) => h.househelpId === chosen.househelpId)) {
      throw new FlowError('not-accepted', 'That househelp has not accepted this job (or has withdrawn). Please choose someone who has accepted.');
    }
    return {
      patch: {
        status: 'confirmed',
        househelpName: chosen.househelpName,
        househelpId: chosen.househelpId,
        househelpdata: chosen.househelpdata,
        confirmedAt: Date.now(),
      },
    };
  });
  notifyUser(chosen.househelpdata?.fcmtoken, 'You were chosen!', `${job.clientName || 'A client'} confirmed you. Open the app to see the job.`, jobId, 'hcurrentjob');
};

/** Househelp tells the client they are at the door. */
export const markArrived = (jobId, househelpId) =>
  run(jobId, (job) => {
    if (job.status !== 'confirmed' || job.househelpId !== househelpId) {
      throw new FlowError('state', 'This job is no longer assigned to you.');
    }
    return { patch: { househelpArrivedAt: Date.now() } };
  }).then(({ job }) =>
    notifyUser(job.clientData?.fcmtoken, 'Your househelp has arrived', 'Please confirm arrival in the app to start the job.', jobId, 'arriving')
  );

/** Client confirms the househelp is there and the work begins. */
export const startJob = (jobId) =>
  run(jobId, (job) => {
    if (job.status !== 'confirmed') throw new FlowError('state', stateMessage(job));
    return { patch: { status: 'in-progress', startedAt: new Date() } };
  });

/**
 * Restart: the job goes back to the open state because one side did not follow through.
 * Only possible before the work has started (status 'confirmed').
 *   by = 'client'   -> the househelp did not show up / the client wants someone else
 *   by = 'househelp'-> the househelp cannot make it
 */
export const restartJob = async (jobId, by, reason) => {
  const { job } = await run(jobId, (job) => {
    if (job.status !== 'confirmed') throw new FlowError('state', stateMessage(job));
    const dropped = job.househelpId;
    const rest = (job.acceptedHelpers || []).filter((h) => h.househelpId !== dropped);
    return {
      patch: {
        status: rest.length ? 'accepted' : 'pending',
        acceptedHelpers: rest,
        househelpId: firestore.FieldValue.delete(),
        househelpName: firestore.FieldValue.delete(),
        househelpdata: firestore.FieldValue.delete(),
        confirmedAt: firestore.FieldValue.delete(),
        househelpArrivedAt: firestore.FieldValue.delete(),
        restartCount: (job.restartCount || 0) + 1,
        lastRestart: { by, reason: reason || '', at: Date.now(), droppedHelperId: dropped || null },
      },
    };
  });
  if (by === 'client') {
    notifyUser(job.househelpdata?.fcmtoken, 'Job reassigned', `${job.clientName || 'The client'} chose another househelp for this job.`, jobId, 'hpartime');
  } else {
    notifyUser(job.clientData?.fcmtoken, 'Your househelp cannot make it', 'Please choose another househelp on the map.', jobId, 'requestconfirmation');
  }
};

/** Client cancels. Allowed until the work has started. */
export const cancelJob = async (jobId) => {
  const { job } = await run(jobId, (job) => {
    if (!['pending', 'accepted', 'confirmed'].includes(job.status)) throw new FlowError('state', stateMessage(job));
    return { patch: { status: 'cancelled', isjobcompleted: false, cancelledAt: Date.now(), cancelledBy: 'client' } };
  });
  // Everyone who applied hears about it, not just the chosen househelp.
  const people = job.househelpdata ? [job.househelpdata] : (job.acceptedHelpers || []).map((h) => h.househelpdata);
  people.forEach((p) =>
    notifyUser(p?.fcmtoken, 'Job cancelled', `${job.clientName || 'The client'} cancelled the job at ${job.address || 'their address'}.`, jobId, 'hpartime')
  );
};

export const ageMs = (ts) => {
  const ms = ts?.toDate ? ts.toDate().getTime() : Number(ts || 0);
  return ms ? Date.now() - ms : 0;
};

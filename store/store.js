import { useSyncExternalStore, useRef, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { signOut } from '../services/auth';

/**
 * Universal app state.
 *
 * - One store for the whole app, readable from components (hooks) AND from plain code
 *   such as notification handlers (`store.getState()`).
 * - No extra dependencies: built on React 18's useSyncExternalStore.
 * - The signed-in user is persisted under the SAME AsyncStorage keys the screens already
 *   use ('clientdata' / 'househelpdata'), so screens not yet migrated keep working.
 *
 * Usage in a component:
 *   const user = useStore((s) => s.user);
 *   const { updateUser, logout } = useActions();
 */

const USER_KEYS = { client: 'clientdata', househelp: 'househelpdata' };
const ROLE_KEY = 'appRole';
// Leftovers from the request flow that must not survive a logout.
const TRANSIENT_KEYS = ['chores', 'total', 'requestdata', 'jobId'];

const initialState = {
  hydrated: false, // true once saved data has been read from the device
  role: null, // 'client' | 'househelp' | null
  user: null, // the signed-in user's document ({ id, firstname, ... })
  activeJobId: null, // job currently being tracked/worked on
};

let state = initialState;
const listeners = new Set();

const getState = () => state;

const setState = (patch) => {
  const next = typeof patch === 'function' ? patch(state) : patch;
  if (!next || next === state) return;
  state = { ...state, ...next };
  listeners.forEach((l) => l());
};

const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

// ---------- actions ----------

let hydrating = null;

/** Load the saved session. Safe to call more than once. */
const hydrate = () => {
  if (state.hydrated) return Promise.resolve();
  if (hydrating) return hydrating;
  hydrating = (async () => {
    try {
      const [savedRole, client, househelp] = await AsyncStorage.multiGet([
        ROLE_KEY,
        USER_KEYS.client,
        USER_KEYS.househelp,
      ]).then((rows) => rows.map(([, v]) => v));

      const users = { client: client && JSON.parse(client), househelp: househelp && JSON.parse(househelp) };
      // Older installs have no saved role: fall back to whichever account exists.
      const role = users[savedRole] ? savedRole : users.client ? 'client' : users.househelp ? 'househelp' : null;
      setState({ role, user: role ? users[role] : null, hydrated: true });
    } catch (e) {
      setState({ hydrated: true }); // corrupt/unreadable storage: start signed out
    } finally {
      hydrating = null;
    }
  })();
  return hydrating;
};

/** Call after a successful sign-in. */
const login = async (role, user) => {
  setState({ role, user });
  await AsyncStorage.multiSet([
    [ROLE_KEY, role],
    [USER_KEYS[role], JSON.stringify(user)],
  ]);
};

/** Merge changes into the signed-in user and save them. Does not touch Firestore. */
const updateUser = async (patch) => {
  const { role, user } = state;
  if (!role || !user) return;
  const next = { ...user, ...patch };
  setState({ user: next });
  await AsyncStorage.setItem(USER_KEYS[role], JSON.stringify(next));
};

const setActiveJobId = (activeJobId) => setState({ activeJobId });

const logout = async () => {
  const { role } = state;
  setState({ role: null, user: null, activeJobId: null });
  await signOut().catch(() => {});
  await AsyncStorage.multiRemove([ROLE_KEY, ...(role ? [USER_KEYS[role]] : []), ...TRANSIENT_KEYS]);
};

const actions = { hydrate, login, updateUser, setActiveJobId, logout };

const store = { getState, setState, subscribe, ...actions };

// ---------- hooks ----------

/**
 * Subscribe to part of the state. The component re-renders only when the selected value
 * changes. Select primitives or existing objects (e.g. `s.user`), not freshly built ones.
 */
function useStore(selector) {
  const selectorRef = useRef(selector);
  selectorRef.current = selector;
  const getSnapshot = useCallback(() => selectorRef.current(state), []);
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/** The actions, for components. They never change, so this never causes a re-render. */
const useActions = () => actions;

export { store, useStore, useActions, initialState };

import { auth } from '../pages/firebase';

// fetch() that also sends the signed-in user's Firebase ID token, so the backend can
// reject callers who are not logged in.
export const authFetch = async (url, options = {}) => {
  let token = null;
  try {
    token = await auth.currentUser?.getIdToken();
  } catch (e) {}
  return fetch(url, {
    ...options,
    headers: { ...(options.headers || {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  });
};

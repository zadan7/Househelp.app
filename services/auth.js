import authModule from '@react-native-firebase/auth';
import Constants from 'expo-constants';
import { auth } from '../pages/firebase';

/**
 * Firebase Authentication helpers (email + password, and Google).
 *
 * Google needs the *Web client ID* from Firebase console:
 *   Authentication > Sign-in method > Google > Web SDK configuration
 * Put it in app.json under expo.extra.googleWebClientId.
 */

const WEB_CLIENT_ID = Constants.expoConfig?.extra?.googleWebClientId || '';

// Loaded lazily: importing it at startup throws if the installed app was built before the
// native module was added (needs a rebuild). This way the rest of the app still works.
let GoogleSignin = null;
let googleLoadFailed = false;
const loadGoogle = () => {
  if (GoogleSignin || googleLoadFailed) return GoogleSignin;
  try {
    GoogleSignin = require('@react-native-google-signin/google-signin').GoogleSignin;
  } catch (e) {
    googleLoadFailed = true;
    console.log('Google Sign-In native module missing: rebuild the app.');
  }
  return GoogleSignin;
};

let googleConfigured = false;
const configureGoogle = () => {
  if (googleConfigured) return;
  if (!loadGoogle()) return;
  GoogleSignin.configure({ webClientId: WEB_CLIENT_ID, scopes: ['email', 'profile'] });
  googleConfigured = true;
};

export const isGoogleConfigured = () => !!WEB_CLIENT_ID && !!loadGoogle();

const normalise = (email) => email.trim().toLowerCase();

/** Sign in with email + password. Throws a Firebase error (check `.code`). */
export const signInWithEmail = (email, password) =>
  auth.signInWithEmailAndPassword(normalise(email), password).then((c) => c.user);

/**
 * Create the Firebase account for a new user and return it.
 * If a previous, interrupted signup already created it with this password, signs in instead,
 * so retrying a half-finished signup is safe.
 */
export const createEmailAccount = async (email, password) => {
  try {
    return (await auth.createUserWithEmailAndPassword(normalise(email), password)).user;
  } catch (e) {
    if (e?.code === 'auth/email-already-in-use') {
      return signInWithEmail(email, password); // throws if the password differs
    }
    throw e;
  }
};

/**
 * Google sign-in. Resolves to { user, profile } or null if the user closed the picker.
 * `profile` is what Google knows: { email, firstname, lastname, photo }.
 */
export const signInWithGoogle = async () => {
  if (!WEB_CLIENT_ID) {
    const err = new Error('Google sign-in is not configured.');
    err.code = 'app/google-not-configured';
    throw err;
  }
  if (!loadGoogle()) {
    const err = new Error('Google sign-in module missing.');
    err.code = 'app/google-not-configured';
    throw err;
  }
  configureGoogle();
  await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
  const res = await GoogleSignin.signIn();
  if (res.type !== 'success') return null; // cancelled
  const { idToken, user: g } = res.data;
  if (!idToken) throw new Error('Google did not return an ID token.');

  const credential = authModule.GoogleAuthProvider.credential(idToken);
  const { user } = await auth.signInWithCredential(credential);
  const [first, ...rest] = (g.name || user.displayName || '').split(' ');
  return {
    user,
    profile: {
      email: normalise(g.email || user.email || ''),
      firstname: g.givenName || first || '',
      lastname: g.familyName || rest.join(' '),
      photo: g.photo || user.photoURL || null,
    },
  };
};

export const currentUid = () => auth.currentUser?.uid || null;

export const signOut = async () => {
  try {
    await auth.signOut();
  } finally {
    // Also forget the chosen Google account so the next sign-in shows the picker.
    try {
      if (loadGoogle()) {
        configureGoogle();
        await GoogleSignin.signOut();
      }
    } catch (e) {}
  }
};

/** Friendly text for the errors the screens can hit. */
export const authErrorMessage = (e) => {
  switch (e?.code) {
    case 'auth/network-request-failed':
      return 'Could not reach the server. Check your connection and try again.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a few minutes and try again.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Contact support.';
    case 'auth/email-already-in-use':
      return 'This email is already registered. Try logging in.';
    case 'auth/weak-password':
      return 'Choose a stronger password (at least 6 characters).';
    case 'app/google-not-configured':
      return 'Google sign-in is not set up yet. Please use email and password.';
    default:
      return 'Sign-in failed. Please try again.';
  }
};

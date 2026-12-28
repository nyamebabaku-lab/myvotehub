// Fingerprint / face sign-in for the Android apps. The website never offers it.
//
// No password is stored. When it is on:
//  - opening the app (or coming back after a while) asks for the fingerprint before the dashboard shows;
//  - "Sign out" puts the signed-in session aside on this phone, and the fingerprint brings it back.
// The fingerprint check itself is done by Android (its screen lock works as a backup).
import { create } from 'zustand';
import { BiometricAuth } from '@aparajita/capacitor-biometric-auth';
import { App as NativeApp } from '@capacitor/app';
import { IS_NATIVE, LIVE, storeKey } from '../config';

const KEY = storeKey('myvotehub-bio'); // { userId, name, email, refreshToken? }
const ASKED = storeKey('myvotehub-bio-asked');
const RELOCK_AFTER = 2 * 60_000; // long enough to pick a photo or send a WhatsApp message without being locked out

const read = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || null;
  } catch {
    return null;
  }
};

export const useBio = create(() => ({ account: LIVE && IS_NATIVE ? read() : null, unlocked: false }));
const save = (account) => {
  if (account) localStorage.setItem(KEY, JSON.stringify(account));
  else localStorage.removeItem(KEY);
  useBio.setState({ account });
};

export const bioOnFor = (userId) => !!userId && useBio.getState().account?.userId === userId;
export const markUnlocked = () => useBio.setState({ unlocked: true });

export async function bioAvailable() {
  if (!LIVE || !IS_NATIVE) return false;
  return BiometricAuth.checkBiometry().then((r) => r.isAvailable, () => false);
}

/** Shows Android's fingerprint / face prompt. Throws when it is cancelled or fails. */
export async function askBiometric(reason) {
  if (!IS_NATIVE) throw new Error('Only available in the Android app');
  await BiometricAuth.authenticate({ androidTitle: 'MyVoteHub', reason, cancelTitle: 'Cancel', allowDeviceCredential: true, androidConfirmationRequired: false });
}

export async function turnOnBio(user) {
  await askBiometric('Confirm it’s you to turn on fingerprint sign-in');
  save({ userId: user.id, name: user.name, email: user.email });
  markUnlocked();
}
export const turnOffBio = () => save(null);
export const setParkedToken = (refreshToken) => {
  const a = useBio.getState().account;
  if (a) save({ ...a, refreshToken: refreshToken || undefined });
};

export const wasAsked = (userId) => localStorage.getItem(ASKED) === userId;
export const rememberAsked = (userId) => localStorage.setItem(ASKED, userId);

if (LIVE && IS_NATIVE) {
  let leftAt = 0;
  NativeApp.addListener('appStateChange', ({ isActive }) => {
    if (!isActive) leftAt = Date.now();
    else if (leftAt && Date.now() - leftAt > RELOCK_AFTER) useBio.setState({ unlocked: false });
  });
}

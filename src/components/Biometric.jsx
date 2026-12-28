// Fingerprint / face sign-in screens (Android apps): the lock, the sign-in button, the menu switch and the first-time offer.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Fingerprint, KeyRound } from 'lucide-react';
import { useBio, askBiometric, bioAvailable, markUnlocked, turnOnBio, turnOffBio, wasAsked, rememberAsked } from '../lib/biometric';
import { bioSignIn, forgetBio, signOut } from '../lib/accounts';
import { Button, Modal, toast } from './ui';
import Logo from './layout/Logo';

const cancelled = (e) => ['userCancel', 'systemCancel', 'appCancel'].includes(e?.code);

/** Covers the dashboard until the owner unlocks it. Pages stay open underneath, so nothing half-typed is lost. */
export function BioLock({ userId, children }) {
  const { account, unlocked } = useBio();
  const locked = account?.userId === userId && !unlocked;
  const opened = useRef(!locked);
  if (!locked) opened.current = true;
  return (
    <>
      {opened.current && <div inert={locked}>{children}</div>}
      {locked && <LockScreen name={account.name} />}
    </>
  );
}

function LockScreen({ name }) {
  const [error, setError] = useState('');
  const busy = useRef(false);
  const unlock = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setError('');
    try {
      await askBiometric('Unlock MyVoteHub');
      markUnlocked();
    } catch (e) {
      if (!cancelled(e)) setError(e.message || 'That did not work. Try again.');
    }
    busy.current = false;
  }, []);
  useEffect(() => { unlock(); }, [unlock]);
  const usePassword = async () => {
    await signOut({ forget: true }); // first, so the dashboard is never uncovered; its gate then shows the sign-in page
    turnOffBio();
  };
  return (
    <div role="dialog" aria-modal="true" aria-label="Locked" className="fixed inset-0 z-[90] flex flex-col items-center justify-center bg-slate-50 px-6 text-center dark:bg-navy-950">
      <Logo />
      <button type="button" onClick={unlock} aria-label="Unlock" className="mt-10 flex h-24 w-24 items-center justify-center rounded-full bg-brand-600 text-white shadow-lift active:scale-95"><Fingerprint className="h-12 w-12" /></button>
      <p className="mt-6 text-xl font-extrabold text-slate-900 dark:text-white">Welcome back, {name?.split(' ')[0]}</p>
      <p className="mt-1 text-sm text-slate-500">Use your fingerprint, face or phone PIN to open.</p>
      {error && <p className="mt-3 text-sm font-semibold text-accent-600">{error}</p>}
      <Button size="lg" className="mt-6 w-full max-w-xs" icon={Fingerprint} onClick={unlock}>Unlock</Button>
      <button type="button" onClick={usePassword} className="mt-5 flex items-center gap-1.5 text-sm font-bold text-slate-500"><KeyRound className="h-4 w-4" /> Sign in with password instead</button>
    </div>
  );
}

/** Sign-in page: one tap back into the account that turned this on. */
export function BioSignIn({ onSignedIn }) {
  const account = useBio((s) => s.account);
  const [busy, setBusy] = useState(false);
  if (!account) return null;
  const go = async () => {
    setBusy(true);
    try {
      await onSignedIn(await bioSignIn());
    } catch (e) {
      if (!cancelled(e)) toast.error('Could not sign in', e.message);
    }
    setBusy(false);
  };
  return (
    <div className="mt-6 rounded-2xl border border-brand-200 bg-brand-50 p-4 text-center dark:border-brand-500/30 dark:bg-brand-500/10">
      <p className="truncate text-sm font-bold text-slate-900 dark:text-white">{account.name}</p>
      <p className="truncate text-xs text-slate-500">{account.email}</p>
      <Button size="lg" className="mt-3 w-full" icon={Fingerprint} disabled={busy} onClick={go}>{busy ? 'Please wait…' : 'Sign in with fingerprint'}</Button>
      <button type="button" disabled={busy} onClick={forgetBio} className="mt-3 text-xs font-bold text-slate-500 hover:text-accent-600">Remove this account from the phone</button>
    </div>
  );
}

/** Profile-menu switch. Hidden on the website and on phones with no fingerprint or face set up. */
export function BioMenuItem({ user, className, onDone }) {
  const on = useBio((s) => s.account?.userId === user.id);
  const [ok, setOk] = useState(false);
  useEffect(() => { bioAvailable().then(setOk); }, []);
  if (!ok && !on) return null;
  const toggle = async () => {
    onDone?.();
    if (on) {
      turnOffBio();
      return toast.info('Fingerprint sign-in is off');
    }
    try {
      await turnOnBio(user);
      toast.success('Fingerprint sign-in is on');
    } catch (e) {
      if (!cancelled(e)) toast.error('Could not turn it on', e.message);
    }
  };
  return (
    <button type="button" onClick={toggle} className={className}>
      <Fingerprint className="h-4 w-4" /> Fingerprint sign-in <span className="ml-auto text-xs font-bold text-slate-500">{on ? 'On' : 'Off'}</span>
    </button>
  );
}

/** Offered once per account on this phone, after signing in with a password. */
export function BioOffer({ user }) {
  const account = useBio((s) => s.account);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (account || wasAsked(user.id)) return;
    bioAvailable().then((ok) => ok && setOpen(true));
  }, [user.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const close = () => { rememberAsked(user.id); setOpen(false); };
  const on = async () => {
    try {
      await turnOnBio(user);
      toast.success('Fingerprint sign-in is on');
      close();
    } catch (e) {
      if (!cancelled(e)) toast.error('Could not turn it on', e.message);
    }
  };
  return (
    <Modal open={open} onClose={close} title="Sign in with your fingerprint?" size="sm" footer={<><Button variant="secondary" onClick={close}>Not now</Button><Button icon={Fingerprint} onClick={on}>Turn on</Button></>}>
      <p className="text-sm text-slate-600 dark:text-slate-300">Open MyVoteHub with your fingerprint, face or phone PIN instead of typing your password. Anyone who can unlock this phone can open your account, so only turn it on for your own phone.</p>
    </Modal>
  );
}

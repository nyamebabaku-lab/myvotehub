// The QR registration form: contestant details, questions, photo, then a video (online) or a time slot (in person).
import { useEffect, useMemo, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Camera, Video, MapPin, Loader2, CheckCircle2, CalendarClock, Building2, ShieldCheck } from 'lucide-react';
import { auditionByCode, slots as loadSlots, register } from '../api';
import { uploadPhoto, uploadVideo, MAX_VIDEO_MB } from '../upload';
import { Cover } from '../../components/event';
import { fmtDate, fmtDateTime } from '../../lib/format';
import { Button, Card, EmptyState, Field, Input, Select, Textarea, cx, toast } from '../../components/ui';
import { MODE_LABEL } from './Home';
import Done from './Done';

const phoneOk = (p) => /^0\d{9}$/.test(p.replace(/\s/g, ''));
const day = (t) => new Date(t).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const time = (t) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

function Upload({ kind, url, onDone, required }) {
  const [busy, setBusy] = useState(false);
  const pick = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setBusy(true);
    try {
      onDone(kind === 'photo' ? await uploadPhoto(f) : await uploadVideo(f));
    } catch (err) {
      toast.error('Upload failed', err.message);
    }
    setBusy(false);
  };
  const Icon = kind === 'photo' ? Camera : Video;
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
      {url && (kind === 'photo' ? <img src={url} alt="Your photo" className="h-28 w-28 rounded-2xl object-cover" /> : <video src={url} controls playsInline className="max-h-48 w-full rounded-2xl bg-black sm:w-64" />)}
      <label className={cx('flex cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-4 py-5 text-sm font-bold transition', url ? 'border-slate-200 text-slate-500 dark:border-white/10' : 'border-brand-300 bg-brand-50 text-brand-700 dark:border-brand-500/40 dark:bg-brand-500/10 dark:text-brand-200')}>
        {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Icon className="h-5 w-5" />}
        {busy ? 'Uploading… keep this page open' : url ? `Change ${kind}` : kind === 'photo' ? `Add a clear photo of your face${required ? '' : ' (optional)'}` : `Add your audition video${required ? '' : ' (optional)'} · max ${MAX_VIDEO_MB} MB`}
        <input type="file" accept={kind === 'photo' ? 'image/*' : 'video/*'} className="hidden" onChange={pick} disabled={busy} />
      </label>
    </div>
  );
}

export default function Register() {
  const { code } = useParams();
  const [a, setA] = useState(undefined);
  const [slotList, setSlots] = useState([]);
  const [f, setF] = useState({ name: '', stageName: '', phone: '', whatsapp: '', sameWa: true, email: '', dob: '', gender: '', city: '', category: '', bio: '', answers: {}, photoUrl: '', videoUrl: '', how: '', venueId: '', slotAt: '', agree: false, more: false });
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(null);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e?.target ? (e.target.type === 'checkbox' ? e.target.checked : e.target.value) : e }));

  useEffect(() => {
    auditionByCode(code).then((x) => {
      setA(x || null);
      if (x) setF((v) => ({ ...v, how: x.mode === 'in_person' ? 'in_person' : x.mode === 'online' ? 'online' : '' }));
      if (x && x.mode !== 'online') loadSlots(code).then(setSlots).catch(() => {});
    }).catch(() => setA(null));
  }, [code]);

  const venues = useMemo(() => {
    const m = new Map();
    slotList.forEach((s) => { if (!m.has(s.venueId)) m.set(s.venueId, { id: s.venueId, name: s.venue, address: s.address, slots: [] }); m.get(s.venueId).slots.push(s); });
    return [...m.values()];
  }, [slotList]);

  if (a === undefined) return <div className="flex justify-center py-20"><Loader2 className="h-7 w-7 animate-spin text-brand-600" /></div>;
  if (!a) return <div className="mx-auto max-w-lg px-4 py-12"><Card><EmptyState title="Audition not found" text="Check the QR code or link, or ask the organiser for a new one." action={<Link to="/"><Button>See open auditions</Button></Link>} /></Card></div>;
  if (done) return <Done result={done} audition={a} />;

  const now = Date.now();
  const closed = a.status !== 'open' || now >= new Date(a.closesAt).getTime();
  const notYet = a.status === 'open' && now < new Date(a.opensAt).getTime();
  const ageLimit = a.minAge || a.maxAge;
  const venue = venues.find((v) => v.id === f.venueId);

  const submit = async () => {
    if (f.name.trim().length < 3) return toast.error('Enter your full name');
    if (!phoneOk(f.phone)) return toast.error('Enter a valid phone number', 'e.g. 0244123456');
    if (!f.sameWa && !phoneOk(f.whatsapp)) return toast.error('Enter a valid WhatsApp number', 'e.g. 0244123456');
    if (ageLimit && !f.dob) return toast.error('Enter your date of birth');
    if (a.categories.length && !f.category) return toast.error('Choose a category');
    const missing = a.questions.find((q) => q.required && !String(f.answers[q.id] || '').trim());
    if (missing) return toast.error('Answer every required question', missing.label);
    if (a.needPhoto && !f.photoUrl) return toast.error('Add a photo of yourself');
    if (!f.how) return toast.error('Choose how you will audition');
    if (f.how === 'in_person' && (!f.venueId || !f.slotAt)) return toast.error('Choose a venue and time');
    if (f.how === 'online' && a.needVideo && !f.videoUrl) return toast.error('Add your audition video');
    if (!f.agree) return toast.error('Tick the box to agree to the rules');
    setSending(true);
    try {
      const info = {
        name: f.name, stage_name: f.stageName, phone: f.phone, whatsapp: f.sameWa ? f.phone : f.whatsapp, email: f.email, dob: f.dob, gender: f.gender, city: f.city,
        category: f.category, bio: f.bio, answers: f.answers, photo_url: f.photoUrl, video_url: f.how === 'online' ? f.videoUrl : '',
        venue_id: f.how === 'in_person' ? f.venueId : '', slot_at: f.how === 'in_person' ? f.slotAt : '',
      };
      const r = await register(code, info);
      setDone({ ...r, name: f.name, whatsapp: info.whatsapp, venue: venue?.name, slotAt: info.slot_at || null });
      window.scrollTo(0, 0);
    } catch (e) {
      toast.error('Not registered yet', e.message);
      if (/time|filled/i.test(e.message)) loadSlots(code).then(setSlots);
    }
    setSending(false);
  };

  return (
    <div className="mx-auto max-w-2xl px-4 py-6">
      <div className="card overflow-hidden">
        <Cover event={{ ...a, type: 'audition' }} className="h-32 sm:h-40" />
        <div className="p-5">
          <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-brand-600"><Building2 className="h-3.5 w-3.5" /> {a.companies?.name}</p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">{a.title}</h1>
          {a.tagline && <p className="mt-1 text-slate-600 dark:text-slate-300">{a.tagline}</p>}
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-500">
            <span className="flex items-center gap-1"><CalendarClock className="h-4 w-4" /> Registration closes {fmtDateTime(a.closesAt)}</span>
            <span className="flex items-center gap-1"><MapPin className="h-4 w-4" /> {MODE_LABEL[a.mode]}</span>
            {ageLimit && <span>Ages {a.minAge || 0}–{a.maxAge || '∞'}</span>}
          </div>
          {a.description && <p className="mt-4 whitespace-pre-line text-sm text-slate-600 dark:text-slate-300">{a.description}</p>}
        </div>
      </div>

      {closed || notYet ? (
        <Card className="mt-5"><EmptyState icon={CalendarClock} title={notYet ? `Registration opens ${fmtDateTime(a.opensAt)}` : 'Registration is closed'} text={notYet ? 'Come back then to register.' : 'This audition is no longer taking new entries.'} /></Card>
      ) : (
        <>
        <Card className="mt-5 space-y-4 p-5">
          <p className="font-extrabold text-slate-900 dark:text-white">Register — it takes 2 minutes</p>
          <Field label="Full name"><Input id="name" value={f.name} onChange={set('name')} autoComplete="name" placeholder="e.g. Ama Owusu" /></Field>
          <Field label="Phone number" hint={f.sameWa ? 'Your audition code is sent to this number on WhatsApp' : undefined}><Input id="phone" inputMode="tel" placeholder="024 412 3456" value={f.phone} onChange={set('phone')} autoComplete="tel" /></Field>
          {f.sameWa ? (
            <button type="button" className="-mt-2 text-xs font-bold text-brand-600" onClick={() => setF((x) => ({ ...x, sameWa: false, whatsapp: '' }))}>My WhatsApp is a different number</button>
          ) : (
            <Field label="WhatsApp number" hint="Your audition code is sent here"><Input id="wa" inputMode="tel" placeholder="024 412 3456" value={f.whatsapp} onChange={set('whatsapp')} /></Field>
          )}
          {ageLimit && <Field label="Date of birth"><Input id="dob" type="date" value={f.dob} onChange={set('dob')} /></Field>}
          {a.categories.length > 0 && <Field label="Category"><Select id="cat" value={f.category} onChange={set('category')} placeholder="Choose" options={a.categories} /></Field>}
          {a.questions.map((q) => {
            const v = f.answers[q.id] || '';
            const put = (val) => setF((x) => ({ ...x, answers: { ...x.answers, [q.id]: val } }));
            return (
              <Field key={q.id} label={`${q.label}${q.required ? '' : ' (optional)'}`}>
                {q.type === 'long' ? <Textarea value={v} onChange={(e) => put(e.target.value)} />
                  : q.type === 'choice' ? <Select value={v} onChange={(e) => put(e.target.value)} placeholder="Choose" options={q.options || []} />
                  : q.type === 'yesno' ? <Select value={v} onChange={(e) => put(e.target.value)} placeholder="Choose" options={['Yes', 'No']} />
                  : <Input value={v} onChange={(e) => put(e.target.value)} />}
              </Field>
            );
          })}
          <div>
            <span className="label">Photo{a.needPhoto ? '' : ' (optional)'}</span>
            <Upload kind="photo" url={f.photoUrl} onDone={set('photoUrl')} required={a.needPhoto} />
          </div>
          {f.more ? (
            <div className="grid gap-4 rounded-2xl bg-slate-50 p-4 dark:bg-white/5 sm:grid-cols-2">
              <Field label="Stage name"><Input id="stage" value={f.stageName} onChange={set('stageName')} /></Field>
              <Field label="Town / city"><Input id="city" value={f.city} onChange={set('city')} /></Field>
              <Field label="Gender"><Select id="gender" value={f.gender} onChange={set('gender')} placeholder="Choose" options={['Female', 'Male', 'Prefer not to say']} /></Field>
              <Field label="Email"><Input id="email" type="email" value={f.email} onChange={set('email')} /></Field>
              <Field label="About you" className="sm:col-span-2"><Textarea id="bio" value={f.bio} onChange={set('bio')} maxLength={600} /></Field>
            </div>
          ) : (
            <button type="button" className="text-sm font-bold text-brand-600" onClick={() => setF((x) => ({ ...x, more: true }))}>+ Add more about you (optional)</button>
          )}
        </Card>

        <Card className="mt-4 space-y-4 p-5">
          <p className="font-extrabold text-slate-900 dark:text-white">Your audition</p>
            {a.mode === 'both' && (
              <div className="grid grid-cols-2 gap-2">
                {[['online', Video, 'Send a video', 'Judges watch it online'], ['in_person', MapPin, 'Come in person', 'Book a time at a venue']].map(([k, Icon, t, s]) => (
                  <button key={k} type="button" onClick={() => setF((x) => ({ ...x, how: k }))} className={cx('rounded-2xl border-2 p-4 text-left transition', f.how === k ? 'border-brand-600 bg-brand-50 dark:bg-brand-500/10' : 'border-slate-200 dark:border-white/10')}>
                    <Icon className="h-5 w-5 text-brand-600" /><p className="mt-2 font-bold text-slate-900 dark:text-white">{t}</p><p className="text-xs text-slate-500">{s}</p>
                  </button>
                ))}
              </div>
            )}
            {f.how === 'online' && <Upload kind="video" url={f.videoUrl} onDone={set('videoUrl')} required={a.needVideo} />}
            {f.how === 'in_person' && (!venues.length ? (
              <p className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">No audition times are open right now.{a.mode === 'both' && ' You can send a video instead.'}</p>
            ) : (
              <div className="space-y-4">
                <Field label="Venue"><Select id="venue" value={f.venueId} onChange={(e) => setF((x) => ({ ...x, venueId: e.target.value, slotAt: '' }))} placeholder="Choose a venue" options={venues.map((v) => ({ value: v.id, label: v.name }))} /></Field>
                {venue && (
                  <div>
                    {venue.address && <p className="mb-2 text-sm text-slate-500">{venue.address}</p>}
                    {[...new Set(venue.slots.map((s) => day(s.slotAt)))].map((d) => (
                      <div key={d} className="mb-3">
                        <p className="label">{d}</p>
                        <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                          {venue.slots.filter((s) => day(s.slotAt) === d).map((s) => (
                            <button key={s.slotAt} type="button" disabled={s.leftPlaces < 1} onClick={() => setF((x) => ({ ...x, slotAt: s.slotAt }))}
                              className={cx('rounded-xl border-2 px-2 py-2 text-sm font-bold transition disabled:cursor-not-allowed disabled:opacity-40', f.slotAt === s.slotAt ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-200 dark:border-white/10')}>
                              {time(s.slotAt)}
                              <span className={cx('block text-[10px] font-semibold', f.slotAt === s.slotAt ? 'text-brand-100' : 'text-slate-400')}>{s.leftPlaces < 1 ? 'Full' : `${s.leftPlaces} left`}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
        </Card>

        <div className="mt-4">
          <Card className="p-5">
            {a.rules && <p className="mb-3 whitespace-pre-line text-sm text-slate-600 dark:text-slate-300">{a.rules}</p>}
            <label className="flex items-start gap-3 text-sm text-slate-700 dark:text-slate-200">
              <input type="checkbox" id="agree" className="mt-1 h-4 w-4" checked={f.agree} onChange={set('agree')} />
              <span>My details are true. I agree to the audition rules and that my photo and video may be shown to the judges and, if I go through, to the public.</span>
            </label>
            <Button variant="danger" size="lg" className="mt-4 w-full" icon={sending ? Loader2 : CheckCircle2} disabled={sending} onClick={submit}>{sending ? 'Registering…' : 'Register for the audition'}</Button>
            <p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-slate-400"><ShieldCheck className="h-3.5 w-3.5" /> Free. Registration closes {fmtDate(a.closesAt)}.</p>
          </Card>
        </div>
        </>
      )}
    </div>
  );
}

// Audition-day check-in: scan the contestant's ticket QR (or type their AUD code).
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import jsQR from 'jsqr';
import { Camera, CameraOff, CheckCircle2, ScanLine } from 'lucide-react';
import { checkIn, myAuditions } from '../api';
import { fmtDateTime } from '../../lib/format';
import { Avatar, Button, Card, Field, Input, PageHeader, Select, toast } from '../../components/ui';

export default function CheckIn() {
  const [params] = useSearchParams();
  const [list, setList] = useState([]);
  const [aid, setAid] = useState(params.get('a') || '');
  const [code, setCode] = useState('');
  const [on, setOn] = useState(false);
  const [last, setLast] = useState(null);
  const video = useRef(null);
  const busy = useRef(false);
  const seen = useRef('');
  useEffect(() => { myAuditions().then((l) => { const ok = l.filter((a) => ['open', 'closed'].includes(a.status)); setList(ok); if (!aid && ok[0]) setAid(ok[0].id); }); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const go = async (text) => {
    if (!aid || busy.current || !text) return;
    busy.current = true;
    try { const c = await checkIn(aid, text.trim()); setLast(c); setCode(''); toast.success(`${c.stageName || c.name} checked in`); navigator.vibrate?.(120); }
    catch (e) { toast.error('Not checked in', e.message); }
    setTimeout(() => { busy.current = false; }, 1500);
  };

  useEffect(() => {
    if (!on) return undefined;
    let stream, raf, stop = false;
    const canvas = document.createElement('canvas');
    const detector = 'BarcodeDetector' in window ? new window.BarcodeDetector({ formats: ['qr_code'] }) : null;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        video.current.srcObject = stream; await video.current.play();
      } catch { toast.error('Camera not available', 'Type the AUD code instead'); setOn(false); return; }
      const tick = async () => {
        if (stop) return;
        const v = video.current;
        if (v?.readyState === 4) {
          let text = null;
          if (detector) { const r = await detector.detect(v).catch(() => []); text = r[0]?.rawValue; }
          else { canvas.width = v.videoWidth; canvas.height = v.videoHeight; const ctx = canvas.getContext('2d', { willReadFrequently: true }); ctx.drawImage(v, 0, 0); text = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height)?.data; }
          if (text && text !== seen.current) { seen.current = text; go(text); setTimeout(() => { seen.current = ''; }, 4000); }
        }
        raf = requestAnimationFrame(tick);
      };
      tick();
    })();
    return () => { stop = true; cancelAnimationFrame(raf); stream?.getTracks().forEach((t) => t.stop()); };
  }, [on, aid]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <PageHeader title="Check-in" subtitle="Scan the QR on the contestant's ticket, or type their AUD code." />
      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="space-y-4 p-5">
          <Field label="Audition"><Select value={aid} onChange={(e) => setAid(e.target.value)} placeholder="Choose" options={list.map((a) => ({ value: a.id, label: a.title }))} /></Field>
          <div className="relative overflow-hidden rounded-2xl bg-slate-900" style={{ aspectRatio: '1' }}>
            <video ref={video} muted playsInline className={on ? 'h-full w-full object-cover' : 'hidden'} />
            {!on && <div className="flex h-full flex-col items-center justify-center text-slate-400"><ScanLine className="h-12 w-12" /><p className="mt-2 text-sm">Camera is off</p></div>}
            {on && <div className="pointer-events-none absolute inset-[18%] rounded-3xl border-4 border-white/80" />}
          </div>
          <Button className="w-full" variant={on ? 'secondary' : 'primary'} icon={on ? CameraOff : Camera} disabled={!aid} onClick={() => setOn(!on)}>{on ? 'Stop camera' : 'Start scanning'}</Button>
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); go(code); }}>
            <Input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="AUD-XXXXX" className="font-mono" />
            <Button type="submit" disabled={!aid || !code}>Check in</Button>
          </form>
        </Card>
        <Card className="p-5">
          {!last ? <p className="text-sm text-slate-500">The last person checked in shows here.</p> : (
            <div className="text-center">
              <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-500" />
              <div className="mt-3 flex justify-center">{last.photoUrl ? <img src={last.photoUrl} alt="" className="h-40 w-40 rounded-3xl object-cover" /> : <Avatar name={last.name} size="xl" />}</div>
              <p className="mt-3 text-2xl font-extrabold text-slate-900 dark:text-white">{last.stageName || last.name}</p>
              <p className="font-mono text-brand-600">{last.ref}</p>
              {last.category && <p className="text-sm text-slate-500">{last.category}</p>}
              {last.slotAt && <p className="mt-1 text-sm text-slate-500">Booked {fmtDateTime(last.slotAt)}</p>}
            </div>
          )}
        </Card>
      </div>
    </>
  );
}

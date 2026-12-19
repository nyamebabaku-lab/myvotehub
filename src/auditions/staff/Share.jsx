// The QR poster contestants scan to open the registration form; download as an image, copy or share the link.
import { useEffect, useRef, useState } from 'react';
import QRCodeLib from 'qrcode';
import { Download, Copy, MessageCircle, ExternalLink } from 'lucide-react';
import { joinUrl } from '../api';
import { waLink } from '../whatsapp';
import { fmtDateTime } from '../../lib/format';
import { Button, Card, toast } from '../../components/ui';

const W = 1080, H = 1350;
const COLORS = { blue: ['#1d43d8', '#3b74f6'], red: ['#9f1239', '#e11d48'], night: ['#0b1430', '#1d43d8'], gold: ['#b45309', '#f59e0b'], teal: ['#115e59', '#14b8a6'], violet: ['#5b21b6', '#a855f7'] };

function wrap(ctx, text, x, y, max, lh) {
  const words = text.split(' ');
  let line = '';
  const lines = [];
  for (const w of words) { const t = line ? `${line} ${w}` : w; if (ctx.measureText(t).width > max && line) { lines.push(line); line = w; } else line = t; }
  if (line) lines.push(line);
  lines.slice(0, 3).forEach((l, i) => ctx.fillText(l, x, y + i * lh));
  return Math.min(lines.length, 3) * lh;
}

async function drawPoster(canvas, a) {
  const ctx = canvas.getContext('2d');
  const [c1, c2] = COLORS[a.cover] || COLORS.night;
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, c1); g.addColorStop(1, c2);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center';
  ctx.font = '700 34px Inter, system-ui, sans-serif';
  ctx.fillText('AUDITIONS NOW OPEN', W / 2, 130);
  ctx.font = '800 76px Inter, system-ui, sans-serif';
  let y = 230 + wrap(ctx, a.title, W / 2, 230, W - 160, 86);
  if (a.tagline) { ctx.font = '500 38px Inter, system-ui, sans-serif'; ctx.globalAlpha = 0.9; y += wrap(ctx, a.tagline, W / 2, y + 10, W - 200, 48); ctx.globalAlpha = 1; }
  const size = 520, top = Math.max(y + 40, 470);
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.roundRect((W - size - 60) / 2, top, size + 60, size + 60, 40); ctx.fill();
  const qr = document.createElement('canvas');
  await QRCodeLib.toCanvas(qr, joinUrl(a.code), { width: size, margin: 0, errorCorrectionLevel: 'H', color: { dark: '#0b1430', light: '#ffffff' } });
  ctx.drawImage(qr, (W - size) / 2, top + 30);
  ctx.fillStyle = '#fff';
  ctx.font = '800 52px Inter, system-ui, sans-serif';
  ctx.fillText('Scan to register — free', W / 2, top + size + 140);
  ctx.font = '500 32px Inter, system-ui, sans-serif';
  ctx.fillText(`Closes ${fmtDateTime(a.closesAt)}`, W / 2, top + size + 195);
  ctx.globalAlpha = 0.75; ctx.font = '600 26px Inter, system-ui, sans-serif';
  ctx.fillText('MyVoteHub Auditions', W / 2, H - 50); ctx.globalAlpha = 1;
}

export default function Share({ audition: a }) {
  const ref = useRef(null);
  const [ready, setReady] = useState(false);
  const url = joinUrl(a.code);
  useEffect(() => { if (ref.current) drawPoster(ref.current, a).then(() => setReady(true)); }, [a]);
  const download = () => { const l = document.createElement('a'); l.download = `${a.title} — audition QR.png`; l.href = ref.current.toDataURL('image/png'); l.click(); };
  const copy = async () => { try { await navigator.clipboard.writeText(url); toast.success('Link copied'); } catch { toast.info(url); } };
  const live = a.status === 'open';
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,420px)_1fr]">
      <Card className="overflow-hidden p-3"><canvas ref={ref} width={W} height={H} className="h-auto w-full rounded-2xl" aria-label="QR poster" /></Card>
      <div className="space-y-4">
        <Card className="space-y-3 p-5">
          <p className="font-extrabold text-slate-900 dark:text-white">Registration link</p>
          <p className="break-all rounded-xl bg-slate-50 p-3 font-mono text-sm dark:bg-white/5">{url}</p>
          {!live && <p className="text-sm text-amber-700 dark:text-amber-300">The form only accepts entries once MyVoteHub approves the audition and registration is open.</p>}
          <div className="flex flex-wrap gap-2">
            <Button icon={Download} disabled={!ready} onClick={download}>Download poster</Button>
            <Button variant="secondary" icon={Copy} onClick={copy}>Copy link</Button>
            <a href={waLink('', `🎤 ${a.title} — auditions are open! Register free here: ${url}`)} target="_blank" rel="noreferrer"><Button variant="secondary" icon={MessageCircle}>Share on WhatsApp</Button></a>
            <a href={url} target="_blank" rel="noreferrer"><Button variant="ghost" icon={ExternalLink}>Open the form</Button></a>
          </div>
        </Card>
        <Card className="p-5 text-sm text-slate-600 dark:text-slate-300">
          <p className="font-bold text-slate-900 dark:text-white">Tips</p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>Print the poster for campuses, churches, studios and audition venues.</li>
            <li>Post it on Instagram, TikTok and WhatsApp Status. The QR works from a screen too.</li>
            <li>Audition code: <b className="font-mono">{a.code}</b> — people can also type the link.</li>
          </ul>
        </Card>
      </div>
    </div>
  );
}

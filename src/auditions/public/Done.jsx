// Shown right after registering: the audition code, the ticket QR, and "Send my code to WhatsApp".
import { Link } from 'react-router-dom';
import { CheckCircle2, MessageCircle, Ticket, ExternalLink } from 'lucide-react';
import { QRCode } from '../../components/QR';
import { statusUrl } from '../api';
import { waLink, codeMessage } from '../whatsapp';
import { fmtDateTime } from '../../lib/format';
import { Button, Card } from '../../components/ui';

export function WhatsAppButton({ number, message, label = 'Send my code to WhatsApp', className }) {
  return (
    <a href={waLink(number, message)} target="_blank" rel="noreferrer" className={className}>
      <Button size="lg" className="w-full bg-[#1f8f4e] text-white hover:bg-[#187a42]" icon={MessageCircle}>{label}</Button>
    </a>
  );
}

export default function Done({ result, audition }) {
  const msg = codeMessage({ name: result.name, ref: result.ref, token: result.token, audition: audition.title, venue: result.venue, slotAt: result.slotAt });
  return (
    <div className="mx-auto max-w-md px-4 py-8">
      <Card className="overflow-hidden text-center">
        <div className="bg-gradient-to-br from-emerald-500 to-emerald-700 p-6 text-white">
          <CheckCircle2 className="mx-auto h-12 w-12" />
          <p className="mt-2 text-2xl font-extrabold">You're registered!</p>
          <p className="text-emerald-50">{audition.title}</p>
        </div>
        <div className="p-6">
          <p className="text-xs font-bold uppercase tracking-widest text-slate-400">Your audition code</p>
          <p className="mt-1 font-mono text-4xl font-black tracking-wider text-brand-700 dark:text-brand-300">{result.ref}</p>
          {result.slotAt && <p className="mt-2 text-sm font-semibold text-slate-700 dark:text-slate-200">{fmtDateTime(result.slotAt)} · {result.venue}</p>}
          <div className="mt-5 flex justify-center"><QRCode value={statusUrl(result.token)} size={180} /></div>
          <p className="mt-2 flex items-center justify-center gap-1.5 text-xs text-slate-500"><Ticket className="h-3.5 w-3.5" /> Your ticket: show this QR at the venue</p>
          <WhatsAppButton number={result.whatsapp} message={msg} className="mt-5 block" />
          <p className="mt-2 text-xs text-slate-500">Opens WhatsApp with your code and ticket link ready. Tap send to keep it.</p>
          <Link to={`/me/${result.token}`} className="mt-4 inline-flex items-center gap-1.5 text-sm font-bold text-brand-600 hover:underline">Open my status page <ExternalLink className="h-3.5 w-3.5" /></Link>
        </div>
      </Card>
    </div>
  );
}

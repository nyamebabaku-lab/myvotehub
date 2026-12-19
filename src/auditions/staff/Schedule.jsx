// In-person audition days: who is booked into each slot, and who has checked in.
import { useMemo } from 'react';
import { MapPin, CheckCircle2 } from 'lucide-react';
import { Card, CardHeader, EmptyState, Badge, cx } from '../../components/ui';
import { fmtDate } from '../../lib/format';

const time = (t) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

export default function Schedule({ data }) {
  const { venues, contestants } = data;
  const booked = useMemo(() => contestants.filter((c) => c.venueId && c.status !== 'withdrawn'), [contestants]);
  if (!venues.length) return <Card><EmptyState icon={MapPin} title="No venues" text="Add venues and times in Edit." /></Card>;
  return (
    <div className="grid gap-5 xl:grid-cols-2">
      {venues.map((v) => {
        const mine = booked.filter((c) => c.venueId === v.id).sort((a, b) => new Date(a.slotAt) - new Date(b.slotAt));
        const slots = [...new Set(mine.map((c) => c.slotAt))];
        return (
          <Card key={v.id}>
            <CardHeader title={v.name} subtitle={`${fmtDate(v.day, 'EEE dd MMM yyyy')} · ${v.starts.slice(0, 5)}–${v.ends.slice(0, 5)} · ${mine.length} booked · ${mine.filter((c) => c.checkedInAt).length} checked in`} icon={MapPin} />
            <div className="space-y-3 p-5 pt-3">
              {!slots.length && <p className="text-sm text-slate-500">No bookings yet.</p>}
              {slots.map((s) => (
                <div key={s} className="flex gap-3">
                  <span className="w-14 shrink-0 pt-1 font-mono text-sm font-bold text-brand-600">{time(s)}</span>
                  <div className="flex flex-1 flex-wrap gap-2">
                    {mine.filter((c) => c.slotAt === s).map((c) => (
                      <span key={c.id} className={cx('flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-sm', c.checkedInAt ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200' : 'bg-slate-100 dark:bg-white/10')}>
                        {c.checkedInAt && <CheckCircle2 className="h-3.5 w-3.5" />}{c.stageName || c.name}
                        {c.status === 'eliminated' && <Badge tone="red">out</Badge>}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        );
      })}
    </div>
  );
}

// Free WhatsApp sending: opens WhatsApp with the message ready (wa.me link). No WhatsApp Business account needed.
import { fmtDateTime } from '../lib/format';
import { statusUrl } from './api';

const intl = (p = '') => { const d = p.replace(/\D/g, ''); return d.startsWith('0') ? `233${d.slice(1)}` : d; };
export const waLink = (number, text) => `https://wa.me/${intl(number)}?text=${encodeURIComponent(text)}`;

/** The message a contestant keeps: audition code, ticket/status link and their slot. */
export function codeMessage({ name, ref, token, audition, venue, slotAt }) {
  return [
    `🎤 *${audition}* — audition registration`,
    `Name: ${name}`,
    `Audition code: *${ref}*`,
    slotAt ? `Audition: ${fmtDateTime(slotAt)}${venue ? ` at ${venue}` : ''}` : 'Audition: online — the judges will review your entry',
    `Ticket & status: ${statusUrl(token)}`,
    'Show the ticket QR at the venue. Keep this message.',
  ].join('\n');
}

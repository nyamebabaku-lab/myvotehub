// MyVoteHub Auditions WhatsApp sender. Sends queued wa_messages through the WhatsApp Business Cloud API (Meta).
//   POST /wa/flush   → sends up to 20 queued messages (called after registering / closing a round, and by cron)
//   GET  /wa/health  → { connected }
// Secrets: WHATSAPP_TOKEN, WHATSAPP_PHONE_ID, optional WHATSAPP_TEMPLATE (default "audition_update"), WHATSAPP_LANG (default "en").
// Business-initiated WhatsApp messages must use an approved template. Ours has one body variable {{1}} holding the full text.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, 'Content-Type': 'application/json' } });
const env = (k: string) => Deno.env.get(k) || '';
const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
const SITE = env('AUDITIONS_SITE') || 'https://nyamebabaku-lab.github.io/myvotehub/auditions/';
const connected = () => !!(env('WHATSAPP_TOKEN') && env('WHATSAPP_PHONE_ID'));
const intl = (p: string) => { const d = p.replace(/\D/g, ''); return d.startsWith('0') ? '233' + d.slice(1) : d; };

async function send(to: string, text: string) {
  // Template parameters may not contain new lines or more than 4 spaces in a row.
  const flat = text.replace(/\s*\n+\s*/g, ' · ').replace(/ {4,}/g, ' ').slice(0, 1000);
  const r = await fetch(`https://graph.facebook.com/v21.0/${env('WHATSAPP_PHONE_ID')}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env('WHATSAPP_TOKEN')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp', to: intl(to), type: 'template',
      template: { name: env('WHATSAPP_TEMPLATE') || 'audition_update', language: { code: env('WHATSAPP_LANG') || 'en' }, components: [{ type: 'body', parameters: [{ type: 'text', text: flat }] }] },
    }),
  });
  const b = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(b?.error?.message || `WhatsApp error ${r.status}`);
}

async function flush() {
  if (!connected()) return { connected: false, sent: 0 };
  const { data: batch, error } = await db.rpc('claim_wa', { lim: 20 });
  if (error) throw error;
  let sent = 0;
  for (const m of batch || []) {
    let text = m.body as string;
    if (text.includes('{status_link}') && m.contestant_id) {
      const { data: c } = await db.from('contestants').select('token').eq('id', m.contestant_id).single();
      text = text.replaceAll('{status_link}', `${SITE}#/me/${c?.token}`);
    }
    try { await send(m.phone, text); await db.rpc('finish_wa', { mid: m.id, ok: true }); sent++; }
    catch (e) { await db.rpc('finish_wa', { mid: m.id, ok: false, err: String((e as Error).message).slice(0, 300) }); }
  }
  return { connected: true, sent };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const path = new URL(req.url).pathname.split('/').pop();
  try {
    if (path === 'health') return json({ connected: connected() });
    if (path === 'flush') return json(await flush());
    return json({ error: 'Not found' }, 404);
  } catch (e) { return json({ error: String((e as Error).message || e) }, 500); }
});

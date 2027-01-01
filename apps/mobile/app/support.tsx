import { useState } from 'react';
import { Text } from 'react-native';
import { get, post } from '../src/api';
import { C } from '../src/theme';
import { useLoad } from '../src/useLoad';
import { Badge, Button, Card, ErrorText, Field, H1, Loading, P, Screen } from '../src/ui';

type T = { id: string; reference: string; subject: string; category: string; status: string; dueBy: string | null };
type Th = T & { messages: { id: string; fromAdmin: boolean; message: string; createdAt: string }[] };

export default function Support() {
  const l = useLoad<T[]>('/support/tickets');
  const [f, setF] = useState({ subject: '', message: '' });
  const [complaint, setComplaint] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<Th | null>(null);
  const [reply, setReply] = useState('');
  async function openTicket(id: string) { setError(null); try { setOpen(await get(`/support/tickets/${id}`)); } catch (e) { setError(e instanceof Error ? e.message : 'Could not open.'); } }
  async function sendReply() {
    if (!open) return; setBusy(true); setError(null);
    try { await post(`/support/tickets/${open.id}/messages`, { message: reply }); setReply(''); setOpen(await get(`/support/tickets/${open.id}`)); await l.reload(); } catch (e) { setError(e instanceof Error ? e.message : 'Could not send.'); } finally { setBusy(false); }
  }
  async function send() {
    setBusy(true); setError(null); setOk(null);
    try { const r = await post('/support/tickets', { ...f, category: complaint ? 'COMPLAINT' : 'SUPPORT' }); setOk(r.message); setF({ subject: '', message: '' }); await l.reload(); } catch (e) { setError(e instanceof Error ? e.message : 'Could not send.'); } finally { setBusy(false); }
  }
  if (l.busy && !l.data) return <Loading />;
  if (open) return (
    <Screen>
      <Button title="‹ Back to my messages" kind="ghost" onPress={() => setOpen(null)} />
      <H1>{open.subject}</H1>
      <P dim>{open.reference} · <Badge text={open.status} /></P>
      {open.messages.map((m) => <Card key={m.id} style={{ backgroundColor: m.fromAdmin ? '#E6F0FF' : C.white }}><Text style={{ fontWeight: '700', color: C.navy }}>{m.fromAdmin ? 'DataNexaPro team' : 'You'}</Text><P>{m.message}</P><P dim>{new Date(m.createdAt).toLocaleString('en-GB')}</P></Card>)}
      <ErrorText>{error}</ErrorText>
      {open.status !== 'CLOSED' ? <><Field label="Your reply" value={reply} onChangeText={setReply} multiline /><Button title="Send reply" kind="gold" onPress={sendReply} busy={busy} disabled={reply.trim().length < 2} /></> : <P dim>This conversation is closed. Please open a new request.</P>}
    </Screen>
  );
  return (
    <Screen>
      <H1>Help and complaints</H1>
      <Field label="Subject" value={f.subject} onChangeText={(v) => setF({ ...f, subject: v })} />
      <Field label="What happened" value={f.message} onChangeText={(v) => setF({ ...f, message: v })} multiline />
      <Button title={complaint ? 'This is a complaint ✓' : 'Make this a complaint'} kind="ghost" onPress={() => setComplaint(!complaint)} />
      <ErrorText>{error ?? l.error}</ErrorText>
      {ok ? <Text style={{ color: C.ok }}>{ok}</Text> : null}
      <Button title="Send" kind="gold" onPress={send} busy={busy} disabled={f.subject.length < 3 || f.message.length < 5} />
      {l.data?.map((t) => <Card key={t.id}><Text onPress={() => void openTicket(t.id)} style={{ color: C.royal, fontWeight: '700' }}>Open conversation ›</Text><Text style={{ fontWeight: '700', color: C.ink }}>{t.subject}</Text><Badge text={t.status} /><P dim>{t.reference}{t.dueBy ? ` · reply by ${new Date(t.dueBy).toLocaleDateString('en-GB')}` : ''}</P></Card>)}
      <P dim>Replies from our team appear here, and you get a notification.</P>
    </Screen>
  );
}

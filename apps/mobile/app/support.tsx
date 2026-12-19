import { useState } from 'react';
import { Text } from 'react-native';
import { post } from '../src/api';
import { C } from '../src/theme';
import { useLoad } from '../src/useLoad';
import { Badge, Button, Card, ErrorText, Field, H1, Loading, P, Screen } from '../src/ui';

type T = { id: string; reference: string; subject: string; category: string; status: string; dueBy: string | null };

export default function Support() {
  const l = useLoad<T[]>('/support/tickets');
  const [f, setF] = useState({ subject: '', message: '' });
  const [complaint, setComplaint] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function send() {
    setBusy(true); setError(null); setOk(null);
    try { const r = await post('/support/tickets', { ...f, category: complaint ? 'COMPLAINT' : 'SUPPORT' }); setOk(r.message); setF({ subject: '', message: '' }); await l.reload(); } catch (e) { setError(e instanceof Error ? e.message : 'Could not send.'); } finally { setBusy(false); }
  }
  if (l.busy && !l.data) return <Loading />;
  return (
    <Screen>
      <H1>Help and complaints</H1>
      <Field label="Subject" value={f.subject} onChangeText={(v) => setF({ ...f, subject: v })} />
      <Field label="What happened" value={f.message} onChangeText={(v) => setF({ ...f, message: v })} multiline />
      <Button title={complaint ? 'This is a complaint ✓' : 'Make this a complaint'} kind="ghost" onPress={() => setComplaint(!complaint)} />
      <ErrorText>{error ?? l.error}</ErrorText>
      {ok ? <Text style={{ color: C.ok }}>{ok}</Text> : null}
      <Button title="Send" kind="gold" onPress={send} busy={busy} disabled={f.subject.length < 3 || f.message.length < 5} />
      {l.data?.map((t) => <Card key={t.id}><Text style={{ fontWeight: '700', color: C.ink }}>{t.subject}</Text><Badge text={t.status} /><P dim>{t.reference}{t.dueBy ? ` · reply by ${new Date(t.dueBy).toLocaleDateString('en-GB')}` : ''}</P></Card>)}
      <P dim>Replies are in the website under Help and complaints, and you get a notification.</P>
    </Screen>
  );
}

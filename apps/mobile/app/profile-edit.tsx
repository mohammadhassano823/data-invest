import { useEffect, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { api, post } from '../src/api';
import { useAuth } from '../src/auth';
import { C } from '../src/theme';
import { useLoad } from '../src/useLoad';
import { Button, Card, ErrorText, Field, H1, Loading, P, Row, Screen } from '../src/ui';

type Prof = { fullName: string; email: string; phone: string; country: string; address: string | null; kycStatus: string; notifyEmail: boolean; notifyPush: boolean; linkedAgent: string | null };
type Session = { id: string; device: string | null; ipAddress: string | null; lastActiveAt: string; current: boolean };

const Check = ({ on, label, set }: { on: boolean; label: string; set: (v: boolean) => void }) => (
  <Pressable onPress={() => set(!on)} style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
    <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: C.royal, backgroundColor: on ? C.royal : 'transparent', alignItems: 'center', justifyContent: 'center' }}>{on ? <Text style={{ color: '#fff', fontWeight: '900' }}>✓</Text> : null}</View>
    <Text style={{ flex: 1 }}>{label}</Text>
  </Pressable>
);

export default function ProfileEdit() {
  const { logout } = useAuth();
  const l = useLoad<Prof>('/investor/profile');
  const sess = useLoad<Session[]>('/auth/sessions');
  const [address, setAddress] = useState('');
  const [email, setEmail] = useState(true);
  const [push, setPush] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (l.data) { setAddress(l.data.address ?? ''); setEmail(l.data.notifyEmail); setPush(l.data.notifyPush); } }, [l.data]);
  if (l.busy && !l.data) return <Loading />;
  const p = l.data;

  async function save() {
    setBusy(true); setError(null); setMsg(null);
    try { await api('PATCH', '/investor/profile', { address, notifyEmail: email, notifyPush: push }); setMsg('Saved.'); } catch (e) { setError(e instanceof Error ? e.message : 'Could not save.'); } finally { setBusy(false); }
  }
  function close() {
    Alert.alert('Close my account?', 'You must first withdraw your wallet balance and wait for running investments to finish. An admin will then close the account and remove your personal details. Financial records are kept as the law requires.', [
      { text: 'Keep my account', style: 'cancel' },
      { text: 'Send request', style: 'destructive', onPress: async () => { try { const r = await post('/me/close-account', { confirm: true }); setMsg(r.message); } catch (e) { setError(e instanceof Error ? e.message : 'Could not send.'); } } },
    ]);
  }
  return (
    <Screen>
      <H1>My details</H1>
      {p ? <Card><Row a="Name" b={p.fullName} /><Row a="Email" b={p.email} /><Row a="Phone" b={p.phone} /><Row a="Country" b={p.country} /><Row a="Identity check" b={p.kycStatus.replace(/_/g, ' ')} /><Row a="Your agent" b={p.linkedAgent ?? '—'} /><P dim>To change your name, phone or email, send a request in Help and complaints. Your identity check stays valid.</P></Card> : null}
      <Field label="Address" value={address} onChangeText={setAddress} multiline />
      <Text style={{ fontWeight: '700', color: C.navy }}>How should we tell you?</Text>
      <Check on={email} label="Email me about my money and investments" set={setEmail} />
      <Check on={push} label="Send me phone notifications" set={setPush} />
      <P dim>Important notices about your money and account are always shown inside the app.</P>
      <ErrorText>{error ?? l.error}</ErrorText>
      {msg ? <Text style={{ color: C.ok }}>{msg}</Text> : null}
      <Button title="Save" kind="gold" onPress={save} busy={busy} />

      <Text style={{ fontWeight: '800', color: C.navy, fontSize: 18, marginTop: 8 }}>Where I am logged in</Text>
      {sess.data?.map((s) => <Card key={s.id}><Text style={{ fontWeight: '700' }}>{s.device ?? 'Unknown device'}{s.current ? ' (this phone)' : ''}</Text><P dim>{s.ipAddress ?? ''} · last used {new Date(s.lastActiveAt).toLocaleString('en-GB')}</P>
        {!s.current ? <Button title="Log out this device" kind="ghost" onPress={async () => { await api('DELETE', `/auth/sessions/${s.id}`); await sess.reload(); }} /> : null}</Card>)}
      <Button title="Log out" kind="ghost" onPress={logout} />
      <Button title="Close my account" kind="ghost" onPress={close} />
    </Screen>
  );
}

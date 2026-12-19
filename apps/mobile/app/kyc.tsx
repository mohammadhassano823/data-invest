import { useState } from 'react';
import { post, upload, type Picked } from '../src/api';
import { useAuth } from '../src/auth';
import { useLoad } from '../src/useLoad';
import { Button, Card, ErrorText, Field, H1, Loading, P, Screen } from '../src/ui';
import { PhotoField } from '../src/ui2';

type Status = { status: string; note: string | null };

export default function Kyc() {
  const { reload } = useAuth();
  const s = useLoad<Status>('/investor/kyc');
  const [f, setF] = useState({ legalName: '', idNumber: '', dateOfBirth: '', address: '' });
  const [front, setFront] = useState<Picked | null>(null);
  const [back, setBack] = useState<Picked | null>(null);
  const [selfie, setSelfie] = useState<Picked | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (v: string) => setF((o) => ({ ...o, [k]: v }));

  async function submit() {
    setBusy(true); setError(null);
    try {
      if (!front || !back || !selfie) throw new Error('Please add the front and back of your ID and a selfie.');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(f.dateOfBirth)) throw new Error('Write your date of birth like this: 1990-01-31');
      const [a, b, c] = [await upload('/investor/kyc/upload', front), await upload('/investor/kyc/upload', back), await upload('/investor/kyc/upload', selfie)];
      await post('/investor/kyc', { ...f, idType: 'NRIC', documents: [{ type: 'ID_FRONT', key: a.key }, { type: 'ID_BACK', key: b.key }, { type: 'SELFIE', key: c.key }] });
      await s.reload(); await reload();
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not send.'); } finally { setBusy(false); }
  }

  if (s.busy && !s.data) return <Loading />;
  const st = s.data?.status ?? 'NOT_SUBMITTED';
  if (st === 'APPROVED') return <Screen><H1>Identity verified</H1><P>Your identity is verified. You can deposit and invest.</P></Screen>;
  if (st === 'SUBMITTED' || st === 'UNDER_REVIEW') return <Screen><H1>We are checking your documents</H1><P>This usually takes a short time. We will email you when it is done.</P></Screen>;
  return (
    <Screen>
      <H1>Verify your identity</H1>
      {s.data?.note ? <Card><P>{s.data.note}</P></Card> : null}
      <P dim>We need this once, before you deposit or invest. Your ID number is stored encrypted.</P>
      <Field label="Full name (as on your ID)" value={f.legalName} onChangeText={set('legalName')} />
      <Field label="ID number (NRIC)" value={f.idNumber} onChangeText={set('idNumber')} autoCapitalize="characters" />
      <Field label="Date of birth (YYYY-MM-DD)" value={f.dateOfBirth} onChangeText={set('dateOfBirth')} placeholder="1990-01-31" />
      <Field label="Address" value={f.address} onChangeText={set('address')} multiline />
      <PhotoField label="ID – front" value={front} onChange={setFront} />
      <PhotoField label="ID – back" value={back} onChange={setBack} />
      <PhotoField label="Selfie" value={selfie} onChange={setSelfie} />
      <ErrorText>{error}</ErrorText>
      <Button title="Send for checking" kind="gold" onPress={submit} busy={busy} disabled={!f.legalName || !f.idNumber || !f.address} />
    </Screen>
  );
}

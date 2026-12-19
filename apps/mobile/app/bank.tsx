import { useState } from 'react';
import { post, api } from '../src/api';
import { useLoad } from '../src/useLoad';
import { Badge, Button, Card, ErrorText, Field, H1, Loading, P, Row, Screen } from '../src/ui';

type Bank = { id: string; bankName: string; holderName: string; accountNumber: string; status: string; note: string | null };

export default function BankAccounts() {
  const l = useLoad<Bank[]>('/investor/bank-accounts');
  const [f, setF] = useState({ bankName: '', holderName: '', accountNumber: '', code: '' });
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (v: string) => setF((o) => ({ ...o, [k]: v }));

  async function code() { setBusy(true); setError(null); try { await post('/investor/bank-accounts/otp'); setSent(true); } catch (e) { setError(e instanceof Error ? e.message : 'Could not send the code.'); } finally { setBusy(false); } }
  async function add() {
    setBusy(true); setError(null);
    try { await post('/investor/bank-accounts', f); setF({ bankName: '', holderName: '', accountNumber: '', code: '' }); setSent(false); await l.reload(); } catch (e) { setError(e instanceof Error ? e.message : 'Could not add.'); } finally { setBusy(false); }
  }
  async function remove(id: string) { try { await api('DELETE', `/investor/bank-accounts/${id}`); await l.reload(); } catch (e) { setError(e instanceof Error ? e.message : 'Could not remove.'); } }
  if (l.busy && !l.data) return <Loading />;
  return (
    <Screen>
      <H1>Bank accounts</H1>
      <P dim>Withdrawals go only to an account in your own name. We check each new account before you can use it.</P>
      {l.data?.map((b) => (
        <Card key={b.id}><Row a={b.bankName} b={b.accountNumber} bold /><P dim>{b.holderName}</P><Badge text={b.status} />{b.note ? <ErrorText>{b.note}</ErrorText> : null}
          <Button title="Remove" kind="ghost" onPress={() => remove(b.id)} /></Card>
      ))}
      <H1>Add an account</H1>
      <Field label="Bank name" value={f.bankName} onChangeText={set('bankName')} />
      <Field label="Account holder name (same as your ID)" value={f.holderName} onChangeText={set('holderName')} />
      <Field label="Account number" value={f.accountNumber} onChangeText={set('accountNumber')} keyboardType="number-pad" />
      {sent ? <Field label="6-digit code from your email" value={f.code} onChangeText={set('code')} keyboardType="number-pad" maxLength={6} /> : null}
      <ErrorText>{error}</ErrorText>
      {!sent ? <Button title="Send me a code" onPress={code} busy={busy} disabled={!f.bankName || !f.holderName || !f.accountNumber} /> : <Button title="Add account" kind="gold" onPress={add} busy={busy} disabled={f.code.length !== 6} />}
    </Screen>
  );
}

import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text } from 'react-native';
import { post, rm } from '../src/api';
import { C } from '../src/theme';
import { useLoad } from '../src/useLoad';
import { Badge, Button, Card, ErrorText, Field, H1, Loading, P, Row, Screen } from '../src/ui';

type Bank = { id: string; bankName: string; accountNumber: string; status: string };
type Rules = { min: string; max: string; fee: string; processing: string };
type W = { id: string; reference: string; amount: string; netAmount: string; status: string };

export default function Withdraw() {
  const banks = useLoad<Bank[]>('/investor/bank-accounts');
  const rules = useLoad<Rules>('/investor/withdrawal-rules');
  const wallet = useLoad<{ available: string }>('/investor/wallet');
  const list = useLoad<W[]>('/investor/withdrawals');
  const [bankId, setBankId] = useState('');
  const [amount, setAmount] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ok = (banks.data ?? []).filter((b) => b.status === 'VERIFIED');
  const chosen = bankId || ok[0]?.id || '';

  async function sendCode() { setBusy(true); setError(null); try { await post('/investor/withdrawals/otp'); setSent(true); } catch (e) { setError(e instanceof Error ? e.message : 'Could not send the code.'); } finally { setBusy(false); } }
  async function submit() {
    setBusy(true); setError(null);
    try { await post('/investor/withdrawals', { bankAccountId: chosen, amount, code }, true); setAmount(''); setCode(''); setSent(false); await Promise.all([list.reload(), wallet.reload()]); } catch (e) { setError(e instanceof Error ? e.message : 'Could not send.'); } finally { setBusy(false); }
  }
  if (banks.busy && !banks.data) return <Loading />;
  return (
    <Screen>
      <H1>Withdraw</H1>
      <Card><Row a="Available" b={rm(wallet.data?.available)} bold />{rules.data ? <><Row a="Fee" b={rm(rules.data.fee)} /><Row a="Smallest" b={rm(rules.data.min)} /></> : null}{rules.data?.processing ? <P dim>Processing time: {rules.data.processing}</P> : null}</Card>
      {ok.length === 0 ? (
        <Card><P>You need a verified bank account first.</P><Button title="Add a bank account" onPress={() => router.push('/bank')} /></Card>
      ) : (
        <>
          {ok.map((b) => (
            <Pressable key={b.id} onPress={() => setBankId(b.id)}>
              <Card style={{ borderColor: chosen === b.id ? C.royal : C.line, borderWidth: chosen === b.id ? 2 : 1 }}><Text style={{ fontWeight: '700', color: C.navy }}>{b.bankName} {b.accountNumber}</Text></Card>
            </Pressable>
          ))}
          <Field label="Amount in RM" value={amount} onChangeText={(v) => setAmount(v.replace(/[^0-9.]/g, ''))} keyboardType="decimal-pad" />
          {sent ? <Field label="6-digit code from your email" value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={6} /> : null}
          <ErrorText>{error}</ErrorText>
          {!sent ? <Button title="Send me a code" onPress={sendCode} busy={busy} disabled={!amount} /> : <Button title="Confirm withdrawal" kind="gold" onPress={submit} busy={busy} disabled={code.length !== 6} />}
        </>
      )}
      <H1>My withdrawals</H1>
      {list.data?.length === 0 ? <P dim>No withdrawals yet.</P> : null}
      {list.data?.map((w) => (
        <Card key={w.id}><Row a={w.reference} b={rm(w.amount)} bold /><P dim>You receive {rm(w.netAmount)}</P><Badge text={w.status} />
          {w.status === 'PENDING' ? <Button title="Cancel" kind="ghost" onPress={async () => { try { await post(`/investor/withdrawals/${w.id}/cancel`); await Promise.all([list.reload(), wallet.reload()]); } catch (e) { setError(e instanceof Error ? e.message : 'Could not cancel.'); } }} /> : null}</Card>
      ))}
    </Screen>
  );
}

import { useState } from 'react';
import { Text } from 'react-native';
import { post, rm, upload, type Picked } from '../src/api';
import { useLoad } from '../src/useLoad';
import { Badge, Button, Card, ErrorText, Field, H1, Loading, P, Row, Screen } from '../src/ui';
import { PhotoField } from '../src/ui2';
import { C } from '../src/theme';

type Method = { id: string; name: string; bankName: string; accountName: string; accountNumber: string; instructions: string; minAmount: string; maxAmount: string };
type Dep = { id: string; reference: string; amount: string; status: string; transferNote: string; decisionNote: string | null };

export default function Deposit() {
  const methods = useLoad<Method[]>('/investor/payment-methods');
  const deps = useLoad<Dep[]>('/investor/deposits');
  const [amount, setAmount] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState<Record<string, { ref: string; date: string; photo: Picked | null }>>({});
  const [rowErr, setRowErr] = useState<Record<string, string>>({});
  const [asked, setAsked] = useState<string | null>(null);
  const [askBusy, setAskBusy] = useState(false);
  async function askAdmin() {
    setAskBusy(true); setError(null);
    try {
      const r = (await post('/support/tickets', { subject: amount ? `I want to add RM ${amount}` : 'I want to invest and need the account details', message: amount ? `I want to add RM ${amount} and invest. Please send me the account details to pay into.` : 'I want to invest. Please send me the account details to pay into.', category: 'PAYMENT' })) as { message: string };
      setAsked(r.message);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not send your request.'); } finally { setAskBusy(false); }
  }
  const m = methods.data?.[0];
  const cur = (id: string) => f[id] ?? { ref: '', date: '', photo: null };
  const set = (id: string, patch: Partial<{ ref: string; date: string; photo: Picked | null }>) => setF((o) => ({ ...o, [id]: { ...cur(id), ...patch } }));

  async function create() {
    setBusy(true); setError(null);
    try { await post('/investor/deposits', { methodId: m!.id, amount }, true); setAmount(''); await deps.reload(); } catch (e) { setError(e instanceof Error ? e.message : 'Could not start the deposit.'); } finally { setBusy(false); }
  }
  async function send(d: Dep) {
    const x = cur(d.id);
    setRowErr((o) => ({ ...o, [d.id]: '' }));
    try {
      if (!x.photo || !x.ref || !/^\d{4}-\d{2}-\d{2}$/.test(x.date)) throw new Error('Add the bank reference, the date (YYYY-MM-DD) and a photo of the receipt.');
      const up = await upload('/investor/receipts', x.photo);
      await post(`/investor/deposits/${d.id}/receipt`, { bankReference: x.ref, transferDate: x.date, receiptKey: up.key }, true);
      await deps.reload();
    } catch (e) { setRowErr((o) => ({ ...o, [d.id]: e instanceof Error ? e.message : 'Could not send.' })); }
  }
  if (methods.busy && !methods.data) return <Loading />;
  return (
    <Screen>
      <H1>Add money</H1>
      <Card>
        <Text style={{ fontWeight: '800', color: C.navy }}>How it works</Text>
        <P dim>1. Ask the admin for the account details. 2. Read the admin's message (Messages in Help) and pay only into that account. 3. Come back here, send your bank reference and upload the receipt.</P>
        {asked ? <P>{asked}</P> : <Button title={askBusy ? 'Sending…' : 'Ask admin for account details'} kind="gold" onPress={askAdmin} disabled={askBusy} />}
        <P dim>Never pay anyone who asks you on WhatsApp or by phone to use a different account.</P>
      </Card>
      {!m ? <P dim>Deposits are not open yet.</P> : (
        <Card>
          <Row a="Bank" b={m.bankName} /><Row a="Account name" b={m.accountName} /><Row a="Account number" b={m.accountNumber} />
          <P dim>{m.instructions}</P>
          <Field label={`Amount in RM (${rm(m.minAmount)} – ${rm(m.maxAmount)})`} value={amount} onChangeText={(v) => setAmount(v.replace(/[^0-9.]/g, ''))} keyboardType="decimal-pad" />
          <ErrorText>{error}</ErrorText>
          <Button title="I want to deposit this amount" kind="gold" onPress={create} busy={busy} disabled={!amount} />
        </Card>
      )}
      <H1>My deposits</H1>
      {deps.data?.length === 0 ? <P dim>No deposits yet.</P> : null}
      {deps.data?.map((d) => (
        <Card key={d.id}>
          <Row a={d.reference} b={rm(d.amount)} bold /><Badge text={d.status} />
          {d.status === 'PENDING' ? (
            <>
              <Text style={{ color: C.royal, fontWeight: '600' }}>{d.transferNote}</Text>
              <Field label="Bank reference from your transfer" value={cur(d.id).ref} onChangeText={(v) => set(d.id, { ref: v })} />
              <Field label="Transfer date (YYYY-MM-DD)" value={cur(d.id).date} onChangeText={(v) => set(d.id, { date: v })} placeholder="2026-12-19" />
              <PhotoField label="Receipt" value={cur(d.id).photo} onChange={(p) => set(d.id, { photo: p })} />
              <Button title="Send receipt" onPress={() => send(d)} />
              <Button title="Cancel this deposit" kind="ghost" onPress={async () => { try { await post(`/investor/deposits/${d.id}/cancel`); await deps.reload(); } catch (e) { setRowErr((o) => ({ ...o, [d.id]: e instanceof Error ? e.message : 'Could not cancel.' })); } }} />
            </>
          ) : null}
          {d.status === 'UNDER_REVIEW' ? <P dim>We received your receipt and are checking it.</P> : null}
          {d.decisionNote ? <ErrorText>{`Not approved: ${d.decisionNote}`}</ErrorText> : null}
          <ErrorText>{rowErr[d.id]}</ErrorText>
        </Card>
      ))}
    </Screen>
  );
}

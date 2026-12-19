import { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { post, rm } from '../src/api';
import { C } from '../src/theme';
import { useLoad } from '../src/useLoad';
import { Badge, Button, Card, ErrorText, Field, H1, Loading, P, Row, Screen } from '../src/ui';

type Status = { enabled: boolean };
type Cat = { id: string; name: string; rights: string; pricePerShare: string; availableQuantity: number; minQuantity: number; maxPerInvestor: number | null };
type Hold = { holdings: { shareClass: string; quantity: number; percentOfIssued: number; pricePerShare: string; value: string }[]; certificates: { certificateNo: string; shareClass: string; quantity: number; issuedOn: string }[] };
type Order = { id: string; reference: string; shareClass: string; quantity: number; total: string; status: string; reason: string | null };

export default function Shares() {
  const st = useLoad<Status>('/investor/shares/status');
  const cats = useLoad<Cat[]>(st.data?.enabled ? '/investor/shares/classes' : '/public/app-config');
  const hold = useLoad<Hold>('/investor/shareholdings');
  const orders = useLoad<Order[]>('/investor/share-orders');
  const [pick, setPick] = useState<Cat | null>(null);
  const [qty, setQty] = useState('');
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (st.busy && !st.data) return <Loading />;
  const open = !!st.data?.enabled;

  async function buy() {
    if (!pick) return;
    setBusy(true); setError(null);
    try {
      await post('/investor/share-orders', { categoryId: pick.id, quantity: Number(qty), acceptTerms: true }, true);
      Alert.alert('Request sent', 'Your share request is under review. The amount is held in your wallet until it is approved.');
      setPick(null); setQty(''); setAgree(false); await Promise.all([orders.reload(), hold.reload()]);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not send the request.'); } finally { setBusy(false); }
  }
  const total = pick && Number(qty) > 0 ? Number(pick.pricePerShare) * Number(qty) : 0;

  return (
    <Screen>
      <H1>Shares</H1>
      {!open ? <Card><P>Share requests are not open right now. You will be told here when they open.</P></Card> : null}
      <ErrorText>{error ?? hold.error ?? orders.error}</ErrorText>

      <Text style={{ fontWeight: '800', color: C.navy, fontSize: 18 }}>My shares</Text>
      {hold.data?.holdings.length === 0 ? <P dim>You do not hold any shares yet.</P> : null}
      {hold.data?.holdings.map((h) => (
        <Card key={h.shareClass}><Text style={{ fontWeight: '800', color: C.navy }}>{h.shareClass}</Text>
          <Row a="Shares" b={String(h.quantity)} /><Row a="Share of the company" b={`${h.percentOfIssued}%`} /><Row a="Price per share" b={rm(h.pricePerShare)} /><Row a="Value at that price" b={rm(h.value)} bold /></Card>
      ))}
      {hold.data?.certificates.map((c) => <Card key={c.certificateNo}><Row a="Certificate" b={c.certificateNo} /><Row a={c.shareClass} b={`${c.quantity} shares`} /><P dim>Issued {c.issuedOn}. Download the PDF from the website under Shares.</P></Card>)}

      {open ? (
        <>
          <Text style={{ fontWeight: '800', color: C.navy, fontSize: 18 }}>Request shares</Text>
          {cats.data && Array.isArray(cats.data) ? (cats.data as Cat[]).map((c) => (
            <Pressable key={c.id} onPress={() => { setPick(c); setQty(String(c.minQuantity)); setAgree(false); }}>
              <Card style={pick?.id === c.id ? { borderColor: C.royal, borderWidth: 2 } : undefined}>
                <Text style={{ fontWeight: '800', color: C.navy }}>{c.name}</Text><P dim>{c.rights}</P>
                <Row a="Price per share" b={rm(c.pricePerShare)} /><Row a="Available" b={String(c.availableQuantity)} /><Row a="Smallest request" b={String(c.minQuantity)} />
              </Card>
            </Pressable>
          )) : null}
          {pick ? (
            <>
              <Field label="How many shares" value={qty} onChangeText={(v) => setQty(v.replace(/\D/g, ''))} keyboardType="number-pad" />
              <Card><Row a="Total to pay from wallet" b={rm(total)} bold /><P dim>Shares are not guaranteed to rise in value and may be worth less. Dividends are paid only from recorded real profit.</P></Card>
              <Pressable onPress={() => setAgree(!agree)} style={{ flexDirection: 'row', gap: 10 }}>
                <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: C.royal, backgroundColor: agree ? C.royal : 'transparent', alignItems: 'center', justifyContent: 'center' }}>{agree ? <Text style={{ color: '#fff', fontWeight: '900' }}>✓</Text> : null}</View>
                <Text style={{ flex: 1, lineHeight: 20 }}>I have read and accept the share terms and the risk disclosure.</Text>
              </Pressable>
              <Button title="Send request" kind="gold" onPress={buy} busy={busy} disabled={!agree || !Number(qty)} />
            </>
          ) : null}
        </>
      ) : null}

      <Text style={{ fontWeight: '800', color: C.navy, fontSize: 18 }}>My requests</Text>
      {orders.data?.length === 0 ? <P dim>No share requests yet.</P> : null}
      {orders.data?.map((o) => (
        <Card key={o.id}><Text style={{ fontWeight: '700' }}>{o.shareClass} · {o.quantity} shares</Text><Badge text={o.status} /><Row a="Total" b={rm(o.total)} />
          {o.reason ? <P dim>Reason: {o.reason}</P> : null}<P dim>Ref {o.reference}</P>
          {['PENDING', 'UNDER_REVIEW'].includes(o.status) ? <Button title="Cancel request" kind="ghost" onPress={async () => { try { await post(`/investor/share-orders/${o.id}/cancel`); await orders.reload(); } catch (e) { setError(e instanceof Error ? e.message : 'Could not cancel.'); } }} /> : null}
        </Card>
      ))}
    </Screen>
  );
}

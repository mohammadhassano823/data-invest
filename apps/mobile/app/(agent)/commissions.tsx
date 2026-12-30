import { useState } from 'react';
import { Text, View } from 'react-native';
import { rm } from '../../src/api';
import { C } from '../../src/theme';
import { useLoad } from '../../src/useLoad';
import { Badge, Button, Card, ErrorText, H1, P, Row, Screen } from '../../src/ui';

type Split = { pending: string; approved: string; paid: string; reversed: string };
type Sum = { directCommission: Split; referralCommission: Split };
type Item = { id: string; type: 'DIRECT' | 'REFERRAL'; sourceAgent: string | null; plan: string; investor: string; invested: string; amount: string; status: string; paidAt: string | null; paymentReference: string | null; createdAt: string };

export default function Commissions() {
  const [type, setType] = useState<'' | 'DIRECT' | 'REFERRAL'>('');
  const sum = useLoad<Sum>('/agent/summary');
  const l = useLoad<Item[]>(`/agent/commissions${type ? `?type=${type}` : ''}`);
  const box = (t: string, s?: Split) => s ? <Card><Text style={{ fontWeight: '800', color: C.navy }}>{t}</Text><Row a="Pending" b={rm(s.pending)} /><Row a="Approved" b={rm(s.approved)} /><Row a="Paid" b={rm(s.paid)} bold /><Row a="Reversed" b={rm(s.reversed)} /></Card> : null;
  return (
    <Screen>
      <H1>Commission</H1>
      {box('Direct commission', sum.data?.directCommission)}
      {box('Referral commission', sum.data?.referralCommission)}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {([['', 'All'], ['DIRECT', 'Direct'], ['REFERRAL', 'Referral']] as const).map(([k, label]) => <View key={k} style={{ flex: 1 }}><Button title={label} kind={type === k ? 'primary' : 'ghost'} onPress={() => setType(k)} /></View>)}
      </View>
      <ErrorText>{l.error ?? sum.error}</ErrorText>
      {l.data?.length === 0 ? <P dim>No commission yet.</P> : null}
      {l.data?.map((c) => (
        <Card key={c.id}>
          <Row a={c.type === 'REFERRAL' ? `Referral${c.sourceAgent ? ` via ${c.sourceAgent}` : ''}` : 'Direct'} b={rm(c.amount)} bold />
          <Row a={c.investor} b={`${rm(c.invested)} · ${c.plan}`} />
          <Badge text={c.status} />
          {c.paymentReference ? <P dim>Payment reference: {c.paymentReference}</P> : null}
        </Card>
      ))}
    </Screen>
  );
}

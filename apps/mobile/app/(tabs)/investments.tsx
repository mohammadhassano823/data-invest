import { useState } from 'react';
import { Text, View } from 'react-native';
import { rm } from '../../src/api';
import { C } from '../../src/theme';
import { useLoad } from '../../src/useLoad';
import { Badge, Button, Card, ErrorText, Loading, P, Screen } from '../../src/ui';

type Inv = { id: string; reference: string; status: string; planName: string; amount: string; projectedProfit: string; totalReturn: string; startDate: string; maturityDate: string; rejectionReason: string | null };
const DONE = ['COMPLETED', 'MATURED', 'RETURN_PROCESSING'];
const day = (d: string) => new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
const progress = (a: string, b: string) => Math.min(1, Math.max(0, (Date.now() - new Date(a).getTime()) / Math.max(1, new Date(b).getTime() - new Date(a).getTime())));

export default function Investments() {
  const [tab, setTab] = useState<'active' | 'matured'>('active');
  const l = useLoad<Inv[]>('/investor/investments');
  if (l.busy && !l.data) return <Loading />;
  const rows = (l.data ?? []).filter((i) => (tab === 'matured' ? DONE.includes(i.status) : !DONE.includes(i.status)));
  return (
    <Screen>
      <Text style={{ fontSize: 26, fontWeight: '800', color: C.navy }}>My Investments</Text>
      <View style={{ flexDirection: 'row', gap: 8, backgroundColor: '#E6EDF7', borderRadius: 14, padding: 4 }}>
        {(['active', 'matured'] as const).map((k) => <View key={k} style={{ flex: 1 }}><Button title={k === 'active' ? 'Active' : 'Matured'} kind={tab === k ? 'primary' : 'ghost'} onPress={() => setTab(k)} style={{ paddingVertical: 10, borderWidth: 0 }} textColor={tab === k ? undefined : C.steel} /></View>)}
      </View>
      <ErrorText>{l.error}</ErrorText>
      {rows.length === 0 ? <P dim>{tab === 'active' ? 'You have no active investments. Open Plans to start.' : 'Nothing has matured yet.'}</P> : null}
      {rows.map((i) => (
        <Card key={i.id}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}><Text style={{ fontWeight: '800', fontSize: 17, color: C.navy, flex: 1 }}>{i.planName}</Text><Badge text={i.status} /></View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text style={{ color: C.steel }}>Amount</Text><Text style={{ fontWeight: '700' }}>{rm(i.amount)}</Text></View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text style={{ color: C.steel }}>Matures</Text><Text style={{ fontWeight: '700' }}>{day(i.maturityDate)}</Text></View>
          <View style={{ height: 6, backgroundColor: '#E6EDF7', borderRadius: 3, overflow: 'hidden' }}><View style={{ width: `${Math.round(progress(i.startDate, i.maturityDate) * 100)}%`, height: 6, backgroundColor: C.amber }} /></View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text style={{ color: C.steel }}>Projected total</Text><Text style={{ fontWeight: '800' }}>{rm(i.totalReturn)}</Text></View>
          {i.rejectionReason ? <P dim>Reason: {i.rejectionReason}</P> : null}
          <P dim>Ref {i.reference}</P>
        </Card>
      ))}
    </Screen>
  );
}

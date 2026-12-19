import { Text, View } from 'react-native';
import { rm } from '../src/api';
import { C } from '../src/theme';
import { useLoad } from '../src/useLoad';
import { Card, ErrorText, H1, Loading, P, Screen } from '../src/ui';

type Hist = { items: { date: string; type: string; description: string; direction: 'IN' | 'OUT'; amount: string; balanceAfter: string }[] };

export default function Transactions() {
  const h = useLoad<Hist>('/investor/wallet/history');
  if (h.busy && !h.data) return <Loading />;
  return (
    <Screen>
      <H1>Transaction history</H1>
      <ErrorText>{h.error}</ErrorText>
      {h.data?.items.length === 0 ? <P dim>No transactions yet.</P> : null}
      {h.data?.items.map((t, i) => (
        <Card key={i}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={{ flex: 1, fontWeight: '600', color: C.ink }}>{t.description}</Text>
            <Text style={{ fontWeight: '800', color: t.direction === 'IN' ? C.ok : C.danger }}>{t.direction === 'IN' ? '+' : '−'}{rm(t.amount)}</Text>
          </View>
          <P dim>{new Date(t.date).toLocaleDateString('en-GB')} · Balance {rm(t.balanceAfter)}</P>
        </Card>
      ))}
    </Screen>
  );
}

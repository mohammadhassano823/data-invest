import { router } from 'expo-router';
import { Text, View } from 'react-native';
import { rm } from '../../src/api';
import { C } from '../../src/theme';
import { useLoad } from '../../src/useLoad';
import { Button, Card, ErrorText, Loading, P, Screen } from '../../src/ui';

type PlanCard = { id: string; name: string; description: string | null; minAmount: string; maxAmount: string; durationValue: number; durationUnit: string; exampleProfit: string; exampleTotal: string };

export default function Plans() {
  const p = useLoad<PlanCard[]>('/plans');
  if (p.busy && !p.data) return <Loading />;
  return (
    <Screen>
      <Text style={{ fontSize: 26, fontWeight: '800', color: C.navy }}>Investment Plans</Text>
      <P dim>Choose the plan that suits you. Examples use the smallest amount, and you see your exact figures before you confirm.</P>
      <ErrorText>{p.error}</ErrorText>
      {p.data?.length === 0 ? <P>No plans are open right now. Please check again soon.</P> : null}
      {p.data?.map((x) => (
        <Card key={x.id} style={{ gap: 6 }}>
          <Text style={{ fontWeight: '700', color: C.steel }}>{x.name}</Text>
          <Text style={{ fontSize: 30, fontWeight: '900', color: C.navy }}>From {rm(x.minAmount)}</Text>
          {x.description ? <P dim>{x.description}</P> : null}
          <View style={{ flexDirection: 'row', gap: 16, flexWrap: 'wrap' }}>
            <Text style={{ color: C.steel }}>Example profit {rm(x.exampleProfit)}</Text>
            <Text style={{ color: C.steel }}>{x.durationValue} {x.durationUnit.toLowerCase()}</Text>
          </View>
          <Text style={{ color: C.steel, fontSize: 13 }}>Up to {rm(x.maxAmount)} · Not guaranteed</Text>
          <Button title="View plan" kind="gold" onPress={() => router.push({ pathname: '/plan/[id]', params: { id: x.id } })} />
        </Card>
      ))}
    </Screen>
  );
}

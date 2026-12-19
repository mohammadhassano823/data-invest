import { router } from 'expo-router';
import { Text } from 'react-native';
import { rm } from '../../src/api';
import { C } from '../../src/theme';
import { useLoad } from '../../src/useLoad';
import { Button, Card, ErrorText, H1, Loading, P, Row, Screen } from '../../src/ui';

type PlanCard = { id: string; name: string; description: string | null; minAmount: string; maxAmount: string; durationValue: number; durationUnit: string; exampleProfit: string; exampleTotal: string };

export default function Plans() {
  const p = useLoad<PlanCard[]>('/plans');
  if (p.busy && !p.data) return <Loading />;
  return (
    <Screen>
      <H1>Investment plans</H1>
      <P dim>Examples use the smallest amount. You will see your exact figures before you confirm.</P>
      <ErrorText>{p.error}</ErrorText>
      {p.data?.length === 0 ? <P>No plans are open right now. Please check again soon.</P> : null}
      {p.data?.map((x) => (
        <Card key={x.id}>
          <Text style={{ fontSize: 18, fontWeight: '800', color: C.navy }}>{x.name}</Text>
          {x.description ? <P dim>{x.description}</P> : null}
          <Row a="Amount" b={`${rm(x.minAmount)} – ${rm(x.maxAmount)}`} />
          <Row a="Duration" b={`${x.durationValue} ${x.durationUnit.toLowerCase()}`} />
          <Row a="Example profit" b={rm(x.exampleProfit)} />
          <Row a="Example total" b={rm(x.exampleTotal)} bold />
          <Button title="View plan" onPress={() => router.push({ pathname: '/plan/[id]', params: { id: x.id } })} />
        </Card>
      ))}
    </Screen>
  );
}

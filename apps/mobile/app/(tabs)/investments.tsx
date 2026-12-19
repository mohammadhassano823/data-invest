import { Text } from 'react-native';
import { rm } from '../../src/api';
import { C } from '../../src/theme';
import { useLoad } from '../../src/useLoad';
import { Badge, Card, ErrorText, H1, Loading, P, Row, Screen } from '../../src/ui';

type Inv = { id: string; reference: string; status: string; planName: string; amount: string; projectedProfit: string; totalReturn: string; startDate: string; maturityDate: string; rejectionReason: string | null };

export default function Investments() {
  const l = useLoad<Inv[]>('/investor/investments');
  if (l.busy && !l.data) return <Loading />;
  return (
    <Screen>
      <H1>My investments</H1>
      <ErrorText>{l.error}</ErrorText>
      {l.data?.length === 0 ? <P dim>You have no investments yet. Open Plans to start.</P> : null}
      {l.data?.map((i) => (
        <Card key={i.id}>
          <Text style={{ fontWeight: '800', fontSize: 17, color: C.navy }}>{i.planName}</Text>
          <Badge text={i.status} />
          <Row a="Invested" b={rm(i.amount)} />
          <Row a="Profit" b={rm(i.projectedProfit)} />
          <Row a="Total" b={rm(i.totalReturn)} bold />
          <Row a="Paid on" b={i.maturityDate} />
          {i.rejectionReason ? <P dim>Reason: {i.rejectionReason}</P> : null}
          <P dim>Ref {i.reference}</P>
        </Card>
      ))}
    </Screen>
  );
}

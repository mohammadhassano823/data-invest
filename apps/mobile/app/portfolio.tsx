import { useEffect } from 'react';
import { Text, View } from 'react-native';
import { rm } from '../src/api';
import { C } from '../src/theme';
import { useLoad } from '../src/useLoad';
import { Badge, Card, ErrorText, H1, Loading, P, Row, Screen } from '../src/ui';

type Line = { id: string; reference: string; planName: string; status: string; invested: string; profitReceived: string; profitPending: string; loss: string; netResult: string; projectedFinal: string };
type P = { totals: { invested: string; profitReceived: string; profitPending: string; loss: string; netResult: string; netIsLoss: boolean }; investments: Line[]; asOf: string };

export default function Portfolio() {
  const p = useLoad<P>('/investor/portfolio');
  useEffect(() => { const t = setInterval(() => { void p.reload(); }, 20_000); return () => clearInterval(t); }, [p.reload]);
  if (p.busy && !p.data) return <Loading />;
  const t = p.data?.totals;
  return (
    <Screen>
      <H1>Profit and loss</H1>
      <ErrorText>{p.error}</ErrorText>
      {t ? (
        <Card>
          <Row a="Invested" b={rm(t.invested)} />
          <Row a="Profit received" b={rm(t.profitReceived)} />
          <Row a="Profit still to come" b={rm(t.profitPending)} />
          <Row a="Loss recorded" b={rm(t.loss)} />
          <Row a={t.netIsLoss ? 'Net result (LOSS)' : 'Net result (profit)'} b={`${t.netIsLoss ? '−' : ''}${rm(t.netResult)}`} bold />
        </Card>
      ) : null}
      {t?.netIsLoss ? <Text style={{ color: C.danger, fontWeight: '600' }}>Your investments show a loss. The reason and proof for each loss is kept by the company.</Text> : null}
      {p.data?.investments.map((i) => (
        <Card key={i.id}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text style={{ fontWeight: '700', color: C.ink }}>{i.planName}</Text><Badge text={i.status.replace(/_/g, ' ')} /></View>
          <P dim>{i.reference}</P>
          <Row a="Invested" b={rm(i.invested)} /><Row a="Profit received" b={rm(i.profitReceived)} /><Row a="Loss" b={rm(i.loss)} /><Row a="Expected final" b={rm(i.projectedFinal)} bold />
        </Card>
      ))}
      <P dim>This page updates by itself. To download a PDF statement for any period, sign in on the website.</P>
    </Screen>
  );
}

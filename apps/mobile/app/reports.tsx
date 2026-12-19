import { Text } from 'react-native';
import { rm } from '../src/api';
import { C } from '../src/theme';
import { useLoad } from '../src/useLoad';
import { Card, ErrorText, H1, Loading, P, Row, Screen } from '../src/ui';

type R = { id: string; month: string; title: string; summary: string; figures: Record<string, string | number> | null };
const LABEL: Record<string, string> = { deposits: 'Deposits received', withdrawalsPaid: 'Withdrawals paid', realProfitReceived: 'Real profit received', returnsPaidToInvestors: 'Returns paid to investors', lossesRecorded: 'Losses recorded', activeInvestments: 'Running investments', investors: 'Investors' };
const MONEY = new Set(['deposits', 'withdrawalsPaid', 'realProfitReceived', 'returnsPaidToInvestors', 'lossesRecorded']);

export default function Reports() {
  const l = useLoad<R[]>('/reports');
  if (l.busy && !l.data) return <Loading />;
  return (
    <Screen>
      <H1>Business reports</H1>
      <ErrorText>{l.error}</ErrorText>
      {l.data?.length === 0 ? <P dim>No report has been published yet.</P> : null}
      {l.data?.map((r) => (
        <Card key={r.id}>
          <Text style={{ fontWeight: '800', color: C.navy, fontSize: 17 }}>{r.title}</Text><P dim>{r.month}</P><P>{r.summary}</P>
          {r.figures ? Object.entries(r.figures).map(([k, v]) => <Row key={k} a={LABEL[k] ?? k} b={MONEY.has(k) ? rm(String(v)) : String(v)} />) : null}
        </Card>
      ))}
    </Screen>
  );
}

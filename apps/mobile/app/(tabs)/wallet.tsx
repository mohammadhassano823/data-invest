import { rm } from '../../src/api';
import { useLoad } from '../../src/useLoad';
import { Badge, Card, ErrorText, H1, Loading, P, Row, Screen } from '../../src/ui';

type Wallet = { available: string; reserved: string; invested: string; total: string };
type Dep = { id: string; reference: string; amount: string; status: string };

export default function WalletTab() {
  const w = useLoad<Wallet>('/investor/wallet');
  const d = useLoad<Dep[]>('/investor/deposits');
  if (w.busy && !w.data) return <Loading />;
  return (
    <Screen>
      <H1>Wallet</H1>
      {w.data ? <Card><Row a="Available" b={rm(w.data.available)} bold /><Row a="On hold" b={rm(w.data.reserved)} /><Row a="Invested" b={rm(w.data.invested)} /></Card> : null}
      <P dim>To add money or withdraw, please use the website for now. These will be added to the app next.</P>
      <ErrorText>{w.error}</ErrorText>
      <H1>My deposits</H1>
      {d.data?.length === 0 ? <P dim>No deposits yet.</P> : null}
      {d.data?.map((x) => (
        <Card key={x.id}><Row a={x.reference} b={rm(x.amount)} /><Badge text={x.status} /></Card>
      ))}
    </Screen>
  );
}

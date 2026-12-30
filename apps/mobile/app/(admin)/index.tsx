import { Text } from 'react-native';
import { rm } from '../../src/api';
import { useAuth } from '../../src/auth';
import { C } from '../../src/theme';
import { useLoad } from '../../src/useLoad';
import { Button, Card, ErrorText, H1, P, Row, Screen } from '../../src/ui';

type Dash = {
  cards: { totalInvestors: number; newThisMonth: number; activePrincipal: string; depositsToday: { count: number; amount: string }; withdrawalsToday: { count: number; amount: string }; returnsDueIn7Days: { count: number; amount: string }; profitAvailable: string; fundingGap: string };
  alerts: { level: string; text: string }[];
};
const LABEL: Record<string, string> = { deposits: 'Deposits to review', withdrawals: 'Withdrawals to process', investments: 'Investments to review', kyc: 'KYC to review', bankAccounts: 'Bank accounts to verify', agents: 'Agent applications', support: 'Support tickets and enquiries', commissions: 'Commission to handle', closures: 'Account closures' };

export default function AdminHome() {
  const { me, logout } = useAuth();
  const d = useLoad<Dash>('/admin/dashboard');
  const b = useLoad<Record<string, number>>('/admin/badges');
  const c = d.data?.cards;
  const todo = Object.entries(b.data ?? {}).filter(([k, v]) => typeof v === 'number' && v > 0 && LABEL[k]);
  return (
    <Screen>
      <H1>Super Admin</H1>
      <P dim>{me?.email} · Overview only. Approvals and settings are on the website.</P>
      <ErrorText>{d.error ?? b.error}</ErrorText>
      {c ? <Card>
        <Row a="Total investors" b={String(c.totalInvestors)} />
        <Row a="New this month" b={String(c.newThisMonth)} />
        <Row a="Active principal" b={rm(c.activePrincipal)} bold />
        <Row a="Deposits today" b={`${c.depositsToday.count} · ${rm(c.depositsToday.amount)}`} />
        <Row a="Withdrawals today" b={`${c.withdrawalsToday.count} · ${rm(c.withdrawalsToday.amount)}`} />
        <Row a="Returns due in 7 days" b={`${c.returnsDueIn7Days.count} · ${rm(c.returnsDueIn7Days.amount)}`} />
        <Row a="Profit available" b={rm(c.profitAvailable)} />
        <Row a="Funding gap" b={rm(c.fundingGap)} />
      </Card> : null}
      <Text style={{ fontWeight: '800', fontSize: 18, color: C.navy }}>Waiting for you</Text>
      {todo.length === 0 ? <P dim>Nothing is waiting right now.</P> : <Card>{todo.map(([k, v]) => <Row key={k} a={LABEL[k]} b={String(v)} bold />)}</Card>}
      {d.data?.alerts.map((a) => <Card key={a.text}><P>{a.text}</P></Card>)}
      <Button title="Log out" kind="ghost" onPress={() => void logout()} />
    </Screen>
  );
}

import { Share, Text, View } from 'react-native';
import { rm } from '../../src/api';
import { C, R } from '../../src/theme';
import { useLoad } from '../../src/useLoad';
import { Badge, Button, Card, ErrorText, H1, P, Row, Screen } from '../../src/ui';

type Prof = { fullName: string; status: string; referralCode: string | null; rejectionReason: string | null };
type Sum = {
  customers: number; kycApprovedCustomers: number; activeInvestments: number; invested: string;
  commission: { pending: string; approved: string; paid: string; reversed: string };
  newestCustomers: { id: string; name: string; joined: string; kycStatus: string }[];
};
const day = (d: string) => new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
// The website address is not fixed yet, so the app shares the code itself.
export const shareCode = (code: string) => Share.share({ message: `Join DataNexaPro. When you register, choose "Yes, I have an agent code" and enter my registration code: ${code}` });

export default function AgentHome() {
  const p = useLoad<Prof>('/agent/profile');
  const ok = p.data?.status === 'APPROVED';
  const s = useLoad<Sum>(ok ? '/agent/summary' : '/agent/profile');
  const d = ok ? (s.data as Sum | null) : null;
  return (
    <Screen>
      <H1>Hello{p.data?.fullName ? `, ${p.data.fullName.split(' ')[0]}` : ''}</H1>
      <ErrorText>{p.error}</ErrorText>
      {p.data && !ok ? <Card><Text style={{ fontWeight: '700', color: C.navy }}>Your application</Text><Badge text={p.data.status} /><P>{p.data.status === 'APPLIED' ? 'An admin is reviewing your application. You will get a notification when it is decided.' : p.data.rejectionReason ?? ''}</P></Card> : null}
      {ok ? <>
        <View style={{ backgroundColor: C.navy, borderRadius: R.card, padding: 20, gap: 6 }}>
          <Text style={{ color: '#B8C7E0' }}>Your registration code (give it to your customers)</Text>
          <Text selectable style={{ color: C.gold, fontSize: 34, fontWeight: '900', letterSpacing: 3 }}>{p.data?.referralCode ?? '—'}</Text>
          {p.data?.referralCode ? <Button title="Share my code" kind="gold" onPress={() => void shareCode(p.data!.referralCode!)} /> : null}
        </View>
        <Card>
          <Row a="Total customers" b={String(d?.customers ?? '—')} />
          <Row a="KYC-approved customers" b={String(d?.kycApprovedCustomers ?? '—')} />
          <Row a="Active investments" b={String(d?.activeInvestments ?? '—')} />
          <Row a="Invested amount" b={d ? rm(d.invested) : '—'} />
        </Card>
        <Card>
          <Text style={{ fontWeight: '800', color: C.navy }}>Commission</Text>
          <Row a="Pending" b={d ? rm(d.commission.pending) : '—'} />
          <Row a="Approved" b={d ? rm(d.commission.approved) : '—'} />
          <Row a="Paid" b={d ? rm(d.commission.paid) : '—'} bold />
        </Card>
        <Text style={{ fontWeight: '800', fontSize: 18, color: C.navy }}>Newest customers</Text>
        {d?.newestCustomers.length === 0 ? <P dim>No customers yet. Share your code.</P> : d?.newestCustomers.map((c) => <Card key={c.id}><Row a={c.name} b={day(c.joined)} /><Badge text={c.kycStatus} /></Card>)}
        <ErrorText>{s.error}</ErrorText>
      </> : null}
    </Screen>
  );
}

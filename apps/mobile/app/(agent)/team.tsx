import { Share } from 'react-native';
import { rm } from '../../src/api';
import { useLoad } from '../../src/useLoad';
import { Badge, Button, Card, ErrorText, H1, P, Row, Screen } from '../../src/ui';

type Rec = { name: string; status: string; joined: string; customers: number; referralCommission: { paid: string; pending: string; approved: string } };

export default function Team() {
  const p = useLoad<{ referralCode: string | null }>('/agent/profile');
  const l = useLoad<Rec[]>('/agent/recruits');
  const code = p.data?.referralCode;
  return (
    <Screen>
      <H1>My recruited agents</H1>
      <P dim>Agents who applied using your code. You earn referral commission on their customers.</P>
      {code ? <Button title="Invite another agent" kind="gold" onPress={() => void Share.share({ message: `Apply to become a DataNexaPro agent. On the agent application, enter my recruiter code: ${code}` })} /> : null}
      <ErrorText>{l.error}</ErrorText>
      {l.data?.length === 0 ? <P dim>No recruited agents yet.</P> : null}
      {l.data?.map((r) => (
        <Card key={r.name + r.joined}>
          <Row a={r.name} b={r.status} bold />
          <Row a="Customers" b={String(r.customers)} />
          <Row a="Referral commission paid" b={rm(r.referralCommission.paid)} />
          <Badge text={`Joined ${new Date(r.joined).toLocaleDateString('en-GB')}`} />
        </Card>
      ))}
    </Screen>
  );
}

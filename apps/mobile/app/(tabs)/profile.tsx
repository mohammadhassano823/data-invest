import { useAuth } from '../../src/auth';
import { Button, Card, H1, P, Row, Screen } from '../../src/ui';

export default function Profile() {
  const { me, logout } = useAuth();
  return (
    <Screen>
      <H1>Profile</H1>
      <Card>
        <Row a="Name" b={me?.investor?.fullName ?? '—'} />
        <Row a="Email" b={me?.email ?? '—'} />
        <Row a="Identity check" b={(me?.investor?.kycStatus ?? '—').replace(/_/g, ' ')} />
      </Card>
      <P dim>Returns are not guaranteed. Investing involves risk.</P>
      <Button title="Log out" kind="ghost" onPress={logout} />
    </Screen>
  );
}

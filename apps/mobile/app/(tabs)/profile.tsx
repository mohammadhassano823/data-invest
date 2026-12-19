import { router } from 'expo-router';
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
      <Button title="My details and notifications" kind="ghost" onPress={() => router.push('/profile-edit')} />
      <Button title="Shares" kind="ghost" onPress={() => router.push('/shares')} />
      <Button title="Profit and loss" kind="gold" onPress={() => router.push('/portfolio')} />
      <Button title="Notifications" kind="ghost" onPress={() => router.push('/notifications')} />
      <Button title="Business reports" kind="ghost" onPress={() => router.push('/reports')} />
      <Button title="Help and complaints" kind="ghost" onPress={() => router.push('/support')} />
      <Button title="Security and sessions" kind="ghost" onPress={() => router.push('/security')} />
      <Button title="Identity check" kind="ghost" onPress={() => router.push('/kyc')} />
      <P dim>Returns are not guaranteed. Investing involves risk.</P>
      <Button title="Log out" kind="ghost" onPress={logout} />
    </Screen>
  );
}

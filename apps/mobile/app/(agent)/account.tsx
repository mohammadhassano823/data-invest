import { router } from 'expo-router';
import { useAuth } from '../../src/auth';
import { Button, Card, H1, P, Screen } from '../../src/ui';

export default function Account() {
  const { me, logout } = useAuth();
  return (
    <Screen>
      <H1>My account</H1>
      <Card><P>Signed in as {me?.email ?? ''}</P><P dim>Your role: Agent</P></Card>
      <Button title="Notifications" kind="ghost" onPress={() => router.push('/notifications')} />
      <Button title="Help and complaints" kind="ghost" onPress={() => router.push('/support')} />
      <Button title="Log out" kind="ghost" onPress={() => void logout()} />
    </Screen>
  );
}

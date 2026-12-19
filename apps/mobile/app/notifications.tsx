import { Text, Pressable } from 'react-native';
import { post } from '../src/api';
import { C } from '../src/theme';
import { useLoad } from '../src/useLoad';
import { Button, Card, ErrorText, H1, Loading, P, Screen } from '../src/ui';

type N = { unread: number; items: { id: string; title: string; message: string; read: boolean; createdAt: string }[] };

export default function Notifications() {
  const n = useLoad<N>('/notifications');
  if (n.busy && !n.data) return <Loading />;
  return (
    <Screen>
      <H1>Notifications</H1>
      <ErrorText>{n.error}</ErrorText>
      {n.data && n.data.unread > 0 ? <Button title="Mark all as read" kind="ghost" onPress={async () => { await post('/notifications/read-all'); await n.reload(); }} /> : null}
      {n.data?.items.length === 0 ? <P dim>Nothing yet.</P> : null}
      {n.data?.items.map((x) => (
        <Pressable key={x.id} onPress={async () => { if (!x.read) { await post(`/notifications/${x.id}/read`); await n.reload(); } }}>
          <Card style={x.read ? undefined : { borderColor: C.royal, borderWidth: 1.5 }}>
            <Text style={{ fontWeight: '700', color: C.ink }}>{x.title}</Text>
            <P>{x.message}</P>
            <P dim>{new Date(x.createdAt).toLocaleString('en-GB')}</P>
          </Card>
        </Pressable>
      ))}
    </Screen>
  );
}

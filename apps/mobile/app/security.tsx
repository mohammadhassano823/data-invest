import { Text } from 'react-native';
import { api, post } from '../src/api';
import { C } from '../src/theme';
import { useLoad } from '../src/useLoad';
import { Badge, Button, Card, ErrorText, H1, Loading, P, Screen } from '../src/ui';

type S = { id: string; device: string | null; ipAddress: string | null; lastActiveAt: string; current: boolean };
type H = { at: string; ok: boolean; event: string; ipAddress: string | null };

export default function Security() {
  const s = useLoad<S[]>('/auth/sessions');
  const h = useLoad<H[]>('/auth/login-history');
  if (s.busy && !s.data) return <Loading />;
  return (
    <Screen>
      <H1>Security</H1>
      <ErrorText>{s.error ?? h.error}</ErrorText>
      <P dim>Where you are signed in</P>
      {s.data?.map((x) => (
        <Card key={x.id}>
          <Text style={{ fontWeight: '600', color: C.ink }}>{(x.device ?? 'Unknown device').slice(0, 60)}</Text>
          {x.current ? <Badge text="THIS DEVICE" /> : null}
          <P dim>{x.ipAddress} · last active {new Date(x.lastActiveAt).toLocaleString('en-GB')}</P>
          {x.current ? null : <Button title="Sign out this device" kind="ghost" onPress={async () => { await api('DELETE', `/auth/sessions/${x.id}`); await s.reload(); }} />}
        </Card>
      ))}
      {(s.data?.length ?? 0) > 1 ? <Button title="Sign out all other devices" onPress={async () => { await post('/auth/sessions/revoke-others'); await s.reload(); }} /> : null}
      <P dim>Recent sign-ins</P>
      {h.data?.slice(0, 15).map((x, i) => <P key={i}>{new Date(x.at).toLocaleString('en-GB')} · <Text style={{ color: x.ok ? C.ok : C.danger }}>{x.event}</Text> · {x.ipAddress}</P>)}
    </Screen>
  );
}

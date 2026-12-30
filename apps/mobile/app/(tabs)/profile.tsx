import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { useAuth } from '../../src/auth';
import { C } from '../../src/theme';
import { Badge, Button, Card, P, Screen } from '../../src/ui';

const MENU: [string, string][] = [
  ['Personal details', '/profile-edit'], ['Identity verification', '/kyc'], ['Bank accounts', '/bank'], ['Security and login', '/security'],
  ['Notifications', '/notifications'], ['Profit and loss', '/portfolio'], ['Business reports', '/reports'], ['Help and support', '/support'],
];

export default function Profile() {
  const { me, logout } = useAuth();
  const name = me?.investor?.fullName ?? '';
  const initials = name.split(' ').filter(Boolean).slice(0, 2).map((s) => s[0]?.toUpperCase()).join('') || 'DI';
  const kyc = (me?.investor?.kycStatus ?? '').replace(/_/g, ' ');
  return (
    <Screen>
      <View style={{ alignItems: 'center', gap: 6, marginTop: 6 }}>
        <View style={{ width: 76, height: 76, borderRadius: 38, backgroundColor: C.gold, alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontSize: 28, fontWeight: '900', color: C.navy }}>{initials}</Text></View>
        <Text style={{ fontSize: 22, fontWeight: '800', color: C.navy }}>{name || 'My profile'}</Text>
        <Text style={{ color: C.steel }}>{me?.email ?? ''}</Text>
        {kyc ? <Badge text={me?.investor?.kycStatus === 'APPROVED' ? 'VERIFIED' : kyc} /> : null}
      </View>
      <Card style={{ padding: 4, gap: 0 }}>
        {MENU.map(([label, href], i) => (
          <Pressable key={label} accessibilityRole="button" onPress={() => router.push(href as never)} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 15, paddingHorizontal: 14, borderTopWidth: i ? 1 : 0, borderTopColor: C.line }}>
            <Text style={{ color: C.navy, fontWeight: '600', fontSize: 15 }}>{label}</Text><Text style={{ color: C.steel }}>›</Text>
          </Pressable>
        ))}
      </Card>
      <P dim>Returns are not guaranteed. Investing involves risk.</P>
      <Button title="Log out" kind="ghost" onPress={logout} />
    </Screen>
  );
}

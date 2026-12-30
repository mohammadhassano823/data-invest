import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { rm } from '../../src/api';
import { useAuth } from '../../src/auth';
import { Icon, type IconName } from '../../src/icons';
import { C, R } from '../../src/theme';
import { useLoad } from '../../src/useLoad';
import { Button, Card, ErrorText, P, Screen } from '../../src/ui';

type Wallet = { available: string; reserved: string; invested: string; total: string };
type Inv = { id: string; status: string; planName: string; amount: string; maturityDate: string; startDate: string };
type Hist = { items: { date: string; description: string; direction: 'IN' | 'OUT'; amount: string }[] };

const LINKS: [string, string, string][] = [
  ['Verify identity', '🪪', '/kyc'], ['Bank accounts', '🏧', '/bank'], ['Reports', '📊', '/reports'],
  ['Profit and loss', '📈', '/portfolio'], ['Notifications', '🔔', '/notifications'], ['Help', '🛟', '/support'],
  ['Security', '🔒', '/security'], ['My details', '👤', '/profile-edit'], ['Transactions', '🧾', '/transactions'],
  ['About us', 'ℹ️', '/info/about'], ['How it works', '🧭', '/info/how'], ['FAQ', '❓', '/info/faq'],
  ['Contact us', '✉️', '/info/contact'], ['Risk notice', '⚠️', '/info/risk'], ['Privacy', '🛡️', '/info/privacy'], ['Terms', '📄', '/info/terms'],
];
const day = (d: string) => new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
const daysLeft = (d: string) => Math.max(0, Math.ceil((new Date(d).getTime() - Date.now()) / 86400000));

function Action({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={{ flex: 1, backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: 14, paddingVertical: 12, alignItems: 'center', gap: 4 }}>
      <Icon name={icon} color="#fff" size={22} /><Text style={{ color: '#fff', fontWeight: '700', fontSize: 13 }}>{label}</Text>
    </Pressable>
  );
}

export default function Home() {
  const { me, logout } = useAuth();
  const w = useLoad<Wallet>('/investor/wallet');
  const inv = useLoad<Inv[]>('/investor/investments');
  const h = useLoad<Hist>('/investor/wallet/history');
  const next = (inv.data ?? []).filter((i) => i.status === 'ACTIVE').sort((a, b) => a.maturityDate.localeCompare(b.maturityDate))[0];
  const first = me?.investor?.fullName ? me.investor.fullName.split(' ')[0] : '';
  return (
    <Screen>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <View><Text style={{ color: C.steel }}>Welcome</Text><Text style={{ fontSize: 24, fontWeight: '800', color: C.navy }}>{first || 'Investor'}</Text></View>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <Pressable accessibilityRole="button" onPress={() => router.push('/notifications')} style={{ backgroundColor: C.white, borderRadius: 22, width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.line }}><Icon name="bell" color={C.navy} /></Pressable>
          <Pressable accessibilityRole="button" onPress={() => void logout()} style={{ backgroundColor: C.white, borderRadius: 22, height: 44, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.line }}><Text style={{ color: C.danger, fontWeight: '700' }}>Log out</Text></Pressable>
        </View>
      </View>
      {me?.investor?.kycStatus && me.investor.kycStatus !== 'APPROVED' ? (
        <Card style={{ backgroundColor: C.warm, borderColor: C.gold }}>
          <Text style={{ fontWeight: '700', color: C.navy }}>Identity check needed</Text>
          <P>You need to complete identity verification before you can deposit or invest.</P>
          <Button title="Verify my identity" onPress={() => router.push('/kyc')} />
        </Card>
      ) : null}
      <View style={{ backgroundColor: C.royal, borderRadius: 22, padding: 18, gap: 12 }}>
        <Text style={{ color: '#CFE0FA' }}>Wallet balance</Text>
        <Text style={{ color: '#fff', fontSize: 34, fontWeight: '900' }}>{w.data ? rm(w.data.total) : '—'}</Text>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Action icon="deposit" label="Deposit" onPress={() => router.push('/deposit')} />
          <Action icon="withdraw" label="Withdraw" onPress={() => router.push('/withdraw')} />
          <Action icon="invest" label="Invest" onPress={() => router.push('/plans')} />
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <View style={{ flex: 1, backgroundColor: '#E6F0FF', borderRadius: 16, padding: 14 }}><Text style={{ color: C.steel, fontSize: 13 }}>Total invested</Text><Text style={{ color: C.navy, fontWeight: '800', fontSize: 18 }}>{w.data ? rm(w.data.invested) : '—'}</Text></View>
        <View style={{ flex: 1, backgroundColor: C.warm, borderRadius: 16, padding: 14 }}><Text style={{ color: C.steel, fontSize: 13 }}>Available</Text><Text style={{ color: C.navy, fontWeight: '800', fontSize: 18 }}>{w.data ? rm(w.data.available) : '—'}</Text></View>
      </View>
      <ErrorText>{w.error}</ErrorText>
      <Card>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text style={{ fontWeight: '800', color: C.navy }}>Upcoming return</Text><Text onPress={() => router.push('/investments')} style={{ color: C.royal, fontWeight: '700' }}>View</Text></View>
        {next ? <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View><Text style={{ fontWeight: '700', color: C.ink }}>{day(next.maturityDate)}</Text><Text style={{ color: C.steel, fontSize: 13 }}>{next.planName} · {rm(next.amount)}</Text></View>
          <Text style={{ color: C.amber, fontWeight: '800' }}>{daysLeft(next.maturityDate)} days left</Text>
        </View> : <P dim>No active investment yet.</P>}
      </Card>
      <Card>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text style={{ fontWeight: '800', color: C.navy }}>Recent activity</Text><Text onPress={() => router.push('/transactions')} style={{ color: C.royal, fontWeight: '700' }}>All</Text></View>
        {h.data?.items.length ? h.data.items.slice(0, 3).map((t, i) => (
          <View key={i} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={{ color: C.steel, flex: 1 }}>{t.description}</Text>
            <Text style={{ fontWeight: '700', color: t.direction === 'IN' ? C.ok : C.danger }}>{t.direction === 'IN' ? '+' : '−'}{rm(t.amount)}</Text>
          </View>
        )) : <P dim>No activity yet.</P>}
      </Card>
      <Text style={{ fontWeight: '800', fontSize: 18, color: C.navy, marginTop: 6 }}>More</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {LINKS.map(([label, icon, href]) => (
          <Pressable key={label} accessibilityRole="button" onPress={() => router.push(href as never)}
            style={{ width: '31.5%', backgroundColor: C.white, borderRadius: R.card, borderWidth: 1, borderColor: C.line, paddingVertical: 14, alignItems: 'center', gap: 6 }}>
            <Text style={{ fontSize: 24 }}>{icon}</Text>
            <Text style={{ color: C.navy, fontWeight: '700', fontSize: 12, textAlign: 'center' }}>{label}</Text>
          </Pressable>
        ))}
      </View>
      <Button title="Log out" kind="ghost" onPress={() => void logout()} />
    </Screen>
  );
}

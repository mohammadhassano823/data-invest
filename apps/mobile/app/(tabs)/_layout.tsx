import { router, Tabs } from 'expo-router';
import { useEffect } from 'react';
import { Text, View } from 'react-native';
import { useAuth } from '../../src/auth';
import { Icon, type IconName } from '../../src/icons';
import { C } from '../../src/theme';
import { Button, H1, P } from '../../src/ui';

const icon = (n: IconName) => ({ color }: { color: unknown }) => <Icon name={n} color={String(color)} size={24} />;

/** Shown instead of the tabs until the identity check has been sent. It always has a visible button, so it can never be a blank screen. */
function IdentityGate() {
  const { logout } = useAuth();
  useEffect(() => { const t = setTimeout(() => router.push('/kyc'), 400); return () => clearTimeout(t); }, []);
  return (
    <View style={{ flex: 1, backgroundColor: C.bg, padding: 24, justifyContent: 'center', gap: 14 }}>
      <Text style={{ fontSize: 40 }}>🪪</Text>
      <H1>Verify your identity first</H1>
      <P>Before you can use the app, we need to know who you are. It takes a few minutes: your ID details, a photo of your ID and a selfie.</P>
      <Button title="Verify my identity" kind="gold" onPress={() => router.push('/kyc')} />
      <Button title="Log out" kind="ghost" onPress={() => void logout()} />
    </View>
  );
}

export default function TabsLayout() {
  const { me } = useAuth();
  const k = me?.investor?.kycStatus;
  if (k === 'NOT_SUBMITTED' || k === 'RESUBMISSION_REQUIRED' || k === 'REJECTED') return <IdentityGate />;
  return (
    <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: C.royal, tabBarInactiveTintColor: C.steel, tabBarStyle: { backgroundColor: C.white, height: 64, paddingBottom: 8, paddingTop: 6 }, tabBarLabelStyle: { fontSize: 11, fontWeight: '600' } }}>
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: icon('home') }} />
      <Tabs.Screen name="plans" options={{ title: 'Plans', tabBarIcon: icon('plans') }} />
      <Tabs.Screen name="wallet" options={{ title: 'Wallet', tabBarIcon: icon('wallet') }} />
      <Tabs.Screen name="investments" options={{ title: 'Activity', tabBarIcon: icon('activity') }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile', tabBarIcon: icon('profile') }} />
    </Tabs>
  );
}

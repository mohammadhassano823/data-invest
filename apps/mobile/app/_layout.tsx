import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { API } from '../src/api';
import { AuthProvider, useAuth } from '../src/auth';
import { C } from '../src/theme';
import { P, H1 } from '../src/ui';
import Splash from '../src/Splash';
import { mustUpdate } from '../src/version';
import { useCallback, useEffect, useState } from 'react';
import { Text, View } from 'react-native';

function Routes() {
  const { ready, signedIn, me } = useAuth();
  const investor = signedIn && (me?.role === 'INVESTOR' || !me?.role);
  const agent = signedIn && me?.role === 'AGENT';
  const admin = signedIn && (me?.role === 'SUPER_ADMIN' || me?.role === 'AUDITOR');
  const [old, setOld] = useState(false);
  const [splash, setSplash] = useState(true);
  const hideSplash = useCallback(() => setSplash(false), []);
  const [offline, setOffline] = useState(false);
  useEffect(() => { void mustUpdate().then(setOld); }, []);
  useEffect(() => {
    let live = true;
    const ping = () => fetch(`${API}/public/app-config`).then(() => live && setOffline(false)).catch(() => live && setOffline(true));
    void ping(); const t = setInterval(ping, 20000);
    return () => { live = false; clearInterval(t); };
  }, []);
  if (splash || !ready) return <Splash onDone={hideSplash} />;
  if (old) return <View style={{ flex: 1, justifyContent: 'center', padding: 28, gap: 12, backgroundColor: C.bg }}><H1>Please update the app</H1><P>This version is too old to be used safely. Install the newest version from the app store, then open it again.</P></View>;
  return (
    <>
    {offline ? <View style={{ backgroundColor: '#92400E', paddingTop: 36, paddingBottom: 6, paddingHorizontal: 12 }}><Text style={{ color: '#fff', textAlign: 'center', fontSize: 13 }}>You are offline. Some information may be out of date.</Text></View> : null}
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.bg } }}>
      <Stack.Screen name="info/[page]" />
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="index" />
        <Stack.Screen name="login" options={{ headerShown: true, title: '', headerShadowVisible: false, headerTintColor: C.navy, headerStyle: { backgroundColor: C.bg } }} />
        <Stack.Screen name="register" options={{ headerShown: true, title: '', headerShadowVisible: false, headerTintColor: C.navy, headerStyle: { backgroundColor: C.bg } }} />
        <Stack.Screen name="forgot" options={{ headerShown: true, title: '', headerShadowVisible: false, headerTintColor: C.navy, headerStyle: { backgroundColor: C.bg } }} />
      </Stack.Protected>
      <Stack.Protected guard={agent}>
        <Stack.Screen name="(agent)" />
      </Stack.Protected>
      <Stack.Protected guard={admin}>
        <Stack.Screen name="(admin)" />
      </Stack.Protected>
      <Stack.Protected guard={investor}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="plan/[id]" options={{ headerShown: true, title: 'Plan', headerTintColor: C.navy }} />
        <Stack.Screen name="deposit" options={{ headerShown: true, title: 'Add money', headerTintColor: C.navy }} />
        <Stack.Screen name="withdraw" options={{ headerShown: true, title: 'Withdraw', headerTintColor: C.navy }} />
        <Stack.Screen name="bank" options={{ headerShown: true, title: 'Bank accounts', headerTintColor: C.navy }} />
        <Stack.Screen name="kyc" options={{ headerShown: true, title: 'Verify identity', headerTintColor: C.navy }} />
        <Stack.Screen name="portfolio" options={{ headerShown: true, title: 'Profit and loss', headerTintColor: C.navy }} />
        <Stack.Screen name="reports" options={{ headerShown: true, title: 'Business reports', headerTintColor: C.navy }} />
        <Stack.Screen name="security" options={{ headerShown: true, title: 'Security', headerTintColor: C.navy }} />
        <Stack.Screen name="profile-edit" options={{ headerShown: true, title: 'My details', headerTintColor: C.navy }} />
                <Stack.Screen name="transactions" options={{ headerShown: true, title: 'Transactions', headerTintColor: C.navy }} />
      </Stack.Protected>
      <Stack.Protected guard={investor || agent || admin}>
        <Stack.Screen name="notifications" options={{ headerShown: true, title: 'Notifications', headerTintColor: C.navy }} />
        <Stack.Screen name="support" options={{ headerShown: true, title: 'Help and complaints', headerTintColor: C.navy }} />
      </Stack.Protected>
    </Stack>
    </>
  );
}

export default function Root() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <StatusBar style="dark" />
        <Routes />
      </AuthProvider>
    </SafeAreaProvider>
  );
}

import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '../src/auth';
import { C } from '../src/theme';
import { Loading } from '../src/ui';

function Routes() {
  const { ready, signedIn } = useAuth();
  if (!ready) return <Loading />;
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.bg } }}>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="index" />
        <Stack.Screen name="login" />
        <Stack.Screen name="register" />
      </Stack.Protected>
      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="plan/[id]" options={{ headerShown: true, title: 'Plan', headerTintColor: C.navy }} />
        <Stack.Screen name="deposit" options={{ headerShown: true, title: 'Add money', headerTintColor: C.navy }} />
        <Stack.Screen name="withdraw" options={{ headerShown: true, title: 'Withdraw', headerTintColor: C.navy }} />
        <Stack.Screen name="bank" options={{ headerShown: true, title: 'Bank accounts', headerTintColor: C.navy }} />
        <Stack.Screen name="kyc" options={{ headerShown: true, title: 'Verify identity', headerTintColor: C.navy }} />
        <Stack.Screen name="portfolio" options={{ headerShown: true, title: 'Profit and loss', headerTintColor: C.navy }} />
        <Stack.Screen name="notifications" options={{ headerShown: true, title: 'Notifications', headerTintColor: C.navy }} />
        <Stack.Screen name="support" options={{ headerShown: true, title: 'Help and complaints', headerTintColor: C.navy }} />
        <Stack.Screen name="reports" options={{ headerShown: true, title: 'Business reports', headerTintColor: C.navy }} />
        <Stack.Screen name="security" options={{ headerShown: true, title: 'Security', headerTintColor: C.navy }} />
        <Stack.Screen name="transactions" options={{ headerShown: true, title: 'Transactions', headerTintColor: C.navy }} />
      </Stack.Protected>
    </Stack>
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

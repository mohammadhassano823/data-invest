import { router } from 'expo-router';
import { useState } from 'react';
import { Screen, Button, ErrorText, Field, H1, P } from '../src/ui';
import { useAuth } from '../src/auth';

export default function Login() {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true); setError(null);
    try { await login(email.trim().toLowerCase(), password); } catch (e) { setError(e instanceof Error ? e.message : 'Could not log in.'); } finally { setBusy(false); }
  }
  return (
    <Screen>
      <H1>Welcome back</H1>
      <P dim>Log in to see your investments and wallet.</P>
      <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
      <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="password" />
      <ErrorText>{error}</ErrorText>
      <Button title="Log in" onPress={submit} busy={busy} disabled={!email || !password} />
      <Button title="Forgot password?" kind="ghost" onPress={() => router.push('/forgot')} />
      <Button title="Create an account" kind="ghost" onPress={() => router.replace('/register')} />
    </Screen>
  );
}

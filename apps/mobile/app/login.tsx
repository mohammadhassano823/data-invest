import { router, useLocalSearchParams } from 'expo-router';
import { Text, View } from 'react-native';
import { C } from '../src/theme';
import { useState } from 'react';
import { Screen, Button, ErrorText, Field, P } from '../src/ui';
import { useAuth } from '../src/auth';

const WHO: Record<string, string> = { investor: 'Investor', agent: 'Agent', admin: 'Super Admin' };

export default function Login() {
  const { login, verifyOtp } = useAuth();
  const { as } = useLocalSearchParams<{ as?: string }>();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [step, setStep] = useState<'PASSWORD' | 'OTP' | 'TOTP'>('PASSWORD');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const mail = email.trim().toLowerCase();

  async function submit() {
    setBusy(true); setError(null);
    try {
      if (step === 'OTP') { await verifyOtp(mail, code); return; }
      const r = await login(mail, password, step === 'TOTP' ? code : undefined);
      if (r === 'OTP') { setStep('OTP'); setCode(''); } else if (r === 'TOTP') { setStep('TOTP'); setCode(''); }
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not log in.'); } finally { setBusy(false); }
  }
  const who = as && WHO[as] ? `${WHO[as]} login` : 'Welcome back';
  return (
    <Screen>
      <View style={{ alignItems: 'center', gap: 6, marginTop: 10, marginBottom: 6 }}>
        <View style={{ backgroundColor: C.gold, borderRadius: 16, width: 56, height: 56, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: C.navy, fontWeight: '900', fontSize: 22 }}>DI</Text></View>
        <Text style={{ fontSize: 26, fontWeight: '800', color: C.navy }}>{who === 'Welcome back' ? 'Welcome Back!' : who}</Text>
        <Text style={{ color: C.steel }}>Sign in to your account</Text>
      </View>
      {step === 'PASSWORD' ? <>
        <P dim>Log in with your email and password.</P>
        <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
        <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="password" />
      </> : <>
        <P dim>{step === 'OTP' ? 'Enter the 6-digit code we emailed you.' : 'Enter the 6-digit code from your authenticator app.'}</P>
        <Field label="6-digit code" value={code} onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" />
      </>}
      <ErrorText>{error}</ErrorText>
      <Button title={step === 'PASSWORD' ? 'Log in' : 'Confirm code'} onPress={submit} busy={busy} disabled={step === 'PASSWORD' ? !email || !password : code.length !== 6} />
      {step === 'PASSWORD' ? <Button title="Forgot password?" kind="ghost" onPress={() => router.push('/forgot')} /> : <Button title="Back" kind="ghost" onPress={() => { setStep('PASSWORD'); setError(null); }} />}
      {step === 'PASSWORD' && (!as || as === 'investor') ? <Button title="Create an account" kind="ghost" onPress={() => router.replace('/register')} /> : null}
    </Screen>
  );
}

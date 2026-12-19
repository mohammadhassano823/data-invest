import { router } from 'expo-router';
import { useState } from 'react';
import { post } from '../src/api';
import { C } from '../src/theme';
import { Text } from 'react-native';
import { Button, ErrorText, Field, H1, P, Screen } from '../src/ui';

export default function Forgot() {
  const [step, setStep] = useState<'email' | 'reset'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const mail = email.trim().toLowerCase();

  async function send() {
    setBusy(true); setError(null);
    try { await post('/auth/forgot-password', { email: mail }); setStep('reset'); } catch (e) { setError(e instanceof Error ? e.message : 'Could not send the code.'); } finally { setBusy(false); }
  }
  async function reset() {
    setBusy(true); setError(null);
    try { await post('/auth/reset-password', { email: mail, code, newPassword: pw, confirmPassword: pw2 }); setDone(true); } catch (e) { setError(e instanceof Error ? e.message : 'Could not change the password.'); } finally { setBusy(false); }
  }
  if (done) return (
    <Screen><H1>Password changed</H1><P>Your password was changed and you were logged out of all devices. Please log in with the new password.</P><Button title="Go to login" kind="gold" onPress={() => router.replace('/login')} /></Screen>
  );
  return (
    <Screen>
      <H1>{step === 'email' ? 'Forgot your password?' : 'Set a new password'}</H1>
      {step === 'email' ? (
        <>
          <P dim>Enter your email and we will send you a 6-digit code.</P>
          <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
          <ErrorText>{error}</ErrorText>
          <Button title="Send code" onPress={send} busy={busy} disabled={!mail} />
        </>
      ) : (
        <>
          <P dim>If this email is registered, a code was sent to it. The code works for a short time only.</P>
          <Field label="6-digit code" value={code} onChangeText={(v) => setCode(v.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={6} />
          <Field label="New password" value={pw} onChangeText={setPw} secureTextEntry autoComplete="new-password" />
          <Field label="Confirm new password" value={pw2} onChangeText={setPw2} secureTextEntry autoComplete="new-password" />
          <P dim>Use at least 10 characters. Do not use a common password, part of your email, or your old password.</P>
          <ErrorText>{error}</ErrorText>
          <Button title="Save new password" kind="gold" onPress={reset} busy={busy} disabled={code.length !== 6 || !pw || !pw2} />
          <Button title="Send a new code" kind="ghost" onPress={send} busy={busy} />
        </>
      )}
      <Button title="Back to login" kind="ghost" onPress={() => router.replace('/login')} />
      <Text style={{ color: C.steel, fontSize: 12 }}>This app is for investors. Agents and admins can use the website.</Text>
    </Screen>
  );
}

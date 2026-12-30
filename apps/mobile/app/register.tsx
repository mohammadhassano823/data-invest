import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { post } from '../src/api';
import { useAuth } from '../src/auth';
import { C } from '../src/theme';
import { Button, ErrorText, Field, H1, P, Screen } from '../src/ui';

export default function Register() {
  const { login } = useAuth();
  const [f, setF] = useState({ fullName: '', email: '', phone: '+60', password: '', confirmPassword: '', referralCode: '' });
  const [viaAgent, setViaAgent] = useState<'' | 'yes' | 'no'>('');
  const [agree, setAgree] = useState(false);
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'form' | 'code'>('form');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (v: string) => setF((o) => ({ ...o, [k]: v }));

  async function create() {
    setBusy(true); setError(null);
    try {
      await post('/auth/register', { ...f, referralCode: viaAgent === 'yes' ? f.referralCode.trim().toUpperCase() : undefined, noAgent: viaAgent === 'no' ? true : undefined, email: f.email.trim().toLowerCase(), country: 'MY', acceptTerms: agree, acceptPrivacy: agree, acceptRisk: agree });
      setStep('code');
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not create the account.'); } finally { setBusy(false); }
  }
  async function verify() {
    setBusy(true); setError(null);
    try {
      await post('/auth/verify-email', { email: f.email.trim().toLowerCase(), code });
      await login(f.email.trim().toLowerCase(), f.password);
    } catch (e) { setError(e instanceof Error ? e.message : 'That code did not work.'); } finally { setBusy(false); }
  }
  async function resend() {
    setError(null);
    try { await post('/auth/resend-otp', { email: f.email.trim().toLowerCase(), purpose: 'EMAIL_VERIFY' }); } catch (e) { setError(e instanceof Error ? e.message : 'Please wait a moment.'); }
  }

  if (step === 'code') {
    return (
      <Screen>
        <H1>Check your email</H1>
        <P dim>We sent a 6-digit code to {f.email}. Enter it below to confirm your email.</P>
        <Field label="6-digit code" value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={6} />
        <ErrorText>{error}</ErrorText>
        <Button title="Confirm and continue" onPress={verify} busy={busy} disabled={code.length !== 6} />
        <Button title="Send a new code" kind="ghost" onPress={resend} />
      </Screen>
    );
  }
  return (
    <Screen>
      <H1>Create your account</H1>
      <Field label="Full name (as on your ID)" value={f.fullName} onChangeText={set('fullName')} autoComplete="name" />
      <Field label="Email" value={f.email} onChangeText={set('email')} autoCapitalize="none" keyboardType="email-address" />
      <Text style={{ fontWeight: '700', color: C.navy }}>Did an agent refer you?</Text>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}><Button title="Yes, I have a code" kind={viaAgent === 'yes' ? 'primary' : 'ghost'} onPress={() => setViaAgent('yes')} /></View>
        <View style={{ flex: 1 }}><Button title="No agent" kind={viaAgent === 'no' ? 'primary' : 'ghost'} onPress={() => setViaAgent('no')} /></View>
      </View>
      {viaAgent === 'yes' ? <Field label="Registration code from your agent" value={f.referralCode} onChangeText={set('referralCode')} autoCapitalize="characters" /> : null}
      <Field label="Phone" value={f.phone} onChangeText={set('phone')} keyboardType="phone-pad" />
      <Field label="Password" value={f.password} onChangeText={set('password')} secureTextEntry />
      <Field label="Confirm password" value={f.confirmPassword} onChangeText={set('confirmPassword')} secureTextEntry />
      <Pressable onPress={() => setAgree(!agree)} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
        <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: C.royal, backgroundColor: agree ? C.royal : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
          {agree ? <Text style={{ color: '#fff', fontWeight: '900' }}>✓</Text> : null}
        </View>
        <Text style={{ flex: 1, color: C.ink, lineHeight: 20 }}>I accept the Terms, the Privacy Policy and the Risk Disclosure. I understand returns are not guaranteed.</Text>
      </Pressable>
      <ErrorText>{error}</ErrorText>
      <Button title="Create account" onPress={create} busy={busy} disabled={!agree || !f.fullName || !viaAgent || (viaAgent === 'yes' && !f.referralCode.trim()) || !f.email || !f.password} />
      <Button title="I already have an account" kind="ghost" onPress={() => router.replace('/login')} />
    </Screen>
  );
}

import { Stack, useLocalSearchParams } from 'expo-router';
import { Linking, Text, View } from 'react-native';
import { useEffect, useState } from 'react';
import { get } from '../../src/api';
import { C } from '../../src/theme';
import { Button, Card, ErrorText, H1, P, Screen } from '../../src/ui';

const ABOUT = [
  ['Who we are', 'DataNexaPro is an investment platform built around a data-centre business. You choose a plan, we put the money to work, and you are paid on a date that is fixed on day one.'],
  ['Why we are different', 'Investing should never feel like guessing. Every plan shows the full picture up front, and every number you see comes from our records, not from a sales page.'],
  ['Safety first', 'Your money and your information are protected by strict checks, locked records and a full history of important actions.'],
  ['Clear terms', 'Before you invest you see your amount, your profit, the total and the date. Those figures are saved and never change.'],
  ['Proof, not promises', 'Returns are paid from real profit that we record with proof. Projections are always labelled as projections.'],
  ['Real support', 'A real team answers your questions, every day.'],
];
const HOW = [
  ['1. Register', 'Create an account with your name, email and phone, and accept the terms, privacy policy and risk disclosure. Confirm your email with a code.'],
  ['2. Verify your identity (KYC)', 'Send your ID details, a photo of your ID and a selfie. We check them privately. This is needed before any money moves.'],
  ['3. Deposit', 'Pick a payment method, transfer to the bank account shown with your unique reference, then upload the receipt. We check the real bank account before adding the money to your wallet.'],
  ['4. Invest', 'Choose a plan, see the projected profit, dates and schedule, accept the terms, and confirm. A copy of the terms you accepted is saved and never changes.'],
  ['5. Maturity', 'On the maturity date shown in your investment, the return becomes due. Returns are paid only from real profit that we record with proof.'],
  ['6. Withdraw', 'Add a bank account in your own name, confirm it with a code, then ask for a withdrawal. We review it, send the transfer and show you the payment reference.'],
];
const FAQ: [string, [string, string][]][] = [
  ['Getting started', [
    ['How do I create an account?', 'Press Create account, enter your details and confirm your email with the code we send you. After that you complete a short identity check before you can invest.'],
    ['Who can invest?', 'Adults who pass our identity check. You may be asked for an ID document and a bank account in your own name.'],
    ['Is there a minimum amount?', 'Each plan shows its own amount. You always see the exact figure before you confirm.'],
  ]],
  ['Plans and returns', [
    ['How is my return calculated?', 'Before you confirm, the plan shows your amount, your profit, the total you will receive and the exact date. The same figures are saved in your account, so they never change later.'],
    ['When do I get my money back?', 'On the maturity date shown on your investment. The date is fixed when you invest.'],
    ['Are returns guaranteed?', 'No. Returns shown are projections. Real returns depend on the real profit the business earns, and we record that profit with proof before any return is paid.'],
    ['Can the plan terms change after I invest?', 'No. The terms you accepted are saved as a copy for your investment and cannot be edited.'],
  ]],
  ['Deposits and withdrawals', [
    ['How do I add money?', 'Go to Add money, choose a payment method and follow the steps. Your balance updates after the payment is confirmed.'],
    ['How do I withdraw?', 'Go to Withdraw, enter the amount and your bank details. Requests are reviewed by our team before they are paid.'],
    ['Why is my withdrawal pending?', 'Every withdrawal is checked by our team before it is released. This protects your money.'],
  ]],
  ['Security and privacy', [
    ['How is my account protected?', 'Strong passwords, login codes, locked sessions after too many attempts and a full record of important actions.'],
    ['Who can see my information?', 'Only you and authorised staff who need it to do their job. Every view by staff is recorded.'],
  ]],
];
const LEGAL: Record<string, string> = { risk: 'RISK_DISCLOSURE', privacy: 'PRIVACY', terms: 'TERMS' };
const TITLE: Record<string, string> = { about: 'About us', how: 'How it works', faq: 'FAQ', contact: 'Contact us', risk: 'Risk disclosure', privacy: 'Privacy policy', terms: 'Terms and conditions' };

function Sections({ rows }: { rows: string[][] }) {
  return <>{rows.map(([t, d]) => <Card key={t}><Text style={{ fontWeight: '800', color: C.navy, fontSize: 16 }}>{t}</Text><P>{d}</P></Card>)}</>;
}

function Faq() {
  const [live, setLive] = useState<{ id: string; category: string; question: string; answer: string }[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => { get('/public/faqs').then((r) => setLive(Array.isArray(r) && r.length ? r : null)).catch(() => setLive(null)); }, []);
  const groups: [string, [string, string][]][] = live
    ? [...new Set(live.map((f) => f.category))].map((c) => [c, live.filter((f) => f.category === c).map((f) => [f.question, f.answer] as [string, string])])
    : FAQ;
  return <>{groups.map(([g, items]) => (
    <View key={g} style={{ gap: 8 }}>
      <Text style={{ fontWeight: '800', color: C.navy, fontSize: 18, marginTop: 6 }}>{g}</Text>
      {items.map(([q, a]) => (
        <Card key={q}>
          <Text onPress={() => setOpen(open === q ? null : q)} style={{ fontWeight: '700', color: C.navy, fontSize: 15 }}>{open === q ? '▾ ' : '▸ '}{q}</Text>
          {open === q ? <P>{a}</P> : null}
        </Card>
      ))}
    </View>
  ))}</>;
}

function Contact() {
  const [c, setC] = useState<{ company?: { address?: string; email?: string; phone?: string; officeHours?: string } } | null>(null);
  useEffect(() => { get('/public/site').then(setC).catch(() => setC(null)); }, []);
  const co = c?.company;
  const rows = [['Email', co?.email], ['Phone', co?.phone], ['Address', co?.address], ['Office hours', co?.officeHours]].filter((r) => r[1]) as [string, string][];
  return <>
    <P>Questions about your account or a plan? Send us an email and we will answer. For anything urgent about your money, please include your investment reference.</P>
    {rows.map(([k, v]) => <Card key={k}><Text style={{ color: C.steel }}>{k}</Text><Text style={{ fontWeight: '700', color: C.navy, fontSize: 16 }}>{v}</Text></Card>)}
    {co?.email ? <Button title="Send an email" kind="gold" onPress={() => void Linking.openURL(`mailto:${co.email}`)} /> : null}
  </>;
}

function Legal({ type }: { type: string }) {
  const [doc, setDoc] = useState<{ title: string; text: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { get(`/public/legal/${type}`).then(setDoc).catch(() => setErr('This document is not available right now. Please try again later.')); }, [type]);
  return <>
    <ErrorText>{err}</ErrorText>
    {doc ? <Card><P>{doc.text}</P></Card> : err ? null : <P dim>Loading…</P>}
  </>;
}

export default function Info() {
  const { page } = useLocalSearchParams<{ page: string }>();
  const p = String(page);
  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: TITLE[p] ?? 'Information', headerTintColor: C.navy }} />
      <Screen>
        <H1>{TITLE[p] ?? 'Information'}</H1>
        {p === 'about' ? <Sections rows={ABOUT} /> : null}
        {p === 'how' ? <><Sections rows={HOW} /><P dim>Returns are projections and are not guaranteed. Investing involves risk, including loss of money.</P></> : null}
        {p === 'faq' ? <Faq /> : null}
        {p === 'contact' ? <Contact /> : null}
        {LEGAL[p] ? <Legal type={LEGAL[p]} /> : null}
      </Screen>
    </>
  );
}

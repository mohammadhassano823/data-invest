import { useLocalSearchParams, router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { post, rm } from '../../src/api';
import { C } from '../../src/theme';
import { useLoad } from '../../src/useLoad';
import { Button, Card, ErrorText, Field, H1, Loading, P, Row, Screen } from '../../src/ui';

type Plan = { id: string; versionId: string; name: string; description: string | null; minAmount: string; maxAmount: string; planTerms?: string; riskDisclosure?: string };
type Preview = { amount: string; totalProfit: string; totalReturn: string; startDate: string; maturityDate: string; totalDays: number };

export default function PlanDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const plan = useLoad<Plan>(`/plans/${id}`);
  const [amount, setAmount] = useState('');
  const [pv, setPv] = useState<Preview | null>(null);
  const [agree, setAgree] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (plan.busy && !plan.data) return <Loading />;
  const p = plan.data;
  if (!p) return <Screen><ErrorText>{plan.error ?? 'Plan not found.'}</ErrorText></Screen>;

  async function preview() {
    setBusy(true); setError(null); setPv(null);
    try { setPv(await post(`/plans/${p!.id}/preview`, { amount })); } catch (e) { setError(e instanceof Error ? e.message : 'Could not calculate.'); } finally { setBusy(false); }
  }
  async function confirm() {
    setBusy(true); setError(null);
    try {
      await post('/investor/investments', { planId: p!.id, planVersionId: p!.versionId, amount, acceptTerms: true }, true);
      Alert.alert('Request sent', 'Your investment request is under review. The money is held in your wallet until it is approved.');
      router.replace('/investments');
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not send the request.'); } finally { setBusy(false); }
  }

  return (
    <Screen>
      <H1>{p.name}</H1>
      {p.description ? <P dim>{p.description}</P> : null}
      <Field label={`Amount in RM (${rm(p.minAmount)} – ${rm(p.maxAmount)})`} value={amount} onChangeText={(v) => { setAmount(v.replace(/[^0-9.]/g, '')); setPv(null); }} keyboardType="decimal-pad" />
      {!pv ? <Button title="Show my return" onPress={preview} busy={busy} disabled={!amount} /> : null}
      {pv ? (
        <Card>
          <Row a="You invest" b={rm(pv.amount)} />
          <Row a="Profit" b={rm(pv.totalProfit)} />
          <Row a="Total you receive" b={rm(pv.totalReturn)} bold />
          <Row a="Starts" b={pv.startDate} />
          <Row a="Paid on" b={pv.maturityDate} />
          <P dim>These figures are saved when you confirm and cannot change later. Returns are paid from recorded real profit and are not guaranteed.</P>
        </Card>
      ) : null}
      {pv ? (
        <>
          <Pressable onPress={() => setAgree(!agree)} style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: C.royal, backgroundColor: agree ? C.royal : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
              {agree ? <Text style={{ color: '#fff', fontWeight: '900' }}>✓</Text> : null}
            </View>
            <Text style={{ flex: 1, lineHeight: 20 }}>I have read and accept the plan terms and the risk disclosure.</Text>
          </Pressable>
          <Button title="Confirm investment" kind="gold" onPress={confirm} busy={busy} disabled={!agree} />
        </>
      ) : null}
      <ErrorText>{error}</ErrorText>
    </Screen>
  );
}

import { router } from 'expo-router';
import { Text, View } from 'react-native';
import { rm } from '../../src/api';
import { useAuth } from '../../src/auth';
import { C, R } from '../../src/theme';
import { useLoad } from '../../src/useLoad';
import { Button, Card, ErrorText, H1, P, Row, Screen } from '../../src/ui';

type Wallet = { available: string; reserved: string; invested: string; total: string };

export default function Home() {
  const { me } = useAuth();
  const w = useLoad<Wallet>('/investor/wallet');
  return (
    <Screen>
      <H1>Hello{me?.investor?.fullName ? `, ${me.investor.fullName.split(' ')[0]}` : ''}</H1>
      {me?.investor?.kycStatus && me.investor.kycStatus !== 'APPROVED' ? (
        <Card style={{ backgroundColor: C.warm, borderColor: C.gold }}>
          <Text style={{ fontWeight: '700', color: C.navy }}>Identity check needed</Text>
          <P>You need to complete identity verification before you can deposit or invest.</P>
          <Button title="Verify my identity" onPress={() => router.push('/kyc')} />
        </Card>
      ) : null}
      <View style={{ backgroundColor: C.navy, borderRadius: R.card, padding: 20, gap: 4 }}>
        <Text style={{ color: '#B8C7E0' }}>Total balance</Text>
        <Text style={{ color: C.gold, fontSize: 32, fontWeight: '900' }}>{w.data ? rm(w.data.total) : '—'}</Text>
      </View>
      {w.data ? (
        <Card>
          <Row a="Available" b={rm(w.data.available)} />
          <Row a="On hold for requests" b={rm(w.data.reserved)} />
          <Row a="Invested" b={rm(w.data.invested)} />
        </Card>
      ) : null}
      <ErrorText>{w.error}</ErrorText>
      <Button title="See investment plans" kind="gold" onPress={() => router.push('/plans')} />
    </Screen>
  );
}

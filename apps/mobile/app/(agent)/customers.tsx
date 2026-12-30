import { useState } from 'react';
import { rm } from '../../src/api';
import { useLoad } from '../../src/useLoad';
import { Badge, Card, ErrorText, Field, H1, P, Row, Screen } from '../../src/ui';

type R = { id: string; name: string; email: string; phone: string; joined: string; kycStatus: string; investments: number; invested: string; profitReceived: string; netResult: string };

export default function Customers() {
  const [q, setQ] = useState('');
  const l = useLoad<R[]>(`/agent/investors${q.trim() ? `?search=${encodeURIComponent(q.trim())}` : ''}`);
  return (
    <Screen>
      <H1>My customers</H1>
      <Field label="Search by name" value={q} onChangeText={setQ} autoCapitalize="none" />
      <ErrorText>{l.error}</ErrorText>
      {l.data?.length === 0 ? <P dim>No customers found.</P> : null}
      {l.data?.map((c) => (
        <Card key={c.id}>
          <Row a={c.name} b={c.kycStatus} bold />
          <Row a="Email" b={c.email} />
          <Row a="Investments" b={String(c.investments)} />
          <Row a="Invested" b={rm(c.invested)} />
          <Row a="Profit received" b={rm(c.profitReceived)} />
          <Badge text={`Joined ${new Date(c.joined).toLocaleDateString('en-GB')}`} />
        </Card>
      ))}
    </Screen>
  );
}

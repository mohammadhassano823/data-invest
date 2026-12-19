import { useState } from 'react';
import { Text, View } from 'react-native';
import { pickPhoto } from './pick';
import type { Picked } from './api';
import { C } from './theme';
import { Button } from './ui';

/** A small block to attach one photo (camera or gallery). */
export function PhotoField({ label, value, onChange }: { label: string; value: Picked | null; onChange: (p: Picked | null) => void }) {
  const [err, setErr] = useState<string | null>(null);
  async function go(camera: boolean) { setErr(null); try { const p = await pickPhoto(camera); if (p) onChange(p); } catch (e) { setErr(e instanceof Error ? e.message : 'Could not open the photo.'); } }
  return (
    <View style={{ gap: 8 }}>
      <Text style={{ fontWeight: '600', color: C.navy }}>{label}</Text>
      <Text style={{ color: value ? C.ok : C.steel }}>{value ? '✓ Photo added' : 'No photo yet'}</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button title="Take photo" kind="ghost" onPress={() => go(true)} style={{ flex: 1 }} />
        <Button title="Choose photo" kind="ghost" onPress={() => go(false)} style={{ flex: 1 }} />
      </View>
      {err ? <Text style={{ color: C.danger }}>{err}</Text> : null}
    </View>
  );
}

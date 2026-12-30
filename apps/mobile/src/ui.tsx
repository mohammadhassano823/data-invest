import { useState, type ReactNode } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { C, R } from './theme';

export function Screen({ children, scroll = true, pad = true }: { children: ReactNode; scroll?: boolean; pad?: boolean }) {
  const inner = <View style={pad ? { padding: 20, gap: 14 } : undefined}>{children}</View>;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        {scroll ? <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ paddingBottom: 120 }}>{inner}</ScrollView> : inner}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export const H1 = ({ children }: { children: ReactNode }) => <Text style={{ fontSize: 26, fontWeight: '800', color: C.navy }}>{children}</Text>;
export const P = ({ children, dim = false }: { children: ReactNode; dim?: boolean }) => <Text style={{ fontSize: 15, lineHeight: 22, color: dim ? C.steel : C.ink }}>{children}</Text>;

export function Button({ title, onPress, kind = 'primary', busy = false, disabled = false, style, textColor }: { title: string; onPress: () => void; kind?: 'primary' | 'gold' | 'ghost'; busy?: boolean; disabled?: boolean; style?: ViewStyle; textColor?: string }) {
  const bg = kind === 'primary' ? C.royal : kind === 'gold' ? C.gold : 'transparent';
  const fg = textColor ?? (kind === 'gold' ? C.navy : kind === 'ghost' ? C.royal : C.white);
  return (
    <Pressable accessibilityRole="button" disabled={busy || disabled} onPress={onPress}
      style={[{ backgroundColor: bg, borderRadius: 14, paddingVertical: 16, alignItems: 'center', opacity: busy || disabled ? 0.6 : 1, borderWidth: kind === 'ghost' ? 1 : 0, borderColor: C.line }, kind === 'gold' ? { shadowColor: '#F59E0B', shadowOpacity: 0.35, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 4 } : null, style]}>
      {busy ? <ActivityIndicator color={fg} /> : <Text style={{ color: fg, fontWeight: '700', fontSize: 16 }}>{title}</Text>}
    </Pressable>
  );
}

export function Field({ label, error, ...rest }: TextInputProps & { label: string; error?: string }) {
  const [focus, setFocus] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ fontWeight: '600', color: C.navy }}>{label}</Text>
      <TextInput {...rest} onFocus={() => setFocus(true)} onBlur={() => setFocus(false)} placeholderTextColor="#94A3B8"
        style={{ backgroundColor: C.white, borderWidth: 1.5, borderColor: error ? C.danger : focus ? C.electric : C.line, borderRadius: R.btn, paddingHorizontal: 16, paddingVertical: 14, fontSize: 16, color: C.ink }} />
      {error ? <Text style={{ color: C.danger, fontSize: 13 }}>{error}</Text> : null}
    </View>
  );
}

export const Card = ({ children, style }: { children: ReactNode; style?: ViewStyle }) => (
  <View style={[{ backgroundColor: C.white, borderRadius: 18, padding: 16, gap: 8, borderWidth: 1, borderColor: C.line, shadowColor: '#071B3D', shadowOpacity: 0.06, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 2 }, style]}>{children}</View>
);

export const ErrorText = ({ children }: { children?: string | null }) => (children ? <Text style={{ color: C.danger, fontSize: 14 }}>{children}</Text> : null);

export function Row({ a, b, bold = false }: { a: string; b: string; bold?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      <Text style={{ color: C.steel }}>{a}</Text>
      <Text style={{ color: C.ink, fontWeight: bold ? '800' : '600' }}>{b}</Text>
    </View>
  );
}

export function Badge({ text }: { text: string }) {
  const done = ['ACTIVE', 'COMPLETED', 'APPROVED', 'PAID', 'VERIFIED'].includes(text);
  const bad = ['REJECTED', 'CANCELLED', 'FAILED'].includes(text);
  return (
    <View style={{ alignSelf: 'flex-start', backgroundColor: bad ? '#FEE4E2' : done ? '#D1FADF' : C.warm, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 3 }}>
      <Text style={{ fontSize: 12, fontWeight: '700', color: bad ? C.danger : done ? C.ok : '#92400E' }}>{text.replace(/_/g, ' ')}</Text>
    </View>
  );
}

export const styles = StyleSheet.create({ center: { flex: 1, alignItems: 'center', justifyContent: 'center' } });
export const Loading = () => <View style={styles.center}><ActivityIndicator size="large" color={C.royal} /></View>;

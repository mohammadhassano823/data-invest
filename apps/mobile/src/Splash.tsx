import { useEffect, useRef } from 'react';
import { Animated, Image, Text, View } from 'react-native';
import { C } from './theme';

/** Opening screen: the logo fades in, then the app shows. The logo comes from assets/logo.png. */
export default function Splash({ onDone }: { onDone: () => void }) {
  const o = useRef(new Animated.Value(0)).current;
  const s = useRef(new Animated.Value(0.85)).current;
  useEffect(() => {
    Animated.parallel([Animated.timing(o, { toValue: 1, duration: 700, useNativeDriver: true }), Animated.spring(s, { toValue: 1, useNativeDriver: true })]).start();
    const t = setTimeout(onDone, 1900);
    return () => clearTimeout(t);
  }, [o, s, onDone]);
  return (
    <View style={{ flex: 1, backgroundColor: C.navy, alignItems: 'center', justifyContent: 'center', gap: 18 }}>
      <Animated.View style={{ opacity: o, transform: [{ scale: s }], alignItems: 'center', gap: 16 }}>
        <Image source={require('../assets/logo.png')} style={{ width: 190, height: 190 }} resizeMode="contain" />
        <Text style={{ color: C.white, fontSize: 28, fontWeight: '800', letterSpacing: 0.5 }}>Data<Text style={{ color: C.gold }}>Nexa</Text>Pro</Text>
        <Text style={{ color: '#8FA3C4', fontSize: 14 }}>Investment, in plain sight</Text>
      </Animated.View>
    </View>
  );
}

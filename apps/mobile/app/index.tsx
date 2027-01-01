import { router } from 'expo-router';
import { ImageBackground, Text, View } from 'react-native';
import { useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { C } from '../src/theme';
import { Button } from '../src/ui';

export default function Welcome() {
  const [dash, setDash] = useState(false);
  return (
    <View style={{ flex: 1, backgroundColor: C.navy }}>
      <ImageBackground source={require('../assets/welcome.jpg')} resizeMode="cover" style={{ flex: 1 }} imageStyle={{ opacity: 0.55 }}>
        <SafeAreaView style={{ flex: 1 }}>
          <View style={{ flex: 1, justifyContent: 'flex-end', padding: 24, gap: 12, backgroundColor: 'rgba(7,27,61,0.35)' }}>
            <View style={{ alignItems: 'center', marginBottom: 8, gap: 6 }}>
              <View style={{ backgroundColor: C.gold, borderRadius: 16, width: 64, height: 64, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: C.navy, fontWeight: '900', fontSize: 26 }}>DI</Text>
              </View>
              <Text style={{ color: C.white, fontSize: 34, fontWeight: '900' }}>DataNexaPro</Text>
              <Text style={{ color: '#DCE6F7', fontSize: 16, textAlign: 'center' }}>Invest in a data centre business.{'\n'}See every term before you confirm.</Text>
            </View>
            <Button title="Get Started" kind="gold" onPress={() => router.push('/register')} />
            <Button title="I already have an account" kind="ghost" textColor={C.white} onPress={() => router.push('/login')} style={{ borderColor: '#9FB3D6' }} />
            <Text onPress={() => setDash(!dash)} style={{ color: C.gold, fontWeight: '700', textAlign: 'center', paddingVertical: 6 }}>{dash ? 'Dashboards ▴' : 'Dashboards ▾'}</Text>
            {dash ? <View style={{ flexDirection: 'row', gap: 8 }}>
              {[['Investor', 'investor'], ['Agent', 'agent'], ['Super Admin', 'admin']].map(([l, k]) => (
                <View key={k} style={{ flex: 1 }}><Button title={l} kind="ghost" textColor={C.white} onPress={() => router.push(`/login?as=${k}` as never)} style={{ borderColor: '#9FB3D6', paddingVertical: 12 }} /></View>
              ))}
            </View> : null}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' }}>
              {[['About', 'about'], ['How it works', 'how'], ['FAQ', 'faq'], ['Contact', 'contact'], ['Risk notice', 'risk']].map(([l, k]) => (
                <Text key={k} onPress={() => router.push(`/info/${k}` as never)} style={{ color: '#DCE6F7', fontWeight: '600', fontSize: 13, paddingHorizontal: 8, paddingVertical: 5 }}>{l}</Text>
              ))}
            </View>
            <Text style={{ color: '#9FB3D6', fontSize: 11, textAlign: 'center' }}>Returns are not guaranteed. Please read the risk notice before investing.</Text>
          </View>
        </SafeAreaView>
      </ImageBackground>
    </View>
  );
}

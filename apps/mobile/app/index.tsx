import { router } from 'expo-router';
import { Image, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { C } from '../src/theme';
import { Button } from '../src/ui';

export default function Welcome() {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.navy }}>
      <View style={{ flex: 1, padding: 28, justifyContent: 'space-between' }}>
        <View style={{ marginTop: 60, gap: 14 }}>
          <Image source={require('../assets/logo.png')} style={{ width: 72, height: 72 }} resizeMode="contain" />
          <Text style={{ color: C.gold, fontSize: 34, fontWeight: '900' }}>DataInvest</Text>
          <Text style={{ color: C.white, fontSize: 26, fontWeight: '800', lineHeight: 34 }}>Invest in a data centre business. See every term before you confirm.</Text>
          <Text style={{ color: '#B8C7E0', fontSize: 16, lineHeight: 24 }}>You see your amount, the total and the exact date first. Any profit is paid only from the business's recorded real profit, and it can be lower than expected or nil.</Text>
        </View>
        <View style={{ gap: 12 }}>
          <Button title="Create account" kind="gold" onPress={() => router.push('/register')} />
          <Button title="Log in" kind="ghost" onPress={() => router.push('/login')} style={{ borderColor: '#2F4A78' }} />
          <Text style={{ color: '#8FA3C4', fontSize: 12, textAlign: 'center' }}>Returns are not guaranteed. Please read the risk notice before investing.</Text>
        </View>
      </View>
    </SafeAreaView>
  );
}

import { Tabs } from 'expo-router';
import { Text } from 'react-native';
import { C } from '../../src/theme';

const icon = (g: string) => ({ focused }: { focused: boolean }) => <Text style={{ fontSize: 20, opacity: focused ? 1 : 0.5 }}>{g}</Text>;

export default function TabsLayout() {
  return (
    <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: C.royal, tabBarInactiveTintColor: C.steel, tabBarStyle: { backgroundColor: C.white } }}>
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: icon('🏠') }} />
      <Tabs.Screen name="plans" options={{ title: 'Plans', tabBarIcon: icon('📈') }} />
      <Tabs.Screen name="investments" options={{ title: 'My investments', tabBarIcon: icon('💼') }} />
      <Tabs.Screen name="wallet" options={{ title: 'Wallet', tabBarIcon: icon('👛') }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile', tabBarIcon: icon('👤') }} />
    </Tabs>
  );
}

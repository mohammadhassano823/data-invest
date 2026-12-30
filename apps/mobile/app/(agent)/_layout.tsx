import { Tabs } from 'expo-router';
import { Text } from 'react-native';
import { C } from '../../src/theme';

const icon = (g: string) => ({ focused }: { focused: boolean }) => <Text style={{ fontSize: 20, opacity: focused ? 1 : 0.5 }}>{g}</Text>;

export default function AgentTabs() {
  return (
    <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: C.royal, tabBarInactiveTintColor: C.steel, tabBarStyle: { backgroundColor: C.white } }}>
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: icon('🏠') }} />
      <Tabs.Screen name="customers" options={{ title: 'Customers', tabBarIcon: icon('👥') }} />
      <Tabs.Screen name="commissions" options={{ title: 'Commission', tabBarIcon: icon('💰') }} />
      <Tabs.Screen name="team" options={{ title: 'Team', tabBarIcon: icon('🤝') }} />
      <Tabs.Screen name="account" options={{ title: 'Account', tabBarIcon: icon('👤') }} />
    </Tabs>
  );
}

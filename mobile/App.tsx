import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { NavigationContainer, NavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Notifications from 'expo-notifications';

import { AppProvider, useApp } from './src/context/AppContext';
import { COLORS, SHADOWS } from './src/theme/tokens';
import { SplashIntroScreen } from './src/screens/SplashIntroScreen';
import { AuthScreen } from './src/screens/AuthScreen';
import { OnboardingScreen } from './src/screens/OnboardingScreen';
import { BankStatementScreen } from './src/screens/BankStatementScreen';
import { DashboardScreen } from './src/screens/DashboardScreen';
import { TransactionsScreen } from './src/screens/TransactionsScreen';
import { BudgetGoalsScreen } from './src/screens/BudgetGoalsScreen';
import { NemoChatScreen } from './src/screens/NemoChatScreen';
import { NotificationsScreen } from './src/screens/NotificationsScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';

const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();

function MainTabs() {
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: COLORS.turquoiseDeep,
        tabBarInactiveTintColor: COLORS.inkSoft,
        tabBarStyle: {
          backgroundColor: COLORS.card,
          borderTopColor: COLORS.line,
          height: 64,
          paddingBottom: 8,
          paddingTop: 6,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '800',
        },
        tabBarIcon: ({ color, size, focused }) => {
          let iconName: any = 'home-outline';
          if (route.name === 'Home') iconName = focused ? 'home' : 'home-outline';
          else if (route.name === 'Activity') iconName = focused ? 'swap-vertical' : 'swap-vertical-outline';
          else if (route.name === 'NemoChat') iconName = focused ? 'sparkles' : 'sparkles-outline';
          else if (route.name === 'Budget') iconName = focused ? 'pie-chart' : 'pie-chart-outline';
          else if (route.name === 'Settings') iconName = focused ? 'settings' : 'settings-outline';
          return <Ionicons name={iconName} size={size} color={color} />;
        },
      })}
    >
      <Tab.Screen name="Home" component={DashboardScreen} options={{ title: 'Dashboard' }} />
      <Tab.Screen name="Activity" component={TransactionsScreen} options={{ title: 'Activity' }} />
      <Tab.Screen name="NemoChat" component={NemoChatScreen} options={{ title: 'Nemo AI' }} />
      <Tab.Screen name="Budget" component={BudgetGoalsScreen} options={{ title: 'Budgets' }} />
      <Tab.Screen name="Settings" component={SettingsScreen} options={{ title: 'Settings' }} />
    </Tab.Navigator>
  );
}

function RootNavigator() {
  const { booting, user, onboardingCompleted, inAppBanner, dismissBanner } = useApp();
  const [showSplash, setShowSplash] = useState(true);
  const navRef = useRef<NavigationContainerRef<any>>(null);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      const target = response.notification.request.content.data?.targetScreen;
      if (target === 'BudgetGoals') navRef.current?.navigate('MainTabs', { screen: 'Budget' });
      else if (target === 'Onboarding') navRef.current?.navigate('EditOnboarding');
      else navRef.current?.navigate('MainTabs', { screen: 'Home' });
    });
    return () => sub.remove();
  }, []);

  if (booting) {
    return (
      <View style={styles.bootWrap}>
        <ActivityIndicator size="large" color={COLORS.turquoise} />
        <Text style={styles.bootText}>Waking up Nemo...</Text>
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <NavigationContainer ref={navRef}>
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          {!user ? (
            showSplash ? (
              <Stack.Screen name="SplashIntro">
                {() => <SplashIntroScreen onContinue={() => setShowSplash(false)} />}
              </Stack.Screen>
            ) : (
              <Stack.Screen name="Auth">
                {() => <AuthScreen onBack={() => setShowSplash(true)} />}
              </Stack.Screen>
            )
          ) : !onboardingCompleted ? (
            <>
              <Stack.Screen name="Onboarding">
                {(props) => <OnboardingScreen {...props} />}
              </Stack.Screen>
              <Stack.Screen name="BankStatement" component={BankStatementScreen} />
            </>
          ) : (
            <>
              <Stack.Screen name="MainTabs" component={MainTabs} />
              <Stack.Screen name="BankStatement" component={BankStatementScreen} />
              <Stack.Screen name="Notifications" component={NotificationsScreen} />
              <Stack.Screen name="EditOnboarding">
                {(props) => <OnboardingScreen {...props} isEditing />}
              </Stack.Screen>
            </>
          )}
        </Stack.Navigator>
      </NavigationContainer>

      {inAppBanner && (
        <Pressable
          onPress={() => {
            const target = inAppBanner.targetScreen;
            dismissBanner();
            if (target === 'BudgetGoals') navRef.current?.navigate('MainTabs', { screen: 'Budget' });
            else navRef.current?.navigate('Notifications');
          }}
          style={[styles.banner, SHADOWS.card]}
        >
          <Ionicons name="notifications" size={20} color={COLORS.turquoiseDeep} />
          <View style={{ flex: 1 }}>
            <Text style={styles.bannerTitle}>{inAppBanner.title}</Text>
            <Text style={styles.bannerBody} numberOfLines={2}>
              {inAppBanner.body}
            </Text>
          </View>
          <Pressable onPress={dismissBanner} hitSlop={8}>
            <Ionicons name="close" size={18} color={COLORS.inkMuted} />
          </Pressable>
        </Pressable>
      )}
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AppProvider>
        <RootNavigator />
      </AppProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  bootWrap: {
    flex: 1,
    backgroundColor: COLORS.paper,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  bootText: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.turquoiseDeep,
  },
  banner: {
    position: 'absolute',
    top: 48,
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.card,
    borderWidth: 1.5,
    borderColor: COLORS.turquoise,
    borderRadius: 18,
    padding: 14,
  },
  bannerTitle: { fontSize: 13.5, fontWeight: '900', color: COLORS.ink },
  bannerBody: { fontSize: 12, color: COLORS.inkMuted, marginTop: 1 },
});

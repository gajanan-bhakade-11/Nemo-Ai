import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../services/api';
import { COLORS, RADII, SHADOWS } from '../theme/tokens';

export const NotificationsScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const { notifications, refreshNotifications, triggerLocalNotification } = useApp();

  const handleTap = async (item: any) => {
    await apiRequest(`/notifications/${item.id}/read`, { method: 'PUT' });
    await refreshNotifications();
    if (item.target_screen === 'BudgetGoals') navigation.navigate('MainTabs', { screen: 'Budget' });
    else if (item.target_screen === 'Onboarding') navigation.navigate('EditOnboarding');
    else navigation.navigate('MainTabs', { screen: 'Home' });
  };

  const handleTest = async () => {
    const res = await apiRequest<{ notification: any }>('/notifications/test', { method: 'POST', body: {} });
    await refreshNotifications();
    await triggerLocalNotification(
      res.notification.title,
      res.notification.body,
      res.notification.target_screen
    );
  };

  const handleReadAll = async () => {
    await apiRequest('/notifications/read-all', { method: 'PUT' });
    await refreshNotifications();
  };

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.topBar}>
        <Pressable onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={20} color={COLORS.ink} />
        </Pressable>
        <Text style={styles.title}>Reminders & Alerts</Text>
        <Pressable onPress={handleReadAll}>
          <Text style={styles.readAll}>Mark read</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.list}>
        <Pressable onPress={handleTest} style={styles.testBtn}>
          <Ionicons name="notifications-outline" size={18} color={COLORS.turquoiseDeep} />
          <Text style={styles.testText}>Send Instant Budget Check-in Reminder</Text>
        </Pressable>

        {notifications.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>You&apos;re all caught up</Text>
            <Text style={styles.emptySub}>
              Budget reminders, spending limit alerts, and goal celebrations will appear here.
            </Text>
          </View>
        ) : (
          notifications.map((n) => (
            <Pressable
              key={n.id}
              onPress={() => handleTap(n)}
              style={[styles.card, SHADOWS.card, !n.read && styles.unreadCard]}
            >
              <View style={styles.iconBox}>
                <Ionicons
                  name={
                    n.type === 'spending_alert'
                      ? 'warning-outline'
                      : n.type === 'goal_celebration'
                      ? 'trophy-outline'
                      : 'sparkles-outline'
                  }
                  size={20}
                  color={n.type === 'spending_alert' ? COLORS.danger : COLORS.turquoiseDeep}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle}>{n.title}</Text>
                <Text style={styles.cardBody}>{n.body}</Text>
                <Text style={styles.tapHint}>Tap to open relevant screen →</Text>
              </View>
              {!n.read && <View style={styles.dot} />}
            </Pressable>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.paper },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 17, fontWeight: '900', color: COLORS.ink },
  readAll: { fontSize: 13, fontWeight: '800', color: COLORS.turquoiseDeep },
  list: { paddingHorizontal: 18, gap: 12, paddingBottom: 32 },
  testBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.mintSoft,
    borderWidth: 1,
    borderColor: COLORS.turquoise,
    borderRadius: RADII.pill,
    paddingVertical: 12,
  },
  testText: { fontSize: 13.5, fontWeight: '800', color: COLORS.turquoiseDeep },
  emptyBox: {
    backgroundColor: COLORS.card,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.line,
    padding: 24,
    alignItems: 'center',
    gap: 6,
  },
  emptyTitle: { fontSize: 16, fontWeight: '900', color: COLORS.ink },
  emptySub: { fontSize: 13, color: COLORS.inkMuted, textAlign: 'center' },
  card: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    backgroundColor: COLORS.card,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.line,
    padding: 14,
  },
  unreadCard: { borderColor: COLORS.turquoise, backgroundColor: '#F8FFFE' },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: COLORS.mintSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: { fontSize: 14.5, fontWeight: '900', color: COLORS.ink },
  cardBody: { fontSize: 13, lineHeight: 18, color: COLORS.inkMuted, marginTop: 2 },
  tapHint: { fontSize: 11.5, fontWeight: '800', color: COLORS.turquoiseDeep, marginTop: 5 },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: COLORS.turquoise, marginTop: 4 },
});

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { apiRequest, getAuthToken, setAuthToken } from '../services/api';
import { AppNotification, DashboardSnapshot, NotificationPreferences, User } from '../types/finance';

if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
}

interface AppContextValue {
  booting: boolean;
  user: User | null;
  onboardingCompleted: boolean;
  snapshot: DashboardSnapshot | null;
  notifications: AppNotification[];
  notifPrefs: NotificationPreferences | null;
  inAppBanner: { title: string; body: string; targetScreen?: string } | null;
  dismissBanner: () => void;
  showBanner: (title: string, body: string, targetScreen?: string) => void;
  login: (email: string, password: string) => Promise<void>;
  signup: (name: string, email: string, password: string) => Promise<void>;
  loginDemo: () => Promise<void>;
  logout: () => Promise<void>;
  refreshDashboard: () => Promise<DashboardSnapshot | null>;
  refreshNotifications: () => Promise<void>;
  updateNotifPrefs: (patch: Partial<NotificationPreferences>) => Promise<void>;
  triggerLocalNotification: (title: string, body: string, targetScreen?: string) => Promise<void>;
  setOnboardingCompleted: (val: boolean) => void;
  setUser: (u: User | null) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [onboardingCompleted, setOnboardingCompleted] = useState(false);
  const [snapshot, setSnapshot] = useState<DashboardSnapshot | null>(null);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [notifPrefs, setNotifPrefs] = useState<NotificationPreferences | null>(null);
  const [inAppBanner, setInAppBanner] = useState<{ title: string; body: string; targetScreen?: string } | null>(null);

  const dismissBanner = useCallback(() => setInAppBanner(null), []);
  const showBanner = useCallback((title: string, body: string, targetScreen = 'Dashboard') => {
    setInAppBanner({ title, body, targetScreen });
  }, []);

  const refreshDashboard = useCallback(async () => {
    try {
      const data = await apiRequest<DashboardSnapshot>('/dashboard');
      setSnapshot(data);
      if (data.profile) {
        setOnboardingCompleted(Boolean(data.profile.onboarding_completed));
      }
      return data;
    } catch {
      return null;
    }
  }, []);

  const refreshNotifications = useCallback(async () => {
    try {
      const [listRes, prefsRes] = await Promise.all([
        apiRequest<{ notifications: AppNotification[] }>('/notifications'),
        apiRequest<{ preferences: NotificationPreferences }>('/notifications/preferences'),
      ]);
      setNotifications(listRes.notifications || []);
      setNotifPrefs(prefsRes.preferences);
    } catch {
      // Ignore if offline
    }
  }, []);

  const scheduleNativeReminders = useCallback(async (prefs: NotificationPreferences) => {
    if (Platform.OS === 'web') return;
    try {
      const { status } = await Notifications.requestPermissionsAsync();
      if (status !== 'granted') return;
      await Notifications.cancelAllScheduledNotificationsAsync();

      if (prefs.budget_reminders) {
        await Notifications.scheduleNotificationAsync({
          content: {
            title: 'Nemo Monthly Budget Check-in',
            body: 'Take 30 seconds to review your monthly spending and remaining balance.',
            data: { targetScreen: 'BudgetGoals' },
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DAILY,
            hour: prefs.reminder_hour ?? 9,
            minute: prefs.reminder_minute ?? 0,
          },
        });
      }
    } catch {
      // Safe fallback in Expo Go / simulators
    }
  }, []);

  const triggerLocalNotification = useCallback(
    async (title: string, body: string, targetScreen = 'Dashboard') => {
      showBanner(title, body, targetScreen);
      if (Platform.OS !== 'web') {
        try {
          await Notifications.scheduleNotificationAsync({
            content: { title, body, data: { targetScreen } },
            trigger: null,
          });
        } catch {}
      }
    },
    [showBanner]
  );

  const updateNotifPrefs = useCallback(
    async (patch: Partial<NotificationPreferences>) => {
      const res = await apiRequest<{ preferences: NotificationPreferences }>('/notifications/preferences', {
        method: 'PUT',
        body: patch,
      });
      setNotifPrefs(res.preferences);
      await scheduleNativeReminders(res.preferences);
    },
    [scheduleNativeReminders]
  );

  useEffect(() => {
    (async () => {
      try {
        const token = await getAuthToken();
        if (token) {
          const me = await apiRequest<{ user: User; onboardingCompleted: boolean }>('/auth/me');
          setUser(me.user);
          setOnboardingCompleted(Boolean(me.onboardingCompleted));
          await Promise.all([refreshDashboard(), refreshNotifications()]);
        }
      } catch {
        await setAuthToken(null);
      } finally {
        setBooting(false);
      }
    })();
  }, [refreshDashboard, refreshNotifications]);

  const login = async (email: string, password: string) => {
    const res = await apiRequest<{ token: string; user: User; onboardingCompleted: boolean }>('/auth/login', {
      method: 'POST',
      body: { email, password },
    });
    await setAuthToken(res.token);
    setUser(res.user);
    setOnboardingCompleted(Boolean(res.onboardingCompleted));
    await Promise.all([refreshDashboard(), refreshNotifications()]);
  };

  const signup = async (name: string, email: string, password: string) => {
    const res = await apiRequest<{ token: string; user: User; onboardingCompleted: boolean }>('/auth/signup', {
      method: 'POST',
      body: { name, email, password },
    });
    await setAuthToken(res.token);
    setUser(res.user);
    setOnboardingCompleted(false);
    await Promise.all([refreshDashboard(), refreshNotifications()]);
  };

  const loginDemo = async () => {
    const res = await apiRequest<{ token: string; user: User; onboardingCompleted: boolean }>('/auth/demo', {
      method: 'POST',
      body: {},
    });
    await setAuthToken(res.token);
    setUser(res.user);
    setOnboardingCompleted(true);
    await Promise.all([refreshDashboard(), refreshNotifications()]);
  };

  const logout = async () => {
    await setAuthToken(null);
    setUser(null);
    setSnapshot(null);
    setNotifications([]);
    setOnboardingCompleted(false);
  };

  return (
    <AppContext.Provider
      value={{
        booting,
        user,
        onboardingCompleted,
        snapshot,
        notifications,
        notifPrefs,
        inAppBanner,
        dismissBanner,
        showBanner,
        login,
        signup,
        loginDemo,
        logout,
        refreshDashboard,
        refreshNotifications,
        updateNotifPrefs,
        triggerLocalNotification,
        setOnboardingCompleted,
        setUser,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}

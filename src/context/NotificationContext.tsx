import React, { createContext, useContext, useEffect, useState } from 'react';
import { collection, query, where, onSnapshot, doc, setDoc, deleteDoc } from 'firebase/firestore';
import { db, getFcmToken, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from './AuthContext';
import { NotificationItem } from '../types';
import { DEMO_NOTIFICATIONS } from '../lib/demoData';
import { apiFetch } from '../lib/apiClient';

export interface NotificationConfigStatus {
  serviceAccountConfigured: boolean;
  fcmConfigured: boolean;
  vapidKeyConfigured: boolean;
  vapidPublicKey?: string;
}

interface NotificationContextType {
  notifications: NotificationItem[];
  unreadCount: number;
  loading: boolean;
  permissionStatus: NotificationPermission | 'unsupported';
  configStatus: NotificationConfigStatus;
  fcmToken: string | null;
  isPushSupported: boolean;
  requestBrowserPermission: () => Promise<boolean>;
  enableNotifications: () => Promise<{ success: boolean; message: string }>;
  unregisterCurrentDeviceToken: () => Promise<void>;
  sendTestNotification: () => Promise<{ success: boolean; message: string }>;
  markAsRead: (id: string) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  clearNotification: (id: string) => Promise<void>;
}

const NotificationContext = createContext<NotificationContextType | undefined>(undefined);

export const NotificationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, isDemoMode } = useAuth();
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [permissionStatus, setPermissionStatus] = useState<NotificationPermission | 'unsupported'>('default');
  const [fcmToken, setFcmToken] = useState<string | null>(() => {
    return typeof localStorage !== 'undefined' ? localStorage.getItem('cp_pulse_fcm_token') : null;
  });
  const [configStatus, setConfigStatus] = useState<NotificationConfigStatus>({
    serviceAccountConfigured: false,
    fcmConfigured: false,
    vapidKeyConfigured: false
  });

  const isPushSupported = typeof window !== 'undefined' && 'Notification' in window;

  // 1. Check initial browser permission and backend config status
  useEffect(() => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      setPermissionStatus(Notification.permission);
    } else {
      setPermissionStatus('unsupported');
    }

    apiFetch('/api/config-status')
      .then(r => r.json())
      .then(data => {
        setConfigStatus({
          serviceAccountConfigured: !!data.serviceAccountConfigured,
          fcmConfigured: !!data.fcmConfigured,
          vapidKeyConfigured: !!data.vapidKeyConfigured,
          vapidPublicKey: data.vapidPublicKey || ''
        });
      })
      .catch(() => {});
  }, []);

  // 2. Load in-app notifications from Firestore
  useEffect(() => {
    if (isDemoMode) {
      setNotifications(DEMO_NOTIFICATIONS);
      setLoading(false);
      return;
    }

    if (!user) {
      setNotifications([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    const notifQuery = query(
      collection(db, 'notifications'),
      where('userId', '==', user.uid)
    );

    const unsubscribe = onSnapshot(notifQuery, (snapshot) => {
      const items: NotificationItem[] = [];
      snapshot.forEach((snap) => {
        items.push(snap.data() as NotificationItem);
      });
      items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      setNotifications(items);
      setLoading(false);
    }, (err) => {
      setLoading(false);
      handleFirestoreError(err, OperationType.LIST, 'notifications');
    });

    return () => unsubscribe();
  }, [user, isDemoMode]);

  // 3. Automatic token registration on login if permission is already granted and VAPID key is configured
  useEffect(() => {
    if (user && permissionStatus === 'granted' && !isDemoMode) {
      const vapidKey = configStatus.vapidPublicKey || (import.meta as any).env?.VITE_FIREBASE_VAPID_KEY;
      if (vapidKey) {
        getFcmToken(vapidKey).then(async (token) => {
          if (token) {
            setFcmToken(token);
            localStorage.setItem('cp_pulse_fcm_token', token);
            try {
              const idToken = await user.getIdToken();
              await apiFetch('/api/fcm/register-token', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  'Authorization': `Bearer ${idToken}`
                },
                body: JSON.stringify({ token, userAgent: navigator.userAgent })
              });
            } catch (e) {
              console.warn("Automatic token registration warning:", e);
            }
          }
        }).catch((err) => {
          console.warn("Could not retrieve FCM token automatically:", err);
        });
      }
    }
  }, [user?.uid, permissionStatus, configStatus.vapidPublicKey, isDemoMode]);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const requestBrowserPermission = async (): Promise<boolean> => {
    if (!isPushSupported) return false;
    try {
      const result = await Notification.requestPermission();
      setPermissionStatus(result);
      if (result === 'granted') {
        await enableNotifications();
      }
      return result === 'granted';
    } catch (e) {
      console.warn("Could not request notification permission:", e);
      return false;
    }
  };

  /**
   * One-click Enable Notifications flow:
   * Requests permission if needed, then automatically obtains and securely registers
   * the FCM device token with the authenticated account.
   */
  const enableNotifications = async (): Promise<{ success: boolean; message: string }> => {
    if (!isPushSupported) {
      return {
        success: false,
        message: "Push notifications are not supported in this browser or environment."
      };
    }

    let perm = permissionStatus;
    if (perm !== 'granted') {
      try {
        perm = await Notification.requestPermission();
        setPermissionStatus(perm);
      } catch (err: any) {
        return { success: false, message: `Permission request failed: ${err.message}` };
      }
    }

    if (perm === 'denied') {
      return {
        success: false,
        message: "Notifications are blocked in your browser settings. Please allow notifications for this site to receive reminders."
      };
    }

    if (perm !== 'granted') {
      return {
        success: false,
        message: "Notification permission was not granted."
      };
    }

    // Resolve public VAPID key
    const vapidKey = configStatus.vapidPublicKey || (import.meta as any).env?.VITE_FIREBASE_VAPID_KEY;
    if (!vapidKey) {
      return {
        success: true,
        message: "In-app reminders active. Background push alerts are unavailable because the public VAPID key is not configured on the server."
      };
    }

    try {
      const token = await getFcmToken(vapidKey);
      if (!token) {
        return {
          success: true,
          message: "In-app reminders active. Could not obtain a Web Push token from browser service worker."
        };
      }

      setFcmToken(token);
      localStorage.setItem('cp_pulse_fcm_token', token);

      if (user && !isDemoMode) {
        const idToken = await user.getIdToken();
        const res = await apiFetch('/api/fcm/register-token', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${idToken}`
          },
          body: JSON.stringify({ token, userAgent: navigator.userAgent })
        });

        if (res.ok) {
          return {
            success: true,
            message: "Notifications enabled! Device registered for real background contest & habit reminders."
          };
        }
      }

      return {
        success: true,
        message: "Notifications enabled on this device."
      };
    } catch (err: any) {
      return {
        success: false,
        message: `Device registration failed: ${err.message || 'Unknown error'}`
      };
    }
  };

  /**
   * Safely removes device token association from the authenticated account
   */
  const unregisterCurrentDeviceToken = async (): Promise<void> => {
    const tokenToUnregister = fcmToken || localStorage.getItem('cp_pulse_fcm_token');
    setFcmToken(null);
    localStorage.removeItem('cp_pulse_fcm_token');

    if (user && !isDemoMode) {
      try {
        const idToken = await user.getIdToken();
        await apiFetch('/api/fcm/unregister-token', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${idToken}`
          },
          body: JSON.stringify({ token: tokenToUnregister || undefined })
        });
      } catch (err) {
        console.warn("Could not unregister device token:", err);
      }
    }
  };

  /**
   * Test notification dispatch:
   * Honestly distinguishes in-app inbox delivery from remote push dispatch.
   * Never reports simulated delivery as successful real delivery.
   */
  const sendTestNotification = async (): Promise<{ success: boolean; message: string }> => {
    if (isDemoMode) {
      const demoNotif: NotificationItem = {
        id: `demo_test_${Date.now()}`,
        userId: 'demo_user',
        title: "CP Pulse: Consistency Test Notification",
        body: "Demo Mode: In-app notification added to preview inbox. Real remote push dispatch is disabled in demo mode.",
        type: 'system',
        read: false,
        link: '/practice',
        createdAt: new Date().toISOString()
      };
      setNotifications(prev => [demoNotif, ...prev]);
      return {
        success: true,
        message: "Demo Mode: Test notification added to in-app inbox. Real remote device push is not sent in demo mode."
      };
    }

    if (!user) {
      return { success: false, message: "You must be signed in to send a test notification." };
    }

    try {
      const idToken = await user.getIdToken();
      const res = await apiFetch('/api/notifications/dispatch-test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${idToken}`
        },
        body: JSON.stringify({
          title: "CP Pulse: Consistency Test Notification",
          body: "Backend reminder scheduler is active. Reminders will dispatch before registered contests and daily habit cutoffs."
        })
      });

      const data = await res.json();
      return {
        success: data.success,
        message: data.message || "Test notification processed."
      };
    } catch (err: any) {
      return {
        success: false,
        message: `Failed to dispatch test notification: ${err.message}`
      };
    }
  };

  const markAsRead = async (id: string) => {
    if (isDemoMode) {
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
      return;
    }
    if (!user) return;
    try {
      await setDoc(doc(db, 'notifications', id), { read: true }, { merge: true });
    } catch (e) {
      console.warn("Could not mark notification read:", e);
    }
  };

  const markAllAsRead = async () => {
    if (isDemoMode) {
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      return;
    }
    if (!user) return;
    for (const n of notifications) {
      if (!n.read) {
        markAsRead(n.id);
      }
    }
  };

  const clearNotification = async (id: string) => {
    if (isDemoMode) {
      setNotifications((prev) => prev.filter((n) => n.id !== id));
      return;
    }
    if (!user) return;
    try {
      await deleteDoc(doc(db, 'notifications', id));
    } catch (e) {
      console.warn("Could not delete notification:", e);
    }
  };

  return (
    <NotificationContext.Provider
      value={{
        notifications,
        unreadCount,
        loading,
        permissionStatus,
        configStatus,
        fcmToken,
        isPushSupported,
        requestBrowserPermission,
        enableNotifications,
        unregisterCurrentDeviceToken,
        sendTestNotification,
        markAsRead,
        markAllAsRead,
        clearNotification
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
};

export function useNotifications() {
  const context = useContext(NotificationContext);
  if (!context) throw new Error('useNotifications must be used within NotificationProvider');
  return context;
}

import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { NotificationConfig } from '../types';

const BASE_NOTIFICATION_ID = 1000;

/**
 * Mengonversi hari app (1=Senin..7=Minggu) ke format weekday Capacitor (1=Minggu..7=Sabtu).
 */
function toCapacitorWeekday(appDay: number): number {
  return appDay === 7 ? 1 : appDay + 1;
}

/**
 * Utilitas Service Worker (Web/PWA) dan Notifikasi Lokal Offline (Capacitor Android/iOS).
 */
export const pwaService = {
  isNativePlatform(): boolean {
    return Capacitor.isNativePlatform();
  },

  isTauriPlatform(): boolean {
    return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
  },

  /**
   * Mendaftarkan service worker hanya saat berjalan di browser web (bukan di WebView native/desktop).
   */
  async registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
    if (this.isNativePlatform() || this.isTauriPlatform()) return null;
    if ('serviceWorker' in navigator) {
      try {
        const registration = await navigator.serviceWorker.register('/sw.js', {
          scope: '/',
        });
        console.log('[PWA] Service Worker terdaftar:', registration.scope);
        return registration;
      } catch (error) {
        console.warn('[PWA] Gagal mendaftarkan Service Worker:', error);
        return null;
      }
    }
    return null;
  },

  /**
   * Meminta izin notifikasi (native Capacitor atau browser Notification API).
   */
  async requestNotificationPermission(): Promise<boolean> {
    if (this.isNativePlatform()) {
      const status = await LocalNotifications.requestPermissions();
      return status.display === 'granted';
    }

    if (!('Notification' in window)) {
      return false;
    }
    const permission = await Notification.requestPermission();
    return permission === 'granted';
  },

  /**
   * Menjadwalkan pengingat harian secara offline di perangkat (tanpa server/internet).
   * Di Android/iOS menggunakan LocalNotifications; di web hanya menyimpan izin notifikasi.
   */
  async scheduleDailyReminders(config: NotificationConfig): Promise<boolean> {
    if (!this.isNativePlatform()) {
      if (config.isEnabled) {
        return this.requestNotificationPermission();
      }
      return true;
    }

    try {
      // Hapus semua jadwal lama milik YukCatat terlebih dahulu
      const pending = await LocalNotifications.getPending();
      const oldIds = pending.notifications
        .filter((n) => n.id >= BASE_NOTIFICATION_ID && n.id <= BASE_NOTIFICATION_ID + 10)
        .map((n) => ({ id: n.id }));

      if (oldIds.length > 0) {
        await LocalNotifications.cancel({ notifications: oldIds });
      }

      if (!config.isEnabled || config.daysOfWeek.length === 0) {
        return true;
      }

      const granted = await this.requestNotificationPermission();
      if (!granted) {
        return false;
      }

      const [hourStr, minuteStr] = (config.reminderTime || '20:00').split(':');
      const hour = Math.max(0, Math.min(23, parseInt(hourStr, 10) || 20));
      const minute = Math.max(0, Math.min(59, parseInt(minuteStr, 10) || 0));

      const notifications = config.daysOfWeek.map((day) => ({
        id: BASE_NOTIFICATION_ID + day,
        title: 'YukCatat - Pengingat Harian',
        body: 'Sudahkah Anda mencatat pemasukan dan pengeluaran hari ini?',
        schedule: {
          on: {
            weekday: toCapacitorWeekday(day),
            hour,
            minute,
          },
          repeats: true,
          allowWhileIdle: true,
        },
      }));

      await LocalNotifications.schedule({ notifications });
      return true;
    } catch (error) {
      console.error('[Notifikasi Lokal] Gagal menjadwalkan pengingat:', error);
      return false;
    }
  },

  /**
   * Menampilkan notifikasi uji coba lokal.
   */
  async showTestNotification(
    title = 'YukCatat - Uji Coba Pengingat',
    body = 'Pengingat lokal offline berhasil aktif di perangkat ini!'
  ): Promise<boolean> {
    if (this.isNativePlatform()) {
      try {
        const granted = await this.requestNotificationPermission();
        if (!granted) return false;
        await LocalNotifications.schedule({
          notifications: [
            {
              id: 9999,
              title,
              body,
              schedule: { at: new Date(Date.now() + 1000) },
            },
          ],
        });
        return true;
      } catch (e) {
        console.error('[Notifikasi Lokal] Error test native:', e);
        return false;
      }
    }

    if (!('Notification' in window)) return false;

    if (Notification.permission !== 'granted') {
      const granted = await this.requestNotificationPermission();
      if (!granted) return false;
    }

    try {
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.ready;
        if (reg && reg.showNotification) {
          await reg.showNotification(title, {
            body,
            icon: '/favicon.svg',
            badge: '/favicon.svg',
            tag: 'daily-reminder',
          });
          return true;
        }
      }
      new Notification(title, {
        body,
        icon: '/favicon.svg',
      });
      return true;
    } catch (e) {
      console.error('[PWA] Gagal menampilkan notifikasi:', e);
      return false;
    }
  },
};

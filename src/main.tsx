import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from './queryClient.ts';
import App from './App.tsx';
import './index.css';
import { StatusBar, Style } from '@capacitor/status-bar';
import { NavigationBar } from '@hugotomazi/capacitor-navigation-bar';
import { Capacitor } from '@capacitor/core';

if (Capacitor.isNativePlatform()) {
  StatusBar.setBackgroundColor({ color: '#ffffff' });
  StatusBar.setStyle({ style: Style.Light });
  StatusBar.setOverlaysWebView({ overlay: false });

  // Android bottom navigation bar: white background (#ffffff) with dark buttons
  NavigationBar.setColor({ color: '#ffffff', darkButtons: true }).catch(() => {});

  (async () => {
    try {
      const { PushNotifications } = await import('@capacitor/push-notifications');

      await PushNotifications.addListener('registration', (token) => {
        try {
          console.log('FCM registration token:', token.value);
          window.alert('FCM Token: ' + token.value);
        } catch (error) {
          console.error('Unable to display FCM registration token:', error);
        }
      });

      await PushNotifications.addListener('registrationError', (error) => {
        console.error('FCM registration error:', error);
      });

      await PushNotifications.addListener('pushNotificationReceived', (notification) => {
        try {
          console.log('Push notification received:', notification);
        } catch (error) {
          console.error('Unable to handle received push notification:', error);
        }
      });

      await PushNotifications.addListener('pushNotificationActionPerformed', (notification) => {
        try {
          console.log('Push notification action performed:', notification);
        } catch (error) {
          console.error('Unable to handle push notification action:', error);
        }
      });

      let permission = await PushNotifications.checkPermissions();
      if (permission.receive !== 'granted' && permission.receive !== 'denied') {
        permission = await PushNotifications.requestPermissions();
      }
      if (permission.receive === 'granted') {
        await PushNotifications.register();
      }
    } catch (error) {
      console.error('FCM initialization failed:', error);
    }
  })();
}

// Detect if running inside Android APK wrapper / WebView / standalone app with notch
if (typeof window !== 'undefined') {
  try {
    const ua = navigator.userAgent || '';
    const isAndroid = /android/i.test(ua);
    const isWebView = /wv|Version\/[0-9.]+/i.test(ua) || (window as unknown as { Android?: unknown }).Android !== undefined;
    const isStandalone = window.matchMedia('(display-mode: standalone)').matches || (window.navigator as unknown as { standalone?: boolean }).standalone;
    if (isAndroid && (isWebView || isStandalone)) {
      document.documentElement.classList.add('is-mobile-apk');
    }
  } catch {
    // Ignore in unsupported environments
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);



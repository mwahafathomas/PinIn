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

  // Push Notifications initialization
  (async () => {
    try {
      const { PushNotifications } = await import('@capacitor/push-notifications');

      await PushNotifications.addListener('registration', (token) => {
        try {
          if (token?.value) {
            localStorage.setItem('pinin_fcm_token', token.value);
          }
        } catch {}
        console.log('Push registration success, token: ' + token.value);
      });

      await PushNotifications.addListener('registrationError', (error) => {
        console.error('Error on registration: ' + JSON.stringify(error));
      });

      await PushNotifications.addListener('pushNotificationReceived', (notification) => {
        console.log('Push notification received: ' + JSON.stringify(notification));
      });

      await PushNotifications.addListener('pushNotificationActionPerformed', (notification) => {
        console.log('Push notification action performed: ' + JSON.stringify(notification));
      });

      let permStatus = await PushNotifications.checkPermissions();
      if (permStatus.receive === 'prompt') {
        permStatus = await PushNotifications.requestPermissions();
      }
      if (permStatus.receive === 'granted') {
        await PushNotifications.register();
      }
    } catch (e) {
      console.warn('Push Notifications init error:', e);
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

  // Completely block vertical rubber-band / overscroll bounce at top & bottom boundaries
  // on native mobile WebView only, so browser / preview mode scrolling is never interrupted.
  if (Capacitor.isNativePlatform()) {
    try {
      let startX = 0;
      let startY = 0;
      let lastY = 0;

      const findVerticalScroller = (target: EventTarget | null): HTMLElement | null => {
        let node: Element | null =
          target instanceof Element
            ? target
            : target && typeof (target as Node).parentElement !== 'undefined'
              ? (target as Node).parentElement
              : null;
        while (node && node !== document.body && node !== document.documentElement) {
          const style = window.getComputedStyle(node);
          const overflowY = style.overflowY;
          const canScrollY =
            (overflowY === 'auto' || overflowY === 'scroll') &&
            node.scrollHeight > node.clientHeight + 1;
          if (canScrollY) {
            return node as HTMLElement;
          }
          node = node.parentElement;
        }
        return null;
      };

      document.addEventListener(
        'touchstart',
        (e: TouchEvent) => {
          if (e.touches.length !== 1) return;
          startX = e.touches[0].clientX;
          startY = e.touches[0].clientY;
          lastY = startY;
        },
        { passive: true }
      );

      document.addEventListener(
        'touchmove',
        (e: TouchEvent) => {
          if (e.touches.length !== 1) return;
          const currentX = e.touches[0].clientX;
          const currentY = e.touches[0].clientY;
          const totalDeltaX = currentX - startX;
          const totalDeltaY = currentY - startY;
          const stepDeltaY = currentY - lastY;
          lastY = currentY;

          // Allow horizontal gestures (carousels, swipeable rows, pills) untouched
          if (Math.abs(totalDeltaX) > Math.abs(totalDeltaY)) {
            return;
          }

          if (stepDeltaY === 0 || Math.abs(totalDeltaY) < 6) return;

          const scroller = findVerticalScroller(e.target);
          if (!scroller) {
            if (e.cancelable) e.preventDefault();
            return;
          }

          const isPullingDown = stepDeltaY > 0 && totalDeltaY > 0;
          const isPullingUp = stepDeltaY < 0 && totalDeltaY < 0;
          const atTop = scroller.scrollTop <= 0;
          const atBottom = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1;

          if ((isPullingDown && atTop) || (isPullingUp && atBottom)) {
            if (e.cancelable) e.preventDefault();
          }
        },
        { passive: false }
      );
    } catch {
      // Ignore in unsupported environments
    }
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



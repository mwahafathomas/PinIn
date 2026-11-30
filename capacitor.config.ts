import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'co.za.pinin.app',
  appName: 'PinIn',
  webDir: 'dist',
  backgroundColor: '#ffffff',
  server: {
    allowNavigation: [
      'checkout.paystack.com',
      '*.paystack.com',
      '*.paystack.co',
    ],
  },
  plugins: {
    SplashScreen: {
      backgroundColor: '#ffffff',
      launchShowDuration: 0,
      launchAutoHide: true,
      androidSplashResourceName: 'splash',
      splashFullScreen: false,
      splashImmersive: false,
    },
    PushNotifications: {
      presentationOptions: ["badge", "sound", "alert"],
    },
    StatusBar: {
      backgroundColor: "#ffffff",
      style: "Light",
    },
    Filesystem: {
      androidDisplay: true,
    },
  },
};

export default config;

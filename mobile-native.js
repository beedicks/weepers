/* ==========================================================================
   WEEPERS MOBILE NATIVE BRIDGE (Android & iOS via Capacitor)
   ========================================================================== */

class MobileNativeBridge {
  constructor() {
    this.isNativeMobile = window.Capacitor?.isNativePlatform() || false;
    this.platform = window.Capacitor?.getPlatform() || 'web';
    
    if (this.isNativeMobile) {
      console.log(`📱 Running on native mobile platform: ${this.platform}`);
      this.initMobilePlugins();
    }
  }

  initMobilePlugins() {
    // Register Push Notifications
    if (window.Capacitor?.Plugins?.PushNotifications) {
      const Push = window.Capacitor.Plugins.PushNotifications;
      Push.requestPermissions().then(result => {
        if (result.receive === 'granted') {
          Push.register();
        }
      });

      Push.addListener('pushNotificationReceived', notification => {
        if (window.app) {
          window.app.showToast(`📱 ${notification.title}: ${notification.body}`, 'alert');
        }
      });
    }
  }

  // --- NATIVE GEOLOCATION API ---
  async getCurrentLocation() {
    if (this.isNativeMobile && window.Capacitor?.Plugins?.Geolocation) {
      try {
        const position = await window.Capacitor.Plugins.Geolocation.getCurrentPosition({
          enableHighAccuracy: true
        });
        return {
          lat: position.coords.latitude,
          lng: position.coords.longitude
        };
      } catch (e) {
        console.warn('Native geolocation failed, falling back to browser geolocation', e);
      }
    }

    // Fallback to browser navigator.geolocation
    return new Promise((resolve) => {
      if ('geolocation' in navigator) {
        navigator.geolocation.getCurrentPosition(
          pos => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
          () => resolve({ lat: 40.7812, lng: -73.9665 }) // Central Park fallback
        );
      } else {
        resolve({ lat: 40.7812, lng: -73.9665 });
      }
    });
  }

  // --- NATIVE CAMERA PHOTO CAPTURE ---
  async takePhoto() {
    if (this.isNativeMobile && window.Capacitor?.Plugins?.Camera) {
      try {
        const image = await window.Capacitor.Plugins.Camera.getPhoto({
          quality: 90,
          allowEditing: true,
          resultType: 'uri'
        });
        return image.webPath;
      } catch (e) {
        console.warn('Native camera cancelled or failed', e);
      }
    }

    // Fallback to standard web asset photo
    return 'assets/sunglasses.jpg';
  }

  // --- NATIVE HAPTIC VIBRATION ---
  triggerHapticFeedback() {
    if (this.isNativeMobile && window.Capacitor?.Plugins?.Haptics) {
      window.Capacitor.Plugins.Haptics.vibrate({ duration: 50 });
    }
  }
}

window.mobileNative = new MobileNativeBridge();

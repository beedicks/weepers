/* ==========================================================================
   WEEPERS DESKTOP NATIVE BRIDGE (Windows, macOS & Linux via Tauri/Electron)
   ========================================================================== */

class DesktopNativeBridge {
  constructor() {
    this.isTauriDesktop = window.__TAURI__ !== undefined;
    this.isElectronDesktop = navigator.userAgent.toLowerCase().includes('electron');
    this.isDesktop = this.isTauriDesktop || this.isElectronDesktop;

    if (this.isDesktop) {
      console.log('💻 Running as native Desktop Application');
      this.initDesktopFeatures();
    }
  }

  initDesktopFeatures() {
    // Request OS Notification Permissions
    if ('Notification' in window) {
      if (Notification.permission !== 'granted' && Notification.permission !== 'denied') {
        Notification.requestPermission();
      }
    }
  }

  // --- OS NATIVE DESKTOP NOTIFICATIONS (Windows Action Center, macOS Notifications, Linux DBus) ---
  sendOSNotification(title, body) {
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification(title, {
        body: body,
        icon: 'assets/sunglasses.jpg'
      });
    } else {
      console.log('Desktop Notification:', title, body);
    }
  }

  // --- SYSTEM TRAY BADGE COUNTER ---
  updateBadgeCounter(count) {
    if (navigator.setAppBadge) {
      if (count > 0) {
        navigator.setAppBadge(count);
      } else {
        navigator.clearAppBadge();
      }
    }
  }
}

window.desktopNative = new DesktopNativeBridge();

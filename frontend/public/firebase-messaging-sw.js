/* eslint-disable no-undef */
importScripts('https://www.gstatic.com/firebasejs/10.12.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.12.0/firebase-messaging-compat.js');

// The web config is passed by the app as query parameters when it registers
// this worker (see src/config/firebase.js), so no project keys live here.
const params = new URL(self.location.href).searchParams;
const firebaseConfig = {
  apiKey: params.get('apiKey') || '',
  authDomain: params.get('authDomain') || '',
  projectId: params.get('projectId') || '',
  storageBucket: params.get('storageBucket') || '',
  messagingSenderId: params.get('messagingSenderId') || '',
  appId: params.get('appId') || '',
};

const isConfigured = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId);

if (isConfigured) {
firebase.initializeApp(firebaseConfig);

const messaging = firebase.messaging();

// Background push notification handler when tab is closed or in background
messaging.onBackgroundMessage((payload) => {
  const title = payload.notification?.title || payload.data?.title || '⚠️ Stock Alert';
  const body = payload.notification?.body || payload.data?.body || 'Pending stock requires attention.';
  const clickAction = payload.data?.click_action || '/approvals';

  const notificationOptions = {
    body,
    icon: '/rewati-logo.svg',
    badge: '/favicon.svg',
    tag: payload.data?.tag || 'stock-alert',
    data: {
      click_action: clickAction,
      ...payload.data,
    },
  };

  self.registration.showNotification(title, notificationOptions);
});
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const clickAction = event.notification.data?.click_action || '/approvals';

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if (client.url.includes(clickAction) && 'focus' in client) {
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(clickAction);
      }
    })
  );
});


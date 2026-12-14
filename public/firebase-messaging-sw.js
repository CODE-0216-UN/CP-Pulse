const configParams = new URL(self.location.href).searchParams;
const config = {
  projectId: configParams.get('projectId'),
  appId: configParams.get('appId'),
  apiKey: configParams.get('apiKey'),
  messagingSenderId: configParams.get('messagingSenderId')
};

if (Object.values(config).some(value => !value)) {
  throw new Error('Firebase messaging worker configuration is missing.');
}

self.addEventListener('install', event => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('notificationclick', event => {
  event.stopImmediatePropagation();
  event.notification.close();

  const data = event.notification.data;
  const link = data?.link ?? data?.FCM_MSG?.data?.link;
  let destination = new URL('/', self.location.origin);
  if (typeof link === 'string') {
    try {
      const target = new URL(link, self.location.origin);
      if (target.origin === self.location.origin) destination = target;
    } catch {
      // Open the app home when the payload does not contain a valid link.
    }
  }

  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const exactMatch = windows.find(client => client.url === destination.href);
    if (exactMatch) return exactMatch.focus();

    return self.clients.openWindow(destination.href);
  })());
});

importScripts('https://www.gstatic.com/firebasejs/10.13.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.13.0/firebase-messaging-compat.js');
firebase.initializeApp(config);

firebase.messaging().onBackgroundMessage(payload => {
  if (payload.notification) return; // The Firebase SDK displays notification payloads.

  const { title, body, link } = payload.data ?? {};
  return self.registration.showNotification(title || 'CP Pulse Reminder', {
    body: body || 'Contest or practice reminder.',
    icon: '/pwa-192x192.png',
    data: { link }
  });
});

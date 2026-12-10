/* Firebase Cloud Messaging background notification service worker */
self.addEventListener("push", (event) => {
  if (!event.data) return;
  let payload = {};
  try {
    payload = event.data.json();
  } catch {
    payload = { notification: { title: "Lost & Found Detective", body: event.data.text() } };
  }
  const title = payload.notification?.title || "Lost & Found Detective";
  const body = payload.notification?.body || "You have a new recovery update.";
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      data: payload.data || {},
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const claimId = event.notification.data?.claimId;
  const targetUrl = claimId ? `/claims/${claimId}` : "/inbox";
  event.waitUntil(self.clients.openWindow(targetUrl));
});

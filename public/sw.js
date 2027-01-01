self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("push", (event) => {
  const p = event.data?.json() || {};
  event.waitUntil(showAlert(p));
});
async function showAlert(p) {
  // Do not display another player's price details on a shared device.
  const session = await fetch("/api/session", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);
  const matches = p.profile && p.profile === session?.profile;
  await self.registration.showNotification(
    matches ? p.title : "Ledski Auction House",
    {
      body: matches ? p.body : "Open the app to check your notifications.",
      icon: "/icon-192.png?v=elixir",
      data: {
        url: matches && p.sale
          ? "/?tab=profit&market=" + encodeURIComponent(p.key)
          : matches && p.plan
          ? "/?tab=raid&market=" + encodeURIComponent(p.key) + "&plan=" + encodeURIComponent(p.plan)
          : "/?tab=alerts" + (matches ? "&market=" + encodeURIComponent(p.key) : ""),
      },
    },
  );
}
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow(event.notification.data.url));
});

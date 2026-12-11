/* Service worker van het weekmenu: alleen voor meldingen bij nieuwe berichten.
   Hij bewaart niets en onderschept geen verzoeken, zodat het automatisch bijwerken
   van de app gewoon blijft werken. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { tekst: e.data ? e.data.text() : '' }; }
  // Meldingen aan één telefoon ("test" vanuit de worker) zijn de testmelding (titel Weekmenu)
  // of een wijziging in wie er mee-eet (titel = naam). Gewone berichten gaan naar iedereen.
  const proef = d.test && d.titel === 'Weekmenu';
  const aanw = d.test && !proef;
  const titel = proef ? 'Weekmenu' : d.titel ? (aanw ? '🍽️ ' : '💬 ') + d.titel : 'Weekmenu';
  e.waitUntil(self.registration.showNotification(titel, {
    body: d.tekst || 'Nieuw bericht in het weekmenu',
    icon: 'weekmenu-logo-180.png',
    vibrate: [200, 100, 200],
    tag: proef ? 'weekmenu-test' : undefined,
    data: { chat: !d.test }
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const chat = !!(e.notification.data && e.notification.data.chat);
  e.waitUntil((async () => {
    const lijst = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = lijst.find(c => c.url.startsWith(self.registration.scope));
    if (open) {
      if (chat) open.postMessage({ type: 'open-chat' });
      return open.focus();
    }
    return self.clients.openWindow(self.registration.scope + (chat ? '?chat=1' : ''));
  })());
});

/* Service worker van Onder ons: alleen voor meldingen.
   Hij bewaart niets en onderschept geen verzoeken, zodat automatisch bijwerken blijft werken.
   De tekst in een melding is versleuteld met de sleutel van het gesprek; die staat alleen
   op deze telefoon (IndexedDB) en wordt hier gebruikt om de melding leesbaar te maken. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

function sleutel() {
  return new Promise(res => {
    try {
      const r = indexedDB.open('onderons', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onerror = () => res(null);
      r.onsuccess = () => {
        try {
          const g = r.result.transaction('kv').objectStore('kv').get('sleutel');
          g.onsuccess = () => res(g.result || null);
          g.onerror = () => res(null);
        } catch (x) { res(null); }
      };
    } catch (x) { res(null); }
  });
}

function b64uDec(s) {
  const t = s.replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(t + '==='.slice((t.length + 3) % 4)), c => c.charCodeAt(0));
}

async function ontsleutel(s) {
  const raw = await sleutel();
  if (!raw) return null;
  const k = await crypto.subtle.importKey('raw', b64uDec(raw), 'AES-GCM', false, ['decrypt']);
  const b = b64uDec(s.slice(3));
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, k, b.slice(12));
  return JSON.parse(new TextDecoder().decode(pt));
}

self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { tekst: e.data ? e.data.text() : '' }; }
  e.waitUntil((async () => {
    // De iPhone zet de appnaam (Onder ons) al boven elke melding, dus die niet nog eens als titel.
    const proef = !!d.test;
    let titel = proef ? '🔔 Meldingen staan aan' : 'Nieuw bericht', tekst = d.tekst || 'Nieuw bericht';
    if (typeof d.tekst === 'string' && d.tekst.startsWith('e1.')) {
      try {
        const o = await ontsleutel(d.tekst);
        if (o) { titel = o.n || 'Nieuw bericht'; tekst = o.x || 'Nieuw bericht'; }
        else tekst = 'Nieuw bericht';
      } catch (x) { tekst = 'Nieuw bericht'; }
    }
    await self.registration.showNotification(proef ? titel : '💬 ' + titel, {
      body: tekst,
      icon: 'icon-180.png',
      vibrate: [200, 100, 200],
      tag: proef ? 'onderons-test' : undefined,
      data: { telt: !proef }
    });
    if (proef) return;
    // Staat de app open en in beeld? Dan geen bolletje: de app wist de melding zelf.
    let open = false;
    try {
      const lijst = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const c of lijst) { if (c.visibilityState === 'visible') { open = true; c.postMessage({ t: 'push' }); } }
    } catch (x) {}
    if (!open) await zetBolletje();
  })());
});

async function zetBolletje() {
  try {
    if (!self.navigator.setAppBadge) return;
    let n = 1;
    try {
      const lijst = await self.registration.getNotifications();
      n = Math.max(1, lijst.filter(x => x.data && x.data.telt).length);
    } catch (x) {}
    await self.navigator.setAppBadge(n);
  } catch (x) {}
}

self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil((async () => {
    const lijst = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = lijst.find(c => c.url.startsWith(self.registration.scope));
    if (open) return open.focus();
    return self.clients.openWindow(self.registration.scope);
  })());
});

/*
 * Weekmenu-agendakoppeling (Cloudflare Worker)
 *
 * Leest de gedeelde iCloud-gezinsagenda en geeft per dag en per gezinslid alleen
 * terug of diegene volgens de agenda "laat" (later thuis) of "niet" (eet niet mee) is.
 * Tijden en notities van afspraken verlaten deze Worker nooit. Alleen bij een afspraak
 * tijdens het eten met 3 of meer gezinsleden (bijv. "verjaardag oma STEM") gaat een
 * opgeschoonde titel mee, zonder namen of beginletters, zodat de app hem als menu kan tonen.
 *
 * Instellingen (Cloudflare → Worker → Settings → Variables and Secrets):
 *   ICS_URL           (geheim)  de agendalink, met https:// in plaats van webcal://
 *   SLEUTEL           (geheim)  een zelfgekozen lange code; de app stuurt die mee als ?k=
 *   ETENSTIJD         (optie)   begin van het avondeten, standaard 18:00 (eind: een uur later)
 *                               (de app stuurt zijn eigen etenstijd mee als &eten=18:00&tot=19:00; die gaat voor)
 *   HELE_DAG_WOORDEN  (optie)   woorden waardoor een hele-dag-afspraak telt als "niet mee",
 *                               gescheiden door komma's. Leeg = hele-dag-afspraken tellen nooit.
 *
 * Aanroep door de app:
 *   GET /?k=SLEUTEL&van=2026-11-27&dagen=14&wie=id1:Sam|samm,id2:Kim|mama
 * Antwoord:
 *   {"2026-11-30":{"id1":"laat"},"2026-12-05":{"id2":"niet"},"_titels":{"2026-12-05":"Verjaardag oma"}}
 *   (_titels alleen met &menu=1)
 */

const TZ = 'Europe/Amsterdam';
const STD_WOORDEN = 'vakantie,weekend,logeren,bij,weg,kamp,familiedag,excursie';

export default {
  async fetch(req, env, ctx) {
    const cors = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET',
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    };
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    const u = new URL(req.url);
    const out = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: cors });
    if (!env.SLEUTEL || !env.ICS_URL) return out({ fout: 'Worker is nog niet ingesteld (ICS_URL en SLEUTEL).' }, 500);
    if (u.searchParams.get('k') !== env.SLEUTEL) return out({ fout: 'Geen toegang.' }, 403);

    const van = u.searchParams.get('van') || '';
    const dagen = Math.min(Math.max(parseInt(u.searchParams.get('dagen') || '14', 10) || 14, 1), 62);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(van)) return out({ fout: 'Parameter van ontbreekt.' }, 400);
    const wie = parseWie(u.searchParams.get('wie') || '');
    const ini = parseIni(u.searchParams.get('ini') || '');
    if (!wie.length && !ini.length) return out({});

    let ics;
    try { ics = await haalAgenda(env.ICS_URL.replace(/^webcal:/i, 'https:'), ctx); }
    catch (e) { return out({ fout: 'Agenda kon niet worden opgehaald.' }, 502); }

    const tijd = (u.searchParams.get('eten') || env.ETENSTIJD || '18:00').match(/^(\d{1,2})[:.](\d{2})$/);
    const eten = tijd && +tijd[1] < 24 && +tijd[2] < 60 ? (+tijd[1]) * 60 + (+tijd[2]) : 18 * 60;
    const t2 = (u.searchParams.get('tot') || '').match(/^(\d{1,2})[:.](\d{2})$/);
    let tot = t2 && +t2[1] < 24 && +t2[2] < 60 ? (+t2[1]) * 60 + (+t2[2]) : eten + 60;
    if (tot <= eten) tot = eten + 60;
    const woorden = (env.HELE_DAG_WOORDEN ?? STD_WOORDEN).split(',').map(norm).filter(Boolean);
    return out(aanwezigheid(ics, van, dagen, wie, eten, tot, woorden, ini, u.searchParams.get('menu') === '1'));
  }
};

async function haalAgenda(url, ctx) {
  // Even bewaren in de Cloudflare-cache, zodat iCloud niet bij elke aanroep wordt bevraagd.
  const cache = caches.default, key = new Request('https://cache.weekmenu/agenda');
  let r = await cache.match(key);
  if (!r) {
    const live = await fetch(url, { headers: { 'User-Agent': 'weekmenu-agenda' } });
    if (!live.ok) throw new Error('status ' + live.status);
    const body = await live.text();
    r = new Response(body, { headers: { 'Cache-Control': 'max-age=120' } });
    ctx.waitUntil(cache.put(key, r.clone()));
  }
  return r.text();
}

/* ---------- regel: wie eet er niet of later mee ---------- */

const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const woordenVan = s => norm(s).split(/[^a-z0-9]+/).filter(Boolean);

function parseWie(s) {
  return s.split(',').map(p => {
    const i = p.indexOf(':');
    if (i < 1) return null;
    const id = p.slice(0, i).trim().slice(0, 40);
    const namen = p.slice(i + 1).split('|').map(norm).filter(n => n.length >= 2);
    return id && namen.length ? { id, namen } : null;
  }).filter(Boolean).slice(0, 20);
}

// Een gezinslid "staat in" een afspraak als een van zijn of haar namen als los woord in de titel staat.
// Meerdelige namen ("oma ans") moeten als opeenvolgende woorden voorkomen.
function noemt(titelWoorden, naam) {
  const n = naam.split(/[^a-z0-9]+/).filter(Boolean);
  if (!n.length) return false;
  for (let i = 0; i + n.length <= titelWoorden.length; i++) {
    if (n.every((w, j) => titelWoorden[i + j] === w)) return true;
  }
  return false;
}

// initialen: "id1:S,id2:E" -> [{id, letter}]
function parseIni(s) {
  return s.split(',').map(p => {
    const m = p.match(/^([^:]{1,40}):([A-Za-z])$/);
    return m ? { id: m[1].trim(), letter: m[2].toUpperCase() } : null;
  }).filter(Boolean).slice(0, 20);
}

// Blokjes hoofdletters in de titel, aan elkaar of met + & / ertussen ("MES", "S+E+M").
// Alleen als élke letter een beginletter van een gezinslid is; anders telt het blokje niet
// (zo blijven afkortingen als "ALV" buiten schot).
function initialenIn(titel, ini) {
  const ids = new Set(), letters = new Set(ini.map(i => i.letter));
  const plat = String(titel || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  for (const blok of plat.match(/(?<![A-Za-z0-9])[A-Z](?:[+&\/]?[A-Z])+(?![A-Za-z0-9])/g) || []) {
    const ls = blok.replace(/[+&\/]/g, '').split('');
    if (!ls.every(l => letters.has(l))) continue;
    for (const i of ini) if (ls.includes(i.letter)) ids.add(i.id);
  }
  // Eén losse hoofdletter telt alleen helemaal vooraan als eigen woord ("T werken", "S: tandarts"),
  // zodat iets als "Plan B" of "vitamine D" niet meetelt.
  const los = plat.match(/^\s*([A-Z])(?=[\s:,.]|$)/);
  if (los) for (const i of ini) if (i.letter === los[1]) ids.add(i.id);
  return ids;
}

const IEDEREEN = ['iedereen', 'allemaal', 'gezin'];

// Titel zonder namen, beginletters en "iedereen", voor op het menu:
// "verjaardag oma STEM" -> "Verjaardag oma", "End of year dinner (SEM)" -> "End of year dinner".
function schoneTitel(titel, wie, ini) {
  const letters = new Set(ini.map(i => i.letter));
  const esc = x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let t = String(titel || '').normalize('NFC');
  t = t.replace(/(?<![A-Za-z0-9])[A-Z](?:[+&\/]?[A-Z])+(?![A-Za-z0-9])/g,
    b => b.replace(/[+&\/]/g, '').split('').every(l => letters.has(l)) ? ' ' : b);
  t = t.replace(/^\s*([A-Z])(?=[\s:,.]|$)/, (m, l) => letters.has(l) ? ' ' : m);
  const namen = [...new Set(wie.flatMap(w => w.namen).concat(IEDEREEN))].sort((a, b) => b.length - a.length);
  for (const n of namen) t = t.replace(new RegExp('(?<![\\p{L}\\p{N}])' + esc(n) + '(?![\\p{L}\\p{N}])', 'giu'), ' ');
  t = t.replace(/\(\s*\)|\[\s*\]/g, ' ').replace(/\s+/g, ' ');
  // losse verbindingswoorden en tekens aan het begin en eind weghalen ("Sam en Kim naar zee" -> "naar zee")
  const rand = /^(?:\s|[,;:+&\/\-–—]|\b(?:en|met|and|with)\b)+|(?:\s|[,;:+&\/\-–—]|\b(?:en|met|and|with)\b)+$/gi;
  let vorige;
  do { vorige = t; t = t.replace(rand, '').replace(/^(?:en|met)\s+/i, ''); } while (t !== vorige);
  t = t.replace(/\s*,\s*(?:,\s*)+/g, ', ').replace(/\s+(en|met)\s+(en|met)\s+/gi, ' $2 ').trim();
  if (t.length < 2) return '';
  return (t[0].toUpperCase() + t.slice(1)).slice(0, 60);
}

const ERGER = { laat: 1, niet: 2 };

/*
 * De regel:
 *  - Afspraak met tijd waarin de naam staat:
 *      valt (deels) in de etenstijd (eindigt na het begin en begint vóór het eind), dan:
 *        klaar uiterlijk een half uur na het eind van het eten -> "laat" (bijv. les tot 18:30)
 *        anders                                                 -> "niet" (bijv. uit eten 18:00-20:30)
 *    Afspraken die helemaal vóór of na de etenstijd vallen tellen niet.
 *  - Hele-dag-afspraak waarin de naam staat telt alleen als "niet" wanneer de titel
 *    ook een van de HELE_DAG_WOORDEN bevat, ook als laatste deel van een woord
 *    (bijv. "mama vakantie", "Sam familieweekend", "Sam logeren bij opa").
 *  - Wie er bedoeld is: een naam uit de lijst, een blokje initialen in hoofdletters ("MES"),
 *    of het woord iedereen / allemaal / gezin (dan iedereen die een agendanaam heeft).
 */
function aanwezigheid(ics, van, dagen, wie, eten, tot, woorden, ini = [], metTitels = false) {
  const start = parseDatum(van), eind = addD(start, dagen);
  const res = {}, titels = {};
  // titel van een afspraak met 3+ gezinsleden onthouden; bij meer op één dag die met de meeste mensen
  const titel = (dag, ev, wien) => {
    if (!metTitels || wien.length < 3) return;
    const t = schoneTitel(ev.titel, wie, ini);
    if (t && (!titels[dag] || wien.length > titels[dag].n)) titels[dag] = { t, n: wien.length };
  };
  const zet = (dag, id, s) => {
    const r = res[dag] = res[dag] || {};
    if (!r[id] || ERGER[s] > ERGER[r[id]]) r[id] = s;
  };
  for (const ev of uitklappen(parseIcs(ics), start, eind)) {
    const tw = woordenVan(ev.titel);
    const alle = IEDEREEN.some(w => tw.includes(w));
    const viaIni = initialenIn(ev.titel, ini);
    const wien = wie.filter(w => alle || w.namen.some(n => noemt(tw, n)));
    for (const id of viaIni) if (!wien.some(w => w.id === id)) wien.push({ id });
    if (!wien.length) continue;
    if (ev.heleDag) {
      if (!woorden.some(w => w.includes(' ') ? noemt(tw, w) : tw.some(x => x.endsWith(w)))) continue;
      for (let d = ev.start; d < ev.eind; d = addD(d, 1)) {
        if (d < start || d >= eind) continue;
        for (const w of wien) zet(fmtD(d), w.id, 'niet');
        titel(fmtD(d), ev, wien);
      }
    } else {
      // splits per dag (afspraken over middernacht)
      for (let d = dagVan(ev.start); d < ev.eind; d = addD(d, 1)) {
        if (d < start || d >= eind) continue;
        const b = Math.max(ev.start, d), e = Math.min(ev.eind, addD(d, 1));
        const bm = (b - d) / 60000, em = (e - d) / 60000;
        if (!(em > eten && bm < tot)) continue;
        const s = em <= tot + 30 ? 'laat' : 'niet';
        for (const w of wien) zet(fmtD(d), w.id, s);
        titel(fmtD(d), ev, wien);
      }
    }
  }
  if (metTitels && Object.keys(titels).length) {
    res._titels = {};
    for (const [d, o] of Object.entries(titels)) res._titels[d] = o.t;
  }
  return res;
}

/* ---------- datums ----------
 * Intern rekenen we met "wandklok"-tijd in Amsterdam, opgeslagen als ms alsof het UTC is.
 */
const DAG = 86400000;
const addD = (t, n) => t + n * DAG;
const dagVan = t => Math.floor(t / DAG) * DAG;
const p2 = n => String(n).padStart(2, '0');
const fmtD = t => { const d = new Date(t); return d.getUTCFullYear() + '-' + p2(d.getUTCMonth() + 1) + '-' + p2(d.getUTCDate()); };
const parseDatum = s => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));

const dtfCache = {};
function dtf(tz) {
  return dtfCache[tz] = dtfCache[tz] || new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit'
  });
}
// wandklok in tijdzone tz voor een echt moment (ms UTC)
function wandklok(utc, tz) {
  const o = {};
  for (const p of dtf(tz).formatToParts(new Date(utc))) o[p.type] = p.value;
  return Date.UTC(+o.year, +o.month - 1, +o.day, +o.hour % 24, +o.minute, +o.second);
}
// echt moment voor een wandklok-tijd in tijdzone tz
function moment(wand, tz) {
  let utc = wand;
  for (let i = 0; i < 2; i++) utc = wand - (wandklok(utc, tz) - utc);
  return utc;
}
function geldigeTz(tz) { try { dtf(tz); return true; } catch (e) { return false; } }
// wandklok in bron-tijdzone -> wandklok in Amsterdam
function naarAms(wand, tz) {
  if (!tz || tz === TZ) return wand;
  if (tz === 'UTC') return wandklok(wand, TZ);
  if (!geldigeTz(tz)) return wand;
  return wandklok(moment(wand, tz), TZ);
}

// "20261130T181500Z" / "20261130T181500" / "20261130" -> {t (wandklok in bron-tz), tz, heleDag}
function parseTijd(waarde, params) {
  const m = waarde.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?/);
  if (!m) return null;
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
  if (!m[4]) return { t, tz: null, heleDag: true };
  return { t, tz: m[7] ? 'UTC' : (params.TZID || TZ), heleDag: false };
}

/* ---------- ICS lezen ---------- */
function parseIcs(txt) {
  const regels = txt.replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '').split(/\r?\n/);
  const evs = [];
  let ev = null;
  for (const r of regels) {
    if (r === 'BEGIN:VEVENT') { ev = { ex: [] }; continue; }
    if (r === 'END:VEVENT') { if (ev && ev.start) evs.push(ev); ev = null; continue; }
    if (!ev) continue;
    const i = r.indexOf(':');
    if (i < 0) continue;
    const kop = r.slice(0, i).split(';'), waarde = r.slice(i + 1);
    const naam = kop[0].toUpperCase(), params = {};
    for (const p of kop.slice(1)) { const j = p.indexOf('='); if (j > 0) params[p.slice(0, j).toUpperCase()] = p.slice(j + 1).replace(/^"|"$/g, ''); }
    switch (naam) {
      case 'SUMMARY': ev.titel = waarde.replace(/\\([,;\\])/g, '$1').replace(/\\n/gi, ' '); break;
      case 'DTSTART': ev.start = parseTijd(waarde, params); break;
      case 'DTEND': ev.eind = parseTijd(waarde, params); break;
      case 'DURATION': ev.duur = parseDuur(waarde); break;
      case 'RRULE': ev.rrule = Object.fromEntries(waarde.split(';').map(p => p.split('=')).map(([k, v]) => [k.toUpperCase(), v])); break;
      case 'EXDATE': for (const w of waarde.split(',')) { const x = parseTijd(w, params); if (x) ev.ex.push(x); } break;
      case 'RECURRENCE-ID': ev.rid = parseTijd(waarde, params); break;
      case 'UID': ev.uid = waarde; break;
      case 'STATUS': ev.status = waarde.toUpperCase(); break;
      case 'TRANSP': ev.transp = waarde.toUpperCase(); break;
    }
  }
  return evs;
}

function parseDuur(s) {
  const m = s.match(/^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/);
  if (!m) return 0;
  const ms = (((+(m[2] || 0)) * 7 + (+(m[3] || 0))) * 86400 + (+(m[4] || 0)) * 3600 + (+(m[5] || 0)) * 60 + (+(m[6] || 0))) * 1000;
  return m[1] === '-' ? -ms : ms;
}

/* ---------- herhalingen uitklappen ---------- */
const WD = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };

// Geeft voorvallen terug als {start, eind, heleDag, titel} in Amsterdamse wandklok.
function uitklappen(evs, van, tot) {
  const uit = [];
  // losse aanpassingen van herhalingen (RECURRENCE-ID) per UID
  const vervangen = {};
  for (const e of evs) if (e.rid && e.uid) (vervangen[e.uid] = vervangen[e.uid] || new Set()).add(e.rid.t);

  for (const e of evs) {
    if (e.status === 'CANCELLED') continue;
    const s = e.start;
    let duur;
    if (e.eind) duur = e.eind.t - s.t;
    else if (e.duur) duur = e.duur;
    else duur = s.heleDag ? DAG : 0;
    if (duur < 0) duur = 0;

    const voeg = t0 => {
      if (s.heleDag) {
        if (t0 + Math.max(duur, DAG) > van && t0 < tot) uit.push({ start: t0, eind: t0 + Math.max(duur, DAG), heleDag: true, titel: e.titel || '' });
      } else {
        const a = naarAms(t0, s.tz), b = naarAms(t0 + duur, s.tz);
        if (b > van && a < tot) uit.push({ start: a, eind: b, heleDag: false, titel: e.titel || '' });
      }
    };

    if (!e.rrule || e.rid) { voeg(s.t); continue; }

    const ex = new Set(e.ex.map(x => x.t));
    const skip = vervangen[e.uid] || new Set();
    // ruime marge (2 dagen) voor tijdzoneverschil
    for (const t of herhaal(e.rrule, s, tot + 2 * DAG)) {
      if (ex.has(t) || skip.has(t)) continue;
      if (t + Math.max(duur, DAG) + 2 * DAG < van) continue;
      voeg(t);
    }
  }
  return uit;
}

// Loopt dag voor dag vanaf DTSTART en geeft de begintijden (wandklok bron-tz) van voorvallen.
function* herhaal(r, s, grens) {
  const freq = r.FREQ, iv = Math.max(parseInt(r.INTERVAL || '1', 10) || 1, 1);
  const count = r.COUNT ? parseInt(r.COUNT, 10) : Infinity;
  let until = Infinity;
  if (r.UNTIL) {
    const u = parseTijd(r.UNTIL, {});
    if (u) until = u.heleDag ? u.t + DAG - 1 : (s.tz && s.tz !== 'UTC' && u.tz === 'UTC' ? naarBron(u.t, s.tz) : u.t);
  }
  const s0 = new Date(s.t), tijdVanDag = s.t - dagVan(s.t);
  const sj = s0.getUTCFullYear(), sm = s0.getUTCMonth(), sd = s0.getUTCDate(), swd = s0.getUTCDay();
  const byday = r.BYDAY ? r.BYDAY.split(',').map(x => { const m = x.match(/^([+-]?\d+)?([A-Z]{2})$/); return m ? { n: m[1] ? +m[1] : 0, wd: WD[m[2]] } : null; }).filter(Boolean) : null;
  const bymd = r.BYMONTHDAY ? r.BYMONTHDAY.split(',').map(Number) : null;
  const bym = r.BYMONTH ? r.BYMONTH.split(',').map(x => +x - 1) : null;
  // maandag van de week van DTSTART (WKST=MO)
  const weekStart0 = dagVan(s.t) - ((swd + 6) % 7) * DAG;

  let n = 0;
  const eindDag = Math.min(grens, until);
  for (let d = dagVan(s.t); d <= eindDag && n < count; d += DAG) {
    const dt = new Date(d), j = dt.getUTCFullYear(), m = dt.getUTCMonth(), dd = dt.getUTCDate(), wd = dt.getUTCDay();
    const dim = new Date(Date.UTC(j, m + 1, 0)).getUTCDate();
    const nde = Math.floor((dd - 1) / 7) + 1, ndeTerug = -(Math.floor((dim - dd) / 7) + 1);
    const dagMatch = () => {
      if (bymd) return bymd.some(x => x === dd || (x < 0 && dim + x + 1 === dd));
      if (byday) return byday.some(b => b.wd === wd && (!b.n || b.n === nde || b.n === ndeTerug));
      return dd === sd;
    };
    let ok = false;
    if (freq === 'DAILY') {
      ok = Math.round((d - dagVan(s.t)) / DAG) % iv === 0 && (!byday || byday.some(b => b.wd === wd)) && (!bym || bym.includes(m));
    } else if (freq === 'WEEKLY') {
      const wk = Math.floor((d - weekStart0) / (7 * DAG));
      ok = wk % iv === 0 && (byday ? byday.some(b => b.wd === wd) : wd === swd) && (!bym || bym.includes(m));
    } else if (freq === 'MONTHLY') {
      const mn = (j - sj) * 12 + (m - sm);
      ok = mn % iv === 0 && (!bym || bym.includes(m)) && dagMatch();
    } else if (freq === 'YEARLY') {
      ok = (j - sj) % iv === 0 && (bym ? bym.includes(m) : m === sm) && dagMatch();
    }
    if (!ok) continue;
    const t = d + tijdVanDag;
    if (t < s.t || t > until) continue;
    n++;
    yield t;
  }
}
// UTC-moment -> wandklok in bron-tz
function naarBron(utc, tz) { return geldigeTz(tz) ? wandklok(utc, tz) : utc; }

export { aanwezigheid, parseIcs, uitklappen };

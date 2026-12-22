/* Gelände des 40C3 (Hamburg Messe): Hallen, Orte und Wege für Karte und Wegzeiten.
 * Selbst gezeichnet, vereinfacht und nicht maßstabsgetreu. Quellen: Raumplan
 * „40C3 – wichtige Räume“ v4.1 und die Raumliste auf der Congress-Website.
 *
 * Koordinaten: Einheiten der SVG-Karte (x nach Osten, y nach Süden).
 * Ändert sich ein Raum, genügt es, ihn hier in `places` anzupassen.
 */
window.VENUE = (() => {
  'use strict';

  // Schätzwerte für die Wegzeit – vor Ort nachmessen und hier anpassen.
  const WALK = {
    metersPerUnit: 0.6,     // grob geschätzt, der Plan hat keinen Maßstab
    metersPerMin: 60,       // langsamer als normal: volle Gänge
    minPerFloor: 1,         // Treppe oder Rolltreppe, je Stockwerk
  };

  const halls = [
    { id: 'A3', label: [527, 90], pts: '494,7 611,32 565,191 444,159' },
    { id: 'A4', label: [735, 150], pts: '663,42 780,67 745,190 627,170' },
    { id: 'KA', name: '', pts: '625,170 747,191 736,239 614,211' },
    { id: 'A2', label: [499, 295], pts: '500,203 554,218 503,383 450,368' },
    { id: 'A1', label: [625, 335], pts: '605,226 727,253 675,445 549,415' },
    { id: 'B1', label: [872, 392], pts: '824,331 842,327 905,401 862,446 828,452 781,412' },
    { id: 'B2', label: [925, 478], pts: '905,424 921,420 1000,508 994,526 942,585 918,568 851,489 866,452' },
    { id: 'B3', label: [1030, 590], pts: '1012,524 1080,600 1074,622 1032,642 990,671 946,619 950,586 996,530' },
    { id: 'B4', label: [1137, 700], pts: '1086,611 1172,702 1168,722 1122,780 1086,778 1018,706 1020,682 1037,644 1078,625' },
    { id: 'B5', label: [930, 765], pts: '925,653 1049,800 941,877 818,735' },
    { id: 'B6', label: [745, 840], muted: true, pts: '680,655 892,920 783,995 632,810' },
    { id: 'B7', label: [752, 535], pts: '756,456 897,622 792,697 696,585' },
  ];

  // Freiflächen und Übergänge zwischen den Hallen
  const links = [
    '609,58 821,94 733,356 560,392 505,382 520,195',   // Hof zwischen den A-Hallen
    '716,274 829,346 812,368 712,298',                 // A1 – B1
    '790,410 808,430 780,482 762,470',                 // B1 – B7
    '800,514 878,514 872,534 812,534',                 // B2 – B7
    '702,604 720,616 704,676 688,664',                 // B7 – B6
    '748,655 762,672 716,710 704,692',                 // B7 – B6
    '866,652 882,640 906,668 890,684',                 // B7 – B5
    '796,690 812,680 836,716 820,734',                 // B7 – B5
    '1002,742 1036,716 1050,738 1016,762',             // B5 – B4
    '880,905 930,866 942,885 890,922',                 // B5 – B6
  ];

  // Orte. kind: stage = Vortragssaal, sos = Self-organized Session,
  // assembly = Assembly-Fläche, entrance = Eingang.
  //   at      nächster Wegpunkt aus `nodes`
  //   badge   Position des Zeichens, falls es neben dem Ort steht (sonst x/y)
  //   approx  Lage in der Halle nur ungefähr bekannt
  //   names   weitere Raumnamen aus Fahrplan und Hub
  const places = [
    { id: 'access', sign: '1', name: 'access', kind: 'stage', hall: 'A4', floor: 0, seats: 2992, x: 700, y: 108, at: 'A4', shape: '663,42 780,67 745,190 627,170' },
    { id: 'distribute', sign: '2', name: 'distribute', kind: 'stage', hall: 'B7', floor: 0, seats: 1982, x: 838, y: 607, at: 'B7', shape: '808,519 897,622 838,663 751,561' },
    { id: 'fork', sign: '3', name: 'fork', kind: 'stage', hall: 'B7', floor: 0, seats: 1532, x: 780, y: 638, at: 'B7', shape: '763,574 838,663 792,697 715,605' },
    { id: 'inspect', sign: '4', name: 'inspect', kind: 'stage', hall: 'B4', floor: 1, seats: 745, x: 1086, y: 698, at: 'B4', shape: '1074,656 1130,716 1103,741 1046,682' },
    { id: 'modify', sign: '5', name: 'modify', kind: 'stage', hall: 'A4', floor: 3, seats: 780, x: 656, y: 190, at: 'KA', shape: '625,170 698,183 690,209 618,201', info: ['Raum Chicago', 'Room Chicago'] },

    { id: 'sos-shanghai', sign: 'I', name: 'SoS Shanghai', kind: 'sos', hall: 'A4', floor: 2, area: 'A', seats: 58, x: 653, y: 216, badge: [586, 268], at: 'KA', info: ['Tische für Workshops', 'Tables for workshops'] },
    { id: 'sos-petersburg', sign: 'II', name: 'SoS Petersburg', kind: 'sos', hall: 'A4', floor: 2, area: 'A', seats: 58, x: 668, y: 219, badge: [630, 268], at: 'KA', info: ['Tische für Workshops', 'Tables for workshops'] },
    { id: 'sos-prag', sign: 'III', name: 'SoS Prag', kind: 'sos', hall: 'A4', floor: 2, area: 'A', seats: 84, x: 683, y: 222, badge: [674, 268], at: 'KA', info: ['Reihenbestuhlung für Vorträge', 'Theatre-style seating for talks'] },
    { id: 'sos-a1a', sign: 'A1.a', name: 'SoS Workshop A1.a', kind: 'sos', hall: 'A1', floor: 0, seats: 48, x: 659, y: 415, badge: [742, 436], at: 'A1', info: ['Bankettbestuhlung', 'Banquet seating'] },
    { id: 'sos-a1b', sign: 'A1.b', name: 'SoS Lecture A1.b', kind: 'sos', hall: 'A1', floor: 0, seats: 98, x: 664, y: 393, badge: [742, 396], at: 'A1', info: ['Reihenbestuhlung', 'Theatre-style seating'] },

    { id: 'wikipaka', sign: 'a', name: 'Wikipaka-Workshopraum', kind: 'assembly', hall: 'B1/B2', floor: 1, side: 'S', x: 880, y: 434, at: 'B12' },
    { id: 'jugend-hackt', sign: 'b', name: 'Jugend hackt', kind: 'assembly', hall: 'B1/B2', floor: 1, side: 'N', x: 905, y: 412, badge: [912, 396], at: 'B12' },
    { id: 'hexenhaus', sign: 'c', name: 'Hexenhaus', kind: 'assembly', hall: 'B1/B2', floor: 0, side: 'S', x: 856, y: 459, at: 'B12', names: ['Haecksenhaus'], info: ['Organisiert von den Haecksen', 'Organized by Haecksen'] },
    { id: 'hha', sign: 'd', name: 'Hardware Hacking Area', kind: 'assembly', hall: 'B2', floor: 0, x: 954, y: 571, at: 'B2', names: ['Hardware Hacking Area Mammoth', 'Hardware Hacking Area Kitteh', 'Hardware Hacking Area Otter', 'Hardware Hacking Village'] },
    { id: 'spaeti', sign: 'e', name: 'Späti x Komona', kind: 'assembly', hall: 'B2/B3', floor: 0, x: 1010, y: 553, at: 'B3', info: ['Bühne in der Ecke des Späti', 'Stage in the corner of Späti'] },
    { id: 'sendezentrum', sign: 'f', name: 'Sendezentrum Bühne', kind: 'assembly', hall: 'B3/B4', floor: 1, side: 'N', x: 1078, y: 614, badge: [1090, 592], at: 'B34' },
    { id: 'komonin', sign: 'g', name: 'Komonin', kind: 'assembly', hall: 'B3/B4', floor: 0, side: 'N', x: 1082, y: 631, badge: [1122, 618], at: 'B34', info: ['28 Plätze in Reihen und 4 Tische mit je 8 Plätzen', '28 seats in rows and 4 tables with 8 seats each'] },
    { id: 'bits-baeume', sign: 'h', name: 'Bits & Bäume Workshop', kind: 'assembly', hall: 'A1', floor: 0, x: 706, y: 293, at: 'A1N', shape: '706,265 723,268 709,322 690,317', names: ['Workshop Room 1', 'Workshop Room 2', 'Workshop Room 1 + 2'] },
    // Nicht auf dem Raumplan v4.1, nur in der Raumliste: Buchstaben von uns vergeben
    { id: 'kidspace', sign: 'i', name: 'Kidspace', kind: 'assembly', hall: 'B1', floor: 0, approx: true, x: 818, y: 407, at: 'B1', names: ['Einhorn', 'Elefant', 'Maus', 'Zitteraal'], info: ['Einhorn, Elefant, Maus, Zitteraal', 'Einhorn, Elefant, Maus, Zitteraal'] },
    { id: 'chaos-jetzt', sign: 'j', name: 'chaos.jetzt', kind: 'assembly', hall: 'B1', floor: 0, approx: true, x: 838, y: 363, at: 'B1', info: ['Kleine Bühne für Vortragende unter 27', 'Small stage for speakers under 27'] },
    { id: 'cms', sign: 'k', name: 'Chaos macht Schule', kind: 'assembly', hall: 'B1/B2', floor: 0, side: 'N', approx: true, x: 915, y: 420, badge: [948, 412], at: 'B12', names: ['CMS'], info: ['Workshop und Löten', 'Workshop and soldering'] },
    { id: 'chaos-west', sign: 'l', name: 'Chaos West', kind: 'assembly', hall: 'B2/B3', floor: 0, approx: true, x: 968, y: 527, at: 'B2' },
    { id: 'call-for-art', sign: 'm', name: 'Call for Art', kind: 'assembly', hall: 'B4', floor: 1, side: 'S', approx: true, x: 1100, y: 762, at: 'OST', info: ['Zwischen B4 und Eingang Ost', 'Between B4 and the east entrance'] },
    { id: 'heaven', name: 'Heaven', kind: 'assembly', hall: 'B1–B4', floor: 1 },   // genaue Lage unbekannt

    { id: 'eingang-mitte', sign: 'M', name: ['Eingang Mitte', 'Entrance Center'], kind: 'entrance', hall: '', floor: 0, x: 713, y: 236, badge: [782, 236], at: 'MITTE', shape: '697,222 736,231 727,253 690,245', names: ['Eingang Mitte', 'Entrance Center'], info: ['Infodesk, Welcome Center, Tickets und Vorverkauf, Garderobe', 'Info desk, welcome center, ticket and presale desk, cloakroom'] },
    { id: 'eingang-ost', sign: 'O', name: ['Eingang Ost', 'Entrance East'], kind: 'entrance', hall: '', floor: 0, x: 1169, y: 782, at: 'OST', shape: '1181,739 1215,774 1155,827 1122,790', names: ['Eingang Ost', 'Entrance East', 'Foyer East', 'Foyer Ost'], info: ['Awareness, C3Auti, CERT, Presse, Tickets und Vorverkauf', 'Awareness, C3Auti, CERT, press, ticket and presale desk'] },
  ];

  // Wegenetz: Punkte und Verbindungen. Die Länge ergibt sich aus den Koordinaten.
  const nodes = {
    A4: [690, 165], KA: [672, 205], MITTE: [712, 240], A1N: [703, 285], A1: [672, 390],
    B1: [835, 385], B12: [880, 435], B2: [945, 525], B3: [1010, 580], B34: [1055, 630], B4: [1080, 680], OST: [1150, 775],
    B7W: [775, 475], B7N: [822, 524], B7: [800, 590], B7S: [860, 655],
    B5N: [895, 675], B5: [1010, 750],
  };
  const edges = [
    'A4 KA', 'KA MITTE', 'MITTE A1N', 'A1N A1', 'A1N B1', 'B1 B12', 'B12 B2', 'B2 B3', 'B3 B34', 'B34 B4', 'B4 OST',
    'B1 B7W', 'B7W B7', 'B2 B7N', 'B7N B7', 'B7 B7S', 'B7S B5N', 'B5N B5', 'B5 B4',
  ].map((s) => s.split(' '));

  // ---------------------------------------------------------------- Suche nach Raumnamen
  const norm = (s) => String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const byId = {}, byName = {};
  places.forEach((p) => {
    byId[p.id] = p;
    [].concat(p.name, p.names || []).forEach((n) => { byName[norm(n)] = p; });
  });
  // Nur genaue Treffer: Freitext wie „in der Nähe von …“ bleibt ohne Ort
  const find = (name) => byName[norm(name)] || null;

  // ---------------------------------------------------------------- Wege
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  function shortest(from, to) {   // Dijkstra
    const best = { [from]: 0 }, prev = {}, open = new Set([from]);
    while (open.size) {
      const cur = [...open].reduce((a, b) => (best[b] < best[a] ? b : a));
      if (cur === to) break;
      open.delete(cur);
      for (const [a, b] of edges) {
        const next = a === cur ? b : b === cur ? a : null;
        if (!next) continue;
        const d = best[cur] + dist(nodes[a], nodes[b]);
        if (best[next] === undefined || d < best[next]) { best[next] = d; prev[next] = cur; open.add(next); }
      }
    }
    const path = [to];
    while (path[0] !== from) path.unshift(prev[path[0]]);
    return path;
  }
  // Weg zwischen zwei Orten: { points, min } oder null, wenn die Lage fehlt
  function route(a, b) {
    if (!a || !b || !a.at || !b.at) return null;
    if (a === b) return { points: [], min: 0 };
    const mid = a.at === b.at ? [] : shortest(a.at, b.at).map((n) => nodes[n]);
    const points = [[a.x, a.y], ...mid, [b.x, b.y]];
    let len = 0;
    for (let i = 1; i < points.length; i++) len += dist(points[i - 1], points[i]);
    // Gleiche Halle: nur der Unterschied. Sonst erst ins Erdgeschoss, dann wieder hoch.
    const floors = a.hall === b.hall ? Math.abs(a.floor - b.floor) : a.floor + b.floor;
    const min = len * WALK.metersPerUnit / WALK.metersPerMin + floors * WALK.minPerFloor;
    return { points, min: Math.max(1, Math.round(min)) };
  }

  return { version: '4.1', halls, links, places, byId, find, route };
})();

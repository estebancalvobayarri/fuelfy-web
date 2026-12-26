// Demo sin servidor: sustituye la base de datos, las rutas y el buscador por datos de ejemplo.
'use strict';
const leeDemo = () => { try { return JSON.parse(localStorage.getItem('demo-cliente')) || {}; } catch (e) { return {}; } };
const cliente = leeDemo();
window.CONFIG = {
  nombre: cliente.nombre || 'Transportes Ejemplo', logo: '', color: cliente.color || '#0B5394',
  supabaseUrl: 'demo', supabaseKey: 'demo', web: '', rutas: 'demo-rutas/', buscador: 'demo-buscador', mapa: '',
};
const CIUDADES = { Valencia: [39.4699, -.3763], Madrid: [40.4168, -3.7038], Barcelona: [41.3874, 2.1686], Zaragoza: [41.6488, -.8891], Bilbao: [43.263, -2.935] };
const diaD = (mas = 0) => new Date(Date.now() + mas * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });

// ---------- tablas de ejemplo ----------
let sem = 7; const azar = () => (sem = sem * 16807 % 2147483647) / 2147483647;
const EMP = 'empresa', tablas = {
  perfiles: [{ id: 'u', empresa_id: EMP, rol: 'gestor', nombre: 'Demo', empresas: { nombre: '', alias: 'demo', reenvio: 'precios@tuempresa.es' } }],
  camiones: [['1234 LBC', 'Tractora, doble depósito', 1200, 33], ['5678 MDF', 'Tractora', 1000, 31.5], ['9012 KGH', 'Rígido', 600, 26], ['3456 MJL', 'Tractora', 1400, 34]]
    .map(([matricula, descripcion, capacidad_litros, consumo_l_100km], i) => ({ id: 'c' + i, empresa_id: EMP, matricula, descripcion, capacidad_litros, consumo_l_100km, activo: true })),
  empresa_remitentes: [{ remitente: 'trafico@tuempresa.es', empresa_id: EMP }], estaciones_excluidas: [], rutas_guardadas: [], precios_vigentes: [], envios: [],
  correos: ['Verde', 'Azul', 'Roja', 'Verde', 'Azul'].map((proveedor, i) => ({ recibido: new Date(Date.now() - (i + 1) * 5 * 36e5).toISOString(), proveedor, fecha_precios: diaD(i < 2 ? 1 : 0), n_precios: ESTACIONES.filter(e => e[0] === proveedor).length, n_sin_ubicar: 0, estado: 'ok' })),
};
// Mañana: la tarjeta Azul baja, la Verde sube y de la Roja aún no ha llegado el email
const BASE = { Azul: 1.262, Verde: 1.25, Roja: 1.271 }, MANANA = { Azul: -.018, Verde: .009 };
ESTACIONES.forEach(([proveedor, nombre, municipio, lat, lon], i) => {
  // las que están al pie de una ruta, algo más baratas, para que los ejemplos sean razonables
  const d = Math.min(...RUTAS.flatMap(r => r[4].map(([x, y]) => Math.hypot((x - lon) * 85, (y - lat) * 111))));
  const p = BASE[proveedor] - .02 + Math.min(d, 12) * .004 + (azar() + azar() - 1) * .06, fila = (f, v) => ({ id: 'e' + i, proveedor, nombre, direccion: null, municipio, provincia: null, lat, lon, confianza: 'alta', fecha: f, precio_sin_iva: v.toFixed(3), precio_con_iva: (v * 1.21).toFixed(3) });
  tablas.precios_vigentes.push(fila(diaD(), p));
  if (proveedor in MANANA) tablas.precios_vigentes.push(fila(diaD(1), p + MANANA[proveedor]));
});
for (let i = 0; i < 64; i++) {
  const r = RUTAS[Math.floor(azar() * RUTAS.length)], e = ESTACIONES[Math.floor(azar() * ESTACIONES.length)], c = tablas.camiones[Math.floor(azar() * 4)];
  const litros = Math.round((.45 + azar() * .35) * c.capacidad_litros / 10) * 10, ref = 1.262, elegido = ref - .024 + (azar() - .5) * .05;
  tablas.envios.push({ id: 'v' + i, creado: new Date(Date.now() - i * 1.35 * 864e5 - azar() * 3e7).toISOString(), fecha_precios: '', camion_id: c.id, matricula: c.matricula, origen: r[0], destino: r[1], km_ruta: r[2],
    estacion_id: 'e', estacion_nombre: e[1], tarjeta: e[0], precio_elegido: elegido.toFixed(3), litros, precio_referencia: ref, n_referencia: 6, referencia: 'media', ahorro_eur: ((ref - elegido) * litros).toFixed(2) });
}

// ---------- imita lo que la app usa de Supabase ----------
let serie = 0;
function consultaDemo(t) {
  const filtros = []; let accion = 'leer', datos, orden = [], rango = null, uno = false;
  const hacer = () => {
    const pasa = f => filtros.every(g => g(f));
    let r;
    if (accion === 'poner') {
      r = [].concat(datos).map(d => ({ id: 'n' + ++serie, creado: new Date().toISOString(), activo: true, ...d }));
      for (const f of r) if (t === 'envios') f.ahorro_eur = ((f.precio_referencia - f.precio_elegido) * f.litros).toFixed(2);
      tablas[t].push(...r);
    } else if (accion === 'cambiar') { r = tablas[t].filter(pasa); r.forEach(f => Object.assign(f, datos)); }
    else if (accion === 'borrar') { r = tablas[t].filter(pasa); tablas[t] = tablas[t].filter(f => !pasa(f)); }
    else r = tablas[t].filter(pasa);
    for (const [c, asc] of [...orden].reverse()) r = [...r].sort((a, b) => (a[c] > b[c] ? 1 : a[c] < b[c] ? -1 : 0) * (asc ? 1 : -1));
    if (rango) r = r.slice(rango[0], rango[1] + 1);
    return { data: uno ? r[0] || null : r, error: null };
  };
  const q = {
    select: () => q, eq: (c, v) => (t === 'perfiles' || filtros.push(f => f[c] === v), q), is: (c, v) => (filtros.push(f => (f[c] ?? null) === v), q),
    gte: (c, v) => (filtros.push(f => f[c] >= v), q), lt: (c, v) => (filtros.push(f => f[c] < v), q), in: (c, v) => (filtros.push(f => v.includes(f[c])), q),
    order: (c, o = {}) => (orden.push([c, o.ascending !== false]), q), limit: n => (rango = [0, n - 1], q), range: (a, b) => (rango = [a, b], q),
    single: () => (uno = true, q), maybeSingle: () => (uno = true, q),
    insert: d => (accion = 'poner', datos = d, q), upsert: d => (accion = 'poner', datos = d, q), update: d => (accion = 'cambiar', datos = d, q), delete: () => (accion = 'borrar', q),
    then: (ok, mal) => Promise.resolve().then(hacer).then(ok, mal),
  };
  return q;
}
const sesion = { user: { id: 'u', email: '' } };
window.supabase = { createClient: () => ({ from: consultaDemo, auth: { getSession: async () => ({ data: { session: sesion } }), onAuthStateChange() {}, signOut: async () => ({}) } }) };

// ---------- rutas y buscador ----------
const cerca = ([lon, lat]) => Object.keys(CIUDADES).find(c => Math.hypot(CIUDADES[c][0] - lat, CIUDADES[c][1] - lon) < .02);
window.fetch = async url => {
  const json = o => ({ ok: true, json: async () => o });
  if (String(url).startsWith('demo-buscador')) {
    const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), t = norm(decodeURIComponent(url.split('q=')[1].split('&')[0]));
    const l = Object.keys(CIUDADES).filter(c => norm(c).startsWith(t));
    return json({ features: (l.length ? l : Object.keys(CIUDADES)).map(c => ({ properties: { name: c, state: l.length ? '' : 'Disponible en la demo' }, geometry: { coordinates: [CIUDADES[c][1], CIUDADES[c][0]] } })) });
  }
  const pts = url.slice('demo-rutas/'.length).split('?')[0].split(';').map(p => p.split(',').map(Number)), a = cerca(pts[0]), b = cerca(pts.at(-1));
  const r = RUTAS.find(x => (x[0] === a && x[1] === b) || (x[0] === b && x[1] === a));
  if (!r) throw new Error('sin ruta');
  let km = r[2], min = r[3];
  if (pts.length === 3) {   // con parada: desvío aproximado, ida y vuelta desde el punto más cercano de la ruta
    const [lo, la] = pts[1], kx = 111.3 * Math.cos(la * Math.PI / 180); let d = 1e9;
    for (let i = 1; i < r[4].length; i++) {
      const [x1, y1] = r[4][i - 1], [x2, y2] = r[4][i], dx = (x2 - x1) * kx, dy = (y2 - y1) * 111, px = (lo - x1) * kx, py = (la - y1) * 111;
      const s = Math.max(0, Math.min(1, (px * dx + py * dy) / (dx * dx + dy * dy || 1))); d = Math.min(d, Math.hypot(px - s * dx, py - s * dy));
    }
    km += d * 2.4; min += d * 2.4;
  }
  return json({ code: 'Ok', routes: [{ distance: km * 1000, duration: min * 60, legs: [{}], geometry: { coordinates: r[0] === a ? r[4] : [...r[4]].reverse() } }] });
};

// ---------- mapa dibujado (en la app real, el de calles) ----------
L.tileLayer = () => {
  const capa = (geometry, o) => L.geoJSON({ type: 'Feature', properties: {}, geometry }, { interactive: false, style: o });
  const g = L.layerGroup([capa(MAPA_VEC, { stroke: false, fillColor: '#E3E7E3', fillOpacity: 1 }), capa(MAPA_ESP, { color: '#9FB0B8', weight: 1, fillColor: '#FAFBF8', fillOpacity: 1 }), capa(MAPA_PROV, { color: '#D8DFE0', weight: 1, fill: false })]);
  for (const [c, p] of Object.entries(CIUDADES)) g.addLayer(L.marker(p, { interactive: false, keyboard: false, zIndexOffset: -900, icon: L.divIcon({ className: 'ciudad', iconSize: null, html: c }) }));
  g.getAttribution = () => 'Rutas © OpenStreetMap, mapa IGN';
  return g;
};

// ---------- nombre y color del cliente ----------
addEventListener('DOMContentLoaded', () => {
  const f = document.getElementById('f-cliente'), n = document.getElementById('cli-nombre'), c = document.getElementById('cli-color');
  n.value = cliente.nombre || ''; c.value = window.CONFIG.color;
  const poner = () => {
    const nombre = n.value.trim() || 'Transportes Ejemplo';
    document.querySelectorAll('.marca').forEach(m => { m.textContent = nombre; });
    window.ponerColor(c.value);
    try { localStorage.setItem('demo-cliente', JSON.stringify({ nombre: n.value.trim(), color: c.value })); } catch (e) {}
  };
  n.oninput = c.oninput = poner; f.onsubmit = e => e.preventDefault();
  // Empieza con una ruta calculada
  const espera0 = setInterval(() => {
    if (!marcadores.size) return;
    clearInterval(espera0);
    const sitio = k => ({ label: k, sub: '', lat: CIUDADES[k][0], lon: CIUDADES[k][1] });
    lugares = { origen: sitio('Valencia'), destino: sitio('Madrid') }; $('origen').value = 'Valencia'; $('destino').value = 'Madrid';
    calcular();
  }, 100);
});

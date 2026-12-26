// Inicio de sesión (Supabase) y pantalla de Flota.
// La clave publicable no es secreta: lo que protege los datos son las reglas
// de seguridad por filas de la base de datos (cada empresa solo ve lo suyo).
'use strict';

const { supabaseUrl: SUPABASE_URL, supabaseKey: SUPABASE_KEY, web: WEB } = window.CONFIG;   // config.js

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const q = id => document.getElementById(id);
const escH = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let perfil = null, camiones = [], rutaArrancada = false;
// Si se llega desde un enlace de invitación o de recuperar contraseña, primero se elige contraseña
const modoNueva = /type=(invite|recovery)/.test(location.hash);

function mensaje(id, texto, tipo = 'error') {
  const el = q(id); el.hidden = !texto; el.className = 'msg ' + tipo; el.textContent = texto || '';
}

// ---------- nombre, logo y color del cliente (config.js) ----------
(() => {
  const { nombre, logo, color } = window.CONFIG, raiz = document.documentElement;
  document.title = nombre;
  document.querySelectorAll('.marca').forEach(m => {
    if (logo) { const i = document.createElement('img'); i.src = logo; i.alt = nombre; m.replaceChildren(i); } else m.textContent = nombre;
  });
  window.ponerColor = color => {
  if (!/^#[0-9a-f]{6}$/i.test(color || '')) return;
  raiz.style.setProperty('--accent', color);
  // Texto blanco u oscuro sobre el color, el que mejor contraste
  const [r, g, b] = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16) / 255).map(c => c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
  const lum = .2126 * r + .7152 * g + .0722 * b;
  raiz.style.setProperty('--on-accent', 1.05 / (lum + .05) >= (lum + .05) / .0615 ? '#FFFFFF' : '#17212B');
  };
  window.ponerColor(color);
})();

// ---------- pantallas ----------
function verEntrada(modo = 'entrar') {
  try { const aviso = sessionStorage.getItem('avisoEntrada'); if (aviso) { sessionStorage.removeItem('avisoEntrada'); setTimeout(() => mensaje('msg-entrar', aviso), 0); } } catch (e) {}
  q('pantalla-app').hidden = true; q('pantalla-entrar').hidden = false;
  q('f-entrar').hidden = modo !== 'entrar'; q('f-nueva').hidden = modo !== 'nueva';
}

// Al cambiar de usuario se recarga la página: así no queda nada (precios, estaciones elegidas,
// camiones) del usuario anterior, que puede ser de otra empresa
let usuarioActual = null;
async function verApp(session) {
  if (usuarioActual && usuarioActual !== session.user.id) { location.reload(); return; }
  usuarioActual = session.user.id;
  const { data, error } = await sb.from('perfiles').select('empresa_id, rol, nombre, empresas(nombre, alias, reenvio)').eq('id', session.user.id).maybeSingle();
  if (error || !data) {
    try { sessionStorage.setItem('avisoEntrada', 'Tu usuario no está asociado a ninguna empresa todavía. Pide que te den de alta y vuelve a entrar.'); } catch (e) {}
    await sb.auth.signOut();
    return;
  }
  perfil = data;
  q('empresa').textContent = data.empresas?.nombre || '';
  q('usuario').textContent = session.user.email;
  q('flota-aviso').hidden = data.rol === 'gestor';
  q('b-nuevo').hidden = data.rol !== 'gestor';
  q('pantalla-entrar').hidden = true; q('pantalla-app').hidden = false;
  await cargarCamiones();
  // Los precios de los proveedores (dirección de reenvío, remitentes y emails recibidos) solo son cosa del gestor
  const gestor = data.rol === 'gestor';
  document.querySelector('.precios-rec').hidden = !gestor;
  q('correos-toggle').hidden = !gestor;
  if (!gestor) q('correos').hidden = true;
  if (gestor) { cargarCorreos(); cargarRemitentes(); }
  if (!rutaArrancada) { rutaArrancada = true; window.Ruta.iniciar(camiones); }
  else window.Ruta.ponerCamiones(camiones);
}

// ---------- entrar / salir / contraseña ----------
q('f-entrar').addEventListener('submit', async (e) => {
  e.preventDefault(); mensaje('msg-entrar', '');
  q('b-entrar').disabled = true; q('b-entrar').textContent = 'Entrando…';
  const { error } = await sb.auth.signInWithPassword({ email: q('email').value.trim(), password: q('pass').value });
  q('b-entrar').disabled = false; q('b-entrar').textContent = 'Entrar';
  if (error) mensaje('msg-entrar', error.message.includes('Invalid login') ? 'El email o la contraseña no son correctos.' : 'No se ha podido entrar: ' + error.message);
});

q('b-olvido').addEventListener('click', async () => {
  const email = q('email').value.trim();
  if (!email) return mensaje('msg-entrar', 'Escribe tu email arriba y vuelve a pulsar "He olvidado mi contraseña".');
  const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: WEB });
  mensaje('msg-entrar', error ? 'No se ha podido enviar el email: ' + error.message
    : 'Si ese email tiene usuario, recibirás un enlace para crear una contraseña nueva.', error ? 'error' : 'ok');
});

q('f-nueva').addEventListener('submit', async (e) => {
  e.preventDefault();
  const { error } = await sb.auth.updateUser({ password: q('pass-nueva').value });
  if (error) return mensaje('msg-nueva', 'No se ha podido guardar: ' + error.message);
  const { data } = await sb.auth.getSession();
  history.replaceState(null, '', location.pathname);
  if (data.session) verApp(data.session);
});

q('b-salir').addEventListener('click', async () => { await sb.auth.signOut(); });

sb.auth.onAuthStateChange((evento, session) => {
  if (evento === 'PASSWORD_RECOVERY') return verEntrada('nueva');
  if (evento === 'SIGNED_OUT') { q('pass').value = ''; q('pantalla-app').hidden = true; location.reload(); return; }
  if (evento === 'SIGNED_IN' && session && !modoNueva && q('f-nueva').hidden) verApp(session);
});

(async () => {
  if (modoNueva) return verEntrada('nueva');
  const { data } = await sb.auth.getSession();
  if (data.session) verApp(data.session); else verEntrada();
})();

// ---------- pestañas ----------
function pestaña(cual) {
  q('pantalla-app').dataset.vista = cual;
  for (const t of ['ruta', 'flota', 'ahorro']) {
    q('t-' + t).setAttribute('aria-selected', cual === t);
    q('vista-' + t).hidden = cual !== t;
  }
  q('dash').hidden = cual !== 'ahorro';
  if (cual === 'ahorro') cargarAhorro();
  if (cual === 'ruta') window.Ruta.refrescarMapa();
  window.scrollTo({ top: 0 });
}
q('t-ruta').onclick = () => pestaña('ruta');
q('t-flota').onclick = () => pestaña('flota');
q('t-ahorro').onclick = () => pestaña('ahorro');

// ---------- flota ----------
async function cargarCamiones() {
  const { data, error } = await sb.from('camiones').select('*').order('activo', { ascending: false }).order('matricula');
  if (error) { q('flota').innerHTML = `<p class="empty">No se han podido cargar los camiones: ${escH(error.message)}</p>`; return; }
  camiones = data;
  pintarFlota();
}

function pintarFlota() {
  const gestor = perfil?.rol === 'gestor';
  const activos = camiones.filter(c => c.activo).length;
  q('flota-n').textContent = camiones.length ? `${activos} en servicio${camiones.length > activos ? ` · ${camiones.length - activos} de baja` : ''}` : '';
  if (!camiones.length) {
    q('flota').innerHTML = `<p class="empty">Todavía no hay camiones. ${gestor ? 'Pulsa "Añadir camión" y escribe su matrícula y la capacidad del depósito.' : 'El gestor de la empresa puede darlos de alta.'}</p>`;
    return;
  }
  q('flota').innerHTML = camiones.map(c => `
    <div class="cam${c.activo ? '' : ' inactivo'}" data-id="${c.id}">
      <div style="min-width:0"><div class="mat">${escH(c.matricula)}</div>
        <div class="sub">${c.capacidad_litros.toLocaleString('es-ES')} l · ${String(c.consumo_l_100km).replace('.', ',')} l/100 km${c.activo ? '' : ' · de baja'}${c.descripcion ? ' · ' + escH(c.descripcion) : ''}</div></div>
      ${gestor ? `<div class="acc"><button class="mini" data-acc="editar" type="button">Editar</button><button class="mini peligro" data-acc="borrar" type="button">Borrar</button></div>` : ''}
    </div>`).join('');
  q('flota').querySelectorAll('button[data-acc]').forEach(b => b.onclick = () => {
    const fila = b.closest('.cam'), cam = camiones.find(c => c.id === fila.dataset.id);
    if (b.dataset.acc === 'editar') abrirForm(cam);
    else confirmarBorrado(fila, cam);
  });
}

function abrirForm(cam) {
  mensaje('msg-cam', '');
  q('cam-id').value = cam?.id || '';
  q('cam-mat').value = cam?.matricula || '';
  q('cam-cap').value = cam?.capacidad_litros || '';
  q('cam-con').value = cam?.consumo_l_100km ?? 35;
  q('cam-desc').value = cam?.descripcion || '';
  q('cam-activo').checked = cam ? cam.activo : true;
  q('b-guardar').textContent = cam ? 'Guardar cambios' : 'Añadir camión';
  q('f-cam').hidden = false; q('cam-mat').focus();
}
q('b-nuevo').onclick = () => abrirForm(null);
q('b-cancelar').onclick = () => { q('f-cam').hidden = true; };

q('f-cam').addEventListener('submit', async (e) => {
  e.preventDefault(); mensaje('msg-cam', '');
  const id = q('cam-id').value;
  const fila = {
    matricula: q('cam-mat').value.trim().toUpperCase().replace(/\s+/g, ' '),
    capacidad_litros: Math.round(+q('cam-cap').value),
    consumo_l_100km: +q('cam-con').value,
    descripcion: q('cam-desc').value.trim() || null,
    activo: q('cam-activo').checked,
  };
  if (!id) fila.empresa_id = perfil.empresa_id;
  const { error } = id ? await sb.from('camiones').update(fila).eq('id', id) : await sb.from('camiones').insert(fila);
  if (error) {
    const dup = error.code === '23505';
    return mensaje('msg-cam', dup ? `Ya hay un camión con la matrícula ${fila.matricula}.` : 'No se ha podido guardar: revisa que la capacidad esté entre 50 y 3.000 l y el consumo entre 10 y 80 l/100 km.');
  }
  q('f-cam').hidden = true;
  await cargarCamiones();
  window.Ruta.ponerCamiones(camiones);
});

// Confirmación dentro de la página (la web no usa ventanas emergentes)
function confirmarBorrado(fila, cam) {
  const acc = fila.querySelector('.acc');
  acc.innerHTML = `<span class="sub">¿Borrar ${escH(cam.matricula)}?</span><button class="mini peligro" type="button" data-si>Sí, borrar</button><button class="mini" type="button" data-no>No</button>`;
  acc.querySelector('[data-no]').onclick = pintarFlota;
  acc.querySelector('[data-si]').onclick = async () => {
    const { error } = await sb.from('camiones').delete().eq('id', cam.id);
    if (error) { acc.innerHTML = '<span class="sub">No se ha podido borrar.</span>'; return; }
    await cargarCamiones();
    window.Ruta.ponerCamiones(camiones);
  };
}

// ---------- registro de envíos e informe de ahorro ----------
window.Registro = {
  async guardar(datos) {
    if (!perfil) throw new Error('tu usuario no pertenece a ninguna empresa');
    const { error } = await sb.from('envios').insert({ ...datos, empresa_id: perfil.empresa_id });
    if (error) throw new Error(error.message);
  },
  // Último envío de la misma ruta (camión, origen, destino y día de precios) en los últimos `min` minutos
  async reciente(d, min) {
    if (!perfil) return null;
    let q = sb.from('envios').select('id, estacion_id, litros')
      .eq('empresa_id', perfil.empresa_id).eq('origen', d.origen).eq('destino', d.destino).eq('fecha_precios', d.fecha_precios)
      .gte('creado', new Date(Date.now() - min * 60 * 1000).toISOString())
      .order('creado', { ascending: false }).limit(1);
    q = d.camion_id ? q.eq('camion_id', d.camion_id) : q.is('camion_id', null);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    return data[0] || null;
  },
  async borrar(id) {
    const { data, error } = await sb.from('envios').delete().eq('id', id).select('id');
    if (error) throw new Error(error.message);
    if (!data.length) throw new Error('sin permiso para borrarlo');
  },
};

// ---------- rutas guardadas sin enviar (para mandarlas más adelante) ----------
window.RutasGuardadas = {
  async listar() {
    if (!perfil) return [];
    const { data, error } = await sb.from('rutas_guardadas').select('*').order('creado', { ascending: false }).limit(500);
    if (error) throw new Error(error.message);
    return data;
  },
  async guardar(fila) {
    if (!perfil) throw new Error('tu usuario no pertenece a ninguna empresa');
    const { data, error } = await sb.from('rutas_guardadas').insert({ ...fila, empresa_id: perfil.empresa_id }).select().single();
    if (error) throw new Error(error.message);
    return data;
  },
  async borrar(id) {
    const { error } = await sb.from('rutas_guardadas').delete().eq('id', id);
    if (error) throw new Error(error.message);
  },
};

const eurA = n => (+n).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
let enviosPeriodo = [];

function rangoPeriodo(v) {
  const h = new Date(), y = h.getFullYear(), m = h.getMonth();
  if (v === 'mes') return [new Date(y, m, 1), null];
  if (v === 'mes-ant') return [new Date(y, m - 1, 1), new Date(y, m, 1)];
  if (v === '3m') return [new Date(y, m - 2, 1), null];
  if (v === '6m') return [new Date(y, m - 5, 1), null];
  if (v === 'anio') return [new Date(y, 0, 1), null];
  return [null, null];
}

async function cargarAhorro() {
  if (!perfil) return;
  const [desde, hasta] = rangoPeriodo(q('periodo').value);
  const consulta = () => {
    let c = sb.from('envios').select('*').order('creado', { ascending: false }).order('id');
    if (desde) c = c.gte('creado', desde.toISOString());
    if (hasta) c = c.lt('creado', hasta.toISOString());
    return c;
  };
  let data, error;
  try { data = await todas(consulta); } catch (e) { error = e; }
  if (error) { q('a-lista').innerHTML = `<p class="empty">No se ha podido cargar el informe: ${escH(error.message)}</p>`; return; }
  enviosPeriodo = data;
  pintarAhorro(data);
}
q('periodo').onchange = cargarAhorro;

function pintarAhorro(env) {
  const [desde] = rangoPeriodo(q('periodo').value);
  const etiqueta = q('periodo').selectedOptions[0].textContent + (desde ? ` · desde el ${desde.toLocaleDateString('es-ES')}` : '');
  window.Dash.pintar(env, { desde, etiqueta, empresa: perfil?.empresas?.nombre });
  q('a-lista').innerHTML = env.length ? env.map(e => {
    const d = new Date(e.creado);
    return `<div class="env">
      <div class="nm">${escH(e.estacion_nombre)}</div><div class="ah${+e.ahorro_eur < 0 ? ' extra' : ''}" title="${e.referencia === 'media' ? 'Frente a la media de las otras paradas de la ruta' : 'Frente a la parada más cara de la ruta (cálculo anterior)'}">${eurA(e.ahorro_eur)}</div>
      <div class="sub">${d.toLocaleDateString('es-ES')} · ${escH(e.matricula || 'sin camión')} · ${escH(e.origen)} → ${escH(e.destino)}</div>
      <div class="sub" style="text-align:right">${(+e.precio_elegido).toFixed(3).replace('.', ',')} €/l · ${Math.round(e.litros)} l</div>
    </div>`;
  }).join('') : '<p class="empty">Todavía no hay repostajes en este periodo. Se guardan al pulsar "Enviar por WhatsApp" en la pestaña Ruta.</p>';
}

// CSV de repostajes enviados (separado por «;» y con coma decimal, para abrirlo en Excel)
function csvEnvios(envios, general = false) {
  const cab = [...(general ? ['empresa', 'enviado_por'] : []), 'fecha', 'matricula', 'origen', 'destino', 'km_ruta', 'estacion', 'tarjeta', 'precio_elegido', 'litros', 'referencia', 'precio_referencia', 'paradas_en_la_media', 'estacion_mas_cara', 'precio_mas_cara', 'ahorro_eur'];
  const celda = v => { const t = v == null ? '' : String(v); return /[;"\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  const num = v => v == null ? '' : String(v).replace('.', ',');
  const filas = envios.map(e => [...(general ? [e.empresa, e.enviado_por] : []), new Date(e.creado).toLocaleString('es-ES'), e.matricula, e.origen, e.destino, num(e.km_ruta), e.estacion_nombre, e.tarjeta,
    num(e.precio_elegido), num(e.litros), e.referencia === 'media' ? 'media de la ruta' : 'parada más cara', num(e.precio_referencia ?? e.precio_cara), e.n_referencia ?? '', e.estacion_cara_nombre, num(e.precio_cara), num(e.ahorro_eur)].map(celda).join(';'));
  return '\ufeff' + [cab.join(';'), ...filas].join('\r\n');
}
function descargar(nombre, texto) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([texto], { type: 'text/csv;charset=utf-8' }));
  a.download = nombre;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
q('b-csv').onclick = () => descargar(`ahorro-${q('periodo').value}-${new Date().toISOString().slice(0, 10)}.csv`, csvEnvios(enviosPeriodo));

// ---------- precios de la empresa (Supabase) ----------
// La vista precios_vigentes da, por tarjeta, los precios en vigor hoy y los siguientes que ya hayan llegado
const diaMadrid = (mas = 0) => new Date(Date.now() + mas * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });
window.Precios = {
  hoy: () => diaMadrid(),
  async cargar() {
    const filas = await todas(() => sb.from('precios_vigentes').select('*').order('id').order('fecha'));
    const hoy = diaMadrid(), manana = diaMadrid(1), porId = new Map(), fechas = {};
    for (const r of filas) {
      if (r.lat == null || r.confianza === 'pendiente') continue;   // sin ubicar: no puede ir en el mapa ni en las rutas
      if (!porId.has(r.id)) porId.set(r.id, { id: r.id, n: r.nombre, t: r.proveedor, lat: r.lat, lon: r.lon, dir: r.direccion || '', mun: r.municipio || '', prov: r.provincia || '', c: r.confianza, hoy: null, prox: null });
      const v = { p: +r.precio_sin_iva, pi: +(r.precio_con_iva ?? r.precio_sin_iva * 1.21), f: r.fecha };
      if (r.fecha <= hoy) { porId.get(r.id).hoy = v; fechas[r.proveedor] = r.fecha; } else porId.get(r.id).prox = v;
    }
    const est = [...porId.values()];
    return { est, hoy, manana, fechas, hayManana: est.some(e => e.prox && e.prox.f <= manana) };
  },
};
// Supabase devuelve como mucho 1.000 filas por consulta: se piden por páginas
async function todas(consulta) {
  const out = [];
  for (let i = 0; ; i += 1000) {
    const { data, error } = await consulta().range(i, i + 999);
    if (error) throw error;
    out.push(...data);
    if (data.length < 1000) return out;
  }
}

// ---------- estaciones quitadas del mapa por el gestor (toda la empresa) ----------
window.Seleccion = {
  puedeEditar: () => perfil?.rol === 'gestor',
  async cargar() {
    if (!perfil) return new Set();
    const { data, error } = await sb.from('estaciones_excluidas').select('estacion_id');
    if (error) throw error;
    return new Set(data.map(r => r.estacion_id));
  },
  async guardar(quitar, poner) {
    if (quitar.length) {
      const { error } = await sb.from('estaciones_excluidas').upsert(quitar.map(id => ({ empresa_id: perfil.empresa_id, estacion_id: id })), { onConflict: 'empresa_id,estacion_id', ignoreDuplicates: true });
      if (error) throw error;
    }
    if (poner.length) {
      const { error } = await sb.from('estaciones_excluidas').delete().in('estacion_id', poner);
      if (error) throw error;
    }
  },
};

// ---------- emails de precios recibidos (pestaña Flota) ----------
async function cargarCorreos() {
  const emp = perfil?.empresas;
  q('reenvio-dir').textContent = emp?.reenvio || 'Sin buzón configurado';
  const { data, error } = await sb.from('correos').select('recibido, remitente, proveedor, fecha_precios, n_precios, n_sin_ubicar, estado').order('recibido', { ascending: false }).limit(10);
  if (error) { q('correos-n').textContent = ''; q('correos').innerHTML = `<p class="empty">No se han podido cargar: ${escH(error.message)}</p>`; return; }
  const avisos = data.filter(c => c.estado !== 'ok' || c.n_sin_ubicar).length;
  q('correos-n').textContent = data.length ? `${data.length} último${data.length === 1 ? '' : 's'}${avisos ? ` · ${avisos} con aviso${avisos === 1 ? '' : 's'}` : ''}` : '';
  q('correos').innerHTML = htmlCorreos(data);
}
function htmlCorreos(data) {
  return data.length ? data.map(c => {
    const d = new Date(c.recibido);
    const estado = c.estado === 'ok'
      ? `${c.n_precios} precios${c.n_sin_ubicar ? ` · <span class="pill pend">${c.n_sin_ubicar} sin ubicar</span>` : ''}`
      : c.estado === 'sin_lector' ? '<span class="pill pend">Proveedor aún no reconocido</span>' : '<span class="pill pend">Error al leerlo</span>';
    return `<div class="env"><div class="nm">${escH(c.proveedor || c.remitente || 'Email')}</div><div class="sub" style="text-align:right">${d.toLocaleDateString('es-ES')} ${d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}</div>
      <div class="sub">${c.fecha_precios ? 'Precios del ' + new Date(c.fecha_precios + 'T12:00').toLocaleDateString('es-ES') + ' · ' : ''}${estado}</div></div>`;
  }).join('') : '<p class="empty">Todavía no ha llegado ningún email de precios.</p>';
}

q('correos-toggle').onclick = () => {
  const abrir = q('correos').hidden;
  q('correos').hidden = !abrir;
  q('correos-toggle').setAttribute('aria-expanded', abrir);
};

// ---------- direcciones desde las que la empresa reenvía los precios ----------
const emailOk = e => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e);
function pintarRemitentes(ul, lista, puedeQuitar, quitar) {
  ul.innerHTML = lista.length ? lista.map(r => `<li><span>${escH(r)}</span>${puedeQuitar ? `<button class="mini" type="button" data-rem="${escH(r)}">Quitar</button>` : ''}</li>`).join('')
    : '<li class="small">Todavía no hay ninguna: los emails de precios no se cargarán hasta que añadas al menos una.</li>';
  ul.querySelectorAll('[data-rem]').forEach(b => b.onclick = () => { b.disabled = true; quitar(b.dataset.rem); });
}
async function cargarRemitentes() {
  const gestor = perfil?.rol === 'gestor';
  q('f-rem').hidden = !gestor;
  const { data, error } = await sb.from('empresa_remitentes').select('remitente').order('remitente');
  if (error) { q('rem-lista').innerHTML = `<li class="small">No se han podido cargar: ${escH(error.message)}</li>`; return; }
  pintarRemitentes(q('rem-lista'), data.map(r => r.remitente), gestor, async (r) => {
    const { error: e } = await sb.from('empresa_remitentes').delete().eq('remitente', r);
    if (e) mensaje('msg-rem', 'No se ha podido quitar: ' + e.message); else mensaje('msg-rem', '');
    cargarRemitentes();
  });
}
q('f-rem').addEventListener('submit', async (ev) => {
  ev.preventDefault(); mensaje('msg-rem', '');
  const r = q('rem-email').value.trim().toLowerCase();
  if (!emailOk(r)) return mensaje('msg-rem', 'Escribe una dirección de email válida.');
  q('b-rem').disabled = true;
  const { error } = await sb.from('empresa_remitentes').insert({ remitente: r, empresa_id: perfil.empresa_id });
  q('b-rem').disabled = false;
  if (error) return mensaje('msg-rem', /duplicate|23505/.test(error.message + error.code) ? 'Esa dirección ya está dada de alta (en tu empresa o en otra).' : 'No se ha podido añadir: ' + error.message);
  q('rem-email').value = '';
  cargarRemitentes();
});

q('b-copiar-reenvio').onclick = async () => {
  try { await navigator.clipboard.writeText(q('reenvio-dir').textContent); q('b-copiar-reenvio').textContent = 'Copiada'; }
  catch (e) { const r = document.createRange(); r.selectNodeContents(q('reenvio-dir')); getSelection().removeAllRanges(); getSelection().addRange(r); }
  setTimeout(() => { q('b-copiar-reenvio').textContent = 'Copiar'; }, 2000);
};

/**
 * PUBLICIDAD SIMOCELL — Backend (Google Apps Script)
 * Guarda las campañas en Google Sheets y envía cada solicitud a MIGNITE por correo.
 * Implementar como: Aplicación web · Ejecutar como: Yo · Acceso: Cualquier persona.
 */

var CONFIG = {
  SPREADSHEET_ID: '11zlAJcFBpdbR7WVaA-gGQEFTLHnmx0WfwNPp2bGfs5U',
  SHEET: 'Campañas',
  EMAIL: 'wearemignite@gmail.com',
  ASUNTO: 'Solicitud de campaña Simo Cell',
  CODIGO: '1122'          // Código de acceso que se escribe en la página
};

var COLS = ['id', 'semana', 'estado', 'solicitante', 'producto_principal', 'precio_principal',
  'inventario_principal', 'producto_secundario', 'precio_secundario', 'inventario_secundario',
  'oferta', 'presupuesto_rd', 'tasa', 'presupuesto_usd', 'duracion_dias', 'reparto_principal',
  'observaciones', 'creado', 'actualizado', 'datos_json', 'historial'];

var ESTADOS = ['Solicitada', 'En revisión', 'Aprobada', 'Completada', 'Rechazada'];

function hoja_() {
  var ss = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
  var sh = ss.getSheetByName(CONFIG.SHEET);
  if (!sh) {
    sh = ss.insertSheet(CONFIG.SHEET);
    sh.appendRow(COLS);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, COLS.length).setFontWeight('bold').setBackground('#0a0b10').setFontColor('#ffffff');
  }
  return sh;
}

function log_(accion, c, quien, detalle) {
  var ss = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
  var lg = ss.getSheetByName('Historial');
  if (!lg) {
    lg = ss.insertSheet('Historial');
    lg.appendRow(['fecha', 'accion', 'id', 'semana', 'estado', 'quien', 'detalle', 'campana_json']);
    lg.setFrozenRows(1);
    lg.getRange(1, 1, 1, 8).setFontWeight('bold').setBackground('#0a0b10').setFontColor('#ffffff');
  }
  lg.appendRow([new Date(), accion, c.id || '', c.semana || '', c.estado || '', quien || '', detalle || '', JSON.stringify(c)]);
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function leer_() {
  var sh = hoja_();
  var vals = sh.getDataRange().getValues();
  var out = [];
  for (var i = 1; i < vals.length; i++) {
    var r = vals[i];
    if (!r[0]) continue;
    var datos = {};
    try { datos = JSON.parse(r[19] || '{}'); } catch (e) {}
    datos.id = r[0];
    datos.semana = datos.semana ? datos.semana : r[1] && r[1].getTime ? Utilities.formatDate(r[1], 'America/Santo_Domingo', 'yyyy-MM-dd') : String(r[1]);
    datos.estado = r[2];
    datos.creado = r[17] instanceof Date ? r[17].toISOString() : r[17];
    datos.actualizado = r[18] instanceof Date ? r[18].toISOString() : r[18];
    try { datos.historial = JSON.parse(r[20] || '[]'); } catch (e) { datos.historial = []; }
    out.push(datos);
  }
  return out;
}

function fila_(c, historial) {
  var p = c.principal || {}, s = c.secundario || {}, b = c.presupuesto || {};
  return [c.id, c.semana, c.estado, c.solicitante || '', p.nombre || '', p.precio || '', p.inventario || '',
    s.nombre || '', s.precio || '', s.inventario || '', c.oferta || '', b.rd || '', b.tasa || '', b.usd || '',
    b.dias || '', b.reparto || '', c.observaciones || '', c.creado, new Date(), JSON.stringify(c),
    JSON.stringify(historial || [])];
}

function doGet(e) {
  var p = (e && e.parameter) || {};
  if (p.codigo !== CONFIG.CODIGO) return json_({ ok: false, error: 'codigo' });
  return json_({ ok: true, campanas: leer_(), contenidos: leerCont_() });
}

function doPost(e) {
  var body = {};
  try { body = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: 'json' }); }
  if (body.codigo !== CONFIG.CODIGO) return json_({ ok: false, error: 'codigo' });

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    if (body.accion === 'crear') return json_(crear_(body.campanas || [], body.solicitante || ''));
    if (body.accion === 'actualizar') return json_(actualizar_(body.campana, body.quien || ''));
    if (body.accion === 'eliminar') return json_(eliminar_(body.id, body.quien || ''));
    if (body.accion === 'contenido_guardar') return json_(guardarCont_(body.contenido, body.quien || ''));
    if (body.accion === 'contenido_eliminar') return json_(eliminarCont_(body.id, body.quien || ''));
    return json_({ ok: false, error: 'accion' });
  } finally {
    lock.releaseLock();
  }
}

function crear_(lista, solicitante) {
  var sh = hoja_();
  var creadas = [];
  var ocupadas = leer_().filter(function (x) { return x.estado !== 'Rechazada'; }).map(function (x) { return x.semana; });
  var repetidas = lista.filter(function (c) { return ocupadas.indexOf(c.semana) >= 0; }).map(function (c) { return c.semana; });
  if (repetidas.length) return { ok: false, error: 'semana_ocupada', semanas: repetidas };
  lista.forEach(function (c) {
    c.id = 'SC-' + Utilities.formatDate(new Date(), 'America/Santo_Domingo', 'yyMMdd') + '-' +
      Math.random().toString(36).slice(2, 6).toUpperCase();
    c.estado = 'Solicitada';
    c.solicitante = solicitante;
    c.creado = new Date().toISOString();
    var hist = [{ fecha: c.creado, estado: 'Solicitada', quien: solicitante }];
    sh.appendRow(fila_(c, hist));
    log_('Solicitud creada', c, solicitante, '');
    c.historial = hist;
    creadas.push(c);
  });
  enviarCorreo_(creadas, solicitante);
  return { ok: true, campanas: creadas };
}

function actualizar_(c, quien) {
  if (!c || !c.id) return { ok: false, error: 'id' };
  if (ESTADOS.indexOf(c.estado) < 0) return { ok: false, error: 'estado' };
  var sh = hoja_();
  var ids = sh.getRange(2, 1, Math.max(sh.getLastRow() - 1, 1), 1).getValues();
  for (var i = 0; i < ids.length; i++) {
    if (ids[i][0] === c.id) {
      var row = i + 2;
      var prev = sh.getRange(row, 1, 1, COLS.length).getValues()[0];
      var hist = [];
      try { hist = JSON.parse(prev[20] || '[]'); } catch (e) {}
      var estadoAnterior = prev[2];
      if (estadoAnterior !== c.estado) {
        hist.push({ fecha: new Date().toISOString(), estado: c.estado, quien: quien });
      } else {
        hist.push({ fecha: new Date().toISOString(), estado: c.estado, quien: quien, nota: 'Productos editados' });
      }
      c.creado = prev[17] instanceof Date ? prev[17].toISOString() : prev[17];
      c.solicitante = c.solicitante || prev[3];
      sh.getRange(row, 1, 1, COLS.length).setValues([fila_(c, hist)]);
      c.historial = hist;
      log_(estadoAnterior !== c.estado ? 'Cambio de estado' : 'Edición', c, quien, estadoAnterior !== c.estado ? estadoAnterior + ' → ' + c.estado : 'Productos, presupuesto o contenidos editados');
      if (estadoAnterior !== c.estado) avisoEstado_(c, estadoAnterior, quien);
      return { ok: true, campana: c };
    }
  }
  return { ok: false, error: 'no_encontrada' };
}

function eliminar_(id, quien) {
  var sh = hoja_();
  var ids = sh.getRange(2, 1, Math.max(sh.getLastRow() - 1, 1), 1).getValues();
  for (var i = 0; i < ids.length; i++) {
    if (ids[i][0] === id) {
      var fila = sh.getRange(i + 2, 1, 1, COLS.length).getValues()[0];
      var c = {}; try { c = JSON.parse(fila[19] || '{}'); } catch (e) {}
      c.id = id; c.semana = fila[1]; c.estado = fila[2];
      var ss = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
      var el = ss.getSheetByName('Eliminadas') || ss.insertSheet('Eliminadas');
      if (el.getLastRow() === 0) { el.appendRow(COLS.concat(['eliminada_por', 'eliminada_el'])); el.setFrozenRows(1); }
      el.appendRow(fila.concat([quien || '', new Date()]));
      log_('Eliminada', c, quien, 'Copia guardada en la pestaña Eliminadas');
      sh.deleteRow(i + 2);
      return { ok: true };
    }
  }
  return { ok: false, error: 'no_encontrada' };
}

function adsDet_(b) {
  var a = (b && b.anunciosUSD) || {}, t = [];
  ['principal', 'secundario'].forEach(function (k) {
    var l = a[k] || [];
    if (l.length > 1) t.push(k + ': ' + l.map(function (v, i) { return 'A' + (i + 1) + ' US$' + v; }).join(' / '));
  });
  return t.length ? '<br>Anuncios · ' + t.join(' · ') : '';
}

function rd_(n) {
  n = Number(n) || 0;
  return 'RD$' + n.toLocaleString('en-US', { maximumFractionDigits: 0 });
}

function enviarCorreo_(lista, solicitante) {
  var bloques = lista.map(function (c, i) {
    var p = c.principal || {}, s = c.secundario || {}, b = c.presupuesto || {};
    var sec = s.nombre ? (
      '<tr><td style="padding:6px 0;color:#8a90a6">Producto secundario</td><td><b>' + s.nombre + '</b> · ' + rd_(s.precio) + ' · ' + (s.inventario || 0) + ' en inventario</td></tr>'
    ) : '<tr><td style="padding:6px 0;color:#8a90a6">Producto secundario</td><td>No aplica</td></tr>';
    return '<div style="border:1px solid #23263a;border-radius:14px;padding:18px;margin:14px 0;background:#0f1118">' +
      '<div style="font-size:12px;letter-spacing:2px;color:#6f86ff">CAMPAÑA ' + (i + 1) + ' · ' + c.id + '</div>' +
      '<div style="font-size:20px;font-weight:700;margin:6px 0 12px">Semana del ' + c.semana + '</div>' +
      '<table style="width:100%;font-size:14px;color:#e8eaf2">' +
      '<tr><td style="padding:6px 0;color:#8a90a6;width:180px">Producto principal</td><td><b>' + (p.nombre || '') + '</b> · ' + rd_(p.precio) + ' · ' + (p.inventario || 0) + ' en inventario</td></tr>' +
      sec +
      '<tr><td style="padding:6px 0;color:#8a90a6">Oferta / garantía</td><td>' + (c.oferta || '—') + '</td></tr>' +
      '<tr><td style="padding:6px 0;color:#8a90a6">Presupuesto</td><td><b>US$' + (b.usd || 0) + '</b> · ≈ ' + rd_(b.rd) + ' a tasa ' + (b.tasa || '') + ' · ' + (b.dias || '') + ' días · ' + (b.reparto || 100) + '% principal' + adsDet_(b) + '</td></tr>' +
      '<tr><td style="padding:6px 0;color:#8a90a6">Observaciones</td><td>' + (c.observaciones || '—') + '</td></tr>' +
      '</table></div>';
  }).join('');
  var html = '<div style="font-family:Arial,sans-serif;background:#07080c;color:#e8eaf2;padding:26px">' +
    '<div style="font-size:13px;letter-spacing:3px;color:#6f86ff">PUBLICIDAD SIMOCELL</div>' +
    '<h2 style="margin:6px 0 4px;color:#fff">Nueva solicitud de campaña</h2>' +
    '<p style="color:#8a90a6;margin:0">Enviada por <b style="color:#fff">' + (solicitante || 'Simocell') + '</b> · ' + lista.length + ' campaña(s)</p>' +
    bloques +
    '<p style="color:#8a90a6;font-size:12px">Revisa y cambia el estado en la página de campañas. Enviar la solicitud no activa anuncios ni autoriza cargos.</p></div>';
  MailApp.sendEmail({
    to: CONFIG.EMAIL,
    subject: CONFIG.ASUNTO + ' · ' + lista.map(function (c) { return 'Semana ' + c.semana; }).join(', '),
    htmlBody: html,
    name: 'Publicidad Simocell'
  });
}

function avisoEstado_(c, antes, quien) {
  MailApp.sendEmail({
    to: CONFIG.EMAIL,
    subject: 'Simo Cell · ' + c.id + ' pasó a "' + c.estado + '"',
    htmlBody: '<div style="font-family:Arial,sans-serif">La campaña <b>' + c.id + '</b> · semana del ' + c.semana + ' · ' +
      ((c.principal || {}).nombre || '') + ' · cambió de <b>' + antes + '</b> a <b>' + c.estado + '</b>' +
      (quien ? ' por ' + quien : '') + '.</div>',
    name: 'Publicidad Simocell'
  });
}

/** Ejecuta esta función una vez desde el editor para autorizar Sheets y el envío de correos. */
function autorizar() {
  hoja_();
  Logger.log('Hoja lista. Cuota de correos restante hoy: ' + MailApp.getRemainingDailyQuota());
}

/* ===== Contenidos de la semana (independientes de las campañas, solo MIGNITE edita) ===== */
var CONT_COLS = ['id', 'semana', 'dia', 'titulo', 'formato', 'plataforma', 'hora', 'detalles', 'estado', 'autor', 'actualizado', 'json'];
function hojaCont_() { var ss = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID); var sh = ss.getSheetByName('Contenidos'); if (!sh) { sh = ss.insertSheet('Contenidos'); sh.appendRow(CONT_COLS); sh.setFrozenRows(1); sh.getRange(1, 1, 1, CONT_COLS.length).setFontWeight('bold').setBackground('#0a0b10').setFontColor('#ffffff'); } return sh; }
function leerCont_() { var v = hojaCont_().getDataRange().getValues(), o = []; for (var i = 1; i < v.length; i++) { if (!v[i][0]) continue; try { o.push(JSON.parse(v[i][11])); } catch (e) {} } return o; }
function guardarCont_(x, quien) { if (quien !== 'MIGNITE') return { ok: false, error: 'permiso' }; if (!x || !x.semana) return { ok: false, error: 'datos' }; var sh = hojaCont_(); if (!x.id) x.id = 'CT-' + new Date().getTime().toString(36) + Math.random().toString(36).slice(2, 5); x.autor = quien; x.actualizado = new Date().toISOString(); var fila = [x.id, x.semana, x.dia, x.titulo || '', x.formato || '', x.plataforma || '', x.hora || '', (x.detalles || []).join(' | '), x.estado || 'Pendiente', quien, new Date(), JSON.stringify(x)]; var ids = sh.getRange(1, 1, sh.getLastRow(), 1).getValues(); for (var i = 1; i < ids.length; i++) { if (ids[i][0] === x.id) { sh.getRange(i + 1, 1, 1, fila.length).setValues([fila]); return { ok: true, contenido: x }; } } sh.appendRow(fila); return { ok: true, contenido: x }; }
function eliminarCont_(id, quien) { if (quien !== 'MIGNITE') return { ok: false, error: 'permiso' }; var sh = hojaCont_(); var ids = sh.getRange(1, 1, sh.getLastRow(), 1).getValues(); for (var i = 1; i < ids.length; i++) { if (ids[i][0] === id) { sh.deleteRow(i + 1); return { ok: true }; } } return { ok: false, error: 'no_encontrado' }; }

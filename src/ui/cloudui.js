// Pantalla de la conexión a internet: sección en Opciones, estado en la barra lateral y
// franja de «solo ver». Todo va marcado con data-nuevo (no existe en el prototipo).
import { esc } from "../logic/format.js";
import { C } from "../cloud/cloud.js";
import { nuevo } from "./nuevo.js";

function hace(ms){
  if(!ms) return "";
  var s = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if(s < 60) return "hace un momento";
  var m = Math.round(s / 60); if(m < 60) return "hace " + m + " min";
  var h = Math.round(m / 60); if(h < 24) return "hace " + h + " h";
  return "hace " + Math.round(h / 24) + " días";
}
function online(){ return typeof navigator === "undefined" || navigator.onLine !== false; }

/* Estado de la subida en palabras (tablet principal) */
export function estadoTexto(){
  var s = C.status || {};
  if(s.estado === "uploading") return { t: "Subiendo…", c: "warn" };
  if(s.estado === "replaced") return { t: "Ya no es la principal", c: "bad" };
  if(s.pendientes && !online()) return { t: "Sin conexión · " + s.pendientes + " pendiente" + (s.pendientes === 1 ? "" : "s"), c: "warn" };
  if(s.estado === "pending") return { t: online() ? "Pendiente de subir" : "Sin conexión", c: "warn" };
  if(s.estado === "error") return { t: "Error al subir", c: "bad" };
  if(s.estado === "ok") return { t: "Al día", c: "good" };
  return { t: online() ? "Conectando…" : "Sin conexión", c: "warn" };
}

/* Indicador en la barra lateral, encima de Opciones */
export function renderCloudStatus(){
  if(C.role === "principal"){ var e = estadoTexto(); return '<div class="cloudst ' + e.c + '"' + nuevo(true, "nube") + ' title="Conexión a internet">☁ ' + esc(e.t) + '</div>'; }
  if(C.role === "viewer") return '<div class="cloudst"' + nuevo(true, "nube") + '>☁ Solo ver</div>';
  return "";
}

/* Franja arriba en «solo ver» */
export function viewerBanner(){
  if(C.role !== "viewer") return "";
  var v = C.viewer;
  return '<div class="banner ok"' + nuevo(true, "nube") + '><span><b>Solo ver · ' + esc(C.teamName || "Equipo") + '.</b> ' +
    (v.loading ? "Actualizando…" : v.error ? '<span class="cloud-err">' + esc(v.error) + '</span>' : v.at ? "Comprobado " + hace(v.at) + "." : "Todavía sin descargar.") +
    (!online() ? " Sin conexión: ves la última copia descargada." : "") + '</span>' +
    '<button class="btn sm" data-do="cloud:refresh"' + (v.loading ? " disabled" : "") + '>Actualizar</button></div>';
}

/* Sección «Conexión a internet» dentro del menú Opciones */
export function renderCloudSection(){
  var h = '<div class="cloudsec"><h3>Conexión a internet</h3>';
  if(C.msg) h += '<p class="small cloud-ok">' + esc(C.msg) + '</p>';
  if(C.error) h += '<p class="small cloud-err" role="alert">' + esc(C.error) + '</p>';

  if(!C.user){
    h += '<p class="muted small">Sube tus partidos para verlos en otro móvil o tablet. La app sigue funcionando igual sin internet.</p>' +
      (C.role ? '<p class="small">Este dispositivo ' + (C.role === "principal" ? "sube" : "ve") + ' «' + esc(C.teamName) + '». Inicia sesión para seguir.</p>' : '') +
      '<button class="btn primary" data-do="cloud:signin"' + (C.loading ? " disabled" : "") + '>' + (C.loading ? "Conectando…" : "Iniciar sesión con Google") + '</button>';
    return h + '</div>';
  }

  h += '<p class="small muted">Sesión: <b class="ink">' + esc(C.user.email) + '</b> · <button class="link" data-do="cloud:signout">Cerrar sesión</button></p>';

  if(C.role === "principal"){
    var e = estadoTexto();
    h += '<p class="small">Esta tablet es la <b>principal</b> de «' + esc(C.teamName) + '». Estado: <b class="st-' + e.c + '">' + esc(e.t) + '</b>' +
      (C.status.ultima ? ' · última subida ' + hace(C.status.ultima) : '') + '. <button class="link" data-do="cloud:push">Subir ahora</button></p>';
    h += '<h4>Personas con acceso (solo ver)</h4>';
    if(C.members === null) h += '<p class="small muted">Cargando…</p>';
    else if(!C.members.length) h += '<p class="small muted">Nadie más todavía.</p>';
    else h += '<ul class="cloudmem">' + C.members.map(function(m){ return '<li><span>' + esc(m) + '</span><button class="btn sm danger" data-do="cloud:rmmember:' + esc(m) + '">Quitar</button></li>'; }).join("") + '</ul>';
    h += '<div class="cloudadd"><input id="cloud-email" type="email" autocomplete="off" placeholder="correo@gmail.com" aria-label="Correo de Google de la persona"><button class="btn" data-do="cloud:addmember">Dar acceso</button></div>';
    h += '<p><button class="btn sm" data-do="cloud:disconnect">Dejar de subir desde esta tablet</button></p>';
    return h + '</div>';
  }

  if(C.role === "viewer"){
    h += '<p class="small">Estás viendo «' + esc(C.teamName) + '» (solo ver).</p><div class="btns"><button class="btn" data-do="cloud:refresh">Actualizar</button><button class="btn" data-do="cloud:stopview">Dejar de ver</button></div>';
    return h + '</div>';
  }

  // Sin equipo en este dispositivo: subir el mío, recuperarlo o ver uno compartido
  if(C.loading || C.teams === null){ h += '<p class="small muted">Buscando tus equipos…</p>'; return h + '</div>'; }
  var mios = C.teams.filter(function(t){ return t.rol === "dueno"; }), compartidos = C.teams.filter(function(t){ return t.rol === "ver"; });
  if(!mios.length) h += '<p class="small">Sube el equipo de esta tablet. Esta tablet será la <b>principal</b>: la única que sube datos y da permisos.</p><button class="btn primary" data-do="cloud:upload">Subir mi equipo a internet</button>';
  else h += '<p class="small">Tu equipo ya está en internet. Si esta es tu tablet nueva, recupéralo aquí (sustituye los datos de esta tablet):</p>' +
    mios.map(function(t){ return '<button class="btn" data-do="cloud:restore:' + t.id + '">Recuperar «' + esc(t.name) + '» en esta tablet</button>'; }).join("");
  if(compartidos.length) h += '<p class="small" style="margin-top:10px">Equipos que han compartido contigo:</p>' +
    compartidos.map(function(t){ return '<button class="btn" data-do="cloud:view:' + t.id + '">Ver «' + esc(t.name) + '» (solo ver)</button>'; }).join("");
  h += '<p class="small muted" style="margin-top:8px"><button class="link" data-do="cloud:teams">Volver a buscar</button></p>';
  return h + '</div>';
}

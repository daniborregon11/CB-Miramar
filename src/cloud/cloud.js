// Conexión a internet en la app: inicio de sesión, subir el equipo desde la tablet principal,
// personas con acceso, ver un equipo compartido («solo ver») y recuperarlo en otra tablet.
// Lo que se recuerda en este dispositivo (IndexedDB, meta):
//   cloud      → { deviceId, role: "principal" | "viewer" | null, teamId, teamName }
//   cloudSync  → { teamId, pushed }  (lo último subido; lo gestiona el motor de subida)
//   viewerData → { data, updatedAt, at }  (última copia descargada, para verla sin conexión)
import { getAdapter } from "./adapter.js";
import { createSync } from "./sync.js";
import { migrate } from "../storage/migrate.js";
import { uid } from "../logic/format.js";
import { S, U, save, setData, setAfterSave, getLocalMeta, setLocalMeta, enterViewer, exitViewer, viewerMode, flushSaves } from "../state.js";

export var C = {
  role: null, teamId: null, teamName: "", deviceId: null,
  user: undefined,          // undefined = sin comprobar; null = sin sesión
  loading: false, teams: null, members: null, msg: null, error: null,
  status: { estado: "off", pendientes: 0, ultima: null },
  viewer: { updatedAt: null, at: null, loading: false, error: null }
};
var repaint = function(){};
var adapter = null, sync = null, debounce = null, refreshTimer = null;

function pinta(){ repaint(); }
async function guardaCloud(){ await setLocalMeta("cloud", { deviceId: C.deviceId, role: C.role, teamId: C.teamId, teamName: C.teamName }); }
function errorTexto(e){
  var c = e && e.code || "";
  if(c === "auth/popup-closed-by-user" || c === "auth/cancelled-popup-request") return "Has cerrado la ventana de Google antes de terminar.";
  if(c === "auth/network-request-failed" || c === "unavailable" || (typeof navigator !== "undefined" && navigator.onLine === false)) return "No hay conexión a internet. Vuelve a probar cuando tengas wifi.";
  if(c === "permission-denied") return "No tienes permiso para esto.";
  return (e && e.message) || String(e);
}

/* 1) Al arrancar, antes de pintar: lo que ya sabe este dispositivo (rápido, sin internet) */
export async function loadCloudLocal(onChange){
  repaint = onChange || repaint;
  var st = await getLocalMeta("cloud");
  C.deviceId = st && st.deviceId || uid() + uid();
  if(st){ C.role = st.role || null; C.teamId = st.teamId || null; C.teamName = st.teamName || ""; }
  else await guardaCloud();
  if(C.role === "viewer"){
    var vd = await getLocalMeta("viewerData");
    if(vd && vd.data){ enterViewer(migrate(vd.data)); C.viewer.updatedAt = vd.updatedAt; C.viewer.at = vd.at; }
    else enterViewer({ v: 3, team: C.teamName || "Equipo", sample: false, liveId: null, players: [], games: [] });
    if(U.tab === "partido" || U.tab === "jugadores") U.tab = "historial";
  }
}

/* 2) Después de pintar: conectar con Firebase solo si este dispositivo usa la conexión */
export function startCloud(){
  setAfterSave(function(d){ if(C.role === "principal") programaSubida(d); });
  if(typeof window !== "undefined"){
    window.addEventListener("online", function(){ if(C.role === "principal" && sync) sync.push(S); if(C.role === "viewer") refreshViewer(); pinta(); });
    window.addEventListener("offline", pinta);
    document.addEventListener("visibilitychange", function(){ if(document.visibilityState === "visible" && C.role === "viewer") refreshViewer(); });
  }
  if(C.role) return conectarAdapter();
  return Promise.resolve();
}

async function conectarAdapter(){
  if(adapter) return adapter;
  adapter = await getAdapter();
  sync = createSync({
    backend: adapter.backend, deviceId: C.deviceId,
    store: { load: function(){ return getLocalMeta("cloudSync"); }, save: function(st){ return setLocalMeta("cloudSync", st); } },
    onStatus: function(s){ C.status = s; pinta(); },
    onReplaced: function(){ C.role = null; guardaCloud(); setLocalMeta("cloudSync", null); C.msg = "Otro dispositivo es ahora el principal de este equipo: este ha dejado de subir. Sus datos siguen aquí."; pinta(); }
  });
  await sync.init();
  adapter.onAuth(function(u){
    var antes = C.user && C.user.uid;
    C.user = u;
    if(u && C.role === "principal"){ sync.push(S); cargaMiembros(); }
    if(u && C.role === "viewer") refreshViewer();
    if(u && !C.role && antes !== u.uid) cargaEquipos();
    if(!u){ C.teams = null; C.members = null; }
    pinta();
  });
  if(C.role === "viewer"){ clearInterval(refreshTimer); refreshTimer = setInterval(function(){ if(document.visibilityState === "visible") refreshViewer(); }, 180000); }
  return adapter;
}

function programaSubida(d){
  if(!sync) return;
  clearTimeout(debounce);
  debounce = setTimeout(function(){ sync.push(d || S); }, 3000);
}

/* ---------- Sesión ---------- */
export async function signIn(){
  C.error = null; C.loading = true; pinta();
  try{ await conectarAdapter(); await adapter.signIn(); }
  catch(e){ C.error = errorTexto(e); }
  C.loading = false; pinta();
}
export async function signOut(){
  if(!adapter) return;
  await adapter.signOut();
  C.user = null; C.teams = null; pinta();
}

/* Equipos de esta cuenta: los míos (para subir o recuperar) y los compartidos conmigo (para ver) */
export async function cargaEquipos(){
  if(!adapter || !C.user) return;
  C.loading = true; C.error = null; pinta();
  try{ C.teams = await adapter.backend.myTeams(C.user); }
  catch(e){ C.error = errorTexto(e); }
  C.loading = false; pinta();
}

/* ---------- Tablet principal ---------- */
/* Sube el equipo de esta tablet como equipo nuevo; esta tablet pasa a ser la principal */
export async function uploadMyTeam(){
  if(!C.user) return;
  if(S.sample){ C.error = "Primero borra los datos de ejemplo (botón «Borrar ejemplo y empezar»): no se suben."; pinta(); return; }
  C.loading = true; C.error = null; pinta();
  try{
    var id = await adapter.backend.createTeam(C.user, S.team);
    await sync.connect(id);
    C.role = "principal"; C.teamId = id; C.teamName = S.team; C.members = [];
    await guardaCloud();
    await sync.push(S);
    C.msg = "Equipo subido. A partir de ahora los cambios se suben solos cuando haya conexión.";
  }catch(e){ C.error = errorTexto(e); }
  C.loading = false; pinta();
}

/* Recupera un equipo mío en esta tablet (sustituye sus datos) y la hace principal */
export async function restoreTeam(teamId){
  C.loading = true; C.error = null; pinta();
  try{
    var d = await adapter.backend.readTeam(teamId);
    if(!d) throw new Error("Ese equipo todavía no tiene datos subidos.");
    var nd = migrate(d);
    if(!nd) throw new Error("Los datos de internet no tienen el formato esperado.");
    exitViewer();
    setData(nd); await save(); await flushSaves();
    await sync.connect(teamId);
    var t = (C.teams || []).filter(function(x){ return x.id === teamId; })[0];
    C.role = "principal"; C.teamId = teamId; C.teamName = (t && t.name) || nd.team;
    await guardaCloud();
    await sync.push(S);
    cargaMiembros();
    C.msg = "Equipo recuperado. Esta tablet es ahora la principal.";
    U.tab = "partido"; U.game = null; U.player = null;
  }catch(e){ C.error = errorTexto(e); }
  C.loading = false; pinta();
}

/* Deja de subir desde esta tablet (los datos se quedan aquí y en internet) */
export async function disconnectDevice(){
  if(sync) await sync.disconnect();
  C.role = null; C.teamId = null; C.teamName = ""; C.members = null;
  await guardaCloud(); await setLocalMeta("cloudSync", null);
  C.msg = "Esta tablet ha dejado de subir datos."; pinta();
  if(C.user) cargaEquipos();
}

export function subirAhora(){ if(sync && C.role === "principal") sync.push(S); }

/* ---------- Personas con acceso (solo en la tablet principal) ---------- */
export async function cargaMiembros(){
  if(!adapter || !C.user || C.role !== "principal") return;
  try{ var t = await adapter.backend.getTeam(C.teamId); C.members = t ? (t.members || []) : []; }
  catch(e){ C.error = errorTexto(e); }
  pinta();
}
var EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export function emailError(email, actuales, propio){
  email = String(email || "").trim().toLowerCase();
  if(!EMAIL.test(email)) return "Escribe un correo válido (por ejemplo nombre@gmail.com).";
  if(email === String(propio || "").toLowerCase()) return "Ese es tu propio correo: ya tienes acceso.";
  if((actuales || []).indexOf(email) >= 0) return "Esa persona ya tiene acceso.";
  if((actuales || []).length >= 20) return "Como máximo 20 personas.";
  return null;
}
export async function addMember(email){
  email = String(email || "").trim().toLowerCase();
  var err = emailError(email, C.members, C.user && C.user.email);
  if(err){ C.error = err; pinta(); return false; }
  C.error = null;
  try{ var nuevos = (C.members || []).concat([email]); await adapter.backend.setMembers(C.teamId, nuevos); C.members = nuevos; C.msg = email + " ya puede ver el equipo."; }
  catch(e){ C.error = errorTexto(e); }
  pinta(); return true;
}
export async function removeMember(email){
  try{ var nuevos = (C.members || []).filter(function(x){ return x !== email; }); await adapter.backend.setMembers(C.teamId, nuevos); C.members = nuevos; C.msg = email + " ya no puede ver el equipo."; }
  catch(e){ C.error = errorTexto(e); }
  pinta();
}

/* ---------- Solo ver (móviles) ---------- */
export async function viewTeam(teamId){
  var t = (C.teams || []).filter(function(x){ return x.id === teamId; })[0];
  C.role = "viewer"; C.teamId = teamId; C.teamName = t ? t.name : "";
  await guardaCloud();
  enterViewer({ v: 3, team: C.teamName, sample: false, liveId: null, players: [], games: [] });
  U.tab = "historial"; U.game = null; U.player = null; U.draft = null;
  pinta();
  await refreshViewer(true);
  clearInterval(refreshTimer); refreshTimer = setInterval(function(){ if(document.visibilityState === "visible") refreshViewer(); }, 180000);
}
/* Descarga los datos si han cambiado desde la última vez (o siempre, si forzar) */
export async function refreshViewer(forzar){
  if(C.role !== "viewer" || !adapter || !C.user || C.viewer.loading) return;
  C.viewer.loading = true; C.viewer.error = null; pinta();
  try{
    var t = await adapter.backend.getTeam(C.teamId);
    if(!t) throw Object.assign(new Error("Ya no tienes acceso a este equipo."), { code: "permission-denied" });
    if(forzar || !C.viewer.updatedAt || t.updatedAt !== C.viewer.updatedAt){
      var d = await adapter.backend.readTeam(C.teamId);
      if(d){ var nd = migrate(d); enterViewer(nd); C.viewer.updatedAt = t.updatedAt; await setLocalMeta("viewerData", { data: nd, updatedAt: t.updatedAt, at: Date.now() }); }
    }
    C.teamName = t.name; C.viewer.at = Date.now();
  }catch(e){ C.viewer.error = e && e.code === "permission-denied" ? "Ya no tienes acceso a este equipo (te han quitado el permiso)." : errorTexto(e); }
  C.viewer.loading = false; pinta();
}
export async function stopViewing(){
  clearInterval(refreshTimer);
  C.role = null; C.teamId = null; C.teamName = "";
  await guardaCloud(); await setLocalMeta("viewerData", null);
  exitViewer(); U.tab = "partido"; U.game = null; U.player = null;
  pinta();
  if(C.user) cargaEquipos();
}

export function clearMsg(){ C.msg = null; C.error = null; }
export function isViewer(){ return viewerMode; }

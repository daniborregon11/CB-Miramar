// Datos de la app (S), estado de la pantalla (U), cargar y guardar
import { defaultSel } from "./logic/selection.js";
import { TABS } from "./logic/constants.js";
import { seed } from "./logic/sample.js";
import { openStore } from "./storage/db.js";
import { readLegacy } from "./storage/migrate.js";

export var storageOk = true;
export var S = null;
/* Ajustes de anotación de este dispositivo */
export var prefs = { askAst: true, askReb: true };
var store = null;
var onStorageChange = function(){};
var lastSave = Promise.resolve(true);
var afterSave = function(){};
/* Modo «solo ver» (datos de otro dispositivo descargados de internet): no se guarda nada */
export var viewerMode = false;
var localS = null;

/* Arranque: carga de IndexedDB; si está vacío, trae los datos del prototipo
   (si los hay en esta misma web); si tampoco, datos de ejemplo. */
export async function initData(opts){
  opts = opts || {};
  if(opts.onStorageChange) onStorageChange = opts.onStorageChange;
  var d = null, migrated = false;
  try{
    store = await openStore();
    d = await store.load();
    var pf = await store.getPref();
    if(pf) prefs = Object.assign({}, prefs, pf);
  }catch(e){ store = null; storageOk = false; }
  if(!d){
    var legacy = null;
    try{ legacy = readLegacy(window.localStorage); }catch(e){ legacy = null; }
    if(legacy){ d = legacy; migrated = true; }
  }
  S = d || seed();
  if(migrated) save();
  // Pedir al navegador que no borre los datos aunque falte espacio
  try{ if(navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function(){}); }catch(e){}
  return { migrated: migrated };
}

/* Guarda en segundo plano. Si falla, se avisa con el banner (como en el prototipo). */
export function save(){
  if(viewerMode) return Promise.resolve(true);
  if(!store){ storageOk = false; return Promise.resolve(false); }
  return lastSave = store.save(S).then(function(){
    if(!storageOk){ storageOk = true; onStorageChange(); }
    afterSave(S);
    return true;
  }, function(){
    if(storageOk){ storageOk = false; onStorageChange(); }
    return false;
  });
}

/* Partidos que cuentan en Estadísticas (ajuste de este dispositivo) */
export function statsSel(){ return prefs.statsSel || defaultSel(); }

/* Cambia un ajuste y lo guarda */
export function setPref(k, v){
  prefs = Object.assign({}, prefs); prefs[k] = v;
  if(store) store.setPref(prefs).catch(function(){});
}

/* Espera a que terminen los guardados pendientes */
export function flushSaves(){ return lastSave.catch(function(){ return false; }); }

/* Avisar tras cada guardado (la conexión a internet sube los cambios) */
export function setAfterSave(fn){ afterSave = fn || function(){}; }
/* Datos de este dispositivo que no son del equipo (conexión a internet) */
export function getLocalMeta(k){ return store ? store.getMeta(k).catch(function(){ return null; }) : Promise.resolve(null); }
export function setLocalMeta(k, v){ return store ? store.setMeta(k, v).catch(function(){}) : Promise.resolve(); }
/* Entrar y salir del modo «solo ver»: los datos propios de este dispositivo se apartan, no se tocan */
export function enterViewer(d){ if(!viewerMode){ localS = S; viewerMode = true; } S = d; }
export function exitViewer(){ if(viewerMode){ S = localS; localS = null; viewerMode = false; } }

/* Sustituye todos los datos (al importar una copia) */
export function setData(d){ S = d; }
export var U = {tab:"partido",stats:"equipo",player:null,mT:"pf",mP:"pts",sel:null,bench:null,sub:"anotar",game:null,season:"avg",edit:null,toast:null,modal:null};
(function(){ var h = location.hash.slice(1); if(h==="temporada") h="estadisticas"; if(TABS.indexOf(h)>=0) U.tab = h; })();

export function player(id){ for(var i=0;i<S.players.length;i++) if(S.players[i].id===id) return S.players[i]; return null; }
export function liveGame(){ for(var i=0;i<S.games.length;i++) if(S.games[i].id===S.liveId) return S.games[i]; return null; }
export function gameById(id){ for(var i=0;i<S.games.length;i++) if(S.games[i].id===id) return S.games[i]; return null; }

// Subida a internet: compara los datos de la tablet con lo último que se subió y sube solo
// lo que ha cambiado (datos del equipo, partidos nuevos o cambiados, partidos borrados).
// No sabe nada de Firebase: el "backend" se le pasa desde fuera (ver firestore.js).

/* Huella corta de un texto (FNV-1a de 32 bits), para saber si algo ha cambiado sin guardar copias */
export function huella(s){
  var h = 0x811c9dc5;
  for(var i=0;i<s.length;i++){ h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16);
}

/* Lo que se sube: datos del equipo (con la plantilla) y cada partido por separado */
export function cloudMeta(S){
  return { v: S.v, team: S.team, liveId: S.liveId == null ? null : S.liveId, players: S.players, order: S.games.map(function(g){ return g.id; }) };
}

/* Diferencias con lo último subido (pushed = {meta: huella, games: {id: huella}}) */
export function diffForCloud(S, pushed){
  pushed = pushed || { meta: null, games: {} };
  var metaJson = JSON.stringify(cloudMeta(S)), next = { meta: huella(metaJson), games: {} };
  var put = [], del = [];
  S.games.forEach(function(g){
    var j = JSON.stringify(g), h = huella(j);
    next.games[g.id] = h;
    if(pushed.games[g.id] !== h) put.push(JSON.parse(j));
  });
  Object.keys(pushed.games).forEach(function(id){ if(!(id in next.games)) del.push(id); });
  return { meta: next.meta !== pushed.meta ? JSON.parse(metaJson) : null, put: put, del: del, next: next };
}
export function isEmptyDiff(d){ return !d.meta && !d.put.length && !d.del.length; }

/* Motor de subida.
   backend.write(teamId, diff) sube un diff; store.load()/store.save(estado) guardan en la tablet
   {teamId, pushed}; onStatus(estado) avisa a la pantalla: off | ok | pending | uploading | error | replaced.
   deviceId identifica a este dispositivo; si otro pasa a ser el principal, se para (onReplaced). */
export function createSync(opts){
  var backend = opts.backend, store = opts.store, onStatus = opts.onStatus || function(){};
  var setTimer = opts.setTimeout || setTimeout, clearTimer = opts.clearTimeout || clearTimeout;
  var state = { teamId: null, pushed: null }, running = null, again = false, timer = null, intento = 0, lastS = null;
  var status = { estado: "off", pendientes: 0, ultima: null, error: null };
  function emit(p){ status = Object.assign({}, status, p); onStatus(status); }

  async function init(){
    var st = await store.load();
    if(st) state = st;
    emit({ estado: state.teamId ? "pending" : "off" });
    return state;
  }
  /* Este dispositivo pasa a ser el principal del equipo: se reclama y lo sube todo la primera vez */
  async function connect(teamId){
    if(backend.claim && opts.deviceId) await backend.claim(teamId, opts.deviceId);
    state = { teamId: teamId, pushed: null };
    await store.save(state);
  }
  async function disconnect(){
    state = { teamId: null, pushed: null }; await store.save(state);
    if(timer){ clearTimer(timer); timer = null; }
    emit({ estado: "off", pendientes: 0, error: null });
  }

  /* Sube lo pendiente. Si ya hay una subida en marcha, se repite al terminar. */
  async function push(S){
    lastS = S || lastS;
    if(!state.teamId || !lastS) return status;
    if(running){ again = true; return running; }
    running = (async function(){
      // Ceder el turno primero: así "running" queda asignado antes de terminar, aunque no haya nada que subir
      await Promise.resolve();
      do {
        again = false;
        var d = diffForCloud(lastS, state.pushed);
        if(isEmptyDiff(d)){ emit({ estado: "ok", pendientes: 0, error: null }); break; }
        var n = d.put.length + d.del.length + (d.meta ? 1 : 0);
        emit({ estado: "uploading", pendientes: n });
        try{
          await backend.write(state.teamId, d, opts.deviceId);
          state = { teamId: state.teamId, pushed: d.next };
          await store.save(state);
          intento = 0;
          emit({ estado: "ok", pendientes: 0, ultima: opts.now ? opts.now() : Date.now(), error: null });
        }catch(e){
          if(e && e.code === "replaced"){
            emit({ estado: "replaced", pendientes: 0, error: e.message });
            if(opts.onReplaced) opts.onReplaced();
            break;
          }
          intento++;
          emit({ estado: offline() ? "pending" : "error", pendientes: n, error: String(e && e.message || e) });
          // Reintento con espera creciente (5 s, 10 s, 20 s… hasta 5 min)
          if(timer) clearTimer(timer);
          timer = setTimer(function(){ timer = null; push(); }, Math.min(300000, 5000 * Math.pow(2, intento - 1)));
          break;
        }
      } while(again);
      running = null;
      return status;
    })();
    return running;
  }
  function offline(){ return typeof navigator !== "undefined" && navigator.onLine === false; }

  return { init: init, connect: connect, disconnect: disconnect, push: push,
    get teamId(){ return state.teamId; }, get status(){ return status; } };
}

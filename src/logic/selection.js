// Qué partidos cuentan en Estadísticas: todos, los últimos 3/5/10 o los elegidos a mano,
// con la opción de dejar fuera los amistosos. "done" son los partidos finalizados, por fecha.
export var SEL_MODES = [["all","Todos"],["last3","Últimos 3"],["last5","Últimos 5"],["last10","Últimos 10"],["pick","Elegir…"]];
var LAST = {last3:3, last5:5, last10:10};

export function defaultSel(){ return {mode:"all", noFriendly:false, picked:null}; }

/* Partidos entre los que se puede elegir (finalizados; sin amistosos si así se ha marcado) */
export function availableGames(done, sel){
  return sel && sel.noFriendly ? done.filter(function(g){ return !g.friendly; }) : done.slice();
}

/* Partidos que cuentan, en orden de fecha */
export function selectGames(done, sel){
  sel = sel || defaultSel();
  var gs = availableGames(done, sel);
  if(sel.mode==="pick"){
    if(!Array.isArray(sel.picked)) return gs;
    return gs.filter(function(g){ return sel.picked.indexOf(g.id)>=0; });
  }
  var n = LAST[sel.mode];
  return n ? gs.slice(-n) : gs;
}

/* Al pasar a "Elegir…", se parte de lo que se estaba viendo */
export function startPick(done, sel){
  return {mode:"pick", noFriendly:!!(sel && sel.noFriendly), picked:selectGames(done, sel).map(function(g){ return g.id; })};
}

/* Texto de lo que se está viendo: "Últimos 5 partidos · sin amistosos" */
export function selLabel(sel, nSel){
  sel = sel || defaultSel();
  var t = sel.mode==="pick" ? (nSel===1 ? "1 partido elegido" : nSel+" partidos elegidos")
        : LAST[sel.mode] ? "Últimos "+LAST[sel.mode]+" partidos"
        : "Todos los partidos";
  return t + (sel.noFriendly ? " · sin amistosos" : "");
}

/* ¿Se está viendo algo distinto de "todos los partidos"? */
export function isFiltered(sel){ return !!sel && (sel.mode!=="all" || !!sel.noFriendly); }

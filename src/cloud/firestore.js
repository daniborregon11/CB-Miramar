// "Backend" de Firestore para el motor de subida. Recibe las funciones del SDK (fs) y la
// base de datos (db): la app usa firebase/firestore/lite; las pruebas, el simulador.
var LOTE = 450; // Firestore admite hasta 500 operaciones por lote

export function firestoreBackend(fs, db){
  return {
    /* Sube un diff: datos del equipo, partidos nuevos/cambiados y borrados */
    write: async function(teamId, d, deviceId){
      // Si otro dispositivo ha pasado a ser el principal, este deja de subir (para no pisarle)
      if(deviceId){
        var m = await fs.getDoc(fs.doc(db, "teams", teamId, "data", "meta"));
        if(m.exists() && m.data().device && m.data().device !== deviceId){
          var err = new Error("Otro dispositivo es ahora el principal de este equipo."); err.code = "replaced"; throw err;
        }
      }
      var ops = [];
      if(d.meta){
        var meta = Object.assign({}, d.meta, deviceId ? { device: deviceId } : {});
        ops.push(function(b){ b.set(fs.doc(db, "teams", teamId, "data", "meta"), meta); });
      }
      // La hora de la última subida, para que quien solo ve sepa si hay algo nuevo
      ops.push(function(b){ b.update(fs.doc(db, "teams", teamId), Object.assign({ updatedAt: Date.now() }, d.meta ? { name: String(d.meta.team || "").slice(0, 60) } : {})); });
      d.put.forEach(function(g){ ops.push(function(b){ b.set(fs.doc(db, "teams", teamId, "games", g.id), g); }); });
      d.del.forEach(function(id){ ops.push(function(b){ b.delete(fs.doc(db, "teams", teamId, "games", id)); }); });
      for(var i=0;i<ops.length;i+=LOTE){
        var b = fs.writeBatch(db);
        ops.slice(i, i+LOTE).forEach(function(op){ op(b); });
        await b.commit();
      }
    },
    /* Este dispositivo pasa a ser el principal del equipo (el anterior dejará de subir) */
    claim: async function(teamId, deviceId){
      await fs.setDoc(fs.doc(db, "teams", teamId, "data", "meta"), { device: deviceId }, { merge: true });
    },
    /* Crea un equipo nuevo a nombre de esta cuenta */
    createTeam: async function(user, name){
      var ref = fs.doc(fs.collection(db, "teams"));
      await fs.setDoc(ref, { name: String(name || "").slice(0, 60), ownerUid: user.uid, ownerEmail: String(user.email || "").toLowerCase(), members: [], createdAt: Date.now(), updatedAt: Date.now() });
      return ref.id;
    },
    /* Personas con acceso (correos en minúsculas) */
    setMembers: async function(teamId, emails){
      await fs.updateDoc(fs.doc(db, "teams", teamId), { members: emails, updatedAt: Date.now() });
    },
    getTeam: async function(teamId){
      var s = await fs.getDoc(fs.doc(db, "teams", teamId));
      return s.exists() ? Object.assign({ id: s.id }, s.data()) : null;
    },
    /* Equipos de los que soy dueño y equipos a los que me han dado acceso */
    myTeams: async function(user){
      var email = String(user.email || "").toLowerCase();
      var mios = await fs.getDocs(fs.query(fs.collection(db, "teams"), fs.where("ownerUid", "==", user.uid)));
      var compartidos = email ? await fs.getDocs(fs.query(fs.collection(db, "teams"), fs.where("members", "array-contains", email))) : { docs: [] };
      var out = [];
      mios.docs.forEach(function(s){ out.push(Object.assign({ id: s.id, rol: "dueno" }, s.data())); });
      compartidos.docs.forEach(function(s){ out.push(Object.assign({ id: s.id, rol: "ver" }, s.data())); });
      return out;
    },
    /* Lee todo un equipo y lo devuelve con el formato de la app (para ver o para recuperar) */
    readTeam: async function(teamId){
      var meta = await fs.getDoc(fs.doc(db, "teams", teamId, "data", "meta"));
      var games = await fs.getDocs(fs.collection(db, "teams", teamId, "games"));
      if(!meta.exists()) return null;
      var m = meta.data(), byId = {};
      games.docs.forEach(function(s){ byId[s.id] = s.data(); });
      var list = (m.order || []).filter(function(id){ return byId[id]; }).map(function(id){ var g = byId[id]; delete byId[id]; return g; });
      Object.keys(byId).forEach(function(id){ list.push(byId[id]); });
      return { v: m.v, team: m.team, liveId: m.liveId || null, sample: false, players: m.players || [], games: list };
    }
  };
}

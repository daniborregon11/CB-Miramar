// Acceso a Firebase (inicio de sesión con Google + base de datos). Se carga solo cuando hace falta,
// así quien no usa la conexión a internet no descarga nada de Firebase.
// Las pruebas en navegador pueden poner window.__cbFakeCloud con la misma forma.
import { firebaseConfig } from "./config.js";
import { firestoreBackend } from "./firestore.js";

var cargado = null;

export function getAdapter(){
  if(cargado) return cargado;
  if(typeof window !== "undefined" && window.__cbFakeCloud) return (cargado = Promise.resolve(window.__cbFakeCloud));
  cargado = Promise.all([import("firebase/app"), import("firebase/auth"), import("firebase/firestore/lite")]).then(function(m){
    var appMod = m[0], au = m[1], fs = m[2];
    var app = appMod.initializeApp(firebaseConfig), auth = au.getAuth(app), db = fs.getFirestore(app);
    auth.languageCode = "es";
    var prov = new au.GoogleAuthProvider();
    prov.setCustomParameters({ prompt: "select_account" });
    au.getRedirectResult(auth).catch(function(){});
    return {
      onAuth: function(cb){ return au.onAuthStateChanged(auth, function(u){ cb(u ? { uid: u.uid, email: String(u.email || "").toLowerCase(), emailVerified: !!u.emailVerified } : null); }); },
      // Ventana de Google; si el sistema la bloquea, por redirección (las dos se probaron en la tablet)
      signIn: async function(){
        try{ await au.signInWithPopup(auth, prov); }
        catch(e){ if(e && e.code === "auth/popup-blocked") await au.signInWithRedirect(auth, prov); else throw e; }
      },
      signOut: function(){ return au.signOut(auth); },
      backend: firestoreBackend(fs, db)
    };
  });
  return cargado;
}

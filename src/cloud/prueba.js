// Página de prueba: inicio de sesión con Google y acceso a la base de datos (sin tocar datos)
import { initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, onAuthStateChanged, signOut } from "firebase/auth";
import { getFirestore, collection, query, where, getDocs } from "firebase/firestore/lite";
import { firebaseConfig } from "./config.js";

var $ = function(id){ return document.getElementById(id); };
function pon(id, html, cls){ var el = $(id); el.innerHTML = html; el.className = "res" + (cls ? " " + cls : ""); }

var app = initializeApp(firebaseConfig), auth = getAuth(app), db = getFirestore(app);
auth.languageCode = "es";
var proveedor = new GoogleAuthProvider();
proveedor.setCustomParameters({ prompt: "select_account" });

var instalada = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
pon("donde", (instalada ? "✅ Abierta <b>dentro de la app instalada</b>." : "ℹ️ Abierta en el <b>navegador</b> (no en la app instalada).") +
  "<br>Conexión: " + (navigator.onLine ? "con internet" : "sin internet") + "<br>Navegador: " + navigator.userAgent.replace(/[<>&]/g, ""));

function fallo(id, e){
  var c = e && e.code ? e.code : "", m = e && e.message ? e.message : String(e);
  var ayuda = c === "auth/unauthorized-domain" ? "\nFalta añadir daniborregon11.github.io en Authentication → Configuración → Dominios autorizados."
    : c === "auth/popup-blocked" || c === "auth/popup-closed-by-user" || c === "auth/cancelled-popup-request" ? "\nLa ventana se cerró o se bloqueó. Prueba otra vez o usa el botón de redirección."
    : c === "auth/operation-not-allowed" ? "\nFalta habilitar Google en Authentication → Método de inicio de sesión."
    : c === "permission-denied" || /permission/i.test(m) ? "\nLas reglas de seguridad no dejan leer: falta pegar las reglas en Firestore → Reglas (o no están publicadas)."
    : "";
  pon(id, "❌ " + (c || "Error") + "\n" + m.replace(/[<>&]/g, "") + ayuda, "mal");
}

onAuthStateChanged(auth, function(u){
  if(u) pon("sesion", "✅ Sesión iniciada como <b>" + (u.email || "?") + "</b>" + (u.emailVerified ? " (correo verificado)" : " (correo SIN verificar)") + "\nCierra esta página y vuelve a abrirla: debería seguir con la sesión iniciada.", "ok");
  else pon("sesion", "Todavía no has iniciado sesión.");
});
getRedirectResult(auth).catch(function(e){ fallo("sesion", e); });

$("b-popup").onclick = function(){ pon("sesion", "Abriendo la ventana de Google…"); signInWithPopup(auth, proveedor).catch(function(e){ fallo("sesion", e); }); };
$("b-redirect").onclick = function(){ pon("sesion", "Yendo a Google…"); signInWithRedirect(auth, proveedor).catch(function(e){ fallo("sesion", e); }); };
$("b-salir").onclick = function(){ signOut(auth); };
$("b-bd").onclick = async function(){
  var u = auth.currentUser;
  if(!u){ pon("bd", "Primero inicia sesión (paso 1).", "mal"); return; }
  pon("bd", "Probando…");
  try{
    var r = await getDocs(query(collection(db, "teams"), where("ownerUid", "==", u.uid)));
    pon("bd", "✅ La base de datos responde y las reglas están puestas.\nEquipos tuyos subidos: " + r.size + " (es normal que sea 0 todavía).", "ok");
  }catch(e){ fallo("bd", e); }
};

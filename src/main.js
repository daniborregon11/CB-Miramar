// Arranque de la app: primero se cargan los datos guardados y después se pinta la pantalla
import "./fonts.css";
import "./styles.css";
import { initData } from "./state.js";
import { setupEvents } from "./actions.js";
import { render } from "./ui/layout.js";
import { setupPWA } from "./ui/pwa.js";
import { setupWakeLock } from "./ui/wakelock.js";
import { loadCloudLocal, startCloud } from "./cloud/cloud.js";

initData({ onStorageChange: render })
  .then(function(){ return loadCloudLocal(render).catch(function(){}); }) // conexión a internet: lo que ya sabe este dispositivo
  .then(function(){
    setupEvents();
    setupWakeLock();
    render();
    setupPWA();
    startCloud(); // conecta con internet solo si este dispositivo usa la conexión
  });

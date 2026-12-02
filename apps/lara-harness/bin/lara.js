#!/usr/bin/env node
// =============================================================================
// Lara Harness — launcher.
//
// Avvia il web UI del harness (DeepSeek Harness, MIT) e apre il browser.
// Non compila niente: usa l'albero di pacchetti già impacchettato accanto a
// questo file (`node_modules/@deepseek-ai/dsh`), quindi funziona offline.
//
// Uso:
//   lara                     avvia e apre il browser
//   lara --port 8080         porta fissa
//   lara --no-open           non aprire il browser (server puro)
//   lara --host 127.0.0.1    indirizzo di ascolto
//   lara --data <cartella>   dove tenere dati/sessioni (default: ~/.lara-harness)
//   lara --info              stampa versioni e percorsi
//   lara --update-check      dice se c'è una versione più nuova sul canale
// =============================================================================
"use strict";

const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const APP_DIR = path.resolve(__dirname, "..");
const DSH_BIN = path.join(APP_DIR, "node_modules", "@deepseek-ai", "dsh", "lib", "bin.js");

function versione() {
  try {
    return JSON.parse(fs.readFileSync(path.join(APP_DIR, "lara-harness.json"), "utf8"));
  } catch {
    return { versione: "0.0.0", harness: "sconosciuto" };
  }
}

function percorsiDati(args) {
  const i = args.indexOf("--data");
  const scelta = i >= 0 ? args[i + 1] : process.env.LARA_HARNESS_HOME;
  const base = scelta || path.join(os.homedir(), ".lara-harness");
  return path.resolve(base);
}

function main() {
  const argv = process.argv.slice(2);
  const info = versione();

  if (argv.includes("--info")) {
    const p = percorsiDati(argv);
    console.log(`Lara Harness ${info.versione} (harness ${info.harness})`);
    console.log(`  app:      ${APP_DIR}`);
    console.log(`  harness:  ${DSH_BIN}${fs.existsSync(DSH_BIN) ? "" : "  <-- MANCA"}`);
    console.log(`  dati:     ${p}`);
    console.log(`  node:     ${process.version} (${process.platform}/${process.arch})`);
    process.exit(0);
  }

  if (argv.includes("--update-check")) {
    console.log(`Versione installata: ${info.versione}. Aggiornamenti: ${info.aggiornamenti || "pagina Harness della piattaforma Aethersy"}`);
    process.exit(0);
  }

  if (!fs.existsSync(DSH_BIN)) {
    console.error("Installazione incompleta: manca node_modules/@deepseek-ai/dsh.");
    console.error("Scarica di nuovo il pacchetto dalla pagina Harness della piattaforma Aethersy.");
    process.exit(2);
  }

  // I dati stanno fuori dalla cartella dell'app: aggiornare la app non tocca le sessioni.
  const dataDir = percorsiDati(argv);
  fs.mkdirSync(dataDir, { recursive: true });

  // Non passiamo a dsh i nostri flag (--data resta del launcher).
  const pass = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--data") { i++; continue; }
    pass.push(argv[i]);
  }

  const env = {
    ...process.env,
    DSH_HOME: dataDir,
    // Nome visibile nei log del harness.
    DSH_PRODUCT_NAME: "Lara Harness",
  };

  console.log(`Lara Harness ${info.versione} — avvio dell'interfaccia web…`);
  console.log(`Dati in ${dataDir}`);

  const figlio = spawn(process.execPath, [DSH_BIN, "--profile", "web", ...pass], {
    env,
    stdio: "inherit",
    windowsHide: false,
  });

  figlio.on("exit", (code, signal) => {
    if (signal) process.kill(process.pid, signal);
    else process.exit(code ?? 0);
  });
  figlio.on("error", (err) => {
    console.error("Non riesco ad avviare il harness:", err.message);
    process.exit(3);
  });
}

main();

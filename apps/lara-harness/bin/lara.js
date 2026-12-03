#!/usr/bin/env node
// =============================================================================
// Lara Harness — launcher.
//
// Avvia il web UI del harness (DeepSeek Harness, MIT) e apre il browser.
// Non compila niente: usa l'albero di pacchetti già impacchettato accanto a
// questo file (`node_modules/@deepseek-ai/dsh`), quindi funziona offline.
//
// Collegamento all'account Aethersy (niente indirizzi IP da scrivere):
//   al primo avvio compare un codice e si apre la pagina Aethersy → Dispositivi:
//   fai l'accesso (Google, GitHub o email), premi «Collega» e basta. Da quel momento
//   Lara Harness si apre anche da Aethersy (telefono, tablet, app Android) finché
//   questo computer è acceso e il programma è aperto.
//
// Uso:
//   lara                     avvia, collega all'account e apre il browser
//   lara --port 8080         porta fissa
//   lara --no-open           non aprire il browser (server puro)
//   lara --host 127.0.0.1    indirizzo di ascolto
//   lara --data <cartella>   dove tenere dati/sessioni (default: ~/.lara-harness)
//   lara --offline           solo su questo computer, senza collegarsi ad Aethersy
//   lara --ricollega         dimentica il collegamento e chiedi un codice nuovo
//   lara --info              stampa versioni e percorsi
//   lara --update-check      dice se c'è una versione più nuova sul canale
// =============================================================================
"use strict";

const { spawn, execFile } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");

const APP_DIR = path.resolve(__dirname, "..");
const DSH_BIN = path.join(APP_DIR, "node_modules", "@deepseek-ai", "dsh", "lib", "bin.js");
const AETHERSY = (process.env.AETHERSY_URL || "https://platform.aethersy.online").replace(/\/$/, "");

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

function apriBrowser(url) {
  const [cmd, args] = process.platform === "win32" ? ["cmd", ["/c", "start", "", url]]
    : process.platform === "darwin" ? ["open", [url]] : ["xdg-open", [url]];
  try { execFile(cmd, args, { windowsHide: true }, () => {}); } catch { /* lo apre la persona */ }
}

const attendi = (ms) => new Promise((ok) => setTimeout(ok, ms));

// --- Collegamento all'account (codice, come per la TV) -----------------------------------------

async function collegamento(dataDir, { ricollega, noOpen }) {
  const file = path.join(dataDir, "aethersy.json");
  let cfg = {};
  try { cfg = JSON.parse(fs.readFileSync(file, "utf8")); } catch { /* primo avvio */ }
  if (!cfg.id) cfg.id = crypto.randomUUID();
  if (ricollega) delete cfg.chiave;
  const salva = () => { fs.writeFileSync(file, JSON.stringify(cfg, null, 2), { mode: 0o600 }); try { fs.chmodSync(file, 0o600); } catch { /* windows */ } };
  if (cfg.chiave) { salva(); return cfg; }

  for (;;) {
    const r = await fetch(`${AETHERSY}/api/abbina/inizia`, { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ nome: `Lara Harness · ${os.hostname()}`.slice(0, 60), sistema: process.platform }) });
    if (!r.ok) throw new Error(`Aethersy non risponde (HTTP ${r.status}).`);
    const a = await r.json();
    const pagina = `${AETHERSY}/dispositivi?codice=${encodeURIComponent(a.codice)}`;
    console.log("");
    console.log("  ┌──────────────────────────────────────────────────────────┐");
    console.log(`  │  Collega Lara Harness al tuo account Aethersy:  ${a.codice}  │`);
    console.log("  └──────────────────────────────────────────────────────────┘");
    console.log(`  Si apre la pagina: ${pagina}`);
    console.log("  Fai l'accesso (Google, GitHub o email) e premi «Collega». Il codice vale 10 minuti.");
    console.log("  (Per usarlo senza account: lara --offline)\n");
    if (!noOpen) apriBrowser(pagina);
    for (;;) {
      const s = await fetch(`${AETHERSY}/api/abbina/stato/${a.id}`).catch(() => null);
      if (!s) { await attendi(3000); continue; }
      if (s.status === 410) break; // scaduto: codice nuovo
      const x = await s.json().catch(() => ({}));
      if (x.stato === "confermato" && x.chiave) {
        cfg.chiave = x.chiave;
        salva();
        console.log("  Collegato al tuo account ✓\n");
        return cfg;
      }
      if (x.stato === "rifiutato") throw new Error("Collegamento rifiutato dalla pagina Dispositivi.");
      if (x.stato === "sconosciuto") break;
    }
    console.log("  Codice scaduto: ne preparo uno nuovo…");
  }
}

// --- Tunnel verso la piattaforma (pagine, API e WebSocket del harness) -------------------------

function tunnel(cfg, porta, info, statoAvvio) {
  const flussi = new Map();
  let ws = null;
  let tentativi = 0;
  let fermo = false;
  const manda = (m) => { try { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); } catch { /* */ } };

  const gestisci = (m) => {
    if (m.t === "ok") {
      console.log(`  Lara Harness è collegato ad Aethersy: aprilo dalla piattaforma (menu «Lara Harness») anche dal telefono.`);
      return;
    }
    if (m.t === "errore") { console.error(`  Aethersy: ${m.messaggio}`); if (/Chiave non valida|altro account/.test(m.messaggio)) fermo = true; return; }
    if (m.t === "req") {
      const q = http.request({ host: "127.0.0.1", port: porta, method: m.metodo, path: m.percorso, headers: m.headers }, (res) => {
        manda({ t: "res", s: m.s, stato: res.statusCode, headers: res.headers });
        res.on("data", (b) => manda({ t: "dati", s: m.s, b64: b.toString("base64") }));
        res.on("end", () => { flussi.delete(m.s); manda({ t: "fine", s: m.s }); });
      });
      q.on("error", (e) => { flussi.delete(m.s); manda({ t: "fine", s: m.s, errore: e.message }); });
      flussi.set(m.s, { distruggi: () => q.destroy() });
      q.end(m.corpo ? Buffer.from(m.corpo, "base64") : undefined);
      return;
    }
    if (m.t === "annulla") { flussi.get(m.s)?.distruggi(); flussi.delete(m.s); return; }
    if (m.t === "apri") {
      const so = net.connect(porta, "127.0.0.1", () => so.write(Buffer.from(m.testa, "base64")));
      so.on("data", (b) => manda({ t: "tcp", s: m.s, b64: b.toString("base64") }));
      const fine = () => { if (flussi.delete(m.s)) manda({ t: "chiudi", s: m.s }); };
      so.on("close", fine);
      so.on("error", fine);
      flussi.set(m.s, { distruggi: () => so.destroy(), scrivi: (b) => so.write(b) });
      return;
    }
    if (m.t === "tcp") { flussi.get(m.s)?.scrivi?.(Buffer.from(m.b64, "base64")); return; }
    if (m.t === "chiudi") { flussi.get(m.s)?.distruggi(); flussi.delete(m.s); }
  };

  const apri = () => {
    if (fermo) return;
    try { ws = new WebSocket(`${AETHERSY.replace(/^http/, "ws")}/api/harness/tunnel`); } catch { setTimeout(apri, 5000); return; }
    ws.onopen = () => {
      tentativi = 0;
      manda({ t: "auth", chiave: cfg.chiave, id: cfg.id, nome: os.hostname(), sistema: `${process.platform}/${process.arch}`, versione: info.versione, avvio: statoAvvio.suffisso || "" });
    };
    ws.onmessage = (e) => { try { gestisci(JSON.parse(String(e.data))); } catch { /* */ } };
    ws.onclose = (e) => {
      for (const f of flussi.values()) f.distruggi();
      flussi.clear();
      if (e.code === 4004) { console.error("  Collegamento ad Aethersy tolto dalla piattaforma (lara --ricollega per rifarlo)."); fermo = true; }
      if (e.code === 4003) fermo = true;
      if (!fermo) setTimeout(apri, Math.min(30_000, 1000 * 2 ** tentativi++));
    };
    ws.onerror = () => {};
  };
  apri();
  return { avvio: (suffisso) => manda({ t: "avvio", avvio: suffisso }) };
}

/**
 * Scrive la patch che aggiunge il provider «aethersy» (modelli della piattaforma) e, se la persona
 * non ha scelto un altro modello predefinito nelle impostazioni, lo rende il modello di Lara.
 * La chiave non finisce nel file: il harness la legge da AETHERSY_API_KEY.
 */
function scriviPatchAethersy(dataDir, cfg) {
  if (!cfg?.chiave) return null;
  let sceltaUtente = false;
  try { sceltaUtente = /agent-default-model/.test(fs.readFileSync(path.join(dataDir, "profiles", "web", "cordis.patch.yml"), "utf8")); } catch { /* primo avvio */ }
  const righe = [
    "# Scritto da Lara Harness a ogni avvio: collega il harness ai modelli di Aethersy.",
    "# Non modificarlo: per scegliere un altro modello usa Impostazioni → Modelli.",
    "- id: llm-pi-ai",
    "  config:",
    "    providers:",
    "      aethersy:",
    "        displayName: Aethersy (Lara)",
    "        apiKeyEnv: AETHERSY_API_KEY",
    "        api: openai-completions",
    `        baseURL: ${AETHERSY}/api/v1`,
    "        models:",
    "          - id: aethersy",
    "            name: Lara · automatico",
    "            contextWindow: 128000",
    "            maxTokens: 8192",
  ];
  if (!sceltaUtente) righe.push("- id: agent-default-model", "  config:", "    provider: aethersy", "    model: aethersy");
  const file = path.join(dataDir, "aethersy.patch.yml");
  try { fs.writeFileSync(file, `${righe.join("\n")}\n`); return file; } catch { return null; }
}

function portaLibera(da) {
  return new Promise((ok) => {
    const s = net.createServer();
    s.once("error", () => ok(portaLibera(da + 1)));
    s.listen(da, "127.0.0.1", () => s.close(() => ok(da)));
  });
}

async function main() {
  const argv = process.argv.slice(2);
  const info = versione();

  if (argv.includes("--info")) {
    const p = percorsiDati(argv);
    console.log(`Lara Harness ${info.versione} (harness ${info.harness})`);
    console.log(`  app:      ${APP_DIR}`);
    console.log(`  harness:  ${DSH_BIN}${fs.existsSync(DSH_BIN) ? "" : "  <-- MANCA"}`);
    console.log(`  dati:     ${p}`);
    console.log(`  node:     ${process.version} (${process.platform}/${process.arch})`);
    console.log(`  account:  ${fs.existsSync(path.join(p, "aethersy.json")) ? "collegato ad Aethersy" : "non collegato"}`);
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
  const offline = argv.includes("--offline");
  const noOpen = argv.includes("--no-open");

  // Non passiamo a dsh i flag del launcher.
  const pass = [];
  let porta = 0;
  let hostScelto = "";
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--data") { i++; continue; }
    if (["--offline", "--ricollega", "--no-open"].includes(argv[i])) continue;
    if (argv[i] === "--port") { porta = Number(argv[++i]); continue; }
    if (argv[i] === "--host") hostScelto = argv[i + 1];
    pass.push(argv[i]);
  }
  porta = porta || (await portaLibera(3080));

  let cfg = null;
  if (!offline) {
    try { cfg = await collegamento(dataDir, { ricollega: argv.includes("--ricollega"), noOpen }); }
    catch (err) { console.error(`  Collegamento ad Aethersy non riuscito (${err.message}): parto solo su questo computer.`); }
  }

  const env = {
    ...process.env,
    DSH_HOME: dataDir,
    // Nome visibile nei log del harness.
    DSH_PRODUCT_NAME: "Lara Harness",
  };
  // Il cervello: senza questo il harness partiva sul modello DeepSeek ufficiale e chiedeva una chiave
  // DeepSeek, quindi Lara non rispondeva. Collegato all'account, usa i modelli di Aethersy
  // (/api/v1, compatibile OpenAI) con la chiave di questo computer: niente chiavi da inserire.
  const patchAethersy = cfg ? scriviPatchAethersy(dataDir, cfg) : null;
  if (patchAethersy) env.AETHERSY_API_KEY = cfg.chiave;

  console.log(`Lara Harness ${info.versione} — avvio dell'interfaccia web…`);
  console.log(`Dati in ${dataDir}`);

  const args = [DSH_BIN, "--profile", "web", ...(patchAethersy ? ["--patch", patchAethersy] : []), "--no-open", "--port", String(porta), ...pass];
  const pubblico = cfg ? `${AETHERSY}/api/harness/vista/${cfg.id}/` : "";
  if (cfg) args.push("--public-url", pubblico, "--trusted-host", new URL(AETHERSY).host);

  const figlio = spawn(process.execPath, args, { env, stdio: ["inherit", "pipe", "pipe"], windowsHide: false });

  // Il harness stampa l'indirizzo con il token di lancio: lo apriamo in locale e lo passiamo al tunnel.
  const statoAvvio = { suffisso: "" };
  const t = cfg ? tunnel(cfg, porta, info, statoAvvio) : null;
  let aperto = false;
  const leggi = (flusso, out) => {
    let resto = "";
    flusso.on("data", (b) => {
      out.write(b);
      resto += b.toString("utf8");
      const righe = resto.split(/\r?\n/);
      resto = righe.pop();
      for (const riga of righe) {
        const m = /(https?:\/\/[^\s"'<>]+)/.exec(riga.replace(/\x1b\[[0-9;]*m/g, ""));
        if (!m || aperto || !/dsh web|lara|web/i.test(riga)) continue;
        const url = m[1];
        let suffisso = "";
        if (pubblico && url.startsWith(pubblico)) suffisso = url.slice(pubblico.length);
        else { try { const u = new URL(url); suffisso = (u.pathname.replace(/^\//, "") + u.search); } catch { continue; } }
        aperto = true;
        statoAvvio.suffisso = suffisso;
        t?.avvio(suffisso);
        const locale = `http://${hostScelto || "127.0.0.1"}:${porta}/${suffisso}`;
        console.log(`\n  Lara Harness su questo computer: ${locale.replace(/([?&](token|t|launch)[^=]*=)[^&]+/i, "$1…")}`);
        if (cfg) console.log(`  Da Aethersy (anche dal telefono): ${AETHERSY}/harness`);
        if (!noOpen) apriBrowser(locale);
      }
    });
  };
  leggi(figlio.stdout, process.stdout);
  leggi(figlio.stderr, process.stderr);

  figlio.on("exit", (code, signal) => {
    if (signal) process.kill(process.pid, signal);
    else process.exit(code ?? 0);
  });
  figlio.on("error", (err) => {
    console.error("Non riesco ad avviare il harness:", err.message);
    process.exit(3);
  });
}

main().catch((err) => { console.error(err?.message ?? err); process.exit(1); });

# Lara Harness — reverse engineering di DeepSeek Harness

> Documento di analisi. Base: la tree npm **installata** in `/opt/deepseek-runtime`
> (non il repository sorgente, che non è raggiungibile da qui).
> Versione analizzata: `@deepseek-ai/dsh` **0.2.2-rc.1**, licenza **MIT**.

---

## 1. Cos'è DeepSeek Harness

Non è un singolo programma: è un **albero di 331 pacchetti** npm con prefisso `@deepseek-ai/dsh-*`,
tenuti insieme da **Cordis** (un contenitore di plugin con dependency injection, della stessa
famiglia di Koishi). Il comando `dsh` è solo il **launcher**: carica un *profilo*, il profilo
compone i plugin, i plugin costruiscono il prodotto.

```
$DSH_HOME/                        (default: ~/.dsh)
├── .credentials.yaml             chiavi dei provider (già presente in questa macchina)
├── .anonymous-user-id
├── profiles/
│   └── web/                      il profilo avviato ora
│       ├── package.json          manifest: dsh.profile.bundles = [@deepseek-ai/dsh-base, dsh-web-app, ...]
│       └── cordis.patch.yml      strato di patch dell'utente
├── sessions/                     sessioni persistite
└── storages/                     storage dei plugin
```

## 2. Come si compone l'applicazione (il meccanismo chiave)

La tree si compone **sopra una radice vuota**, in quest'ordine:

1. il patch di ogni bundle elencato in `dsh.profile.bundles` (nell'ordine della lista);
2. `profiles/<nome>/cordis.patch.yml` (le patch dell'utente);
3. `$DSH_HOME/cordis.patch.yml` (patch a livello di home);
4. gli overlay passati a riga di comando con `--patch a.yml --patch b.yml`.

I bundle noti: `@deepseek-ai/dsh-base`, `dsh-web-app`, `dsh-headless`, `dsh-sdk-app`,
`dsh-sdk-minimal`, `dsh-acp-app`. I plugin fuori tree si installano con `dsh plugin --profile <nome> <pnpm …>`.

**Conseguenza pratica per Lara:** il modo pulito di ribrandizzare *non* è riscrivere i bundle, ma
aggiungere uno strato (`cordis.patch.yml` + eventuali plugin) **sopra** — esattamente quello che
fa già il prodotto con gli overlay in `config/examples/`.

## 3. Modalità di avvio (entry modes)

| Comando | Cosa fa |
|---|---|
| `dsh <nome>` / `dsh --profile <nome>` | avvia il profilo in `$DSH_HOME/profiles/<nome>` |
| `dsh web` | avvia l'interfaccia web nel browser |
| `dsh --profile headless "job"` | una sessione, stampa la risposta finale ed esce |
| `dsh --profile sdk` / `sdk-minimal` | server JSON-RPC per client SDK |
| `dsh --profile acp` | serve client di automazione su ACP stdio |
| `dsh plugin --profile <n> <pnpm …>` | gestisce i plugin del profilo |
| `dsh --dump-config` / `--dump-default-config` / `--dump-config-schema` | ispeziona l'albero composto senza avviarlo |

Flag del profilo web (verificati con `--help`): `--host`, `--port`, `--no-open`, `--public-url`,
`--trusted-host`, `--tls-cert`/`--tls-key`. Il launcher passa al profilo tutto ciò che non riconosce.

Il nome di profilo **`desktop` è riservato** al carrier Electron ufficiale: la CLI rifiuta di avviarlo.
Quel carrier (`apps/desktop` nel repo di DeepSeek) **non è pubblicato su npm**, quindi non è qui.

## 4. Le aree dell'albero (selezione dei pacchetti installati)

| Famiglia | Package (esempi) | Ruolo |
|---|---|---|
| Boot / profili | `dsh-app-boot`, `dsh-home-paths`, `dsh-cmdline`, `profile-boot` | avvio, layer, flag |
| Agente | `dsh-agent`, `dsh-agent-loop`, `dsh-agent-instructions`, `dsh-agent-default-model`, `dsh-agent-preset*` | il ciclo dell'agente |
| Sessioni | `dsh-session*` | persistenza, riferimenti, ripristino |
| Strumenti | `dsh-bash-local`, `dsh-bash-sandbox`, `dsh-sandbox-windows-acl` | comandi locali e in sandbox |
| Provider LLM | `dsh-llm-deepseek`, `dsh-web-search-deepseek`, `dsh-web-deepseek-api`, `dsh-agent-*model*` | modelli e ricerca |
| Web | `dsh-web-app`, `dsh-web`, `dsh-web-frontend`, `dsh-client-*` | server HTTP + interfaccia |
| API | `dsh-api-gateway`, `dsh-api-session-controller`, `dsh-api-workspace-controller`, … | REST/streaming |
| Altro | `dsh-acp*`, `dsh-sdk*`, `dsh-plugin-manager` | integrazioni |

Il pacchetto `dsh-brand` **non è branding visivo**: sono tipi nominali TypeScript (stringhe
"marchiate" a livello di tipo). Non serve alla ribrandizzazione.

## 5. Dove sta il "nome" visibile

- `@deepseek-ai/dsh-web-frontend/dist` è il frontend **compilato**: contiene `<title>DeepSeek Harness</title>`
  e stringhe di marca sparse nei bundle client (`dsh-client-ui-layout`, `dsh-client-ui-sidebar-*`, …).
- Le stringhe "DeepSeek Harness" compaiono anche in `dsh/lib/bin.js`, `dsh-llm-deepseek`,
  `dsh-session-reference`, `dsh-sdk-jsonrpc-server`, `dsh-harness-dev-context`.
- Il pacchetto `dsh` espone `locale/` in `dsh-web-app` → c'è margine per traduzioni, ma il titolo
  della pagina va patchato a valle (build), perché `dist` è già compilato.

**Scelta per Lara Harness v0.1:** patch dei soli punti visibili e sicuri
(`<title>`, etichetta prodotto nel pannello "Informazioni", nome del file `.deb`/zip) + strato
`cordis.patch.yml` per i default di prodotto. Nessuna modifica ai pacchetti npm: aggiornando il
harness restano validi e la licenza MIT resta intatta.

## 6. Licenza e attribuzione (vincolo)

`@deepseek-ai/dsh` è **MIT**: si può modificare, ripacchettizzare e ridistribuire, anche
commercialmente, **mantenendo la nota di copyright e la licenza**. Quindi:

- il file `LICENSES/DeepSeek-Harness-MIT.txt` va nella distribuzione;
- l'attribuzione va nel README e nella schermata "Informazioni";
- i marchi "DeepSeek" non diventano nostri: si ribrandizza il **prodotto**, non ci si appropria del marchio.

## 7. Come si distribuisce (quello che fa questa cartella)

Il harness è **Node + un albero di pacchetti**: non serve compilare nulla. Una distribuzione
self-contained è quindi:

```
lara-harness/
├── node(.exe)                 runtime Node ufficiale per la piattaforma
├── node_modules/@deepseek-ai/ l'albero del harness (invariato, MIT)
├── bin/lara.js                launcher: avvia il profilo web, apre il browser
├── data/                      default di prodotto (cordis.patch.yml, profili)
└── LICENSES/                  MIT + attribuzione
```

Da qui gli artefatti:

| Piattaforma | Come | Chi lo produce |
|---|---|---|
| **Linux x64/arm64** | `.tar.gz` + pacchetto **`.deb`** | `build/build-linux.sh` (gira qui: `dpkg-deb` c'è) |
| **Windows x64** | `.zip` con `node.exe` ufficiale + `lara.cmd` | `build/build-windows.sh` |
| **macOS arm64/x64** | `.tar.gz` con node darwin (non firmato: Gatekeeper va aggirato a mano) | `build/build-macos.sh` |
| **Android (APK)** | client **WebView** che punta al web UI di un Lara Harness in rete | `android/` + CI (serve SDK/Java: qui non ci sono) |

> Nota onesta: su questa macchina ci sono solo `dpkg-deb` e Node. Java, Android SDK, Gradle,
> wine ed electron-builder **non ci sono**, quindi l'APK e i firmatari Windows/macOS si producono
> con la pipeline CI (`ci/build.yml`), che usa runner `ubuntu-latest`, `windows-latest`,
> `macos-latest` e l'Android SDK preinstallato su GitHub Actions.

## 8. Cosa resta da fare (per arrivare a "Lara" completa)

1. **Rebranding profondo** dell'interfaccia: oggi si cambia il titolo; per cambiare logo, colori e
   nome in ogni schermata serve ricompilare `dsh-web-frontend` dal sorgente (non pubblicato qui).
   Alternativa: strato di **tema CSS** iniettato dal profilo (plugin `dsh-client-*` predisposto).
2. **Profilo `lara`** come bundle di prodotto (default di modello, istruzioni di sistema, skill).
3. **Connessione ad Aethersy**: il harness ha già `dsh-api-*` e provider LLM; l'aggancio alla
   piattaforma (crediti, Secondo Cervello, Approva) è un plugin dedicato.
4. **Firma** dei pacchetti (Windows Authenticode, Apple Developer ID + notarizzazione, keystore APK).
5. **Aggiornamenti**: canale di update che sostituisce `node_modules/@deepseek-ai` preservando `data/`.

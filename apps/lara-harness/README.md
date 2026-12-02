# Lara Harness

**Lara sul tuo computer.** È DeepSeek Harness (MIT) ribrandizzato e impacchettato
da Aethersy: si scarica dalla piattaforma, si apre, e Lara gira **in locale**.

## Cosa c'è dentro un pacchetto

```
lara-harness/
├── node(.exe)                 runtime Node ufficiale della piattaforma
├── node_modules/@deepseek-ai/ harness completo (invariato, licenza MIT)
├── bin/lara.js + lara.cmd     launcher
├── data/cordis.patch.yml      default di prodotto
├── LICENSES/                  MIT + attribuzione
└── lara-harness.json          versione, harness impacchettato, piattaforma
```

## Come si usa

| Sistema | Comando |
|---|---|
| Linux (.deb) | `sudo dpkg -i lara-harness_*.deb` poi `lara` |
| Linux (tar.gz) | `tar xzf lara-harness-*.tar.gz && ./lara-harness-*/node ./lara-harness-*/bin/lara.js` |
| Windows (.zip) | scompatta e doppio clic su `lara.cmd` |
| macOS (.tar.gz) | `tar xzf … && ./lara-harness-*/node ./lara-harness-*/bin/lara.js` |

Opzioni: `--port 8080`, `--no-open`, `--host 127.0.0.1`, `--data CARTELLA`, `--info`.
I dati (sessioni, credenziali) stanno in `~/.lara-harness`, mai nel pacchetto.

> macOS: il pacchetto non è firmato. Al primo avvio: tasto destro → Apri, oppure
> `xattr -dr com.apple.quarantine lara-harness-*`.
> Windows: SmartScreen può chiedere conferma perché il pacchetto non è firmato.

## Come si costruiscono gli artefatti

GitHub Actions, non il dispositivo dell'utente:

```bash
LARA_VERSION=0.1.0 ./build/build.sh linux  x64     # tar.gz + .deb
LARA_VERSION=0.1.0 ./build/build.sh windows x64    # zip con node.exe
LARA_VERSION=0.1.0 ./build/build.sh macos  arm64   # tar.gz con node darwin
```

Gli archivi finiscono in `console/downloads/lara-harness/`, serviti dalla piattaforma
su `/api/scarica/lara-harness/<piattaforma>`. Il workflow `.github/workflows/lara-harness.yml`
li costruisce e li allega alla release GitHub.

## Android

`android/` è il client leggero: apre il web UI di un Lara Harness in rete (il tuo
computer o un server). L'APK lo compila la CI con l'Android SDK del runner.

## Licenza

DeepSeek Harness è **MIT**: la distribuzione include `LICENSES/DeepSeek-Harness-MIT.txt`
e `LICENSES/ATTRIBUZIONE.md`. Il dettaglio del reverse engineering è in
[`REVERSE-ENGINEERING.md`](REVERSE-ENGINEERING.md).

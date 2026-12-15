# denik-log: zápis sérií z widgetu do deníku

Widget Lift Day pošle každou odškrtnutou sérii (kg, opakování) sem. Worker ji připíše do souboru
`denik-widget-log.json` v tom samém tajném gistu, který deník už používá. Deník si soubor přečte,
když ho otevřeš, a série zapíše, jako bys je napsal ručně. GitHub token je jen tady jako tajná
proměnná, ve widgetu není.

## Nasazení (jednou)

1. Na <https://dash.cloudflare.com/sign-up> si založ účet (zdarma). Při prvním otevření
   Workers si zvolíš subdoménu `<něco>.workers.dev`.
2. **Workers & Pages → Create → Create Worker** (šablona „Hello World“), pojmenuj ho
   **`denik-log`** (tvůj se jmenuje `zvedaciaplikace`, to je jedno) a dej **Deploy**.
3. **Edit code**: smaž ukázkový kód, vlož celý obsah `denik-log.js` a dej **Deploy**.
4. Na GitHubu vytvoř token: **Settings → Developer settings → Fine-grained tokens → Generate
   new token**, Account permissions → **Gists: Read and write**. (Můžeš použít i ten, co máš
   v deníku, pokud ho máš uložený.)
5. Ve Workeru **Settings → Variables and Secrets → Add**:
   - `GH_TOKEN`, typ **Secret**, hodnota: token z kroku 4
   - `GIST_ID`, typ **Text**, hodnota: ID gistu (to samé jako v deníku v sekci „Widget na iPhonu“)

   a dej **Deploy**.
6. Otevři `https://denik-log.<něco>.workers.dev/` v prohlížeči. Má ukázat `{"ok":true}`.

Adresa Workeru patří do konstanty `LOG` ve widgetu (a do `hosts` v jeho widget.json).

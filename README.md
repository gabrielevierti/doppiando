<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="marchio/doppiando-su-scuro.svg">
  <img src="marchio/doppiando.svg" alt="Doppiando" width="420">
</picture>

**Scegli una scena, mettici la tua voce, riguarda il film doppiato da te.**

La sala di doppiaggio gratuita, in italiano, che gira tutta nel browser.<br>
Niente account, niente server: la voce di chi incide resta sul suo computer.

### [Apri Doppiando](https://gabrielevierti.github.io/doppiando/)

[Cineteca](https://gabrielevierti.github.io/doppiando/#cineteca) &nbsp; [Importa un film](https://gabrielevierti.github.io/doppiando/#crea) &nbsp; [Academy](https://gabrielevierti.github.io/doppiando/#academy) &nbsp; [Palestra](https://gabrielevierti.github.io/doppiando/#palestra)

<img src="docs/leggio.jpg" alt="Il leggio: a sinistra la scena, a destra la battuta con le note del direttore e il confronto con la voce originale" width="860">

</div>

## Come si doppia

1. **Ascolta** l’originale (tasto <kbd>A</kbd>).
2. **Incidi** (<kbd>barra</kbd>). Una riga attraversa lo schermo per meno di un secondo: quando tocca il fondo, tocca a te. Niente bip, e in cuffia mai la tua voce di prima: solo la colonna e gli altri personaggi.
3. **Guarda la scena** con la tua voce sopra (<kbd>V</kbd>), quando vuoi: anche dopo una battuta sola. Finita l’ultima, la proiezione parte da sé.

Si può incidere una battuta alla volta o tutta la scena di seguito. A ogni take il direttore ti dice se sei in tempo, se sfori, se sei piatto, e ti propone un’altra intenzione.

## Che cosa c’è dentro

<table>
<tr>
<td width="50%"><img src="docs/home.jpg" alt="Le scene da doppiare"></td>
<td width="50%"><img src="docs/proiezione.jpg" alt="La proiezione della scena doppiata"></td>
</tr>
<tr>
<td valign="top"><b>50 scene pronte e 52 film interi.</b> Commedie, horror, noir, fantascienza, animazione: da <i>La notte dei morti viventi</i> a <i>Sciarada</i>. Già divise in battute, adattate in italiano, con le note del direttore. Dai film interi scegli tu il pezzo.</td>
<td valign="top"><b>La proiezione.</b> La scena a schermo intero con le tue voci, fin dove sei arrivato. Le battute che mancano restano in originale o mute. Un clic e scarichi il video, con i titoli di coda.</td>
</tr>
<tr>
<td><img src="docs/academy.jpg" alt="L’indice dell’academy"></td>
<td><img src="docs/palestra.jpg" alt="L’allenamento del giorno in palestra"></td>
</tr>
<tr>
<td valign="top"><b>L’academy.</b> 79 lezioni in 12 moduli: fiato, dizione, copione, sinc, recitazione, generi, adattamento, home studio. Gli ultimi tre insegnano a farsi un portfolio e a cercare lavoro, con i modelli da copiare. Ogni lezione finisce con qualcosa da fare: una prova al microfono, una domanda, una scena. Più un glossario di 71 voci.</td>
<td valign="top"><b>La palestra.</b> Riscaldamento, fiato, 18 scioglilingua, vocali e doppie, battute a tempo, una frase in 14 intenzioni, versi e reazioni, letture, copioni a prima vista. Ogni giorno un allenamento diverso.</td>
</tr>
</table>

E poi:

- **Mix, effetti ed esportazione**: volumi, 15 effetti (telefono, radio, chiesa, pensiero…) disegnati sulla linea del tempo, take da trascinare per correggere il sinc.
- **Provino**: un ascolto, due tentativi, il voto solo alla fine. Come in sala.
- **In coppia**: mandi un file con le tue battute, l’altra persona incide le sue.
- **Il tuo reel**: le battute migliori montate in un video, orizzontale o verticale.

## Importare un film tuo

<img src="docs/importa.jpg" alt="La pagina per importare una scena" width="860">

Trascini un film, anche intero, e scegli il pezzo da una striscia di fotogrammi. Il resto lo fa Doppiando:

1. ritaglia la scena, senza caricare niente da nessuna parte;
2. **separa le voci** da musica ed effetti;
3. **scrive le battute** e le mette a tempo sulla bocca;
4. se il film è in inglese prepara la **bozza in italiano**;
5. riconosce **chi parla** e apre il leggio.

Se hai i sottotitoli (`.srt` o `.vtt`) trascinali insieme al film: le battute vengono perfette e si salta la trascrizione. Hai fretta? «Salta, voglio doppiare subito» apre la scena così com’è. Tutto si corregge dopo, nel copione.

| | |
|---|---|
| Formati | mp4, mov, mkv, webm, anche con più tracce audio e con audio Dolby AC-3 |
| Browser | Chrome o Edge su computer, per avere tutto e andare veloci. Safari e Firefox recenti dovrebbero farcela, più lentamente |
| La prima volta | si scaricano i modelli (da 250 a 500 MB circa in tutto), poi restano nel browser |
| Diritti | i film protetti si usano per esercitarsi sul proprio computer: non si pubblicano e non entrano nel catalogo |

## Da dove vengono i film

Da [Wikimedia Commons](https://commons.wikimedia.org): corti della Blender Foundation con licenza Creative Commons e classici americani in pubblico dominio. Il sito legge solo il pezzo che serve, direttamente da Commons. Crediti e licenza di ogni film sono nella sua scheda e nei titoli di coda dei video.

La prima volta che si apre una scena il browser la prepara (qualche minuto), poi resta lì e si apre subito. Per far trovare le scene già pronte a tutti c’è un’azione di GitHub che le costruisce in anticipo: vedi sotto.

## Pubblicarlo

Non c’è niente da compilare: i file del repository *sono* il sito.

1. In GitHub Desktop fai commit e **Push origin**.
2. Su GitHub: *Settings → Pages → Deploy from a branch → main / (root)*. Si fa una volta sola.
3. *Settings → General → Features → Discussions*: la pagina Community porta lì.

**Le scene già pronte.** L’azione *Prepara le scene del catalogo* parte da sola al primo push e a ogni modifica del catalogo. Lavora per gruppi di sei e salva man mano; alla fine in GitHub Desktop premi **Fetch origin** e **Pull**. Senza l’azione il sito funziona lo stesso: le scene si preparano nel browser di chi le apre.

> Se nella scheda *Actions* l’azione non c’è, la cartella `.github` è rimasta fuori dal commit: sul Mac è nascosta, si vede nel Finder con <kbd>Cmd</kbd> <kbd>Maiusc</kbd> <kbd>.</kbd> Oppure [creala con un clic][azione] e conferma con *Commit changes*.

**Provarlo in locale.** Il microfono e i moduli vogliono un server, non basta aprire il file:

```sh
npx http-server -c-1
```

Se il repository cambia nome o proprietario, aggiorna `REPO` in `js/community.js`.

## Aggiungere cose

<details>
<summary><b>Una scena</b></summary>

Il modo semplice: apri un film in cineteca, prepara la scena, correggi il copione, poi dal leggio, in *Altro*, apri *Mix, effetti ed esportazione* ed esporta *Solo il copione*.

Per metterla nel catalogo si aggiunge una voce a `catalogo/scene.json`. I tempi sono in secondi dall’inizio del film.

```json
{
  "id": "bottega-apertura", "film": "piccola-bottega", "title": "Skid Row, la mia zona", "level": "base",
  "in": 19.5, "out": 40,
  "summary": "La voce fuori campo di un poliziotto che si prende molto sul serio.",
  "characters": [{ "id": "fink", "name": "Sergente Fink" }],
  "lines": [{
    "start": 21.1, "end": 25.0, "char": "fink", "note": "VO",
    "text": "Mi chiamo sergente Joe Fink. / Turno di ventiquattr’ore, omicidi.",
    "original": "My name is Sergeant Joe Fink, working a 24 hour shift on a homicide.",
    "dir": "Piatto. Più è serio, più fa ridere."
  }]
}
```

I tempi bastano approssimativi: le battute si agganciano da sole alla voce vera. Nel testo `/` è una pausa breve, `//` una lunga, le indicazioni vanno tra parentesi come `(RIDE)`.
</details>

<details>
<summary><b>Un film</b></summary>

Una voce in `catalogo/film.json`, con il nome del file su Commons, l’indirizzo della versione a 480p, crediti e licenza. Solo film con licenza libera o in pubblico dominio, anche in Europa: un film americano libero negli Stati Uniti può non esserlo qui, se l’autore è europeo.
</details>

<details>
<summary><b>Una lezione</b></summary>

Ogni modulo è un file di testo in `academy/`, si modifica anche dal sito di GitHub. Ogni titolo `#` è una lezione, la riga sotto dice quanto dura. I blocchi interattivi:

```text
# Respirare in basso
minuti: 5

Testo della lezione, in **Markdown**.

::: prova
frase: Uno, due, tre, quattro, cinque.
come: Un solo respiro, volume identico fino in fondo.
:::

::: quiz
D: La domanda?
- Risposta sbagliata
+ Risposta giusta
> Perché.
:::

::: scena terrore-barone
Che cosa allenare in questa scena.
:::

::: modello Mail a uno studio
Testo da copiare, con il suo pulsante.
:::

::: lista nome-della-lista
Una riga per ogni casella da spuntare
:::
```
</details>

<details>
<summary><b>Il formato pack</b></summary>

Un pack è uno zip con `pack.json` più, se ci sono, video e tracce. Senza media è solo copione: si condivide sempre, e chi lo riceve ricollega il proprio video.

```json
{
  "format": "doppiando-pack", "version": 1,
  "title": "Sintel, il guardiano",
  "duration": 52, "videoOffset": 0,
  "media": { "video": "video.mp4", "bed": "colonna.flac", "voice": "voce-originale.flac", "poster": "poster.jpg" },
  "license": "CC BY 3.0", "credits": "…",
  "characters": [{ "id": "sintel", "name": "Sintel", "color": "#8A4FA8" }],
  "lines": [{ "id": "l01", "start": 2.91, "end": 5.2, "char": "sintel", "note": "FC", "text": "Questa lama / ha un passato oscuro.", "original": "This blade has a dark past." }],
  "zones": [{ "start": 47.2, "end": 51.6, "preset": "pensiero", "mix": 0.7, "fadeIn": 0.3, "fadeOut": 0.6 }]
}
```

`bed` è la colonna internazionale (musica ed effetti), `voice` la voce originale separata.
</details>

<details>
<summary><b>Costruire le scene sul proprio computer</b></summary>

Servono Node 20 o successivo e ffmpeg.

```sh
npm ci --prefix tools/catalogo
node tools/catalogo/costruisci.mjs bottega-apertura   # una scena
node tools/catalogo/costruisci.mjs --lotto 6          # le prossime sei che mancano
```
</details>

## Com’è fatto

JavaScript senza framework e senza compilazione. Si modifica un file e si pubblica.

```text
index.html                 le pagine
css/  fonts/  marchio/     stile, caratteri, logo
js/app.js                  avvio, navigazione, pagina delle scene
js/leggio.js               il leggio
js/audio.js                microfono, trasporto, mix
js/proiezione.js           rivedere la scena doppiata
js/regia.js  js/fx.js      mix ed effetti
js/export.js  js/media.js  video in entrata e in uscita
js/crea.js  js/scegli.js   importare un film e scegliere il pezzo
js/preparatore.js          da un pezzo di film a una scena pronta
js/mdx.js  js/analisi.js   separazione delle voci, battute, chi parla
js/dsp.js                  confronto tra take e originale
js/catalogo.js  js/cineteca.js   scene e film
js/academy.js  js/palestra.js    lezioni ed esercizi
academy/                   i testi delle lezioni e il glossario
catalogo/                  i film e le scene
packs/                     le scene già costruite
models/                    il modello che separa le voci
tools/catalogo/            il costruttore delle scene
```

Il modello di separazione pesa 67 MB: GitHub Desktop avvisa, ma il limite è 100. Se lo togli dal repository il sito lo prende da Hugging Face.

## Licenze e crediti

- Codice: [MIT](LICENSE). Lezioni e adattamenti: CC BY-SA 4.0. © Gabriele Vierti e chi contribuisce.
- Film: ognuno con la sua licenza, in `catalogo/film.json` e nella sua scheda. *Sintel*, *Tears of Steel*, *Cosmos Laundromat*, *Elephants Dream* e *Sprite Fright* sono della [Blender Foundation](https://studio.blender.org).
- Separazione delle voci: UVR-MDX-NET Inst HQ 3 di Ultimate Vocal Remover (Anjok07, aufr33), MIT.
- Trascrizione e traduzione: Whisper di OpenAI (MIT) e Opus-MT dell’Università di Helsinki (CC BY 4.0), con Transformers.js (Apache 2.0) e ONNX Runtime Web (MIT).
- Video: [Mediabunny](https://mediabunny.dev) (MPL 2.0). Zip: fflate (MIT).
- Caratteri: Courier Prime, Titillium Web, Kalam (SIL Open Font License 1.1).

[azione]: https://github.com/gabrielevierti/doppiando/new/main?filename=.github/workflows/catalogo.yml&value=name%3A%20Prepara%20le%20scene%20del%20catalogo%0A%0A%23%20Facoltativa%20ma%20utile%3A%20costruisce%20in%20anticipo%20le%20scene%20di%20catalogo%2Fscene.json%2C%20cos%C3%AC%20sul%20sito%20si%20aprono%20subito.%0A%23%20Parte%20da%20sola%20quando%20cambia%20il%20catalogo%20%28anche%20al%20primo%20caricamento%29%20e%20si%20pu%C3%B2%20lanciare%20a%20mano%3A%0A%23%20scheda%20Actions%20%E2%86%92%20%C2%ABPrepara%20le%20scene%20del%20catalogo%C2%BB%20%E2%86%92%20Run%20workflow.%0Aon%3A%0A%20%20push%3A%0A%20%20%20%20branches%3A%20%5Bmain%5D%0A%20%20%20%20paths%3A%0A%20%20%20%20%20%20-%20%22catalogo%2Fscene.json%22%0A%20%20%20%20%20%20-%20%22catalogo%2Ffilm.json%22%0A%20%20%20%20%20%20-%20%22tools%2Fcatalogo%2F%2A%2A%22%0A%20%20%20%20%20%20-%20%22.github%2Fworkflows%2Fcatalogo.yml%22%0A%20%20workflow_dispatch%3A%0A%20%20%20%20inputs%3A%0A%20%20%20%20%20%20scene%3A%0A%20%20%20%20%20%20%20%20description%3A%20%22Id%20delle%20scene%20o%20dei%20film%2C%20separati%20da%20spazi.%20Vuoto%20%3D%20tutte%20quelle%20che%20mancano%22%0A%20%20%20%20%20%20%20%20required%3A%20false%0A%20%20%20%20%20%20forza%3A%0A%20%20%20%20%20%20%20%20description%3A%20%22Rifai%20anche%20quelle%20che%20esistono%20gi%C3%A0%22%0A%20%20%20%20%20%20%20%20type%3A%20boolean%0A%20%20%20%20%20%20%20%20default%3A%20false%0A%0Apermissions%3A%0A%20%20contents%3A%20write%0A%20%20pages%3A%20write%0A%0Aconcurrency%3A%0A%20%20group%3A%20catalogo%0A%20%20cancel-in-progress%3A%20false%0A%0Ajobs%3A%0A%20%20prepara%3A%0A%20%20%20%20runs-on%3A%20ubuntu-latest%0A%20%20%20%20timeout-minutes%3A%20340%0A%20%20%20%20steps%3A%0A%20%20%20%20%20%20-%20uses%3A%20actions%2Fcheckout%40v5%0A%20%20%20%20%20%20-%20uses%3A%20actions%2Fsetup-node%40v5%0A%20%20%20%20%20%20%20%20with%3A%0A%20%20%20%20%20%20%20%20%20%20node-version%3A%2022%0A%20%20%20%20%20%20-%20name%3A%20Strumenti%0A%20%20%20%20%20%20%20%20run%3A%20%7C%0A%20%20%20%20%20%20%20%20%20%20sudo%20apt-get%20update%20-qq%0A%20%20%20%20%20%20%20%20%20%20sudo%20apt-get%20install%20-y%20-qq%20ffmpeg%0A%20%20%20%20%20%20%20%20%20%20npm%20ci%20--prefix%20tools%2Fcatalogo%0A%20%20%20%20%20%20%20%20%20%20git%20config%20user.name%20%22github-actions%5Bbot%5D%22%0A%20%20%20%20%20%20%20%20%20%20git%20config%20user.email%20%2241898282%2Bgithub-actions%5Bbot%5D%40users.noreply.github.com%22%0A%20%20%20%20%20%20-%20name%3A%20Costruisci%20e%20pubblica%20a%20gruppi%0A%20%20%20%20%20%20%20%20env%3A%0A%20%20%20%20%20%20%20%20%20%20SCENE%3A%20%24%7B%7B%20inputs.scene%20%7D%7D%0A%20%20%20%20%20%20%20%20%20%20FORZA%3A%20%24%7B%7B%20inputs.forza%20%7D%7D%0A%20%20%20%20%20%20%20%20%20%20GH_TOKEN%3A%20%24%7B%7B%20github.token%20%7D%7D%0A%20%20%20%20%20%20%20%20run%3A%20%7C%0A%20%20%20%20%20%20%20%20%20%20%23%20sei%20scene%20alla%20volta%3A%20se%20qualcosa%20si%20interrompe%2C%20quelle%20fatte%20restano%0A%20%20%20%20%20%20%20%20%20%20salva%28%29%20%7B%0A%20%20%20%20%20%20%20%20%20%20%20%20git%20add%20packs%0A%20%20%20%20%20%20%20%20%20%20%20%20git%20diff%20--cached%20--quiet%20%26%26%20return%201%0A%20%20%20%20%20%20%20%20%20%20%20%20git%20commit%20-q%20-m%20%22Catalogo%3A%20scene%20pronte%22%0A%20%20%20%20%20%20%20%20%20%20%20%20git%20pull%20-q%20--rebase%20--autostash%0A%20%20%20%20%20%20%20%20%20%20%20%20git%20push%20-q%0A%20%20%20%20%20%20%20%20%20%20%20%20gh%20api%20-X%20POST%20%22repos%2F%24GITHUB_REPOSITORY%2Fpages%2Fbuilds%22%20%3E%2Fdev%2Fnull%202%3E%261%20%7C%7C%20true%0A%20%20%20%20%20%20%20%20%20%20%7D%0A%20%20%20%20%20%20%20%20%20%20if%20%5B%20-n%20%22%24SCENE%22%20%5D%20%7C%7C%20%5B%20%22%24FORZA%22%20%3D%20%22true%22%20%5D%3B%20then%0A%20%20%20%20%20%20%20%20%20%20%20%20node%20tools%2Fcatalogo%2Fcostruisci.mjs%20%24SCENE%20%24%28%5B%20%22%24FORZA%22%20%3D%20%22true%22%20%5D%20%26%26%20echo%20--forza%29%20%7C%7C%20true%0A%20%20%20%20%20%20%20%20%20%20%20%20salva%20%7C%7C%20true%0A%20%20%20%20%20%20%20%20%20%20%20%20exit%200%0A%20%20%20%20%20%20%20%20%20%20fi%0A%20%20%20%20%20%20%20%20%20%20for%20giro%20in%20%24%28seq%201%2020%29%3B%20do%0A%20%20%20%20%20%20%20%20%20%20%20%20node%20tools%2Fcatalogo%2Fcostruisci.mjs%20--lotto%206%20%7C%7C%20true%0A%20%20%20%20%20%20%20%20%20%20%20%20salva%20%7C%7C%20break%0A%20%20%20%20%20%20%20%20%20%20done%0A

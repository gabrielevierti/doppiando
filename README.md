# Doppiando

**Doppiando s’impara.** La sala di doppiaggio gratuita, in italiano, che gira tutta nel browser: niente account, niente server, la voce di chi incide resta sul suo computer.

## Cosa fa

- **Leggio**: una battuta alla volta. Ascolti l’originale, tre bip, incidi mentre la scena scorre e la parola da dire si accende. Poi la confronti con l’originale: forme d’onda sovrapposte, intonazione, note a matita (attacco, chiusura, volume, colore) e un voto di sincronismo. Fino a tre take per battuta.
- **Regia**: la scena intera con le tue voci, il mix (colonna, tua voce, originale dove non hai inciso), gli effetti come zone sulla linea del tempo (telefono, radio, megafono, al microfono, stanza, chiesa, grotta, bagno, da lontano, oltre il muro, eco, pensiero, robot, mostro, folletto) con quantità e dissolvenze. I take si trascinano per correggere il sinc.
- **Esportazione**: video doppiato (mp4 o webm, con i titoli di coda), audio del mix, solo la tua voce, pack completo, solo copione.
- **Crea una scena**: dai un video e ottieni una scena pronta. Separa le voci dalla colonna con l’intelligenza artificiale (UVR MDX-Net), trascrive le battute con Whisper, le mette a tempo e riconosce chi parla. Poi rivedi e correggi tutto a mano. Funziona anche su un pack «solo copione»: ricolleghi il video e la scena si ricostruisce.
- **Catalogo**: scene da film con licenza libera, con livello, numero di voci e note del direttore per ogni battuta. Si cerca e si filtra.
- **Il direttore**: dopo il primo take propone di rifare la battuta con un’altra intenzione (più sottovoce, con ironia, con paura…).
- **Provino**: un ascolto e due tentativi per battuta, il voto arriva solo alla fine, come in sala.
- **Controlla le parole**: trascrive il tuo take e ti dice quali parole hai saltato o cambiato.
- **Doppiare in coppia**: mandi a un’altra persona un file con le tue battute incise, lei incide le sue.
- **Il tuo reel**: le battute migliori montate in un video orizzontale o verticale, con il tuo nome in apertura e i crediti in coda, più un demo solo audio.
- **Percorso** in quattro tappe con le spunte automatiche, nove lezioni, **Palestra** (riscaldamento, scioglilingua, vocali aperte e chiuse, battute a tempo) e **Community**.

## Pubblicarlo su GitHub Pages

1. In GitHub Desktop: *File → Add local repository* sulla cartella `doppiando`, poi *Publish repository* (pubblico, nome `doppiando`).
2. Su github.com, nel repository: *Settings → Pages → Build and deployment → Deploy from a branch → main / (root) → Save*.
3. Dopo un paio di minuti il sito è su `https://<tuo-utente>.github.io/doppiando/`.
4. *Settings → General → Features*: attiva **Discussions** (la pagina Community ci punta).

Se il repository ha un altro nome o un altro proprietario, cambia la costante `REPO` in `js/corso.js`.

Il microfono funziona solo su `https://` (GitHub Pages va bene) o su `localhost`. Aprendo `index.html` come file dal disco il sito non carica le scene: per provarlo in locale avvia un server nella cartella, per esempio `npx http-server -c-1`.

### Il modello di separazione

`models/UVR-MDX-NET-Inst_HQ_3.onnx` pesa 67 MB. GitHub Desktop avvisa per i file sopra i 50 MB ma li accetta (il limite è 100 MB). Se preferisci non tenerlo nel repository puoi cancellarlo: il sito lo scarica da una copia su Hugging Face (`js/crea.js`, costante `MODELLO`). In entrambi i casi il browser lo salva in cache dopo il primo uso.

Il modello di trascrizione (Whisper, 80 o 250 MB) e le librerie di calcolo (ONNX Runtime Web, Transformers.js) si scaricano da Hugging Face e jsDelivr la prima volta che si usa il laboratorio.

## Il formato pack

Un pack è uno zip con `pack.json` più, se c’è, video e tracce. Senza media è solo copione: si condivide sempre, chi lo usa ricollega il proprio video.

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

`bed` è la colonna internazionale (musica ed effetti), `voice` la voce originale separata. Nel testo: `/` pausa breve, `//` pausa lunga, tra parentesi le indicazioni come `(RIDE)`.

### Il catalogo: costruire le scene

Le scene del catalogo non si preparano a mano. In `catalogo/film.json` ci sono i film con licenza libera e dove scaricarli; in `catalogo/scene.json` ci sono le scene: da che secondo a che secondo, chi parla, l’adattamento italiano di ogni battuta e la nota del direttore. Il resto lo fa `tools/catalogo/costruisci.mjs`: scarica il film, taglia la scena, separa la voce originale dalla colonna (o usa la colonna ufficiale senza voci quando c’è), mette le battute a tempo sulla voce vera e riconosce chi parla. Scrive tutto in `packs/<id>/` e aggiorna `packs/index.json`.

Si lancia da GitHub, senza installare niente:

1. Su github.com, nel repository, apri **Actions**. La prima volta GitHub chiede di attivarle: conferma.
2. A sinistra scegli **Costruisci il catalogo**, poi **Run workflow**.
3. Lascia vuoto il campo delle scene per costruire tutte quelle che mancano, oppure scrivi gli id separati da spazi (per esempio `tos-ponte sintel-cucciolo`). Spunta «Rifai anche le scene che esistono già» solo quando vuoi ricostruirle.
4. Ci vogliono circa due minuti per scena. Alla fine l’Action fa da sola il commit delle scene nuove: in GitHub Desktop premi **Fetch origin** e poi **Pull** per averle anche sul tuo computer.

Per aggiungere una scena scrivi una voce in `catalogo/scene.json` e rilancia l’Action con il suo id. Nel catalogo entrano solo film con licenza libera o in pubblico dominio, con crediti e licenza compilati.

In locale: `npm install --prefix tools/catalogo` e poi `node tools/catalogo/costruisci.mjs <id…>` (servono Node 20 e ffmpeg).

## Struttura

```
index.html            la pagina
css/doppiando.css     stile
js/app.js             avvio, navigazione, catalogo
js/leggio.js          il leggio
js/regia.js           regia ed esportazione
js/crea.js            il laboratorio
js/corso.js           percorso, lezioni, palestra, community
js/reel.js            il reel
js/audio.js           motore audio (microfono, trasporto, mix)
js/fx.js              effetti
js/dsp.js             calcolo: FFT, inviluppi, intonazione, confronto
js/mdx.js             separazione voce/colonna
js/analisi.js         dalla trascrizione alle battute
js/*.worker.js        separazione e trascrizione in background
packs/                scene incluse (costruite dall'Action)
catalogo/             film e scene del catalogo
tools/catalogo/       il costruttore del catalogo
.github/workflows/    l'Action «Costruisci il catalogo»
models/               modello di separazione
fonts/                caratteri
```

Niente passaggi di compilazione: si modifica un file e si pubblica.

## Licenze e crediti

- Codice: MIT. Testi e lezioni: CC BY-SA 4.0. © Gabriele Vierti e chi contribuisce.
- *Sintel* (2010), regia di Colin Levy, © Blender Foundation, www.sintel.org, CC BY 3.0. Adattamento italiano di Doppiando.
- *Tears of Steel* (2012), scritto e diretto da Ian Hubert, © Blender Foundation, mango.blender.org, CC BY 3.0. Adattamento italiano di Doppiando.
- Modello UVR-MDX-NET Inst HQ 3 di Ultimate Vocal Remover (Anjok07, aufr33), licenza MIT.
- ONNX Runtime Web (MIT), Transformers.js (Apache 2.0), Whisper (OpenAI, MIT), fflate (MIT).
- Caratteri Courier Prime, Titillium Web, Kalam: SIL Open Font License 1.1.

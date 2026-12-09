// =====================================================
//  Gamen in de klas  (met Teachable Machine)
//  Het getrainde model kijkt via de camera of je "Gamen" of "Werken" doet.
//  Als de docent kijkt en jij gamet, ben je gepakt.
// =====================================================

// ---------- Het model ----------
// Zet model.json, metadata.json en weights.bin samen in de map "model"
const MODEL_URL = 'model/model.json';
const METADATA_URL = 'model/metadata.json';
const LABEL_GAMEN = 'Gamen';     // moet precies kloppen met de naam in Teachable Machine
const LABEL_WERKEN = 'Werken';

// ---------- Elementen ----------
const $ = (id) => document.getElementById(id);
const video = $('video');
const klas = $('klas');
const bubbel = $('bubbel');
const bordTekst = $('bordTekst');
const wijzerGroot = $('wijzerGroot');
const wijzerKlein = $('wijzerKlein');
const speler = $('speler');
const spelerEmoji = $('spelerEmoji');
const spelerItem = $('spelerItem');
const docentStatus = $('docentStatus');
const spelerStatus = $('spelerStatus');
const levelNaamEl = $('levelNaam');
const scoreEl = $('score');
const comboEl = $('combo');
const levensEl = $('levens');
const meterVulling = $('meterVulling');
const meterStreep = $('meterStreep');
const modelUitslag = $('modelUitslag');
const kansTekst = $('kansTekst');
const voortgangVulling = $('voortgangVulling');
const highscoreEl = $('highscore');
const gevoeligheid = $('gevoeligheid');
const geluidKnop = $('geluidKnop');
const overlay = $('overlay');
const ovTitel = $('ovTitel');
const ovTekst = $('ovTekst');
const ovKnop = $('ovKnop');

// ---------- Instellingen ----------
const TICK = 100;          // hoe vaak het spel update (ms)
const MAX_LEVENS = 3;

// Elke les is moeilijker: docent draait sneller om en doet soms nep
const LEVELS = [
  { naam: 'Wiskunde',     bord: '2x + 4 = 10  →  x = ?',            doel: 200, bordMin: 2500, bordMax: 5000, waarsch: 1100, kijkMin: 1500, kijkMax: 2500, nepKans: 0 },
  { naam: 'Nederlands',   bord: 'Onderwerp • Werkwoord • Lijdend voorwerp', doel: 300, bordMin: 2000, bordMax: 4000, waarsch: 900,  kijkMin: 1500, kijkMax: 3000, nepKans: 0.25 },
  { naam: 'Geschiedenis', bord: '1945: Adolf Hitler',          doel: 400, bordMin: 1500, bordMax: 3500, waarsch: 750,  kijkMin: 1800, kijkMax: 3200, nepKans: 0.35 },
  { naam: 'Tentamen',     bord: 'STIL! Tentamen bezig',             doel: 500, bordMin: 1200, bordMax: 3000, waarsch: 600,  kijkMin: 2000, kijkMax: 3500, nepKans: 0.4 }
];

const LEERLINGEN = ['👦', '👧', '🧒', '👨‍🎓', '👩‍🎓', '🧑‍🎓', '👱', '🧑'];
const DOCENT_ZINNEN = ['Wie zit er te kletsen?', 'Ik zie jullie hoor!', 'Handen op tafel!', 'Hmm... verdacht.'];

// ---------- Toestand ----------
let level = 0;
let score = 0;
let levens = MAX_LEVENS;
let levelPunten = 0;
let multiplier = 1;
let gametTijd = 0;          // hoelang je al achter elkaar gamet (ms)
let gamet = false;
let kijkTeller = 0;
let fase = 'menu';          // menu, aftellen, spelen, pauze, klaar
let docentToestand = 'bord'; // bord, waarschuwing, kijkt, gepakt
let docentTimer = null;
let highscore = 0;
let geluidAan = true;
let audio = null;

// Model-toestand
let model = null;
let bezigMetVoorspellen = false;
let kansGamen = 0;          // laatste uitslag van het model (0 tot 1)
let kansWerken = 0;
let gladdeKans = 0;         // afgevlakte waarde, zodat het niet flikkert

// ---------- Hulpfuncties ----------
const kies = (lijst) => lijst[Math.floor(Math.random() * lijst.length)];
const tussen = (min, max) => min + Math.random() * (max - min);

// Gevoeligheid 1 = je moet het model heel zeker maken (0.85)
// Gevoeligheid 7 = 0.55, gevoeligheid 10 = 0.40
function leesDrempel() {
  return 0.9 - Number(gevoeligheid.value) * 0.05;
}

// ---------- Geluid (met WebAudio, geen bestanden nodig) ----------
function piep(freq, duur = 0.12, type = 'sine', vol = 0.15, start = 0) {
  if (!geluidAan || !audio) return;
  const o = audio.createOscillator();
  const g = audio.createGain();
  const t = audio.currentTime + start;
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + duur);
  o.connect(g);
  g.connect(audio.destination);
  o.start(t);
  o.stop(t + duur);
}
const geluidWaarschuwing = () => { piep(660, 0.12, 'square', 0.08); piep(660, 0.12, 'square', 0.08, 0.18); };
const geluidGepakt = () => { piep(180, 0.5, 'sawtooth', 0.2); piep(120, 0.5, 'sawtooth', 0.2, 0.15); };
const geluidCombo = () => piep(880, 0.12, 'triangle', 0.15);
const geluidLevelKlaar = () => [523, 659, 784, 1046].forEach((f, i) => piep(f, 0.2, 'triangle', 0.18, i * 0.12));
const geluidGameOver = () => [400, 330, 260, 200].forEach((f, i) => piep(f, 0.25, 'sawtooth', 0.15, i * 0.18));

geluidKnop.addEventListener('click', () => {
  geluidAan = !geluidAan;
  geluidKnop.textContent = geluidAan ? '🔊 Geluid aan' : '🔇 Geluid uit';
});

// ---------- Klaslokaal opbouwen ----------
function bouwBanken() {
  for (const id of ['rij1', 'rij2']) {
    const rij = $(id);
    for (let i = 0; i < 4; i++) {
      const bank = document.createElement('div');
      bank.className = 'bank';
      const leerling = document.createElement('div');
      leerling.className = 'leerling';
      leerling.textContent = kies(LEERLINGEN);
      leerling.style.animationDelay = Math.random() * 3 + 's';
      const tafel = document.createElement('div');
      tafel.className = 'tafel';
      bank.append(leerling, tafel);
      rij.append(bank);
    }
  }
}

// ---------- Highscore ----------
function laadHighscore() {
  try { highscore = Number(localStorage.getItem('klasHighscore')) || 0; } catch (e) { highscore = 0; }
  highscoreEl.textContent = highscore;
}
function bewaarHighscore() {
  if (score > highscore) {
    highscore = score;
    try { localStorage.setItem('klasHighscore', String(highscore)); } catch (e) { /* niet erg */ }
  }
  highscoreEl.textContent = highscore;
}

// ---------- Scherm bijwerken ----------
function updateHud() {
  const l = LEVELS[level];
  levelNaamEl.textContent = l.naam;
  bordTekst.textContent = l.bord;
  scoreEl.textContent = score;
  comboEl.textContent = 'x' + multiplier;
  levensEl.textContent = '❤️'.repeat(levens) + '🖤'.repeat(MAX_LEVENS - levens);

  const voortgang = Math.min(1, levelPunten / l.doel);
  voortgangVulling.style.width = voortgang * 100 + '%';
  // de klok loopt mee: 1 les = 1 hele ronde
  wijzerGroot.style.transform = `rotate(${voortgang * 360}deg)`;
  wijzerKlein.style.transform = `rotate(${voortgang * 30}deg)`;
}

function toonPop(tekst) {
  const s = document.createElement('span');
  s.className = 'pop';
  s.textContent = tekst;
  klas.appendChild(s);
  s.addEventListener('animationend', () => s.remove());
}

function toonOverlay(titel, tekst, knopTekst, actie) {
  ovTitel.textContent = titel;
  ovTekst.textContent = tekst;
  if (knopTekst) {
    ovKnop.style.display = '';
    ovKnop.textContent = knopTekst;
    ovKnop.onclick = actie;
  } else {
    ovKnop.style.display = 'none';
  }
  overlay.classList.remove('weg');
}
const verbergOverlay = () => overlay.classList.add('weg');

// ---------- Camera ----------
async function startCamera() {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 }, audio: false });
    video.srcObject = stream;
    await video.play();
    return true;
  } catch (fout) {
    toonOverlay('📷 Camera werkt niet',
      fout.message + '\nOpen het spel via Live Server (localhost) en geef toestemming.',
      'Opnieuw proberen', startSpel);
    return false;
  }
}

// ---------- Teachable Machine model ----------
async function laadModel() {
  if (model) return true;
  if (typeof tmImage === 'undefined') {
    toonOverlay('⚠️ Bibliotheek niet geladen',
      'De Teachable Machine bibliotheek kon niet worden gedownload.\nControleer je internetverbinding en ververs de pagina.',
      'Opnieuw proberen', startSpel);
    return false;
  }
  try {
    model = await tmImage.load(MODEL_URL, METADATA_URL);
    modelUitslag.textContent = 'Model geladen';
    return true;
  } catch (fout) {
    modelUitslag.textContent = 'Model niet gevonden';
    modelUitslag.className = 'fout';
    toonOverlay('⚠️ Model niet gevonden',
      'Zet model.json, metadata.json en weights.bin in de map "model" naast index.html.\nOpen het spel via Live Server.\n(' + fout.message + ')',
      'Opnieuw proberen', startSpel);
    return false;
  }
}

// Vraagt het model wat het ziet. Dit gebeurt op de achtergrond zodat het spel niet haperen gaat.
async function voorspel() {
  if (!model || bezigMetVoorspellen || !video.videoWidth) return;
  bezigMetVoorspellen = true;
  try {
    // true = beeld spiegelen, net als de webcam in Teachable Machine
    const uitslag = await model.predict(video, true);
    for (const u of uitslag) {
      if (u.className === LABEL_GAMEN) kansGamen = u.probability;
      if (u.className === LABEL_WERKEN) kansWerken = u.probability;
    }
  } catch (fout) {
    console.error('Voorspellen mislukt:', fout);
  }
  bezigMetVoorspellen = false;
}

function toonMeter(drempel) {
  meterVulling.style.width = kansGamen * 100 + '%';
  meterVulling.classList.toggle('hoog', kansGamen > drempel);
  meterStreep.style.left = drempel * 100 + '%';
  kansTekst.textContent =
    `${LABEL_WERKEN} ${Math.round(kansWerken * 100)}% • ${LABEL_GAMEN} ${Math.round(kansGamen * 100)}%`;

  if (!model) return;
  if (kansGamen > drempel) {
    modelUitslag.textContent = '🎮 ' + LABEL_GAMEN;
    modelUitslag.className = 'gamen';
  } else {
    modelUitslag.textContent = '📚 ' + LABEL_WERKEN;
    modelUitslag.className = 'werken';
  }
}

// ---------- Docent ----------
function zetDocent(toestand) {
  docentToestand = toestand;
  klas.dataset.docent = toestand;

  if (toestand === 'bord') {
    bubbel.textContent = '✍️';
    docentStatus.textContent = '✍️ Docent schrijft op het bord. Veilig!';
    docentStatus.className = 'status veilig';
  } else if (toestand === 'waarschuwing') {
    bubbel.textContent = '❗';
    docentStatus.textContent = '⚠️ Docent draait zich om... ga werken!';
    docentStatus.className = 'status letop';
  } else if (toestand === 'kijkt') {
    bubbel.textContent = '👀 ' + kies(DOCENT_ZINNEN);
    docentStatus.textContent = '👀 Docent kijkt rond. Blijf werken!';
    docentStatus.className = 'status gevaar';
  } else if (toestand === 'gepakt') {
    bubbel.textContent = 'HÉ JIJ! Wat zit jij te doen?!';
    docentStatus.textContent = '😡 Gepakt!';
    docentStatus.className = 'status gevaar';
  }
}

function plan(ms, volgende) {
  clearTimeout(docentTimer);
  docentTimer = setTimeout(() => {
    if (fase === 'spelen') volgende();
  }, ms);
}

function docentBord() {
  zetDocent('bord');
  const l = LEVELS[level];
  plan(tussen(l.bordMin, l.bordMax), docentWaarschuwing);
}

function docentWaarschuwing() {
  zetDocent('waarschuwing');
  geluidWaarschuwing();
  const l = LEVELS[level];
  const nep = Math.random() < l.nepKans; // soms draait de docent maar half om
  plan(l.waarsch, nep ? docentBord : docentKijkt);
}

function docentKijkt() {
  zetDocent('kijkt');
  const l = LEVELS[level];
  kijkTeller = 0;
  plan(tussen(l.kijkMin, l.kijkMax), docentBord);
}

// ---------- Het spel zelf ----------
function tick() {
  voorspel(); // vraag het model wat het nu ziet (loopt op de achtergrond)

  // Vlak de uitslag een beetje af zodat een enkele rare voorspelling niet meteen telt
  gladdeKans = gladdeKans * 0.5 + kansGamen * 0.5;
  const drempel = leesDrempel();
  toonMeter(drempel);

  if (fase !== 'spelen') return;

  gamet = gladdeKans > drempel;

  // Speler tonen
  speler.classList.toggle('gamet', gamet);
  spelerEmoji.textContent = gamet ? '😎' : '🙂';
  spelerItem.textContent = gamet ? '🎮' : '📚';
  spelerStatus.textContent = gamet ? '🎮 Je bent aan het gamen!' : '📚 Je let netjes op';

  // Gepakt? Alleen als de docent kijkt en je 2 tikken achter elkaar gamet
  if (docentToestand === 'kijkt' && gamet) {
    kijkTeller++;
    if (kijkTeller >= 2) {
      gepakt();
      return;
    }
  } else {
    kijkTeller = 0;
  }

  // Punten en combo
  if (gamet) {
    gametTijd += TICK;
    const nieuw = Math.min(5, 1 + Math.floor(gametTijd / 2000));
    if (nieuw > multiplier) {
      toonPop('Combo x' + nieuw + '!');
      geluidCombo();
    }
    multiplier = nieuw;
    score += multiplier;
    levelPunten += multiplier;
  } else {
    gametTijd = 0;
    multiplier = 1;
  }

  updateHud();

  if (levelPunten >= LEVELS[level].doel) levelKlaar();
}

function gepakt() {
  fase = 'pauze';
  clearTimeout(docentTimer);
  levens--;
  levelPunten = Math.max(0, levelPunten - 60);
  multiplier = 1;
  gametTijd = 0;
  zetDocent('gepakt');
  geluidGepakt();
  spelerStatus.textContent = '😱 Je bent gepakt!';

  klas.classList.remove('rood', 'schud');
  void klas.offsetWidth; // animatie opnieuw starten
  klas.classList.add('rood', 'schud');

  updateHud();

  if (levens <= 0) {
    setTimeout(gameOver, 1500);
  } else {
    setTimeout(() => {
      klas.classList.remove('rood', 'schud');
      fase = 'spelen';
      gladdeKans = 0;
      docentBord();
    }, 2000);
  }
}

function levelKlaar() {
  fase = 'klaar';
  clearTimeout(docentTimer);
  speler.classList.remove('gamet');
  geluidLevelKlaar();

  const bonus = levens * 50;
  score += bonus;
  updateHud();
  bewaarHighscore();

  if (level === LEVELS.length - 1) {
    toonOverlay('🎓 Geslaagd!',
      `Je hebt gewonnen, good boy!\nEindscore: ${score}\nHighscore: ${highscore}`,
      'Opnieuw spelen', startSpel);
  } else {
    const volgende = LEVELS[level + 1].naam;
    toonOverlay('✅ Les afgelopen!',
      `Bonus voor je levens: +${bonus}\nScore: ${score}\nVolgende les: ${volgende}`,
      'Volgende les', () => {
        level++;
        levelPunten = 0;
        startAftellen(3);
      });
  }
}

function gameOver() {
  fase = 'klaar';
  speler.classList.remove('gamet');
  klas.classList.remove('rood', 'schud');
  geluidGameOver();
  bewaarHighscore();
  toonOverlay('Je moet een gele kaart halen bij de concierge',
    `De docent heeft je te vaak betrapt.\nScore: ${score}\nHighscore: ${highscore}`,
    'Opnieuw proberen', startSpel);
}

// ---------- Start en aftellen ----------
function startAftellen(n) {
  fase = 'aftellen';
  levelPunten = 0;
  multiplier = 1;
  gametTijd = 0;
  gladdeKans = 0;
  zetDocent('bord');
  speler.classList.remove('gamet');
  updateHud();

  if (n > 0) {
    toonOverlay(`Les: ${LEVELS[level].naam}`,
      `Haal ${LEVELS[level].doel} punten.\nStart over ${n}...`, null);
    piep(440, 0.1, 'triangle', 0.12);
    setTimeout(() => startAftellen(n - 1), 1000);
  } else {
    verbergOverlay();
    piep(880, 0.25, 'triangle', 0.15);
    fase = 'spelen';
    docentBord();
  }
}

async function startSpel() {
  audio = audio || new (window.AudioContext || window.webkitAudioContext)();

  toonOverlay('⏳ Even geduld', 'Camera en model worden geladen...', null);

  if (!video.srcObject) {
    const ok = await startCamera();
    if (!ok) return;
  }
  const modelOk = await laadModel();
  if (!modelOk) return;

  level = 0;
  score = 0;
  levens = MAX_LEVENS;
  startAftellen(3);
}

// ---------- Opstarten ----------
bouwBanken();
laadHighscore();
updateHud();
toonOverlay('🎮 Gamen in de klas',
  'Het model herkent via je camera of je gamet of werkt.\nGame als de docent schrijft, werk als hij kijkt!',
  'Start', startSpel);
setInterval(tick, TICK);
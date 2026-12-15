'use strict';

const canvas = document.getElementById('pattern');
const cover = document.getElementById('cover');
const rules = document.getElementById('rules');
const rulesScene = document.getElementById('rules-scene');
const shopping = document.getElementById('shopping');
const receipt = document.getElementById('receipt');
const soundToggle = document.getElementById('sound-toggle');
const context = canvas.getContext('2d');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const desktopLandscape = matchMedia('(orientation: landscape) and (hover: hover) and (pointer: fine)');
const opacity = 0.27;
const titleArt = document.getElementById('title-art');
const titleWave = document.getElementById('title-wave');
const titleContext = titleWave.getContext('2d');
const titleGlyphs = new Image();
titleGlyphs.src = 'assets/title-hop-glyphs.png';
// Each piece keeps its original title position and its share of the sticker edge.
const titlePieces = [
  [213, 2, 2, 232, 167, 42],
  [380, 227, 68, 83, 92, 258],
  [634, 276, 178, 233, 143, 316],
  [472, 334, 10, 188, 162, 374],
  [961, 501, 228, 66, 93, 532],
  [777, 500, 68, 111, 92, 554],
  [1054, 558, 200, 52, 121, 598],
  [1267, 595, 228, 61, 93, 623],
  [869, 593, 68, 90, 92, 624],
  [1360, 634, 209, 150, 112, 674],
  [1175, 678, 68, 84, 92, 710],
  [1472, 756, 68, 135, 92, 823],
  [0, 869, 68, 92, 92, 909],
  [92, 944, 68, 112, 121, 1005],
];
let titleWaveReady = false;

const items = [
  [14, 0.34, 0.38, 1.35],
  [35, 0.53, 0.58, 1.5],
  [34, 0.67, 0.35, 1.42],
  [37, 0.52, 0.64, 1.45],
  [33, 0.27, 0.52, 1.32],
  [13, 0.48, 0.93, 1.48],
  [31, 0.53, 0.52, 1.37],
  [33, 0.75, 0.94, 1.23],
  [36, 0.52, 0.5, 1.55],
  [12, 0.63, 0.53, 1.38],
].map(([number, x, y, scale]) => {
  const image = new Image();
  image.src = 'assets/item-' + number + '.png';
  return { image, x, y, scale };
});

let width;
let height;
let cell;
let previousTime;
let elapsed = 0;
let pointer;
let hovered;
const reactions = new Map();

const wrap = (index, length) => ((index % length) + length) % length;

function resize() {
  const bounds = canvas.getBoundingClientRect();
  if (!bounds.width || !bounds.height) return;
  width = bounds.width;
  height = bounds.height;
  cell = Math.max(122, Math.min(width / 3.8, height / 2.65, 275));
  const ratio = Math.min(window.devicePixelRatio || 1, 2, 4096 / Math.max(width, height));
  const pixelWidth = Math.max(1, Math.round(width * ratio));
  const pixelHeight = Math.max(1, Math.round(height * ratio));
  if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
  if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
  context.setTransform(pixelWidth / width, 0, 0, pixelHeight / height, 0, 0);
  context.imageSmoothingEnabled = false;
}

function visibleItems() {
  const dx = elapsed * 24;
  const dy = elapsed * 17;
  const tiles = [];

  // Include the cells outside each edge so motifs enter before a gap opens.
  for (let row = Math.floor(-dy / cell) - 2; row <= Math.ceil((height - dy) / cell) + 1; row++) {
    const patternRow = wrap(row, 3);
    const count = patternRow === 0 ? 3 : patternRow === 1 ? 4 : 3;
    const start = [0, 3, 7][patternRow];
    for (let col = Math.floor(-dx / cell) - 2; col <= Math.ceil((width - dx) / cell) + 1; col++) {
      const item = items[start + wrap(col, count)];
      const x = (col + item.x) * cell + dx;
      const y = (row + item.y) * cell + dy;
      const size = item.scale * cell;
      if (x + size < 0 || x - size > width || y + size < 0 || y - size > height) continue;
      tiles.push({ id: row + ',' + col, item, x, y, size });
    }
  }
  return tiles;
}

function drawTitleWave(elapsed) {
  if (!titleContext || !titleArt.naturalWidth || reducedMotion.matches) return;

  const { width, height } = titleWave;
  const artHeight = titleArt.naturalHeight;
  const padding = (height - artHeight) / 2;
  const cycle = elapsed % 3.8;
  const hopDuration = 0.34;
  const lifts = titlePieces.map(([, , , , , anchor]) => {
    const phase = (cycle - 0.35 - anchor * 0.00125) / hopDuration;
    return phase > 0 && phase < 1 ? Math.round(Math.sin(phase * Math.PI) * 6) : 0;
  });

  titleContext.clearRect(0, 0, width, height);
  titleContext.imageSmoothingEnabled = false;
  if (titleGlyphs.naturalWidth && lifts.some(Boolean)) {
    titlePieces.forEach(([sourceY, x, y, w, h], index) => {
      titleContext.drawImage(titleGlyphs, 0, sourceY, w, h, x, y + padding - lifts[index], w, h);
    });
  } else {
    titleContext.drawImage(titleArt, 0, padding);
  }

  if (!titleWaveReady) {
    titleWave.parentElement.classList.add('title-wave-ready');
    titleWaveReady = true;
  }
}

function animate(time) {
  requestAnimationFrame(animate);
  if (document.hidden) return;
  if (!shopping.hidden) {
    shoppingGame.frame(time, soundMuted ? undefined : voiceContext);
    const ending = shoppingGame.isEnding();
    if (ending && backgroundMusic.volume !== endingMusicVolume) {
      backgroundMusic.volume = endingMusicVolume;
    }
    const musicRate = !ending && shoppingGame.playSeconds() >= 100 ? 1.15 : 1;
    if (backgroundMusic.playbackRate !== musicRate) backgroundMusic.playbackRate = musicRate;
    const result = shoppingGame.roundResult();
    if (result && !roundRecorded) {
      roundRecorded = true;
      savePlaytestRound({ ...result, replayed: false });
    }
    return;
  }
  if (cover.hidden && rules.hidden && receipt.hidden) return;

  if (previousTime !== undefined && !reducedMotion.matches) {
    elapsed += Math.min((time - previousTime) / 1000, 0.05);
  }
  previousTime = time;
  if (!cover.hidden) drawTitleWave(elapsed);
  const tiles = visibleItems();
  const target = pointer && tiles.reduce((nearest, tile) => {
    const distance = Math.hypot(pointer.x - tile.x, pointer.y - tile.y);
    if (distance > tile.size * 0.34 || (nearest && distance >= nearest.distance)) return nearest;
    return { id: tile.id, distance };
  }, null);

  if (target?.id !== hovered) {
    hovered = target?.id;
    if (hovered && !reducedMotion.matches) reactions.set(hovered, time);
  }
  for (const [id, started] of reactions) {
    if (time - started >= 520) reactions.delete(id);
  }

  context.clearRect(0, 0, width, height);
  context.globalAlpha = opacity;
  for (const { id, item, x, y, size } of tiles) {
    if (!item.image.naturalWidth) continue;
    const started = reactions.get(id);
    const phase = started === undefined ? 1 : (time - started) / 520;
    const lift = reducedMotion.matches ? 0 : Math.sin(phase * Math.PI * 2) * (1 - phase) * size * 0.13;
    context.drawImage(item.image, Math.round(x - size / 2), Math.round(y - size / 2 - lift), size, size);
  }
}

canvas.addEventListener('pointermove', (event) => {
  pointer = { x: event.offsetX, y: event.offsetY };
});
canvas.addEventListener('pointerleave', () => { pointer = undefined; });
window.addEventListener('resize', resize);
if (typeof ResizeObserver !== 'undefined') new ResizeObserver(resize).observe(canvas);

const dots = [...document.querySelectorAll('.title-dots span')];
const dotColors = dots.map((dot) => dot.style.getPropertyValue('--color').trim());
const randomBetween = (min, max) => min + Math.random() * (max - min);

for (const dot of dots) {
  const colorIndex = Math.floor(Math.random() * dotColors.length);
  dot.style.setProperty('--color', dotColors.splice(colorIndex, 1)[0]);
  dot.style.setProperty('--duration', randomBetween(5, 11) + 's');
  dot.style.setProperty('--delay', randomBetween(-10, 0) + 's');
  dot.style.setProperty('--drift-x', randomBetween(-175, 85) + '%');
  dot.style.setProperty('--drift-y', randomBetween(-175, 85) + '%');
  dot.style.setProperty('--turn-x', randomBetween(-175, 85) + '%');
  dot.style.setProperty('--turn-y', randomBetween(-175, 85) + '%');
}

const taglineLetters = document.getElementById('rules-tagline-letters');
const taglineWidth = 3091;
const taglineGlyphs = [
  [0, 236], [245, 276], [297, 328], [337, 420], [430, 513], [563, 635],
  [644, 727], [737, 942], [952, 1024], [1063, 1177], [1228, 1259], [1279, 1310],
  [1319, 1444], [1453, 1484], [1493, 1566], [1607, 1669], [1678, 1750], [1759, 1842],
  [1852, 1924], [1944, 2016], [2037, 2068], [2077, 2160], [2170, 2253], [2292, 2324],
  [2334, 2416], [2436, 2467], [2477, 2560], [2569, 2641], [2650, 2713], [2763, 2835],
  [2844, 2917], [2927, 2958], [2978, 3050], [3060, 3091],
];

for (const [start, end] of taglineGlyphs) {
  const glyph = document.createElement('span');
  const width = end - start;
  glyph.style.left = start / taglineWidth * 100 + '%';
  glyph.style.width = width / taglineWidth * 100 + '%';
  glyph.style.backgroundSize = taglineWidth / width * 100 + '% 100%';
  glyph.style.backgroundPositionX = start / (taglineWidth - width) * 100 + '%';
  glyph.style.setProperty('--delay', 0.35 + start / taglineWidth * 1.25 + 's');
  taglineLetters.append(glyph);
}
taglineLetters.parentElement.classList.add('has-glyphs');

const startGame = document.getElementById('start-game');
const startShopping = document.getElementById('start-shopping');
const clerk = document.querySelector('.rules-clerk');
const rulesLines = document.querySelector('.rules-lines');
const keyAudio = new Audio('assets/keyboard-press.wav');
keyAudio.volume = 0.55;
keyAudio.preload = 'auto';
// “Bossa Nova” by Joth, CC0: https://opengameart.org/content/bossa-nova
const backgroundMusic = new Audio('assets/8bit-bossa.mp3');
const regularMusicVolume = 0.15;
const endingMusicVolume = 0.12;
backgroundMusic.loop = true;
backgroundMusic.volume = regularMusicVolume;
backgroundMusic.preload = 'auto';
let voiceContext;
let voiceLine;
let speechStartedAt;
let soundMuted = false;
try {
  soundMuted = localStorage.getItem('runaway-basket-sound-muted') === 'true';
} catch {
  // The toggle remains usable when browser storage is unavailable.
}

function unlockVoice() {
  if (soundMuted) return;
  const Context = window.AudioContext || window.webkitAudioContext;
  if (!Context) return;
  if (!voiceContext) {
    voiceContext = new Context();
    voiceContext.addEventListener('statechange', playActiveSpeech);
  }
  if (voiceContext.state !== 'running') {
    voiceContext.resume().then(playActiveSpeech).catch(() => {});
  }
}

function stopSpeech() {
  clerk.classList.remove('is-speaking');
  voiceLine?.disconnect();
  voiceLine = undefined;
  speechStartedAt = undefined;
}

function playActiveSpeech() {
  if (soundMuted || rules.hidden || document.hidden || voiceLine ||
      speechStartedAt === undefined || voiceContext?.state !== 'running') return;
  const elapsed = (performance.now() - speechStartedAt) / 1000;
  if (elapsed >= 1.12) return;
  voiceLine = voiceContext.createGain();
  voiceLine.gain.value = 0.074;
  voiceLine.connect(voiceContext.destination);
  const start = voiceContext.currentTime;
  const syllables = [
    [0, 420, .075, 850], [.09, 488, .12, 1150], [.24, 452, .085, 990],
    [.39, 510, .15, 1250], [.55, 467, .085, 940], [.66, 526, .11, 1190],
    [.86, 463, .09, 1030], [.97, 416, .15, 810],
  ];
  for (const [delay, note, duration, vowel] of syllables) {
    if (delay + duration <= elapsed) continue;
    const time = start + Math.max(0, delay - elapsed);
    const pitch = note * randomBetween(.97, 1.03);
    const oscillator = voiceContext.createOscillator();
    const resonance = voiceContext.createBiquadFilter();
    const envelope = voiceContext.createGain();
    oscillator.type = 'triangle';
    oscillator.frequency.setValueAtTime(pitch * .91, time);
    oscillator.frequency.exponentialRampToValueAtTime(pitch * 1.06, time + duration * .28);
    oscillator.frequency.exponentialRampToValueAtTime(pitch * .94, time + duration);
    resonance.type = 'peaking';
    resonance.frequency.value = vowel;
    resonance.Q.value = 1.3;
    resonance.gain.value = 6;
    envelope.gain.setValueAtTime(0.001, time);
    envelope.gain.exponentialRampToValueAtTime(duration > .1 ? .47 : .33, time + .014);
    envelope.gain.exponentialRampToValueAtTime(0.001, time + duration);
    oscillator.connect(resonance);
    resonance.connect(envelope);
    envelope.connect(voiceLine);
    oscillator.start(time);
    oscillator.stop(time + duration);
  }
}

rulesLines.addEventListener('animationstart', (event) => {
  if (event.animationName !== 'rule-speech' || rules.hidden) return;
  stopSpeech();
  speechStartedAt = performance.now() - event.elapsedTime * 1000;
  clerk.classList.add('is-speaking');
  playActiveSpeech();
});
rulesLines.addEventListener('animationend', (event) => {
  if (event.animationName === 'rule-speech') stopSpeech();
});
document.addEventListener('pointerup', unlockVoice);

function playSynthKey() {
  if (soundMuted || voiceContext?.state !== 'running') return;
  const start = voiceContext.currentTime;
  const tone = voiceContext.createOscillator();
  const volume = voiceContext.createGain();
  tone.type = 'triangle';
  tone.frequency.setValueAtTime(460, start);
  tone.frequency.exponentialRampToValueAtTime(155, start + .055);
  volume.gain.setValueAtTime(.085, start);
  volume.gain.exponentialRampToValueAtTime(.001, start + .065);
  tone.connect(volume);
  volume.connect(voiceContext.destination);
  tone.start(start);
  tone.stop(start + .07);
}

function playKeyPress() {
  if (keyAudio.readyState < 2 && voiceContext?.state === 'running') {
    playSynthKey();
    return;
  }
  keyAudio.currentTime = 0;
  keyAudio.play().catch((error) => {
    if (error.name !== 'AbortError') playSynthKey();
  });
}

function showButtonSparkles(button) {
  const bounds = button.getBoundingClientRect();
  const burst = document.createElement('span');
  burst.className = 'button-sparkles';
  burst.setAttribute('aria-hidden', 'true');
  burst.style.left = bounds.left + bounds.width / 2 + 'px';
  burst.style.top = bounds.top + bounds.height / 2 + 'px';
  for (let index = 0; index < 8; index++) {
    const spark = document.createElement('span');
    const angle = index * Math.PI / 4 + Math.PI / 8;
    const x = Math.cos(angle);
    const y = Math.sin(angle);
    spark.style.setProperty('--spark-x', x * bounds.width * .45 + 'px');
    spark.style.setProperty('--spark-y', y * bounds.height * .27 + 'px');
    spark.style.setProperty('--spark-dx', x * 29 + 'px');
    spark.style.setProperty('--spark-dy', y * 27 + 'px');
    burst.append(spark);
  }
  document.body.append(burst);
  window.setTimeout(() => burst.remove(), 380);
}

const soundControls = 'button:not(:disabled):not(#sound-toggle), a[href^="#"]';
document.addEventListener('click', (event) => {
  const button = event.target.closest('button.pixel-key:not(:disabled)');
  if (button && !reducedMotion.matches) showButtonSparkles(button);
  if (soundMuted) return;
  unlockVoice();
  if (event.target.closest(soundControls)) playKeyPress();
  if (backgroundMusic.paused) backgroundMusic.play().catch(() => {});
});

let resumeBackgroundMusic = false;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    resumeBackgroundMusic = !backgroundMusic.paused;
    backgroundMusic.pause();
    stopSpeech();
    return;
  }
  if (!soundMuted) {
    unlockVoice();
    if (resumeBackgroundMusic) backgroundMusic.play().catch(() => {});
  }
  resumeBackgroundMusic = false;
});

function connectScreenButton(button, destination) {
  let pressAnimation;
  let navigationTimer;
  button.addEventListener('click', () => {
    if (!reducedMotion.matches) {
      pressAnimation?.cancel();
      pressAnimation = (button.querySelector('img') ?? button).animate([
        { transform: 'scaleY(.91)', filter: 'brightness(.96)', offset: 0 },
        { transform: 'scaleY(.91)', filter: 'brightness(.96)', offset: .26 },
        { transform: 'scaleY(1)', filter: 'brightness(1)', offset: 1 },
      ], { duration: 160, easing: 'ease-out' });
    }

    const origin = window.location.hash;
    window.clearTimeout(navigationTimer);
    navigationTimer = window.setTimeout(() => {
      if (window.location.hash === origin) window.location.hash = destination;
    }, reducedMotion.matches ? 0 : 160);
  });
}

connectScreenButton(startGame, 'rules');
connectScreenButton(startShopping, 'shopping');
connectScreenButton(document.getElementById('take-receipt'), 'receipt');
connectScreenButton(document.getElementById('receipt-home'), 'cover');
const receiptReplay = document.getElementById('receipt-replay');
connectScreenButton(receiptReplay, 'shopping');
connectScreenButton(document.getElementById('shopping-home'), 'cover');
const returnHome = document.getElementById('return-home');
connectScreenButton(returnHome, 'cover');

function layoutRules() {
  if (rules.hidden) return;
  const desktop = desktopLandscape.matches;
  const frame = desktop ? rules : rulesScene;
  rules.classList.toggle('rules-desktop', desktop);
  frame.prepend(canvas);
  frame.append(returnHome, soundToggle);
  resize();
}

const receiptPrinterSound = new Audio('assets/receipt-print.wav');
const receiptTearSound = new Audio('assets/receipt-tear.wav');
receiptPrinterSound.volume = .60;
receiptTearSound.volume = .55;
let receiptTimer;

function stopReceipt() {
  window.clearTimeout(receiptTimer);
  receipt.classList.remove('is-arriving', 'is-printing', 'is-tearing', 'is-reading');
  for (const sound of [receiptPrinterSound, receiptTearSound]) {
    sound.pause();
    sound.currentTime = 0;
  }
}

function showReceiptSequence() {
  const summary = shoppingGame.receiptSummary(document.getElementById('receipt-items'));
  for (const [name, value] of Object.entries(summary)) {
    document.getElementById('receipt-' + name).textContent = name === 'mood' ? value + '%' : value;
  }
  receipt.classList.add('is-arriving');
  receiptTimer = window.setTimeout(() => {
    receipt.classList.add('is-printing');
    if (!document.hidden && !soundMuted) receiptPrinterSound.play().catch(() => {});
    receiptTimer = window.setTimeout(() => {
      receipt.classList.add('is-tearing');
      if (!document.hidden && !soundMuted) receiptTearSound.play().catch(() => {});
      receiptTimer = window.setTimeout(() => {
        receipt.classList.remove('is-tearing');
        receipt.classList.add('is-reading');
      }, reducedMotion.matches ? 0 : 360);
    }, 3350);
  }, reducedMotion.matches ? 0 : 1100);
}

function updateSound() {
  soundToggle.setAttribute('aria-pressed', String(!soundMuted));
  soundToggle.querySelector('img').src = soundMuted ? 'assets/sound-off.png' : 'assets/sound-on.png';
  for (const audio of [backgroundMusic, keyAudio, receiptPrinterSound, receiptTearSound]) {
    audio.muted = soundMuted;
  }
  if (soundMuted) {
    backgroundMusic.pause();
    voiceContext?.suspend().catch(() => {});
  }
}

soundToggle.addEventListener('click', () => {
  soundMuted = !soundMuted;
  updateSound();
  if (!soundMuted) unlockVoice();
  try {
    localStorage.setItem('runaway-basket-sound-muted', String(soundMuted));
  } catch {
    // Keep the preference for the current session.
  }
});
updateSound();

let roundRecorded = false;
const playtestStorageKey = 'runaway-basket-playtest';
let playtestRounds = [];
try {
  const savedRounds = JSON.parse(localStorage.getItem(playtestStorageKey));
  if (Array.isArray(savedRounds)) playtestRounds = savedRounds;
} catch {
  // Keep playtest records in memory when storage is unavailable.
}

function savePlaytestRound(result) {
  if (result) playtestRounds = [...playtestRounds.slice(-19), result];
  try {
    localStorage.setItem(playtestStorageKey, JSON.stringify(playtestRounds));
  } catch {
    // Keep the current records available for this session.
  }
}

receiptReplay.addEventListener('click', () => {
  if (!roundRecorded || !playtestRounds.length) return;
  playtestRounds.at(-1).replayed = true;
  savePlaytestRound();
});

function showScreen() {
  const route = window.location.hash;
  const showRules = route === '#rules';
  const showShopping = route === '#shopping';
  const showReceipt = route === '#receipt';
  const showCover = !showRules && !showShopping && !showReceipt;
  backgroundMusic.volume = showReceipt ? endingMusicVolume : regularMusicVolume;
  backgroundMusic.playbackRate = 1;
  const returning = cover.hidden && showCover;
  cover.hidden = !showCover;
  stopReceipt();
  receipt.hidden = !showReceipt;
  rules.hidden = !showRules;
  shopping.hidden = !showShopping;
  if (!showShopping) shoppingGame.stop();
  stopSpeech();
  previousTime = undefined;

  if (showRules) {
    layoutRules();
    rules.focus({ preventScroll: true });
  } else if (showShopping) {
    roundRecorded = false;
    document.getElementById('shopping-home').before(soundToggle);
    shoppingGame.start();
    shopping.focus({ preventScroll: true });
  } else if (showReceipt) {
    receipt.prepend(canvas);
    receipt.append(soundToggle);
    resize();
    showReceiptSequence();
    receipt.focus({ preventScroll: true });
  } else {
    cover.prepend(canvas);
    cover.append(soundToggle);
    resize();
    if (returning) startGame.focus({ preventScroll: true });
  }
}

window.addEventListener('hashchange', showScreen);
desktopLandscape.addEventListener('change', layoutRules);
showScreen();
requestAnimationFrame(animate);

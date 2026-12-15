'use strict';

const shoppingGame = (() => {
  const field = document.getElementById('shopping-field');
  const ctx = field.getContext('2d');
  const stageWidth = field.width;
  const stageHeight = field.height;
  const mouthY = 394;
  const targetRoundSeconds = 44;
  const lateRoundStart = 20;
  const lateRoundRampSeconds = 55;
  const dropSize = 80;
  const maxDropSize = dropSize * 1.18;
  const impactDuration = .44;
  const sadDuration = .95;
  const sadPause = .18;
  const poseBlendSeconds = .16;
  const poseReactionSeconds = .42;
  const collapseTime = 2.75;
  const endingDuration = 6.2;
  const rewardFlashDuration = .68;
  const celebrationDuration = 2.05;
  const celebrationHops = 5;
  const sparkleColors = ['#e61273', '#ffcf3f', '#62bcda', '#a6c952'];
  const basketWidth = 194;
  const basketSlots = [[-42, 38], [40, 37], [0, 42], [-43, 14], [44, 14], [0, 8]];
  const spillCapacity = 16;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const scoreOutput = document.getElementById('shopping-score');
  const timeOutput = document.getElementById('shopping-time');
  const discountOutput = document.getElementById('shopping-discount');
  const walletMeter = document.getElementById('shopping-wallet');
  const moodMeter = document.getElementById('shopping-mood');
  const results = document.getElementById('shopping-results');
  const takeReceipt = document.getElementById('take-receipt');
  const pauseButton = document.getElementById('shopping-pause');
  const pauseIcon = pauseButton.querySelector('img');
  const pauseNotice = document.getElementById('shopping-paused');
  let paused = false;

  function picture(name) {
    const image = new Image();
    const source = 'assets/' + name + '.png';
    image.onerror = () => {
      image.onerror = null;
      image.src = source + '?retry=1';
    };
    image.src = source;
    return image;
  }

  const poses = [
    [1, 0, 0], [2, 0, 0], [3, 0, 0], [4, 0, 0],
    [5, 13, 0], [6, 23, 0], [7, 30, .36, 11],
  ].map(([number, basketX, basketAngle, imageX = 0]) => ({
    image: picture('shopping-pose-' + number), basketX, basketAngle, imageX,
  }));
  const dropTypes = [
    [39, 'item', 5, [12, 6, 30, 31], 810], [23, 'item', 6, [8, 6, 33, 34], 943],
    [22, 'item', 5, [9, 4, 41, 45], 1301], [21, 'item', 7, [7, 16, 42, 23], 673],
    [10, 'item', 6, [8, 12, 31, 25], 641], [9, 'item', 4, [10, 2, 28, 39], 696],
    [8, 'item', 7, [1, 16, 48, 21], 993], [5, 'item', 5, [18, 5, 26, 35], 509],
    [4, 'item', 6, [9, 12, 31, 25], 662], [25, 'bad', 0, [11, 6, 34, 33], 897],
    [24, 'coin', 0, [10, 7, 33, 31], 826],
    ['half', 'half', 0, [0, 0, 240, 124], 16368],
    ['free', 'free', 0, [0, 0, 240, 103], 13610],
  ].map(([name, type, price, crop, visiblePixels]) => {
    // Balance the visible footprint without stretching narrow or wide artwork.
    const coverage = visiblePixels / Math.max(crop[2], crop[3]) ** 2;
    const visualScale = Math.min(1.18, Math.max(.83, Math.sqrt(.52 / coverage)));
    return { image: picture('drop-' + name), type, price, crop, visualScale };
  });
  const products = dropTypes.filter(({ type }) => type === 'item');
  const roundImages = [...poses, ...dropTypes].map(({ image }) => image);
  const keys = new Set();
  const movement = { ArrowLeft: -1, ArrowRight: 1, a: -1, d: 1 };
  let state;
  let frameTime;
  let deck;
  let running = false;
  let loadDeadline = 0;

  const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
  const basketPosition = (x) => clamp(x, 98, 805);

  function updateMeters() {
    scoreOutput.value = state.score;
    timeOutput.value = Math.floor(state.elapsed);
    for (const [meter, value] of [[walletMeter, state.wallet], [moodMeter, state.mood]]) {
      meter.setAttribute('aria-valuenow', value);
      meter.style.setProperty('--level', value + '%');
    }
    discountOutput.hidden = !state.discount;
    discountOutput.textContent = state.discount === 'half' ? '50% off' : 'Buy 1 Get 1 Free';
  }

  function spawn(type, x, y = -maxDropSize / 2) {
    state.drops.push({
      ...type,
      x, y,
      speed: 115 + Math.random() * 65 + Math.min(state.elapsed, targetRoundSeconds) * 1.8 +
        lateRoundDifficulty() * 150,
      angle: (Math.random() - .5) * .7,
    });
  }

  function lateRoundDifficulty() {
    return clamp((state.elapsed - lateRoundStart) / lateRoundRampSeconds, 0, 1);
  }

  function spawnBonusWave() {
    for (let i = 0; i < 8; i++) {
      const lane = (i * 3) % 8;
      const product = products[Math.floor(Math.random() * products.length)];
      spawn(product, 70 + lane * 102, -45 - i * 23);
    }
  }

  function nextDrop() {
    if (!deck.length) {
      deck = [...dropTypes];
      for (let i = deck.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [deck[i], deck[j]] = [deck[j], deck[i]];
      }
    }
    return deck.pop();
  }

  function playCue(audio, type) {
    if (audio?.state !== 'running') return;
    const notes = {
      item: [155, 540],
      coin: [680, 990],
      half: [490, 735],
      free: [480, 640, 920],
      bad: [320, 240, 185],
      deflect: [138, 415],
      ready: [460, 645],
      collapse: [160, 105, 74],
      peak: [660, 784, 880, 1047, 880, 1047, 1319, 1568, 1319],
      spill: [125 + Math.random() * 145, 335 + Math.random() * 150],
      loss: [392, 294, 247, 165],
    }[type];
    const spacing = type === 'loss' ? .14 : type === 'peak' ? .12 : .055;
    notes.forEach((frequency, index) => {
      const time = audio.currentTime + index * spacing;
      const tone = audio.createOscillator();
      const volume = audio.createGain();
      tone.type = frequency < 185 ? 'triangle' : 'sine';
      tone.frequency.setValueAtTime(frequency, time);
      tone.frequency.exponentialRampToValueAtTime(frequency * (frequency < 185 ? .69 : .94), time + .09);
      volume.gain.setValueAtTime(.001, time);
      const strength = type === 'peak' ? .085 : type === 'spill' ? .055 : frequency < 185 ? .09 : .06;
      volume.gain.exponentialRampToValueAtTime(strength, time + .006);
      volume.gain.exponentialRampToValueAtTime(.001, time + .12);
      tone.connect(volume);
      volume.connect(audio.destination);
      tone.start(time);
      tone.stop(time + .12);
    });
  }

  function collect(drop, audio) {
    const wasFull = state.mood === 100;
    if (drop.type === 'coin') {
      state.wallet = clamp(state.wallet + 9, 0, 100);
      state.coinsFound++;
    } else if (drop.type === 'bad') {
      state.mood = clamp(state.mood - 7, 0, 100);
      state.sadFor = sadDuration;
      state.rewardFlash = null;
      setPose(4, true);
    } else if (drop.type === 'half' || drop.type === 'free') {
      state.discount = drop.type;
      if (drop.type === 'free') spawnBonusWave();
    } else {
      const halfOff = state.discount === 'half';
      const bonusItem = state.discount === 'free';
      const price = halfOff ? Math.ceil(drop.price / 2) : drop.price;
      state.totalSpent += Math.min(state.wallet, price);
      state.discounts += drop.price - price;
      state.wallet = Math.max(0, state.wallet - price);
      state.score += bonusItem ? 2 : 1;
      state.itemsCollected++;
      state.receiptItems.push(drop);
      state.mood = clamp(Math.max(
        state.mood + (bonusItem ? 8 : 5),
        Math.round((100 - state.wallet) * .95),
      ), 0, 100);
      state.discount = '';
    }
    if (state.basketItems.length < spillCapacity) state.basketItems.push({ ...drop, settledFor: 0 });
    if (['coin', 'half', 'free'].includes(drop.type)) {
      state.rewardFlash = { type: drop.type, remaining: rewardFlashDuration };
      setPose(3, true);
      state.poseReaction = poseReactionSeconds;
    }
    state.load++;
    state.impact = impactDuration;
    state.impactX = clamp(drop.x - state.x, -65, 65);
    playCue(audio, drop.type);
    if (!wasFull && state.mood === 100 && state.wallet > 0) celebrate(audio);
  }

  function celebrate(audio) {
    setPose(3, true);
    state.celebration = celebrationDuration;
    playCue(audio, 'peak');
  }

  function spillBasket(audio) {
    const pose = poses[5];
    const height = pose.image.naturalHeight ? pose.image.naturalHeight * .73 : 260;
    const originY = stageHeight - height + 72;
    const contents = state.basketItems.splice(0);
    state.spilled = contents.map((item, index) => {
      const [offset, slotY] = basketSlots[index % basketSlots.length];
      const direction = index % 2 ? 1 : -1;
      const floor = 609 + (index * 7) % 16;
      return {
        ...item, x: state.x + pose.basketX + offset, y: originY + slotY - 17,
        floor, vx: direction * (115 + index * 17), vy: -95 - index * 12,
        spin: direction * (2.1 + index * .16), bounces: 0, landed: false,
      };
    });
    playCue(audio, 'collapse');
    if (motion.matches) {
      for (const [index, item] of state.spilled.entries()) {
        item.x = clamp(item.x + (index - (state.spilled.length - 1) / 2) * 30, 33, stageWidth - 33);
        item.y = item.floor;
        item.landed = true;
      }
      if (state.spilled.length) playCue(audio, 'spill');
    }
  }

  function advanceSpill(dt, audio) {
    for (const item of state.spilled) {
      if (item.landed) continue;
      item.vy += 1160 * dt;
      item.y += item.vy * dt;
      item.x += item.vx * dt;
      item.angle += item.spin * dt;
      if (item.x <= 33 || item.x >= stageWidth - 33) {
        item.x = clamp(item.x, 33, stageWidth - 33);
        item.vx *= -.48;
      }
      if (item.y < item.floor) continue;
      item.y = item.floor;
      item.bounces++;
      playCue(audio, 'spill');
      item.landed = item.bounces >= 2;
      item.vy *= -.33;
      item.vx *= .58;
      item.spin *= .52;
    }
  }

  function setPose(index, immediate = false) {
    if (index === state.pose) return;
    state.previousPose = state.pose;
    state.pose = index;
    state.poseBlend = immediate ? poseBlendSeconds : 0;
    state.poseReaction = poseReactionSeconds;
  }

  function finish() {
    running = false;
    pauseButton.disabled = true;
    keys.clear();
    moodMeter.style.transform = '';
    moodMeter.classList.remove('is-crashing');
    const count = state.itemsCollected;
    const summary = count + (count === 1 ? ' item collected' : ' items collected');
    document.getElementById('shopping-result-score').textContent = summary;
    results.hidden = false;
    field.inert = true;
    takeReceipt.focus({ preventScroll: true });
  }

  function advanceEnding(dt, audio) {
    const ending = state.ending;
    const previousTime = ending.time;
    ending.time += dt;
    const t = ending.time;
    const fall = clamp(t / collapseTime, 0, 1);
    state.mood = Math.round(ending.mood * (1 - fall));
    setPose(t >= collapseTime ? 6 : t >= 1.45 ? 5 : 4);
    if (previousTime < collapseTime && t >= collapseTime) spillBasket(audio);
    advanceSpill(dt, audio);
    if (previousTime < 4.1 && t >= 4.1) playCue(audio, 'loss');
    if (!motion.matches) {
      const shake = Math.sin(fall * 47) * Math.sin(fall * Math.PI) * 5;
      moodMeter.style.transform = 'translateX(' + shake.toFixed(2) + 'px)';
      moodMeter.style.setProperty('--fall-spark-opacity', Math.sin(fall * Math.PI).toFixed(2));
    }
    updateMeters();
    if (t >= endingDuration) finish();
  }

  function advance(dt, audio) {
    if (state.rewardFlash) {
      state.rewardFlash.remaining -= dt;
      if (state.rewardFlash.remaining <= 0) state.rewardFlash = null;
    }
    state.impact = Math.max(0, state.impact - dt);
    state.celebration = Math.max(0, state.celebration - dt);
    state.sadFor = Math.max(0, state.sadFor - dt);
    state.poseBlend = Math.min(poseBlendSeconds, state.poseBlend + dt);
    state.poseReaction = Math.max(0, state.poseReaction - dt);
    for (const item of state.basketItems) item.settledFor += dt;
    if (state.ending) {
      advanceEnding(dt, audio);
      return;
    }
    if (state.celebration > 0 && !motion.matches) return;

    state.elapsed += dt;
    const direction = Number([...keys].some(key => movement[key] > 0)) -
      Number([...keys].some(key => movement[key] < 0));
    const weightFactor = 1 - Math.min(state.load / 20, 1) * .47;
    const recovery = clamp((sadDuration - state.sadFor - sadPause) / (sadDuration - sadPause), 0, 1);
    const movementFactor = weightFactor * recovery;
    if (direction) {
      state.pointerX = null;
      state.x = basketPosition(state.x + direction * 610 * movementFactor * dt);
    } else if (state.pointerX !== null) {
      const step = 910 * movementFactor * dt;
      state.x += clamp(state.pointerX - state.x, -step, step);
    }
    state.untilSpawn -= dt;
    if (state.untilSpawn <= 0) {
      if (!state.firstDrop) {
        state.firstDrop = true;
        playCue(audio, 'ready');
      }
      spawn(nextDrop(), 48 + Math.random() * 790);
      state.untilSpawn += .87 - Math.min(state.elapsed, targetRoundSeconds) * .008 -
        lateRoundDifficulty() * .34;
    }

    for (let i = state.drops.length - 1; i >= 0; i--) {
      const drop = state.drops[i];
      const previousY = drop.y;
      if (drop.deflected) {
        drop.x += drop.vx * dt;
        drop.angle += drop.spin * dt;
        drop.speed += 900 * dt;
      }
      drop.y += drop.speed * dt;
      if (!drop.deflected && previousY < mouthY && drop.y >= mouthY &&
          Math.abs(drop.x - state.x) < basketWidth * .45 + 12) {
        if (state.sadFor > 0) {
          drop.passedBasket = true;
        } else {
          state.drops.splice(i, 1);
          collect(drop, audio);
          if (!state.wallet || (state.celebration > 0 && !motion.matches)) break;
          continue;
        }
      }
      const bodyY = mouthY + 66;
      if (drop.passedBasket && !drop.deflected && previousY < bodyY && drop.y >= bodyY &&
          Math.abs(drop.x - state.x) < 86) {
        const side = drop.x < state.x ? -1 : 1;
        drop.deflected = true;
        drop.speed = -230;
        drop.vx = side * 320;
        drop.spin = side * 8;
        playCue(audio, 'deflect');
      }
      if (drop.y > stageHeight + maxDropSize || drop.x < -maxDropSize || drop.x > stageWidth + maxDropSize) {
        state.drops.splice(i, 1);
      }
    }
    updateMeters();
    if (!state.wallet) {
      keys.clear();
      state.ending = { time: 0, mood: state.mood };
      setPose(4, true);
      moodMeter.classList.add('is-crashing');
    } else if (!state.sadFor && !state.rewardFlash) {
      setPose(state.mood >= 85 ? 3 : state.mood >= 51 ? 2 : state.mood >= 23 ? 1 : 0);
    }
  }

  function drawCelebration(x, y, progress) {
    ctx.globalAlpha = 1 - progress * .9;
    for (let i = 0; i < 18; i++) {
      const angle = Math.PI + i / 17 * Math.PI;
      const radius = 39 + progress * (91 + (i % 3) * 17);
      const px = Math.round(x + Math.cos(angle) * radius);
      const py = Math.round(y + Math.sin(angle) * radius);
      const size = i % 3 === 0 ? 6 : 4;
      ctx.fillStyle = sparkleColors[i % sparkleColors.length];
      ctx.fillRect(px - size, py - size * 2, size * 2, size * 4);
      ctx.fillRect(px - size * 2, py - size, size * 4, size * 2);
      ctx.fillStyle = '#fff8df';
      ctx.fillRect(px - 1, py - 1, 2, 2);
    }
    ctx.globalAlpha = 1;
  }

  function drawAwkwardLines(x, y) {
    const elapsed = sadDuration - state.sadFor;
    for (let i = 0; i < 3; i++) {
      const age = elapsed - i * .035;
      if (age < 0) continue;
      const px = Math.round(x + i * 12);
      const py = Math.round(y + i * 4 - Math.min(age / .15, 1) * 6);
      const height = 35 - i * 6;
      ctx.globalAlpha = clamp(state.sadFor / .18, 0, 1);
      ctx.fillStyle = '#653894';
      ctx.fillRect(px, py, 8, height);
      ctx.fillStyle = '#bd8bea';
      ctx.fillRect(px, py, 3, height - 3);
    }
    ctx.globalAlpha = 1;
  }

  function drawRewardFlash(x, y, { type, remaining }) {
    const progress = 1 - remaining / rewardFlashDuration;
    const spread = 24 + progress * 51;
    ctx.globalAlpha = 1 - progress * progress;
    for (let i = 0; i < 9; i++) {
      const angle = Math.PI + i * Math.PI / 8;
      const px = Math.round(x + Math.cos(angle) * spread);
      const py = Math.round(y + Math.sin(angle) * spread - progress * 18);
      const size = i % 2 ? 5 : 8;
      ctx.fillStyle = type === 'coin' ? '#f6ba29' : type === 'free' ? '#54bbcc' : '#e653a2';
      ctx.fillRect(px - 2, py - size, 4, size * 2);
      ctx.fillRect(px - size, py - 2, size * 2, 4);
      ctx.fillStyle = '#fff9e7';
      ctx.fillRect(px - 2, py - 2, 4, 4);
    }
    ctx.globalAlpha = 1;
  }

  function drawCollapseImpact(x, y, progress) {
    const spread = 36 + 96 * progress;
    ctx.globalAlpha = (1 - progress) ** 1.3;
    for (const side of [-1, 1]) {
      const edge = Math.round(x + side * spread);
      for (let step = 0; step < 4; step++) {
        ctx.fillStyle = step % 2 ? '#fdb1d2' : '#d8619d';
        ctx.fillRect(edge + side * step * 9 - 5, y - step * 4, 11, 5);
      }
      for (let index = 0; index < 3; index++) {
        const sparkX = Math.round(x + side * (38 + index * 21 + progress * 55));
        const sparkY = Math.round(y - 19 - index * 12 - Math.sin(progress * Math.PI / 2) * (25 + index * 11));
        const size = 5 + index * 2;
        ctx.fillStyle = index % 2 ? '#e5739d' : '#ffd569';
        ctx.fillRect(sparkX - 2, sparkY - size, 4, size * 2);
        ctx.fillRect(sparkX - size, sparkY - 2, size * 2, 4);
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawDrop(drop, x, y, size, context = ctx) {
    if (!drop.image.naturalWidth) {
      const edge = Math.round(size * .44);
      context.save();
      context.fillStyle = { bad: '#8156a6', coin: '#efc85f', half: '#e8706b', free: '#64bedb' }[drop.type] ?? '#db83b0';
      context.fillRect(Math.round(x - edge / 2), Math.round(y - edge / 2), edge, edge);
      context.fillStyle = '#fff6fa';
      context.fillRect(Math.round(x - edge / 4), Math.round(y - edge / 4), Math.round(edge / 2), 3);
      context.restore();
      return;
    }
    const [sx, sy, sw, sh] = drop.crop ?? [0, 0, drop.image.naturalWidth, drop.image.naturalHeight];
    const scale = size * drop.visualScale / Math.max(sw, sh);
    const w = sw * scale;
    const h = sh * scale;
    context.save();
    context.translate(Math.round(x), Math.round(y));
    if (!motion.matches) context.rotate(drop.angle);
    context.drawImage(drop.image, sx, sy, sw, sh, -w / 2, -h / 2, w, h);
    context.restore();
  }

  function draw() {
    ctx.clearRect(0, 0, stageWidth, stageHeight);
    ctx.imageSmoothingEnabled = false;
    for (const drop of state.drops) {
      if (!drop.deflected) drawDrop(drop, drop.x, drop.y, dropSize);
    }

    const previous = poses[state.previousPose];
    const requested = poses[state.pose];
    const pose = requested.image.naturalWidth ? requested :
      previous.image.naturalWidth ? previous : poses.find(({ image }) => image.naturalWidth);
    if (!pose) return;
    const { image, basketX, basketAngle, imageX } = pose;
    const progress = motion.matches || !previous.image.naturalWidth ? 1 : state.poseBlend / poseBlendSeconds;
    const blend = progress * progress * (3 - 2 * progress);

    const impactProgress = 1 - state.impact / impactDuration;
    const rebound = motion.matches ? 0 :
      Math.sin(impactProgress * Math.PI * 2.4) * (1 - impactProgress) * 23;
    const celebrationProgress = 1 - state.celebration / celebrationDuration;
    const hop = celebrationProgress * celebrationHops;
    const jump = motion.matches || state.pose !== 3 ? 0 :
      Math.sin((hop % 1) * Math.PI) * (44 - Math.floor(hop) * 5);
    const reactionProgress = 1 - state.poseReaction / poseReactionSeconds;
    const reactionDistance = [12, -21, -31, -40, 30][state.pose];
    const reaction = motion.matches || state.ending ? 0 :
      Math.sin(reactionProgress * Math.PI) * (1 - reactionProgress * .35) * reactionDistance;
    const verticalOffset = Math.round(rebound - jump + reaction);
    const x = Math.round(state.x);
    const w = Math.round(image.naturalWidth * .73);
    const h = Math.round(image.naturalHeight * .73);
    const top = stageHeight - h + verticalOffset;
    const previousW = Math.round(previous.image.naturalWidth * .73);
    const previousH = Math.round(previous.image.naturalHeight * .73);
    const previousTop = stageHeight - previousH + verticalOffset;
    const basketY = previousTop * (1 - blend) + top * blend + (state.pose === 6 ? 76 : 72);
    ctx.save();
    ctx.translate(x + previous.basketX * (1 - blend) + basketX * blend, basketY);
    ctx.rotate(previous.basketAngle * (1 - blend) + basketAngle * blend);
    ctx.beginPath();
    ctx.moveTo(-80, -35);
    ctx.lineTo(80, -35);
    ctx.lineTo(58, 39);
    ctx.lineTo(-58, 39);
    ctx.closePath();
    ctx.clip();
    state.basketItems.slice(0, basketSlots.length).forEach((drop, index) => {
      const [offset, y] = basketSlots[index];
      const settle = motion.matches ? 1 : clamp(drop.settledFor / .34, 0, 1);
      const bounce = Math.sin(settle * Math.PI) * 13;
      drawDrop(drop, offset, y - 17 - (1 - settle) * 26 - bounce, 68);
    });
    ctx.restore();
    if (blend < 1) {
      ctx.globalAlpha = 1 - blend;
      ctx.drawImage(previous.image, Math.round(x + previous.imageX - previousW / 2), previousTop, previousW, previousH);
    }
    ctx.globalAlpha = blend;
    ctx.drawImage(image, Math.round(x + imageX - w / 2), top, w, h);
    ctx.globalAlpha = 1;

    for (const drop of state.drops) {
      if (drop.deflected) drawDrop(drop, drop.x, drop.y, dropSize);
    }
    for (const item of state.spilled) drawDrop(item, item.x, item.y, 58);
    const collapseAge = (state.ending?.time ?? 0) - collapseTime;
    if (!motion.matches && collapseAge >= 0 && collapseAge < .65) {
      drawCollapseImpact(x, stageHeight - 19, collapseAge / .65);
    }
    if (!motion.matches && !state.ending && state.sadFor > 0) {
      drawAwkwardLines(x - 56, top + h * .44);
    }
    if (!motion.matches && !state.ending && state.poseReaction > 0 && state.pose >= 1 && state.pose <= 3) {
      ctx.globalAlpha = 1 - reactionProgress * reactionProgress;
      const spread = 53 + reactionProgress * 36;
      for (const side of [-1, 1]) {
        const sparkX = Math.round(x + side * spread);
        const sparkY = Math.round(top + h * .53 - reactionProgress * 22);
        const size = 8 + state.pose * 2;
        ctx.fillStyle = state.pose === 1 ? '#e94c99' : '#eab238';
        ctx.fillRect(sparkX - 3, sparkY - size, 6, size * 2);
        ctx.fillRect(sparkX - size, sparkY - 3, size * 2, 6);
        ctx.fillStyle = '#fff5d9';
        ctx.fillRect(sparkX - 2, sparkY - 2, 4, 4);
      }
      ctx.globalAlpha = 1;
    }
    if (!motion.matches && state.celebration > 0) {
      drawCelebration(x, basketY - 28, (celebrationProgress * 2) % 1);
    }
    if (!motion.matches && state.rewardFlash) {
      drawRewardFlash(x, basketY - 20, state.rewardFlash);
    }

    if (!motion.matches && state.impact > 0) {
      ctx.globalAlpha = 1 - impactProgress;
      for (const side of [-1, 1]) {
        const spread = 11 + impactProgress * 34;
        const strike = x + state.impactX + spread * side;
        ctx.fillStyle = '#e61273';
        ctx.fillRect(strike, basketY - 38 - impactProgress * 25, 7, 7);
        ctx.fillStyle = '#fbc839';
        ctx.fillRect(strike + 13 * side, basketY - 30 - impactProgress * 17, 6, 6);
        ctx.fillStyle = '#fff9e3';
        ctx.fillRect(strike - 8 * side, basketY - 48 - impactProgress * 30, 5, 9);
      }
      ctx.globalAlpha = 1;
    }
  }

  function start() {
    loadDeadline = 0;
    state = { score: 0, itemsCollected: 0, elapsed: 0, wallet: 100, mood: 0, discount: '',
      x: 334, pointerX: null, untilSpawn: 2, firstDrop: false, drops: [], basketItems: [],
      receiptItems: [], coinsFound: 0, totalSpent: 0, discounts: 0,
      load: 0, sadFor: 0, pose: 0, previousPose: 0, poseBlend: poseBlendSeconds, poseReaction: 0,
      impact: 0, impactX: 0, celebration: 0, rewardFlash: null, spilled: [], ending: null };
    frameTime = undefined;
    deck = [];
    keys.clear();
    running = true;
    pauseButton.disabled = false;
    setPaused(false);
    results.hidden = true;
    field.inert = false;
    moodMeter.style.transform = '';
    moodMeter.classList.remove('is-crashing');
    updateMeters();
    draw();
  }

  function stop() {
    running = false;
    keys.clear();
  }

  function resetControls() {
    keys.clear();
    frameTime = undefined;
    if (state) state.pointerX = null;
  }

  function setPaused(value) {
    paused = value;
    resetControls();
    pauseNotice.hidden = !paused;
    pauseButton.setAttribute('aria-label', paused ? 'Resume game' : 'Pause game');
    pauseIcon.src = paused ? 'assets/resume-icon.png' : 'assets/pause-icon.png';
  }

  pauseButton.addEventListener('click', () => {
    if (running) setPaused(!paused);
  });

  function frame(time, audio) {
    if (!running || paused) return;
    loadDeadline ||= time + 1800;
    if (time < loadDeadline && roundImages.some((image) => !image.naturalWidth)) {
      draw();
      return;
    }
    let remaining = frameTime === undefined ? 0 : clamp((time - frameTime) / 1000, 0, .25);
    frameTime = time;
    while (remaining > 0 && running) {
      const step = Math.min(remaining, .05);
      advance(step, audio);
      remaining -= step;
    }
    draw();
  }

  function followPointer(event) {
    if (!running || paused || state.ending || !event.isPrimary) return;
    const bounds = field.getBoundingClientRect();
    state.pointerX = basketPosition((event.clientX - bounds.left) * stageWidth / bounds.width);
  }

  field.addEventListener('pointerdown', (event) => {
    if (!running || paused || state.ending || !event.isPrimary) return;
    field.setPointerCapture(event.pointerId);
    followPointer(event);
  });
  field.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'mouse' || field.hasPointerCapture(event.pointerId)) followPointer(event);
  });
  field.addEventListener('pointercancel', (event) => {
    if (event.isPrimary) resetControls();
  });
  window.addEventListener('keydown', (event) => {
    if (!running || paused || state.ending || !Object.hasOwn(movement, event.key)) return;
    event.preventDefault();
    keys.add(event.key);
  });
  window.addEventListener('keyup', (event) => keys.delete(event.key));
  window.addEventListener('blur', resetControls);
  document.addEventListener('visibilitychange', resetControls);
  matchMedia('(orientation: landscape)').addEventListener?.('change', resetControls);
  function receiptSummary(basket) {
    const context = basket.getContext('2d');
    context.clearRect(0, 0, basket.width, basket.height);
    context.imageSmoothingEnabled = false;
    const { itemsCollected = 0, totalSpent = 0, discounts = 0, coinsFound = 0,
      wallet = 100, receiptItems = [] } = state ?? {};
    const displayedItems = receiptItems.slice(-6);
    displayedItems.forEach((item, index) => {
      const turn = index * 2.4 + .65;
      const radius = Math.sqrt((index + .2) / displayedItems.length);
      const x = basket.width * .5 + Math.cos(turn) * radius * 43;
      const y = basket.height * .5 + Math.sin(turn) * radius * 72;
      drawDrop({ ...item, angle: Math.sin(turn * 1.3) * .72 }, x, y, 79, context);
    });
    return { itemsCollected, totalSpent, discounts, coinsFound, mood: state?.ending?.mood ?? state?.mood ?? 0, wallet };
  }

  return {
    start, stop, frame, receiptSummary,
    roundResult: () => state?.ending && !running ? {
      seconds: Math.round(state.elapsed),
      items: state.itemsCollected,
      reason: 'wallet-empty',
    } : null,
    playSeconds: () => state?.elapsed ?? 0,
    isEnding: () => Boolean(state?.ending),
  };
})();

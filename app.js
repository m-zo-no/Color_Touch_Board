"use strict";

(() => {

  // ==========================================================
  // 基本設定
  // ==========================================================

  const W = 1200;
  const H = 720;

  const LEFT = 600;
  const CW = 600;

  const MIRROR = true;

  const TOTAL = 6;
  const SWAP_AFTER = 3;

  const DOUBLE_QUESTIONS = [3, 6];

  const HIGH_FIVE_SECONDS = 1.0;
  const HIGH_FIVE_DISTANCE = 30;

  const MIN_SEPARATION = 55;

  const SCAN_INTERVAL = 0.20;
  const STABLE_SECONDS = 1.0;

  // マーカーを隠す時間
  const ANSWER_SECONDS = 0.7;

  // 正解演出
  const CORRECT_SECONDS = 2.5;

  // マーカーの模様が失われた割合
  const COVERED_RATIO = 0.50;

  const PHOTO_SECONDS = 0.55;

  const MODEL_URL = "./pose_landmarker_lite.task";

  const MP_BASE =
    "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14";


  // ==========================================================
  // 色
  // ==========================================================

  const BG = "#e0f7de";
  const CARD = "#f7fff1";
  const INK = "#395443";
  const SUB = "#5a7661";

  const GREEN = "#22854a";
  const GOLD = "#ffc400";

  const PALE_YELLOW = "#fffbd8";
  const BUTTON = "#fffff6";

  const COLORS = {

    red: [
      "赤",
      "あか",
      "#e1393d"
    ],

    blue: [
      "青",
      "あお",
      "#2d6fdc"
    ],

    green: [
      "緑",
      "みどり",
      "#2b9b4b"
    ],

    yellow: [
      "黄",
      "きいろ",
      "#bc8d0a"
    ]

  };

  const COLOR_IDS = Object.keys(COLORS);

  const START_BTN = [70, 596, 530, 658];
  const NEXT_BTN = [75, 585, 525, 660];
  const SWAP_BTN = [75, 565, 525, 648];
  const FINISH_BTN = [365, 635, 835, 703];

  const PHOTO_BOXES = [

    [2, 102, 598, 581],
    [602, 102, 1198, 581]

  ];


  // ==========================================================
  // DOM
  // ==========================================================

  const game = document.getElementById("game");

  if (!game) {

    throw new Error(
      "gameキャンバスが見つかりません。"
    );

  }

  game.width = W;
  game.height = H;

  const ctx = game.getContext("2d");

  let video = document.getElementById("video");

  if (!video) {

    video = document.createElement("video");

    video.id = "video";

    document.body.appendChild(video);

  }

  video.autoplay = true;
  video.muted = true;
  video.playsInline = true;

  video.setAttribute("playsinline", "");

  let gate = document.getElementById("gate");

  if (!gate) {

    gate = document.createElement("div");

    gate.id = "gate";

    game.parentElement.appendChild(gate);

  }

  // 起動画面を設定

  gate.innerHTML = `
    <section class="card">
      <h1>色をタッチしよう！</h1>

      <p>
        iPadを横向きにして、ふたりで遊んでね。
      </p>

      <button
        id="cameraStart"
        type="button"
        style="
          font-size:20px;
          padding:14px 28px;
          border-radius:16px;
          border:2px solid #395443;
          background:#fffff6;
          color:#395443;
          cursor:pointer;
        "
      >
        カメラを はじめる
      </button>

      <p
        id="cameraStatus"
        role="status"
        style="font-size:15px;"
      ></p>
    </section>
  `;

  const cameraStart =
    document.getElementById("cameraStart");

  const cameraStatus =
    document.getElementById("cameraStatus");


  // ==========================================================
  // Canvas生成
  // ==========================================================

  function surface(width, height, read = false) {

    const canvas = document.createElement("canvas");

    canvas.width = width;
    canvas.height = height;

    const context = canvas.getContext(
      "2d",
      {
        willReadFrequently: read
      }
    );

    return {
      canvas,
      context
    };

  }

  const panel = surface(CW, H, true);

  const view = surface(CW, H);

  const patchSurface = surface(64, 64, true);


  // ==========================================================
  // 便利関数
  // ==========================================================

  function clamp(value, min, max) {

    return Math.max(
      min,
      Math.min(max, value)
    );

  }

  function nowSeconds() {

    return performance.now() / 1000;

  }

  function inside(x, y, rect) {

    return (
      x >= rect[0]
      && x <= rect[2]
      && y >= rect[1]
      && y <= rect[3]
    );

  }

  function distance(a, b) {

    return Math.hypot(
      a.x - b.x,
      a.y - b.y
    );

  }

  function shuffle(items) {

    const result = [...items];

    for (
      let i = result.length - 1;
      i > 0;
      i--
    ) {

      const j = Math.floor(
        Math.random() * (i + 1)
      );

      [
        result[i],
        result[j]
      ] = [
        result[j],
        result[i]
      ];

    }

    return result;

  }


  // ==========================================================
  // 文字描画
  // ==========================================================

  function font(size) {

    return (
      `${size}px `
      + `"Hiragino Maru Gothic ProN",`
      + `"Hiragino Sans",`
      + `"Yu Gothic",sans-serif`
    );

  }

  function text(
    label,
    x,
    y,
    size,
    color = INK
  ) {

    ctx.save();

    ctx.font = font(size);

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    ctx.fillStyle = color;

    ctx.fillText(
      label,
      x,
      y
    );

    ctx.restore();

  }

  function ruby(
    pieces,
    cx,
    cy,
    size,
    small
  ) {

    ctx.save();

    ctx.font = font(size);

    const widths = pieces.map(
      item => ctx.measureText(item[0]).width
    );

    const totalWidth = widths.reduce(
      (a, b) => a + b,
      0
    );

    let x = cx - totalWidth / 2;

    pieces.forEach((item, i) => {

      const word = item[0];
      const reading = item[1];

      const middle = x + widths[i] / 2;

      text(
        word,
        middle,
        cy,
        size
      );

      if (reading) {

        text(
          reading,
          middle,
          cy - size * 0.60 - small * 0.40,
          small,
          SUB
        );

      }

      x += widths[i];

    });

    ctx.restore();

  }


  // ==========================================================
  // 角丸四角形
  // ==========================================================

  function roundedPath(
    context,
    x,
    y,
    width,
    height,
    radius
  ) {

    const r = Math.min(
      radius,
      width / 2,
      height / 2
    );

    context.beginPath();

    context.moveTo(x + r, y);

    context.arcTo(
      x + width, y,
      x + width, y + height,
      r
    );

    context.arcTo(
      x + width, y + height,
      x, y + height,
      r
    );

    context.arcTo(
      x, y + height,
      x, y,
      r
    );

    context.arcTo(
      x, y,
      x + width, y,
      r
    );

    context.closePath();

  }

  function box(
    rect,
    fill = CARD,
    stroke = INK,
    lw = 3,
    radius = 20
  ) {

    const [x1, y1, x2, y2] = rect;

    ctx.save();

    roundedPath(
      ctx,
      x1,
      y1,
      x2 - x1,
      y2 - y1,
      radius
    );

    ctx.fillStyle = fill;
    ctx.fill();

    if (stroke && lw > 0) {

      ctx.strokeStyle = stroke;
      ctx.lineWidth = lw;

      ctx.stroke();

    }

    ctx.restore();

  }

  function button(
    rect,
    label,
    size = 25
  ) {

    box(
      rect,
      BUTTON
    );

    const [x1, y1, x2, y2] = rect;

    ctx.save();

    while (size > 14) {

      ctx.font = font(size);

      if (
        ctx.measureText(label).width
        <= x2 - x1 - 24
      ) {

        break;

      }

      size--;

    }

    ctx.restore();

    text(
      label,
      (x1 + x2) / 2,
      (y1 + y2) / 2,
      size
    );

  }

  function gauge(rect, progress) {

    const [x1, y1, x2, y2] = rect;

    const width = x2 - x1;
    const height = y2 - y1;

    box(
      rect,
      "#bcDabb",
      null,
      0,
      height / 2
    );

    const n = width * clamp(
      progress,
      0,
      1
    );

    if (n > 0) {

      box(
        [x1, y1, x1 + n, y2],
        GREEN,
        null,
        0,
        height / 2
      );

    }

  }


  // ==========================================================
  // 人物イラスト
  // ==========================================================

  function people(
    cx,
    bottom,
    scale = 1
  ) {

    ctx.save();

    ctx.translate(cx, bottom);
    ctx.scale(scale, scale);

    ctx.strokeStyle = INK;
    ctx.fillStyle = CARD;
    ctx.lineWidth = 3;

    ctx.lineJoin = "round";
    ctx.lineCap = "round";

    for (const side of [-1, 1]) {

      ctx.save();

      ctx.scale(side, 1);

      ctx.beginPath();

      ctx.arc(
        104,
        -147,
        34,
        0,
        Math.PI * 2
      );

      ctx.fillStyle = CARD;

      ctx.fill();
      ctx.stroke();

      for (const ex of [93, 115]) {

        ctx.beginPath();

        ctx.arc(
          ex,
          -152,
          2.5,
          0,
          Math.PI * 2
        );

        ctx.fillStyle = INK;

        ctx.fill();

      }

      ctx.beginPath();

      ctx.arc(
        104,
        -144,
        12,
        0.2,
        Math.PI - 0.2
      );

      ctx.stroke();

      const paths = [

        [
          [78, -115],
          [55, -123],
          [30, -160],
          [5, -213]
        ],

        [
          [69, -91],
          [42, -108],
          [18, -148],
          [0, -204]
        ],

        [
          [69, -91],
          [65, -30],
          [69, 0],
          [139, 0],
          [145, -89],
          [130, -116]
        ],

        [
          [137, -108],
          [159, -87],
          [166, -59]
        ]

      ];

      for (const path of paths) {

        ctx.beginPath();

        ctx.moveTo(
          path[0][0],
          path[0][1]
        );

        for (let i = 1; i < path.length; i++) {

          ctx.lineTo(
            path[i][0],
            path[i][1]
          );

        }

        ctx.stroke();

      }

      ctx.restore();

    }

    ctx.restore();

  }


  // ==========================================================
  // カメラ
  // ==========================================================

  let stream = null;

  async function openCamera() {

    if (
      !navigator.mediaDevices
      || !navigator.mediaDevices.getUserMedia
    ) {

      throw new Error(
        "カメラを利用できません。HTTPSで開いてください。"
      );

    }

    stream =
      await navigator.mediaDevices.getUserMedia({

        audio: false,

        video: {

          facingMode: {
            ideal: "user"
          },

          width: {
            ideal: 1280
          },

          height: {
            ideal: 720
          }

        }

      });

    video.srcObject = stream;

    await video.play();

    if (
      !video.videoWidth
      || !video.videoHeight
    ) {

      await new Promise(resolve => {

        video.addEventListener(
          "loadedmetadata",
          resolve,
          {
            once: true
          }
        );

      });

    }

  }

  function captureView() {

    const sw = video.videoWidth;
    const sh = video.videoHeight;

    if (
      sw <= 0
      || sh <= 0
      || video.readyState < 2
    ) {

      return false;

    }

    let cropW;
    let cropH;

    if (sw * H >= sh * CW) {

      cropH = sh;

      cropW = Math.max(
        1,
        Math.round(sh * CW / H)
      );

    } else {

      cropW = sw;

      cropH = Math.max(
        1,
        Math.round(sw * H / CW)
      );

    }

    const sx = Math.floor(
      (sw - cropW) / 2
    );

    const sy = Math.floor(
      (sh - cropH) / 2
    );

    if (
      view.canvas.width !== cropW
      || view.canvas.height !== cropH
    ) {

      view.canvas.width = cropW;
      view.canvas.height = cropH;

    }

    const vc = view.context;

    vc.save();

    vc.setTransform(
      1, 0, 0, 1, 0, 0
    );

    if (MIRROR) {

      vc.translate(cropW, 0);

      vc.scale(-1, 1);

    }

    vc.drawImage(
      video,
      sx,
      sy,
      cropW,
      cropH,
      0,
      0,
      cropW,
      cropH
    );

    vc.restore();

    panel.context.drawImage(
      view.canvas,
      0,
      0,
      CW,
      H
    );

    return true;

  }

  function baseScreen(showCamera = true) {

    ctx.fillStyle = BG;

    ctx.fillRect(
      0,
      0,
      W,
      H
    );

    if (showCamera) {

      ctx.drawImage(
        panel.canvas,
        LEFT,
        0,
        CW,
        H
      );

    }

  }


  // ==========================================================
  // 正解音
  // ==========================================================

  let audioContext = null;

  async function initAudio() {

    try {

      const AC =
        window.AudioContext
        || window.webkitAudioContext;

      if (!AC) {
        return;
      }

      if (!audioContext) {

        audioContext = new AC();

      }

      await audioContext.resume();

    } catch (error) {

      console.warn(
        "音声を開始できませんでした。",
        error
      );

    }

  }

  function correctSound() {

    if (!audioContext) {
      return;
    }

    if (audioContext.state === "suspended") {

      audioContext.resume().catch(() => {});

    }

    const start = audioContext.currentTime;

    const notes = [

      [0.00, 1046.5],
      [0.17, 784],
      [0.48, 1046.5],
      [0.65, 784]

    ];

    for (const [delay, hz] of notes) {

      const osc =
        audioContext.createOscillator();

      const gain =
        audioContext.createGain();

      osc.type = "sine";

      osc.frequency.value = hz;

      const t = start + delay;

      gain.gain.setValueAtTime(
        0.0001,
        t
      );

      gain.gain.exponentialRampToValueAtTime(
        0.22,
        t + 0.01
      );

      gain.gain.exponentialRampToValueAtTime(
        0.0001,
        t + 0.27
      );

      osc.connect(gain);

      gain.connect(
        audioContext.destination
      );

      osc.start(t);
      osc.stop(t + 0.29);

    }

  }


  // ==========================================================
  // 紙吹雪
  // ==========================================================

  let confetti = [];

  function startConfetti() {

    const palette = [

      "#ff6487",
      GOLD,
      "#46bfe9",
      "#6bcd69",
      "#b17ce5",
      "#ff934a"

    ];

    confetti = [];

    for (let i = 0; i < 85; i++) {

      confetti.push({

        x: Math.random() * CW,

        y: Math.random() * H,

        speed: 100 + Math.random() * 130,

        size: 7 + Math.random() * 8,

        color: palette[
          Math.floor(
            Math.random() * palette.length
          )
        ]

      });

    }

  }

  function drawConfetti(
    context,
    elapsed,
    offsetX = 0,
    sx = 1,
    sy = 1
  ) {

    context.save();

    context.translate(
      offsetX,
      0
    );

    context.scale(sx, sy);

    context.beginPath();

    context.rect(
      0,
      0,
      CW,
      H
    );

    context.clip();

    for (const bit of confetti) {

      const x = (
        bit.x
        + 15 * Math.sin(elapsed * 2 + bit.y)
        + CW
      ) % CW;

      const y = (
        bit.y
        + bit.speed * elapsed
      ) % (H + 30) - 15;

      const s = bit.size;

      context.fillStyle = bit.color;

      context.beginPath();

      context.moveTo(x, y);

      context.lineTo(
        x + s,
        y + 2
      );

      context.lineTo(
        x + s - 2,
        y + s
      );

      context.lineTo(
        x - 2,
        y + s - 2
      );

      context.closePath();

      context.fill();

    }

    context.restore();

  }


  // ==========================================================
  // 記念写真
  // ==========================================================

  let photos = [];

  function makePhoto(elapsed) {

    const width = view.canvas.width;
    const height = view.canvas.height;

    const photo = surface(
      width,
      height
    );

    photo.context.drawImage(
      view.canvas,
      0,
      0
    );

    drawConfetti(
      photo.context,
      elapsed,
      0,
      width / CW,
      height / H
    );

    return photo.canvas;

  }

  function fitPhoto(photo, rect) {

    const [x1, y1, x2, y2] = rect;

    const scale = Math.min(

      (x2 - x1) / photo.width,
      (y2 - y1) / photo.height

    );

    const width = photo.width * scale;
    const height = photo.height * scale;

    ctx.drawImage(

      photo,

      x1 + (x2 - x1 - width) / 2,

      y1 + (y2 - y1 - height) / 2,

      width,

      height

    );

  }


  // ==========================================================
  // MediaPipe
  // ゲーム開始時のハイタッチだけに使用
  // ==========================================================

  let poseDetector = null;

  let poseLoading = false;

  async function loadPoseDetector() {

    if (
      poseDetector
      || poseLoading
    ) {

      return;

    }

    poseLoading = true;

    try {

      const {

        FilesetResolver,
        PoseLandmarker

      } = await import(
        `${MP_BASE}/vision_bundle.mjs`
      );

      const fileset =
        await FilesetResolver.forVisionTasks(
          `${MP_BASE}/wasm`
        );

      poseDetector =
        await PoseLandmarker.createFromOptions(

          fileset,

          {

            baseOptions: {

              modelAssetPath: MODEL_URL,

              delegate: "CPU"

            },

            runningMode: "IMAGE",

            numPoses: 2,

            minPoseDetectionConfidence: 0.35,

            minPosePresenceConfidence: 0.35

          }

        );

    } catch (error) {

      console.warn(
        "ハイタッチ判定を開始できません。",
        error
      );

      poseDetector = null;

    } finally {

      poseLoading = false;

    }

  }

  function playersFromView() {

    if (!poseDetector) {

      return [];

    }

    const result = poseDetector.detect(
      view.canvas
    );

    const players = [];

    for (const pose of result.landmarks || []) {

      function point(i, threshold = 0.25) {

        const p = pose[i];

        if (!p) {
          return null;
        }

        if (

          p.x < 0
          || p.x >= 1
          || p.y < 0
          || p.y >= 1

        ) {

          return null;

        }

        if (

          (p.visibility ?? 1) < threshold
          || (p.presence ?? 1) < threshold

        ) {

          return null;

        }

        return {

          x: p.x * CW,

          y: p.y * H

        };

      }

      const a = point(11, 0.30);
      const b = point(12, 0.30);

      if (!a || !b) {

        continue;

      }

      const center = {

        x: (a.x + b.x) / 2,

        y: (a.y + b.y) / 2

      };

      const hands = [];

      for (const index of [

        15, 16, 17, 18,
        19, 20, 21, 22

      ]) {

        const p = point(index);

        if (p) {

          hands.push(p);

        }

      }

      players.push({

        center,

        hands

      });

    }

    players.sort(

      (a, b) => a.center.x - b.center.x

    );

    return players;

  }

  function highFive(players) {

    if (players.length !== 2) {

      return false;

    }

    const [left, right] = players;

    if (

      distance(
        left.center,
        right.center
      ) < MIN_SEPARATION

    ) {

      return false;

    }

    const lx = left.center.x;
    const rx = right.center.x;

    const gap = rx - lx;

    const rise = Math.max(

      18,

      gap * 0.08

    );

    function raised(player) {

      return player.hands.filter(p => {

        return (

          p.x >= lx + gap * 0.15

          && p.x <= rx - gap * 0.15

          && p.y <= player.center.y - rise

        );

      });

    }

    const a = raised(left);
    const b = raised(right);

    return a.some(p =>

      b.some(q =>

        distance(p, q) <= HIGH_FIVE_DISTANCE

      )

    );

  }


  // ==========================================================
  // タイマー
  // ==========================================================

  class Timer {

    constructor(seconds) {

      this.seconds = seconds;

      this.reset();

    }

    reset() {

      this.start = null;

      this.progress = 0;

    }

    update(valid, now) {

      if (!valid) {

        this.reset();

        return false;

      }

      if (this.start === null) {

        this.start = now;

      }

      this.progress = Math.min(

        1,

        (now - this.start) / this.seconds

      );

      return this.progress >= 1;

    }

  }

  const highTimer = new Timer(
    HIGH_FIVE_SECONDS
  );

  const answerTimer = new Timer(
    ANSWER_SECONDS
  );

  const registerTimer = new Timer(
    STABLE_SECONDS
  );


  // ==========================================================
  // マーカー検出用データ
  // ==========================================================

  const PIXELS = CW * H;

  const gray = new Uint8Array(PIXELS);

  const saturation = new Uint8Array(PIXELS);

  const colorMask = new Uint8Array(PIXELS);

  const dark = new Uint8Array(PIXELS);

  const visited = new Uint8Array(PIXELS);

  const queue = new Int32Array(PIXELS);

  const COLOR_BITS = {

    red: 1,

    blue: 2,

    green: 4,

    yellow: 8

  };


  // ==========================================================
  // RGBからグレースケール・HSV相当の情報を作成
  // ==========================================================

  function prepareMarkerPixels() {

    const image = panel.context.getImageData(

      0,

      0,

      CW,

      H

    );

    const data = image.data;

    for (

      let i = 0, j = 0;

      i < PIXELS;

      i++, j += 4

    ) {

      const r = data[j];
      const g = data[j + 1];
      const b = data[j + 2];

      gray[i] = Math.round(

        0.299 * r

        + 0.587 * g

        + 0.114 * b

      );

      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);

      const delta = max - min;

      const sat = max === 0

        ? 0

        : Math.round(
            255 * delta / max
          );

      saturation[i] = sat;

      let mask = 0;

      if (

        sat >= 45

        && max >= 42

        && delta > 0

      ) {

        let hue;

        if (max === r) {

          hue = 60 * (
            (g - b) / delta
          );

        } else if (max === g) {

          hue = 60 * (
            (b - r) / delta + 2
          );

        } else {

          hue = 60 * (
            (r - g) / delta + 4
          );

        }

        if (hue < 0) {

          hue += 360;

        }

        hue /= 2;

        if (hue <= 14 || hue >= 160) {

          mask |= COLOR_BITS.red;

        }

        if (hue >= 15 && hue <= 42) {

          mask |= COLOR_BITS.yellow;

        }

        if (hue >= 36 && hue <= 94) {

          mask |= COLOR_BITS.green;

        }

        if (hue >= 87 && hue <= 145) {

          mask |= COLOR_BITS.blue;

        }

      }

      colorMask[i] = mask;

    }

  }


  // ==========================================================
  // 色の割合を調べる
  // ==========================================================

  function colorShare(
    rect,
    bit
  ) {

    const [x1, y1, x2, y2] = rect;

    let total = 0;
    let hit = 0;

    for (let y = y1; y < y2; y++) {

      let i = y * CW + x1;

      for (let x = x1; x < x2; x++, i++) {

        total++;

        if (colorMask[i] & bit) {

          hit++;

        }

      }

    }

    return total ? hit / total : 0;

  }


  // ==========================================================
  // パーセンタイル
  // ==========================================================

  function percentile(
    histogram,
    total,
    ratio
  ) {

    const target = Math.max(

      1,

      Math.ceil(total * ratio)

    );

    let count = 0;

    for (let i = 0; i < 256; i++) {

      count += histogram[i];

      if (count >= target) {

        return i;

      }

    }

    return 255;

  }


  // ==========================================================
  // マーカー候補の調査
  // ==========================================================

  function inspectMarker(
    x,
    y,
    w,
    h,
    options
  ) {

    if (

      Math.min(w, h) < 15

      || w / h < 0.65

      || w / h > 1.55

      || w * h > PIXELS * 0.10

    ) {

      return;

    }

    const dx = Math.max(

      3,

      Math.round(w * 0.32)

    );

    const dy = Math.max(

      3,

      Math.round(h * 0.32)

    );

    if (

      x < dx

      || y < dy

      || x + w + dx > CW

      || y + h + dy > H

    ) {

      return;

    }

    const histogram = new Uint32Array(256);

    for (let yy = y; yy < y + h; yy++) {

      for (let xx = x; xx < x + w; xx++) {

        histogram[gray[yy * CW + xx]]++;

      }

    }

    const low = percentile(

      histogram,

      w * h,

      0.20

    );

    const high = percentile(

      histogram,

      w * h,

      0.88

    );

    if (high - low < 42) {

      return;

    }

    const mid = (low + high) / 2;

    const bx = Math.max(

      2,

      Math.round(w * 0.12)

    );

    const by = Math.max(

      2,

      Math.round(h * 0.12)

    );

    let light = 0;

    let top = 0;
    let bottom = 0;
    let left = 0;
    let right = 0;

    for (let yy = 0; yy < h; yy++) {

      for (let xx = 0; xx < w; xx++) {

        const i = (

          (y + yy) * CW + x + xx

        );

        const value = gray[i];

        if (

          value >= mid + 8

          && saturation[i] <= 115

        ) {

          light++;

        }

        if (value <= mid - 8) {

          if (yy < by) {
            top++;
          }

          if (yy >= h - by) {
            bottom++;
          }

          if (xx < bx) {
            left++;
          }

          if (xx >= w - bx) {
            right++;
          }

        }

      }

    }

    const lightShare = light / (w * h);

    if (

      lightShare < 0.10

      || lightShare > 0.65

    ) {

      return;

    }

    if (

      Math.min(

        top / (w * by),

        bottom / (w * by),

        left / (h * bx),

        right / (h * bx)

      ) < 0.55

    ) {

      return;

    }

    const gx = Math.max(

      1,

      Math.floor(w / 15)

    );

    const gy = Math.max(

      1,

      Math.floor(h / 15)

    );

    const a = Math.floor(w / 5);
    const b = Math.floor(h / 5);

    const strips = [

      [
        x + a,
        y - dy,
        x + w - a,
        y - gy
      ],

      [
        x + a,
        y + h + gy,
        x + w - a,
        y + h + dy
      ],

      [
        x - dx,
        y + b,
        x - gx,
        y + h - b
      ],

      [
        x + w + gx,
        y + b,
        x + w + dx,
        y + h - b
      ]

    ];

    const votes = [];

    for (const cid of COLOR_IDS) {

      const bit = COLOR_BITS[cid];

      const shares = strips.map(

        rect => colorShare(rect, bit)

      );

      const average = shares.reduce(

        (a, b) => a + b,

        0

      ) / 4;

      if (

        Math.min(...shares) >= 0.40

        && average >= 0.60

      ) {

        votes.push({

          cid,

          score: average

        });

      }

    }

    votes.sort(

      (a, b) => b.score - a.score

    );

    if (!votes.length) {

      return;

    }

    if (

      votes.length > 1

      && votes[0].score - votes[1].score < 0.12

    ) {

      return;

    }

    const best = votes[0];

    options[best.cid].push({

      score: best.score,

      rect: [
        x,
        y,
        x + w,
        y + h
      ]

    });

  }


  // ==========================================================
  // マーカー位置の重複判定
  // ==========================================================

  function overlapFraction(a, b) {

    const width = Math.max(

      0,

      Math.min(a[2], b[2])
      - Math.max(a[0], b[0])

    );

    const height = Math.max(

      0,

      Math.min(a[3], b[3])
      - Math.max(a[1], b[1])

    );

    const area = width * height;

    const areaA = (

      (a[2] - a[0])

      * (a[3] - a[1])

    );

    const areaB = (

      (b[2] - b[0])

      * (b[3] - b[1])

    );

    return area / Math.max(

      1,

      Math.min(areaA, areaB)

    );

  }


  // ==========================================================
  // 黒い連結領域からマーカーを検出
  // ==========================================================

  function findMarkers() {

    prepareMarkerPixels();

    const options = {

      red: [],

      blue: [],

      green: [],

      yellow: []

    };

    for (const threshold of [65, 90, 115]) {

      visited.fill(0);

      for (let i = 0; i < PIXELS; i++) {

        dark[i] = (

          gray[i] <= threshold

          && saturation[i] <= 135

        ) ? 1 : 0;

      }

      for (let start = 0; start < PIXELS; start++) {

        if (!dark[start] || visited[start]) {

          continue;

        }

        let head = 0;
        let tail = 0;

        queue[tail++] = start;

        visited[start] = 1;

        let minX = CW;
        let minY = H;

        let maxX = 0;
        let maxY = 0;

        while (head < tail) {

          const index = queue[head++];

          const x = index % CW;

          const y = Math.floor(index / CW);

          minX = Math.min(minX, x);
          minY = Math.min(minY, y);

          maxX = Math.max(maxX, x);
          maxY = Math.max(maxY, y);

          for (let dy = -1; dy <= 1; dy++) {

            const ny = y + dy;

            if (ny < 0 || ny >= H) {

              continue;

            }

            for (let dx = -1; dx <= 1; dx++) {

              const nx = x + dx;

              if (

                nx < 0

                || nx >= CW

                || (dx === 0 && dy === 0)

              ) {

                continue;

              }

              const next = ny * CW + nx;

              if (

                dark[next]

                && !visited[next]

              ) {

                visited[next] = 1;

                queue[tail++] = next;

              }

            }

          }

        }

        const width = maxX - minX + 1;
        const height = maxY - minY + 1;

        if (

          width < 15

          || height < 15

          || tail < width * height * 0.12

        ) {

          continue;

        }

        inspectMarker(

          minX,

          minY,

          width,

          height,

          options

        );

      }

    }

    const found = {};

    for (const cid of COLOR_IDS) {

      const choices = options[cid];

      choices.sort(

        (a, b) => b.score - a.score

      );

      const unique = [];

      for (const choice of choices) {

        if (

          !unique.some(rect =>

            overlapFraction(
              choice.rect,
              rect
            ) >= 0.65

          )

        ) {

          unique.push(choice.rect);

        }

      }

      if (unique.length === 1) {

        found[cid] = unique[0];

      }

    }

    const result = {};

    for (const cid of Object.keys(found)) {

      const duplicate = Object.keys(found).some(

        other =>

          other !== cid

          && overlapFraction(

            found[cid],

            found[other]

          ) >= 0.65

      );

      if (!duplicate) {

        result[cid] = found[cid];

      }

    }

    return result;

  }


  // ==========================================================
  // マーカー登録
  // ==========================================================

  let boxes = {};

  let refs = {};

  let anchor = null;

  let lastScan = -Infinity;

  let registerMessage =
    "4まいを カメラに うつしてね";

  function clearRegistry() {

    boxes = {};

    refs = {};

    anchor = null;

    lastScan = -Infinity;

    registerTimer.reset();

    registerMessage =
      "4まいを カメラに うつしてね";

  }


  // ==========================================================
  // マーカーの画像を64×64で取得
  // ==========================================================

  function patch(cid) {

    const rect = boxes[cid];

    if (!rect) {

      return null;

    }

    const [x1, y1, x2, y2] = rect;

    const pc = patchSurface.context;

    pc.imageSmoothingEnabled = true;

    pc.drawImage(

      panel.canvas,

      x1,

      y1,

      x2 - x1,

      y2 - y1,

      0,

      0,

      64,

      64

    );

    const data = pc.getImageData(

      0,

      0,

      64,

      64

    ).data;

    const result = new Float32Array(4096);

    for (

      let i = 0, j = 0;

      i < 4096;

      i++, j += 4

    ) {

      result[i] = (

        data[j] * 0.299

        + data[j + 1] * 0.587

        + data[j + 2] * 0.114

      );

    }

    // 小さなノイズを抑える
    const blurred = result.slice();

    for (let y = 1; y < 63; y++) {

      for (let x = 1; x < 63; x++) {

        const i = y * 64 + x;

        blurred[i] = (

          result[i] * 4

          + result[i - 1] * 2

          + result[i + 1] * 2

          + result[i - 64] * 2

          + result[i + 64] * 2

          + result[i - 65]

          + result[i - 63]

          + result[i + 63]

          + result[i + 65]

        ) / 16;

      }

    }

    return blurred;

  }


  // ==========================================================
  // 登録時の白黒模様を記録
  // ==========================================================

  function createReference(pixels) {

    if (!pixels) {

      return null;

    }

    const histogram = new Uint32Array(256);

    for (const value of pixels) {

      histogram[
        clamp(Math.round(value), 0, 255)
      ]++;

    }

    const low = percentile(

      histogram,

      pixels.length,

      0.15

    );

    const high = percentile(

      histogram,

      pixels.length,

      0.85

    );

    if (high - low < 30) {

      return null;

    }

    const mid = (low + high) / 2;

    const black = [];
    const white = [];

    let blackSum = 0;
    let whiteSum = 0;

    for (let i = 0; i < pixels.length; i++) {

      if (pixels[i] <= mid - 10) {

        black.push(i);

        blackSum += pixels[i];

      }

      if (pixels[i] >= mid + 10) {

        white.push(i);

        whiteSum += pixels[i];

      }

    }

    if (

      black.length < 80

      || white.length < 80

    ) {

      return null;

    }

    const contrast = (

      whiteSum / white.length

      - blackSum / black.length

    );

    if (contrast < 30) {

      return null;

    }

    return {

      black: new Uint16Array(black),

      white: new Uint16Array(white),

      contrast

    };

  }


  // ==========================================================
  // 自動登録
  // ==========================================================

  function autoRegister(now) {

    if (now - lastScan < SCAN_INTERVAL) {

      return false;

    }

    lastScan = now;

    boxes = findMarkers();

    const count = Object.keys(boxes).length;

    if (count !== 4) {

      registerTimer.reset();

      anchor = null;

      const missing = COLOR_IDS

        .filter(cid => !boxes[cid])

        .map(cid => COLORS[cid][0])

        .join("・");

      registerMessage =
        "さがしている色：" + missing;

      return false;

    }

    const temporary = {};

    for (const cid of COLOR_IDS) {

      const reference =
        createReference(patch(cid));

      if (!reference) {

        registerTimer.reset();

        anchor = null;

        registerMessage =
          "白黒のもようを 見せてね";

        return false;

      }

      temporary[cid] = reference;

    }

    let moved = anchor === null;

    if (anchor) {

      for (const cid of COLOR_IDS) {

        const current = boxes[cid];

        const old = anchor[cid];

        const tolerance = Math.max(

          3,

          0.15 * Math.min(

            old[2] - old[0],

            old[3] - old[1]

          )

        );

        if (

          current.some(

            (value, i) =>

              Math.abs(
                value - old[i]
              ) > tolerance

          )

        ) {

          moved = true;

          break;

        }

      }

    }

    if (moved) {

      anchor = {};

      for (const cid of COLOR_IDS) {

        anchor[cid] = [...boxes[cid]];

      }

      registerTimer.reset();

    }

    registerMessage =
      "4まい みつけたよ！ そのまま まってね";

    if (!registerTimer.update(true, now)) {

      return false;

    }

    refs = temporary;

    return true;

  }


  // ==========================================================
  // 今回の重要な変更箇所
  //
  // マーカーの白黒模様の消失を判定する
  //
  // 白色・黒色・色付きの厚紙を想定
  // ==========================================================

  function hiddenRatio(cid) {

    const reference = refs[cid];

    if (!reference) {

      return 0;

    }

    const current = patch(cid);

    if (!current) {

      return 0;

    }

    let blackSum = 0;

    let whiteSum = 0;

    for (const i of reference.black) {

      blackSum += current[i];

    }

    for (const i of reference.white) {

      whiteSum += current[i];

    }

    const currentBlack = (

      blackSum / reference.black.length

    );

    const currentWhite = (

      whiteSum / reference.white.length

    );

    const currentContrast = (

      currentWhite - currentBlack

    );

    const remaining = (

      currentContrast

      / Math.max(
        reference.contrast,
        1
      )

    );

    return clamp(

      1 - remaining,

      0,

      1

    );

  }


  // ==========================================================
  // 正解判定
  //
  // 手・指・手首・人物を一切判定しない
  //
  // 1色問題：指定された1枚が隠れればOK
  // 2色問題：指定された2枚が同時に隠れればOK
  // ==========================================================

  function markersCovered(targets) {

    if (

      !targets

      || targets.length === 0

    ) {

      return false;

    }

    return targets.every(cid => {

      return hiddenRatio(cid) >= COVERED_RATIO;

    });

  }


  // ==========================================================
  // 問題作成
  // ==========================================================

  function makeQuestions() {

    const questions = [];

    for (let i = 0; i < 2; i++) {

      const ids = shuffle(COLOR_IDS);

      questions.push([ids[0]]);

      questions.push([ids[1]]);

      questions.push([
        ids[2],
        ids[3]
      ]);

    }

    return questions;

  }


  // ==========================================================
  // スタート画面
  // ==========================================================

  function drawStart() {

    baseScreen();

    text(
      "色をタッチしよう！",
      300,
      88,
      43
    );

    box([
      35,
      145,
      565,
      248
    ]);

    text(
      "かたより 上で 手をあわせて",
      300,
      179,
      28
    );

    text(
      "1びょう キープ！",
      300,
      220,
      25,
      GREEN
    );

    people(
      300,
      521
    );

    text(
      "プレイヤー①",
      177,
      554,
      19,
      SUB
    );

    text(
      "プレイヤー②",
      423,
      554,
      19,
      SUB
    );

    button(
      START_BTN,
      "うまくできないときは ここをタップ",
      21
    );

    gauge(
      [104, 678, 496, 692],
      highTimer.progress
    );

  }


  // ==========================================================
  // マーカー登録画面
  // ==========================================================

  function drawCalibrate() {

    baseScreen();

    text(
      "マーカーの じどうとうろく",
      300,
      83,
      33
    );

    text(
      `${Object.keys(boxes).length} / 4`,
      300,
      169,
      48,
      GREEN
    );

    text(
      "4色のマーカーを 見せてね",
      300,
      280,
      25
    );

    text(
      registerMessage,
      300,
      367,
      22,
      GREEN
    );

    gauge(
      [85, 444, 515, 464],
      registerTimer.progress
    );

    text(
      "そろったら ゲームが はじまるよ",
      300,
      530,
      25
    );

    text(
      "そのまま まっていてね",
      300,
      590,
      19,
      SUB
    );

    // 登録画面だけ色枠を表示する

    for (const cid of Object.keys(boxes)) {

      const [
        x1,
        y1,
        x2,
        y2
      ] = boxes[cid];

      ctx.save();

      ctx.strokeStyle = COLORS[cid][2];

      ctx.lineWidth = 4;

      ctx.strokeRect(

        LEFT + x1,

        y1,

        x2 - x1,

        y2 - y1

      );

      ctx.restore();

    }

  }


  // ==========================================================
  // 指示カード
  //
  // 「両手」を削除
  // ==========================================================

  function instructionCard() {

    box(

      [12, 324, 588, 557],

      PALE_YELLOW,

      GOLD,

      10,

      28

    );

    text(

      "マーカーを",

      300,

      390,

      69

    );

    ruby(

      [

        ["隠", "かく"],

        ["してね！", ""]

      ],

      300,

      501,

      69,

      21

    );

  }


  // ==========================================================
  // 問題画面
  // ==========================================================

  function drawGame(
    correct = false,
    elapsed = 0
  ) {

    baseScreen();

    const targets = questions[number - 1];

    text(

      `${number} / ${TOTAL} もん`,

      300,

      35,

      24,

      SUB

    );

    box([
      36,
      65,
      564,
      245
    ]);

    const positions = targets.length === 1

      ? [300]

      : [178, 422];

    targets.forEach((cid, i) => {

      const [

        name,

        kana,

        color

      ] = COLORS[cid];

      text(

        kana,

        positions[i],

        105,

        22,

        SUB

      );

      text(

        name,

        positions[i],

        179,

        targets.length === 1 ? 88 : 68,

        color

      );

    });

    if (targets.length === 2) {

      text(

        "と",

        300,

        179,

        30

      );

    }

    if (correct) {

      text(

        "せいかい！",

        300,

        377,

        62,

        GREEN

      );

      text(

        "できたね！",

        300,

        457,

        32

      );

      drawConfetti(

        ctx,

        elapsed,

        LEFT

      );

      if (elapsed >= CORRECT_SECONDS) {

        button(

          NEXT_BTN,

          number === TOTAL

            ? "けっかを みる"

            : "つぎへ",

          30

        );

      }

    } else {

      instructionCard();

      gauge(

        [85, 615, 515, 637],

        answerTimer.progress

      );

    }

    // ゲーム中はカメラ映像に
    // マーカー位置のヒント枠を描画しない

  }


  // ==========================================================
  // プレイヤー交代画面
  // ==========================================================

  function drawSwap() {

    baseScreen();

    text(

      "こうたいしよう！",

      300,

      100,

      42,

      GREEN

    );

    text(

      "プレイヤーを",

      300,

      190,

      33

    );

    text(

      "いれかえてね",

      300,

      245,

      33

    );

    people(

      300,

      505,

      0.90

    );

    button(

      SWAP_BTN,

      "じゅんび OK！",

      29

    );

  }


  // ==========================================================
  // 結果画面
  // ==========================================================

  function drawFinish() {

    baseScreen(false);

    text(

      "ぜんぶ せいかい！",

      600,

      52,

      45,

      GREEN

    );

    PHOTO_BOXES.forEach((rect, i) => {

      box(

        rect,

        CARD,

        INK,

        2

      );

      if (photos[i]) {

        fitPhoto(

          photos[i],

          rect

        );

      }

    });

    text(

      "ふたりで よくできました！",

      600,

      604,

      24

    );

    button(

      FINISH_BTN,

      "もういちど あそぶ",

      26

    );

  }


  // ==========================================================
  // ゲーム状態
  // ==========================================================

  let state = "OFF";

  let number = 1;

  let questions = makeQuestions();

  let correctStart = 0;

  let photoTaken = false;

  let lastPoseCheck = -Infinity;

  let lastPoseValid = false;

  let lastFrameTime = null;

  let lastVideoTime = -1;

  let running = false;


  // ==========================================================
  // ゲーム初期化
  // ==========================================================

  function resetGame() {

    number = 1;

    questions = makeQuestions();

    photos = [];

    photoTaken = false;

    correctStart = 0;

    lastPoseCheck = -Infinity;

    lastPoseValid = false;

    highTimer.reset();

    answerTimer.reset();

    clearRegistry();

    state = "START";

  }

  function startCalibration() {

    highTimer.reset();

    answerTimer.reset();

    clearRegistry();

    state = "CALIBRATE";

  }

  function beginCorrect(now) {

    state = "CORRECT";

    correctStart = now;

    photoTaken = false;

    answerTimer.reset();

    startConfetti();

    correctSound();

  }


  // ==========================================================
  // タップ操作
  // ==========================================================

  game.addEventListener(

    "pointerdown",

    event => {

      event.preventDefault();

      const rect = game.getBoundingClientRect();

      const x = (

        (event.clientX - rect.left)

        * W / rect.width

      );

      const y = (

        (event.clientY - rect.top)

        * H / rect.height

      );

      if (

        audioContext

        && audioContext.state === "suspended"

      ) {

        audioContext.resume().catch(() => {});

      }

      if (state === "START") {

        if (inside(x, y, START_BTN)) {

          startCalibration();

        }

        return;

      }

      if (state === "CORRECT") {

        const elapsed = (

          nowSeconds() - correctStart

        );

        if (

          elapsed < CORRECT_SECONDS

          || !inside(x, y, NEXT_BTN)

        ) {

          return;

        }

        if (number === TOTAL) {

          state = "FINISH";

        } else if (number === SWAP_AFTER) {

          state = "SWAP";

        } else {

          number++;

          answerTimer.reset();

          state = "PLAY";

        }

        return;

      }

      if (state === "SWAP") {

        if (inside(x, y, SWAP_BTN)) {

          number++;

          answerTimer.reset();

          state = "PLAY";

        }

        return;

      }

      if (state === "FINISH") {

        if (inside(x, y, FINISH_BTN)) {

          resetGame();

        }

      }

    },

    {

      passive: false

    }

  );


  // ==========================================================
  // メインループ
  // ==========================================================

  function loop() {

    if (!running) {

      return;

    }

    requestAnimationFrame(loop);

    if (document.hidden) {

      return;

    }

    if (

      video.readyState < 2

      || video.paused

    ) {

      highTimer.reset();

      answerTimer.reset();

      return;

    }

    // カメラの新しいフレームが来た時だけ処理する

    if (video.currentTime === lastVideoTime) {

      return;

    }

    lastVideoTime = video.currentTime;

    if (!captureView()) {

      return;

    }

    const now = nowSeconds();

    if (

      lastFrameTime !== null

      && now - lastFrameTime > 0.8

    ) {

      highTimer.reset();

      answerTimer.reset();

      lastPoseValid = false;

      lastPoseCheck = -Infinity;

      if (state === "CALIBRATE") {

        registerTimer.reset();

        anchor = null;

      }

    }

    lastFrameTime = now;

    switch (state) {

      // ------------------------------------------------------
      // スタート
      // ------------------------------------------------------

      case "START": {

        if (

          poseDetector

          && now - lastPoseCheck >= 0.12

        ) {

          lastPoseCheck = now;

          try {

            const players = playersFromView();

            lastPoseValid = highFive(players);

          } catch (error) {

            console.warn(

              "姿勢検出に失敗しました。",

              error

            );

            lastPoseValid = false;

          }

        }

        const complete = highTimer.update(

          lastPoseValid && !!poseDetector,

          now

        );

        drawStart();

        if (complete) {

          startCalibration();

        }

        break;

      }

      // ------------------------------------------------------
      // マーカー登録
      // ------------------------------------------------------

      case "CALIBRATE": {

        const registered = autoRegister(now);

        drawCalibrate();

        if (registered) {

          answerTimer.reset();

          state = "PLAY";

        }

        break;

      }

      // ------------------------------------------------------
      // 問題
      //
      // ここではMediaPipeを使用しない
      // マーカーの遮蔽だけで判定する
      // ------------------------------------------------------

      case "PLAY": {

        const targets = questions[number - 1];

        const valid = markersCovered(targets);

        const complete = answerTimer.update(

          valid,

          now

        );

        drawGame(false);

        if (complete) {

          beginCorrect(now);

        }

        break;

      }

      // ------------------------------------------------------
      // 正解
      // ------------------------------------------------------

      case "CORRECT": {

        const elapsed = now - correctStart;

        if (

          DOUBLE_QUESTIONS.includes(number)

          && !photoTaken

          && elapsed >= PHOTO_SECONDS

        ) {

          photos.push(

            makePhoto(elapsed)

          );

          photoTaken = true;

        }

        drawGame(

          true,

          elapsed

        );

        break;

      }

      // ------------------------------------------------------
      // プレイヤー交代
      // ------------------------------------------------------

      case "SWAP": {

        drawSwap();

        break;

      }

      // ------------------------------------------------------
      // 結果
      // ------------------------------------------------------

      case "FINISH": {

        drawFinish();

        break;

      }

    }

  }


  // ==========================================================
  // アプリ起動
  // ==========================================================

  cameraStart.addEventListener(

    "click",

    async () => {

      if (running) {

        return;

      }

      cameraStart.disabled = true;

      cameraStatus.textContent =

        "カメラを じゅんびしています…";

      try {

        await initAudio();

        await openCamera();

        resetGame();

        gate.hidden = true;

        running = true;

        // ハイタッチ用モデルはバックグラウンドで読み込む
        // 読み込めなくてもタップでゲーム開始可能

        loadPoseDetector();

        requestAnimationFrame(loop);

      } catch (error) {

        console.error(error);

        if (stream) {

          stream.getTracks().forEach(

            track => track.stop()

          );

          stream = null;

        }

        cameraStatus.textContent =

          "カメラを開始できませんでした。"
          + "カメラの許可とHTTPS接続を確認してください。";

        cameraStart.disabled = false;

      }

    }

  );


  // ==========================================================
  // 画面を離れたときのタイマー停止
  // ==========================================================

  document.addEventListener(

    "visibilitychange",

    () => {

      highTimer.reset();

      answerTimer.reset();

      registerTimer.reset();

      lastPoseValid = false;

      lastPoseCheck = -Infinity;

      lastFrameTime = null;

      if (state === "CALIBRATE") {

        anchor = null;

      }

      if (

        !document.hidden

        && running

        && video.paused

      ) {

        video.play().catch(() => {});

      }

    }

  );


  // ==========================================================
  // キーボードでの再登録
  // ==========================================================

  window.addEventListener(

    "keydown",

    event => {

      if (

        event.key.toLowerCase() === "r"

        && (

          state === "PLAY"

          || state === "CALIBRATE"

        )

      ) {

        startCalibration();

      }

    }

  );


  // ==========================================================
  // 終了処理
  // ==========================================================

  window.addEventListener(

    "pagehide",

    () => {

      running = false;

      if (stream) {

        stream.getTracks().forEach(

          track => track.stop()

        );

        stream = null;

      }

      if (poseDetector) {

        poseDetector.close();

        poseDetector = null;

      }

      if (audioContext) {

        audioContext.close().catch(() => {});

        audioContext = null;

      }

      video.srcObject = null;

      cameraStart.disabled = false;

      cameraStatus.textContent = "";

      gate.hidden = false;

      state = "OFF";

    }

  );


  // ==========================================================
  // 初期画面
  // ==========================================================

  baseScreen(false);

})();

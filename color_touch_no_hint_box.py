import math
import random
import subprocess
import tempfile
import time
import wave

from datetime import datetime
from functools import lru_cache
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

try:
    import mediapipe as mp
    from mediapipe.tasks import python as mp_tasks
    from mediapipe.tasks.python import vision
except ImportError:
    mp = None


# ============================================================
# 設定
# ============================================================

BASE_DIR = Path(__file__).resolve().parent

MODEL = BASE_DIR / "pose_landmarker_lite.task"
SHOT_DIR = BASE_DIR / "screenshots"

WINDOW = "Color Touch Game"

W = 1200
H = 720
LEFT = 600
CAM_W = 600

CAMERA_INDEX = 0
MIRROR = True

TOTAL = 6
SWAP_AFTER = 3
DOUBLE_QUESTIONS = (3, 6)

HIGH_FIVE_SECONDS = 1.0
HIGH_FIVE_DISTANCE = 30
MIN_SEPARATION = 55

SCAN_INTERVAL = 0.20
STABLE_SECONDS = 1.0

# マーカーを隠している必要がある時間
ANSWER_SECONDS = 0.7

# 正解演出の時間
CORRECT_SECONDS = 2.5

# マーカーの模様が失われた割合
COVERED_RATIO = 0.50

# 正解後、記念写真を撮るタイミング
PHOTO_SECONDS = 0.55


# ============================================================
# 色
# ============================================================

BG = (224, 247, 222)
CARD = (247, 255, 241)
INK = (57, 84, 67)
SUB = (90, 118, 97)

WHITE = (255, 255, 255)
GREEN = (34, 133, 74)
GOLD = (255, 196, 0)

PALE_YELLOW = (255, 251, 216)
BUTTON = (255, 255, 246)

COLORS = {
    "red": ("赤", "あか", (225, 57, 61)),
    "blue": ("青", "あお", (45, 111, 220)),
    "green": ("緑", "みどり", (43, 155, 75)),
    "yellow": ("黄", "きいろ", (188, 141, 10)),
}

START_BTN = (70, 596, 530, 658)
NEXT_BTN = (75, 585, 525, 660)
SWAP_BTN = (75, 565, 525, 648)
FINISH_BTN = (365, 635, 835, 703)

PHOTO_BOXES = (
    (2, 102, 598, 581),
    (602, 102, 1198, 581),
)


# ============================================================
# 文字・ボタン・画面描画
# ============================================================

@lru_cache(maxsize=100)
def font(size):

    paths = (
        "/System/Library/Fonts/ヒラギノ丸ゴ ProN W4.ttc",
        "/System/Library/Fonts/ヒラギノ角ゴシック W6.ttc",
        "/System/Library/Fonts/ヒラギノ角ゴシック W3.ttc",
        "/System/Library/Fonts/Supplemental/Arial Unicode.ttf",
        "/Library/Fonts/Arial Unicode.ttf",
        "C:/Windows/Fonts/meiryo.ttc",
        "C:/Windows/Fonts/YuGothM.ttc",
        "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
    )

    for path in paths:
        try:
            return ImageFont.truetype(path, size)
        except OSError:
            continue

    raise RuntimeError(
        "日本語フォントが見つかりません。"
    )


def text(d, label, x, y, size, color=INK):

    if not label:
        return

    f = font(size)

    a, b, c, e = d.textbbox(
        (0, 0),
        label,
        font=f
    )

    d.text(
        (x - (a + c) / 2, y - (b + e) / 2),
        label,
        font=f,
        fill=color
    )


def ruby_line(d, pieces, cx, cy, size, ruby_size):

    widths = [
        d.textlength(word, font=font(size))
        for word, _ in pieces
    ]

    x = cx - sum(widths) / 2

    for (word, reading), width in zip(pieces, widths):

        middle = x + width / 2

        text(d, word, middle, cy, size)

        if reading:
            text(
                d,
                reading,
                middle,
                cy - size * 0.60 - ruby_size * 0.40,
                ruby_size,
                SUB
            )

        x += width


def box(
    d,
    rect,
    fill=CARD,
    outline=INK,
    width=3,
    radius=20
):

    d.rounded_rectangle(
        rect,
        radius=radius,
        fill=fill,
        outline=outline,
        width=width
    )


def button(d, rect, label, size=25):

    box(d, rect, BUTTON)

    x1, y1, x2, y2 = rect

    while (
        size > 14
        and d.textlength(label, font=font(size))
        > x2 - x1 - 24
    ):
        size -= 1

    text(
        d,
        label,
        (x1 + x2) / 2,
        (y1 + y2) / 2,
        size
    )


def inside(x, y, rect):

    x1, y1, x2, y2 = rect

    return x1 <= x <= x2 and y1 <= y <= y2


def gauge(d, rect, progress):

    x1, y1, x2, y2 = rect

    r = (y2 - y1) // 2

    d.rounded_rectangle(
        rect,
        radius=r,
        fill=(188, 218, 187)
    )

    n = int(
        (x2 - x1)
        * min(1.0, max(0.0, progress))
    )

    if n > 0:
        d.rounded_rectangle(
            (x1, y1, x1 + n, y2),
            radius=min(r, n // 2),
            fill=GREEN
        )


# ============================================================
# カメラ表示
# ============================================================

def fit_camera(frame):

    if MIRROR:
        frame = cv2.flip(frame, 1)

    src_h, src_w = frame.shape[:2]

    if src_w * H >= src_h * CAM_W:

        crop_h = src_h
        crop_w = max(
            1,
            min(src_w, round(src_h * CAM_W / H))
        )

    else:

        crop_w = src_w
        crop_h = max(
            1,
            min(src_h, round(src_w * H / CAM_W))
        )

    x = (src_w - crop_w) // 2
    y = (src_h - crop_h) // 2

    view = np.ascontiguousarray(
        frame[y:y + crop_h, x:x + crop_w]
    )

    interpolation = (
        cv2.INTER_AREA
        if crop_w > CAM_W
        else cv2.INTER_LINEAR
    )

    panel = cv2.resize(
        view,
        (CAM_W, H),
        interpolation=interpolation
    )

    return panel, view


def canvas(panel=None):

    im = Image.new("RGB", (W, H), BG)

    if panel is not None:

        rgb = cv2.cvtColor(
            panel,
            cv2.COLOR_BGR2RGB
        )

        im.paste(
            Image.fromarray(rgb),
            (LEFT, 0)
        )

    return im, ImageDraw.Draw(im)


# ============================================================
# プレイヤーのイラスト
# ============================================================

def people(d, cx, bottom, scale=1.0):

    def p(x, y):

        return (
            round(cx + x * scale),
            round(bottom + y * scale)
        )

    for side in (-1, 1):

        hx = 104 * side

        d.ellipse(
            (
                *p(hx - 34, -181),
                *p(hx + 34, -113)
            ),
            fill=CARD,
            outline=INK,
            width=3
        )

        for ex in (-11, 11):

            d.ellipse(
                (
                    *p(hx + ex - 2, -154),
                    *p(hx + ex + 2, -150)
                ),
                fill=INK
            )

        d.arc(
            (
                *p(hx - 13, -149),
                *p(hx + 13, -131)
            ),
            10,
            170,
            fill=INK,
            width=2
        )

        paths = (
            [
                (78, -115),
                (55, -123),
                (30, -160),
                (5, -213)
            ],
            [
                (69, -91),
                (42, -108),
                (18, -148),
                (0, -204)
            ],
            [
                (69, -91),
                (65, -30),
                (69, 0),
                (139, 0),
                (145, -89),
                (130, -116)
            ],
            [
                (137, -108),
                (159, -87),
                (166, -59)
            ]
        )

        for path in paths:

            d.line(
                [
                    p(side * x, y)
                    for x, y in path
                ],
                fill=INK,
                width=3,
                joint="curve"
            )


# ============================================================
# 正解音
# ============================================================

class Sound:

    def __init__(self):

        self.tmp = tempfile.TemporaryDirectory(
            prefix="color_touch_"
        )

        self.path = Path(self.tmp.name) / "correct.wav"

        self.process = None

        rate = 44100
        audio = np.zeros(rate)

        notes = (
            (0.00, 1046.5),
            (0.17, 784),
            (0.48, 1046.5),
            (0.65, 784)
        )

        for start, hz in notes:

            t = np.arange(
                int(rate * 0.27)
            ) / rate

            envelope = (
                np.minimum(t / 0.01, 1)
                * np.exp(-16 * t)
            )

            envelope *= np.clip(
                (0.27 - t) / 0.03,
                0,
                1
            )

            i = int(start * rate)

            audio[i:i + len(t)] += (
                np.sin(2 * np.pi * hz * t)
                * envelope
            )

        pcm = (
            audio
            / max(1, np.max(np.abs(audio)))
            * 11000
        ).astype("<i2")

        with wave.open(str(self.path), "wb") as out:

            out.setnchannels(1)
            out.setsampwidth(2)
            out.setframerate(rate)
            out.writeframes(pcm.tobytes())

    def play(self):

        self.stop()

        try:

            self.process = subprocess.Popen(
                ["/usr/bin/afplay", str(self.path)],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL
            )

        except OSError:

            # macOS以外では音声なしで継続
            pass

    def stop(self):

        if self.process is not None:

            if self.process.poll() is None:
                self.process.terminate()

            self.process.wait()
            self.process = None

    def close(self):

        self.stop()
        self.tmp.cleanup()


# ============================================================
# 紙吹雪
# ============================================================

class Confetti:

    def __init__(self):

        self.bits = []

    def start(self):

        palette = [
            (255, 100, 135),
            GOLD,
            (70, 191, 233),
            (107, 205, 105),
            (177, 124, 229),
            (255, 147, 74)
        ]

        self.bits = [
            (
                random.randrange(CAM_W),
                random.randrange(H),
                random.randrange(100, 230),
                random.randrange(7, 15),
                random.choice(palette)
            )
            for _ in range(85)
        ]

    def shapes(self, elapsed):

        for x0, y0, speed, size, color in self.bits:

            x = (
                x0
                + 15 * math.sin(elapsed * 2 + y0)
            ) % CAM_W

            y = (
                y0
                + speed * elapsed
            ) % (H + 30) - 15

            yield [
                (x, y),
                (x + size, y + 2),
                (x + size - 2, y + size),
                (x - 2, y + size - 2)
            ], color

    def draw_on_screen(self, d, elapsed):

        for points, color in self.shapes(elapsed):

            d.polygon(
                [
                    (LEFT + x, y)
                    for x, y in points
                ],
                fill=color
            )

    def make_photo(self, view, elapsed):

        photo = Image.fromarray(
            cv2.cvtColor(
                view,
                cv2.COLOR_BGR2RGB
            )
        )

        d = ImageDraw.Draw(photo)

        sx = photo.width / CAM_W
        sy = photo.height / H

        for points, color in self.shapes(elapsed):

            d.polygon(
                [
                    (x * sx, y * sy)
                    for x, y in points
                ],
                fill=color
            )

        return photo


# ============================================================
# 記念写真
# ============================================================

def save_photo(photo, number):

    try:

        SHOT_DIR.mkdir(
            parents=True,
            exist_ok=True
        )

        stamp = datetime.now().strftime(
            "%Y%m%d_%H%M%S_%f"
        )

        path = SHOT_DIR / (
            f"question_{number}_{stamp}.png"
        )

        photo.save(path)

        print("記念写真を保存しました：", path)

    except OSError as exc:

        print("写真を保存できませんでした：", exc)


def fit_photo(im, photo, rect):

    x1, y1, x2, y2 = rect

    scale = min(
        (x2 - x1) / photo.width,
        (y2 - y1) / photo.height
    )

    nw = max(1, round(photo.width * scale))
    nh = max(1, round(photo.height * scale))

    preview = photo.resize(
        (nw, nh),
        Image.Resampling.LANCZOS
    )

    im.paste(
        preview,
        (
            x1 + (x2 - x1 - nw) // 2,
            y1 + (y2 - y1 - nh) // 2
        )
    )


# ============================================================
# ハイタッチ判定
# ゲーム開始時だけ使用する
# ============================================================

class Detector:

    def __init__(self):

        if mp is None:

            raise RuntimeError(
                "MediaPipeがインストールされていません。"
            )

        if not MODEL.is_file():

            raise FileNotFoundError(
                f"姿勢推定モデルがありません：{MODEL}"
            )

        options = vision.PoseLandmarkerOptions(
            base_options=mp_tasks.BaseOptions(
                model_asset_path=str(MODEL)
            ),
            running_mode=vision.RunningMode.IMAGE,
            num_poses=2,
            min_pose_detection_confidence=0.35,
            min_pose_presence_confidence=0.35
        )

        self.model = (
            vision.PoseLandmarker.create_from_options(
                options
            )
        )

    def detect(self, view):

        rgb = cv2.cvtColor(
            view,
            cv2.COLOR_BGR2RGB
        )

        result = self.model.detect(
            mp.Image(
                image_format=mp.ImageFormat.SRGB,
                data=rgb
            )
        )

        players = []

        for pose in result.pose_landmarks:

            def point(i, threshold=0.25):

                p = pose[i]

                if not (
                    0 <= p.x < 1
                    and 0 <= p.y < 1
                ):
                    return None

                if any(
                    v is not None and v < threshold
                    for v in (
                        p.visibility,
                        p.presence
                    )
                ):
                    return None

                return (
                    p.x * CAM_W,
                    p.y * H
                )

            a = point(11, 0.30)
            b = point(12, 0.30)

            if a is None or b is None:
                continue

            center = (
                (a[0] + b[0]) / 2,
                (a[1] + b[1]) / 2
            )

            hands = []

            for i in (
                15, 16, 17, 18,
                19, 20, 21, 22
            ):

                p = point(i)

                if p is not None:
                    hands.append(p)

            players.append({
                "center": center,
                "hands": hands
            })

        return sorted(
            players,
            key=lambda p: p["center"][0]
        )

    def close(self):

        self.model.close()


def high_five(players):

    if len(players) != 2:
        return False

    left, right = players

    if math.dist(
        left["center"],
        right["center"]
    ) < MIN_SEPARATION:

        return False

    lx, ly = left["center"]
    rx, ry = right["center"]

    gap = rx - lx

    rise = max(18, gap * 0.08)

    def raised(player, shoulder_y):

        return [
            (x, y)
            for x, y in player["hands"]
            if lx + gap * 0.15 <= x <= rx - gap * 0.15
            and y <= shoulder_y - rise
        ]

    return any(
        math.dist(a, b) <= HIGH_FIVE_DISTANCE
        for a in raised(left, ly)
        for b in raised(right, ry)
    )


# ============================================================
# タイマー
# ============================================================

class Timer:

    def __init__(self, seconds):

        self.seconds = seconds
        self.reset()

    def reset(self):

        self.start = None
        self.progress = 0.0

    def update(self, valid, now):

        if not valid:

            self.reset()
            return False

        if self.start is None:
            self.start = now

        self.progress = min(
            1.0,
            (now - self.start) / self.seconds
        )

        return self.progress >= 1.0


# ============================================================
# マーカー検出
# ============================================================

def overlap_fraction(a, b):

    x, y, r, s = a
    p, q, u, v = b

    area = (
        max(0, min(r, u) - max(x, p))
        * max(0, min(s, v) - max(y, q))
    )

    return area / max(
        1,
        min(
            (r - x) * (s - y),
            (u - p) * (v - q)
        )
    )


def find_markers(frame):

    gray = cv2.cvtColor(
        frame,
        cv2.COLOR_BGR2GRAY
    )

    hsv = cv2.cvtColor(
        frame,
        cv2.COLOR_BGR2HSV
    )

    hue, sat, val = cv2.split(hsv)

    height, width = gray.shape

    usable = (
        (sat >= 45)
        & (val >= 42)
    )

    masks = {
        "red": usable & (
            (hue <= 14) | (hue >= 160)
        ),

        "yellow": usable & (
            (hue >= 15) & (hue <= 42)
        ),

        "green": usable & (
            (hue >= 36) & (hue <= 94)
        ),

        "blue": usable & (
            (hue >= 87) & (hue <= 145)
        )
    }

    options = {
        cid: []
        for cid in COLORS
    }

    kernel = np.ones(
        (3, 3),
        np.uint8
    )

    for threshold in (65, 90, 115):

        dark = np.uint8(
            (gray <= threshold)
            & (sat <= 135)
        ) * 255

        dark = cv2.morphologyEx(
            dark,
            cv2.MORPH_CLOSE,
            kernel
        )

        contours, _ = cv2.findContours(
            dark,
            cv2.RETR_LIST,
            cv2.CHAIN_APPROX_SIMPLE
        )

        for contour in contours:

            x, y, w, h = cv2.boundingRect(
                contour
            )

            if min(w, h) < 15:
                continue

            if not 0.65 <= w / h <= 1.55:
                continue

            if w * h > 0.10 * width * height:
                continue

            if cv2.contourArea(contour) < 0.60 * w * h:
                continue

            g = gray[y:y+h, x:x+w]
            s = sat[y:y+h, x:x+w]

            low, high = np.percentile(
                g,
                [20, 88]
            )

            if high - low < 42:
                continue

            mid = (low + high) / 2

            light = (
                (g >= mid + 8)
                & (s <= 115)
            )

            if not 0.10 <= light.mean() <= 0.65:
                continue

            bx = max(2, round(w * 0.12))
            by = max(2, round(h * 0.12))

            edge = g <= mid - 8

            borders = (
                edge[:by, :],
                edge[-by:, :],
                edge[:, :bx],
                edge[:, -bx:]
            )

            if min(
                part.mean()
                for part in borders
            ) < 0.55:

                continue

            dx = max(3, round(w * 0.32))
            dy = max(3, round(h * 0.32))

            gx = max(1, w // 15)
            gy = max(1, h // 15)

            if (
                x < dx
                or y < dy
                or x + w + dx > width
                or y + h + dy > height
            ):
                continue

            a = w // 5
            b = h // 5

            strips = (
                (
                    slice(y-dy, y-gy),
                    slice(x+a, x+w-a)
                ),
                (
                    slice(y+h+gy, y+h+dy),
                    slice(x+a, x+w-a)
                ),
                (
                    slice(y+b, y+h-b),
                    slice(x-dx, x-gx)
                ),
                (
                    slice(y+b, y+h-b),
                    slice(x+w+gx, x+w+dx)
                )
            )

            votes = []

            for cid, mask in masks.items():

                shares = [
                    float(mask[part].mean())
                    for part in strips
                ]

                avg = sum(shares) / 4

                if (
                    min(shares) >= 0.40
                    and avg >= 0.60
                ):

                    votes.append((avg, cid))

            votes.sort(reverse=True)

            if not votes:
                continue

            if (
                len(votes) > 1
                and votes[0][0] - votes[1][0] < 0.12
            ):
                continue

            score, cid = votes[0]

            options[cid].append(
                (
                    score,
                    (x, y, x+w, y+h)
                )
            )

    found = {}

    for cid, choices in options.items():

        unique = []

        for _, rect in sorted(
            choices,
            reverse=True
        ):

            if not any(
                overlap_fraction(rect, other) >= 0.65
                for other in unique
            ):

                unique.append(rect)

        if len(unique) == 1:

            found[cid] = unique[0]

    return {
        cid: rect
        for cid, rect in found.items()
        if not any(
            overlap_fraction(rect, other) >= 0.65
            for key, other in found.items()
            if key != cid
        )
    }


# ============================================================
# マーカー自動登録
# ============================================================

class Registry:

    def __init__(self):

        self.clear()

    def clear(self):

        self.boxes = {}
        self.refs = {}

        self.anchor = None
        self.last_scan = None

        self.timer = Timer(STABLE_SECONDS)

        self.message = (
            "4まいを カメラに うつしてね"
        )

    def interrupt(self):

        self.anchor = None
        self.last_scan = None

        self.timer.reset()

    def patch(self, frame, cid):

        if cid not in self.boxes:
            return None

        x1, y1, x2, y2 = self.boxes[cid]

        roi = frame[y1:y2, x1:x2]

        if not roi.size:
            return None

        gray = cv2.cvtColor(
            roi,
            cv2.COLOR_BGR2GRAY
        )

        small = cv2.resize(
            gray,
            (64, 64),
            interpolation=cv2.INTER_AREA
        )

        return cv2.GaussianBlur(
            small,
            (3, 3),
            0
        ).astype(np.float32)

    def auto_register(self, frame, now):

        if (
            self.last_scan is not None
            and now - self.last_scan < SCAN_INTERVAL
        ):
            return False

        self.last_scan = now

        self.boxes = find_markers(frame)

        if len(self.boxes) != len(COLORS):

            self.anchor = None
            self.timer.reset()

            missing = "・".join(
                COLORS[c][0]
                for c in COLORS
                if c not in self.boxes
            )

            self.message = (
                "さがしている色：" + missing
            )

            return False

        refs = {}

        for cid in COLORS:

            patch = self.patch(frame, cid)

            if patch is None:
                continue

            lo, hi = np.percentile(
                patch,
                [15, 85]
            )

            if hi - lo < 30:
                continue

            mid = (lo + hi) / 2

            black = patch <= mid - 10
            white = patch >= mid + 10

            if (
                np.count_nonzero(black) < 80
                or np.count_nonzero(white) < 80
            ):
                continue

            contrast = float(
                patch[white].mean()
                - patch[black].mean()
            )

            if contrast < 30:
                continue

            refs[cid] = {
                "patch": patch.copy(),
                "black": black,
                "white": white,
                "contrast": contrast
            }

        if len(refs) != len(COLORS):

            self.anchor = None
            self.timer.reset()

            self.message = (
                "白黒のもようを 見せてね"
            )

            return False

        moved = self.anchor is None

        if not moved:

            for cid, rect in self.boxes.items():

                old = self.anchor[cid]

                tol = max(
                    3,
                    0.15 * min(
                        old[2] - old[0],
                        old[3] - old[1]
                    )
                )

                if max(
                    abs(a - b)
                    for a, b in zip(rect, old)
                ) > tol:

                    moved = True
                    break

        if moved:

            self.anchor = self.boxes.copy()
            self.timer.reset()

        self.message = (
            "4まい みつけたよ！ そのまま まってね"
        )

        if not self.timer.update(True, now):
            return False

        self.refs = refs

        return True

    # ========================================================
    # 今回の重要な変更箇所
    # 白黒模様が失われた割合を計算する
    # ========================================================

    def hidden(self, frame, cid):

        if cid not in self.refs:
            return 0.0

        current = self.patch(frame, cid)

        if current is None:
            return 0.0

        ref = self.refs[cid]

        black = ref["black"]
        white = ref["white"]

        original_contrast = ref["contrast"]

        current_black = float(
            current[black].mean()
        )

        current_white = float(
            current[white].mean()
        )

        current_contrast = (
            current_white - current_black
        )

        remaining = (
            current_contrast
            / max(original_contrast, 1.0)
        )

        hidden_ratio = 1.0 - remaining

        return float(
            np.clip(
                hidden_ratio,
                0.0,
                1.0
            )
        )


# ============================================================
# 正解判定
#
# 手・腕・指・人物の位置は使用しない
# 指定されたマーカーの遮蔽だけで判定する
# ============================================================

def markers_covered(reg, panel, targets):

    if not targets:
        return False

    return all(
        reg.hidden(panel, cid) >= COVERED_RATIO
        for cid in targets
    )


# ============================================================
# 出題データ
# ============================================================

def make_questions():

    questions = []

    for _ in range(2):

        ids = list(COLORS.keys())

        random.shuffle(ids)

        questions.append([ids[0]])
        questions.append([ids[1]])
        questions.append([ids[2], ids[3]])

    return questions


# ============================================================
# スタート画面
# ============================================================

def start_screen(panel, progress):

    im, d = canvas(panel)

    text(
        d,
        "色をタッチしよう！",
        300, 88, 43
    )

    box(d, (35, 145, 565, 248))

    text(
        d,
        "かたより 上で 手をあわせて",
        300, 179, 28
    )

    text(
        d,
        "1びょう キープ！",
        300, 220, 25, GREEN
    )

    people(d, 300, 521)

    text(
        d,
        "プレイヤー①",
        177, 554, 19, SUB
    )

    text(
        d,
        "プレイヤー②",
        423, 554, 19, SUB
    )

    button(
        d,
        START_BTN,
        "うまくできないときは ここをタップ",
        21
    )

    gauge(
        d,
        (104, 678, 496, 692),
        progress
    )

    return im


# ============================================================
# マーカー登録画面
# ============================================================

def calibrate_screen(panel, reg):

    im, d = canvas(panel)

    text(
        d,
        "マーカーの じどうとうろく",
        300, 83, 33
    )

    text(
        d,
        f"{len(reg.boxes)} / 4",
        300, 169, 48, GREEN
    )

    text(
        d,
        "4色のマーカーを 見せてね",
        300, 280, 25
    )

    text(
        d,
        reg.message,
        300, 367, 22, GREEN
    )

    gauge(
        d,
        (85, 444, 515, 464),
        reg.timer.progress
    )

    text(
        d,
        "そろったら ゲームが はじまるよ",
        300, 530, 25
    )

    text(
        d,
        "そのまま まっていてね",
        300, 590, 19, SUB
    )

    # 登録中だけマーカー位置を表示する
    for cid, rect in reg.boxes.items():

        x1, y1, x2, y2 = rect

        d.rectangle(
            (
                LEFT + x1,
                y1,
                LEFT + x2,
                y2
            ),
            outline=COLORS[cid][2],
            width=4
        )

    return im


# ============================================================
# 指示カード
# 「両手」の表示を削除
# ============================================================

def instruction_card(d):

    box(
        d,
        (12, 324, 588, 557),
        PALE_YELLOW,
        GOLD,
        width=10,
        radius=28
    )

    text(
        d,
        "マーカーを",
        300, 390, 69
    )

    ruby_line(
        d,
        [
            ("隠", "かく"),
            ("してね！", "")
        ],
        300, 501, 69, 21
    )


# ============================================================
# 問題画面
# ============================================================

def game_screen(
    panel,
    number,
    targets,
    progress=0,
    correct=False,
    elapsed=0,
    confetti=None,
    next_button=False
):

    im, d = canvas(panel)

    text(
        d,
        f"{number} / {TOTAL} もん",
        300, 35, 24, SUB
    )

    box(
        d,
        (36, 65, 564, 245)
    )

    positions = (
        (300,)
        if len(targets) == 1
        else (178, 422)
    )

    for x, cid in zip(positions, targets):

        name, kana, color = COLORS[cid]

        text(
            d,
            kana,
            x, 105, 22, SUB
        )

        text(
            d,
            name,
            x, 179,
            88 if len(targets) == 1 else 68,
            color
        )

    if len(targets) == 2:

        text(
            d,
            "と",
            300, 179, 30
        )

    if correct:

        text(
            d,
            "せいかい！",
            300, 377, 62, GREEN
        )

        text(
            d,
            "できたね！",
            300, 457, 32
        )

        if confetti is not None:

            confetti.draw_on_screen(
                d,
                elapsed
            )

        if next_button:

            label = (
                "けっかを みる"
                if number == TOTAL
                else "つぎへ"
            )

            button(
                d,
                NEXT_BTN,
                label,
                30
            )

    else:

        instruction_card(d)

        gauge(
            d,
            (85, 615, 515, 637),
            progress
        )

    # ゲーム中はカメラ映像にヒント枠を描かない

    return im


# ============================================================
# プレイヤー交代画面
# ============================================================

def swap_screen(panel):

    im, d = canvas(panel)

    text(
        d,
        "こうたいしよう！",
        300, 100, 42, GREEN
    )

    text(
        d,
        "プレイヤーを",
        300, 190, 33
    )

    text(
        d,
        "いれかえてね",
        300, 245, 33
    )

    people(d, 300, 505, 0.90)

    button(
        d,
        SWAP_BTN,
        "じゅんび OK！",
        29
    )

    return im


# ============================================================
# 結果画面
# ============================================================

def finish_screen(photos):

    im, d = canvas()

    text(
        d,
        "ぜんぶ せいかい！",
        600, 52, 45, GREEN
    )

    for i, rect in enumerate(PHOTO_BOXES):

        box(
            d,
            rect,
            CARD,
            INK,
            width=2
        )

        if i < len(photos):

            fit_photo(
                im,
                photos[i],
                rect
            )

    text(
        d,
        "ふたりで よくできました！",
        600, 604, 24
    )

    button(
        d,
        FINISH_BTN,
        "もういちど あそぶ",
        26
    )

    return im


# ============================================================
# メインゲーム
# ============================================================

def main():

    cap = cv2.VideoCapture(
        CAMERA_INDEX
    )

    if not cap.isOpened():

        raise RuntimeError(
            "カメラを開けませんでした。"
        )

    cap.set(
        cv2.CAP_PROP_FRAME_WIDTH,
        1280
    )

    cap.set(
        cv2.CAP_PROP_FRAME_HEIGHT,
        720
    )

    cv2.namedWindow(
        WINDOW,
        cv2.WINDOW_NORMAL
    )

    cv2.resizeWindow(
        WINDOW,
        W,
        H
    )

    clicks = []

    def on_mouse(event, x, y, flags, param):

        if event == cv2.EVENT_LBUTTONDOWN:

            clicks.append((x, y))

    cv2.setMouseCallback(
        WINDOW,
        on_mouse
    )

    detector = None

    try:

        detector = Detector()

    except Exception as exc:

        print(
            "ハイタッチ判定を利用できません：",
            exc
        )

        print(
            "画面のボタンから開始できます。"
        )

    sound = Sound()
    confetti = Confetti()
    reg = Registry()

    high_timer = Timer(HIGH_FIVE_SECONDS)
    answer_timer = Timer(ANSWER_SECONDS)

    state = "START"

    questions = make_questions()

    number = 1

    photos = []

    correct_start = 0.0

    photo_taken = False

    previous_frame_time = None

    try:

        while True:

            ok, frame = cap.read()

            if not ok:

                print(
                    "カメラ映像を取得できませんでした。"
                )

                break

            panel, view = fit_camera(frame)

            now = time.monotonic()

            if (
                previous_frame_time is not None
                and now - previous_frame_time > 0.8
            ):

                answer_timer.reset()
                high_timer.reset()

                if state == "CALIBRATE":
                    reg.interrupt()

            previous_frame_time = now

            click = (
                clicks[-1]
                if clicks
                else None
            )

            clicks.clear()

            def tapped(rect):

                return (
                    click is not None
                    and inside(
                        click[0],
                        click[1],
                        rect
                    )
                )

            targets = questions[number - 1]

            # =================================================
            # スタート
            # =================================================

            if state == "START":

                valid = False

                if detector is not None:

                    try:

                        players = detector.detect(
                            view
                        )

                        valid = high_five(
                            players
                        )

                    except Exception as exc:

                        print(
                            "姿勢検出エラー：",
                            exc
                        )

                        detector.close()
                        detector = None

                started = high_timer.update(
                    valid,
                    now
                )

                im = start_screen(
                    panel,
                    high_timer.progress
                )

                if started or tapped(START_BTN):

                    reg.clear()

                    state = "CALIBRATE"

            # =================================================
            # マーカー自動登録
            # =================================================

            elif state == "CALIBRATE":

                registered = reg.auto_register(
                    panel,
                    now
                )

                im = calibrate_screen(
                    panel,
                    reg
                )

                if registered:

                    answer_timer.reset()

                    state = "PLAY"

            # =================================================
            # 問題
            #
            # MediaPipeの人物・手の判定は一切使用しない
            # =================================================

            elif state == "PLAY":

                valid = markers_covered(
                    reg,
                    panel,
                    targets
                )

                complete = answer_timer.update(
                    valid,
                    now
                )

                im = game_screen(
                    panel,
                    number,
                    targets,
                    progress=answer_timer.progress
                )

                if complete:

                    state = "CORRECT"

                    correct_start = now

                    photo_taken = False

                    confetti.start()

                    sound.play()

                    answer_timer.reset()

            # =================================================
            # 正解
            # =================================================

            elif state == "CORRECT":

                elapsed = now - correct_start

                if (
                    number in DOUBLE_QUESTIONS
                    and not photo_taken
                    and elapsed >= PHOTO_SECONDS
                ):

                    photo = confetti.make_photo(
                        view,
                        elapsed
                    )

                    photos.append(photo)

                    save_photo(
                        photo,
                        number
                    )

                    photo_taken = True

                ready = (
                    elapsed >= CORRECT_SECONDS
                )

                im = game_screen(
                    panel,
                    number,
                    targets,
                    correct=True,
                    elapsed=elapsed,
                    confetti=confetti,
                    next_button=ready
                )

                if ready and tapped(NEXT_BTN):

                    if number == TOTAL:

                        state = "FINISH"

                    elif number == SWAP_AFTER:

                        state = "SWAP"

                    else:

                        number += 1

                        answer_timer.reset()

                        state = "PLAY"

            # =================================================
            # 交代
            # =================================================

            elif state == "SWAP":

                im = swap_screen(panel)

                if tapped(SWAP_BTN):

                    number += 1

                    answer_timer.reset()

                    state = "PLAY"

            # =================================================
            # 結果
            # =================================================

            elif state == "FINISH":

                im = finish_screen(photos)

                if tapped(FINISH_BTN):

                    questions = make_questions()

                    photos = []

                    number = 1

                    reg.clear()

                    high_timer.reset()
                    answer_timer.reset()

                    state = "START"

            # =================================================
            # 表示
            # =================================================

            output = cv2.cvtColor(
                np.asarray(im),
                cv2.COLOR_RGB2BGR
            )

            cv2.imshow(
                WINDOW,
                output
            )

            key = cv2.waitKey(1) & 0xFF

            # Esc または Q で終了
            if key in (27, ord("q")):

                break

            # R で現在の問題を維持したまま再登録
            if (
                key == ord("r")
                and state in (
                    "PLAY",
                    "CALIBRATE"
                )
            ):

                reg.clear()

                answer_timer.reset()

                state = "CALIBRATE"

            if cv2.getWindowProperty(
                WINDOW,
                cv2.WND_PROP_VISIBLE
            ) < 1:

                break

    finally:

        cap.release()

        if detector is not None:
            detector.close()

        sound.close()

        cv2.destroyAllWindows()


# ============================================================
# 実行
# ============================================================

if __name__ == "__main__":

    main()

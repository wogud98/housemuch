"""재리 모자별 그림 자르기(specs/002 Q1·Q7). 사용자가 만든 시트 → frontend/public/assistant/hats/<모자>/<그림>.webp
+ 화면 크기 표 frontend/src/lib/jaeriHats.json.

실행(저장소 루트): uv run --with pillow --with numpy --with scipy python scripts/jaeri/cut_hats.py [시트 폴더]
- 시트 폴더(기본 build/jaeri-sprites): others_<모자>.png(그루밍 3·꼬리 3·통통 4), walk_<모자>.png(걷기 4),
  others2_<모자1>_<모자2>_….png(줄마다 모자 하나: 자는·생각하는·인사하는). 흰 바탕, 그림 아래에 이름표 글자.
- 수박(melon)은 지금 그림(public/assistant/*.webp)을 그대로 쓴다. 크기는 그 그림을 기준으로 맞춘다.
- 바탕: 테두리에서 이어진 밝은 색만 지운다(고양이 안쪽의 흰 털은 남김).
- 한 동작(그루밍·꼬리·통통·걷기) 안의 그림은 같은 캔버스에 발(아래)과 몸통 가운데를 맞춰 놓는다(바꿔 그릴 때 흔들리지 않게).
- 크기: 화면 크기(css px) = 그림 px × 배율. 배율은 같은 시트 묶음끼리 같고, 모자 없는 basic이 지금 수박 그림과 같은 크기로 보이게 정한다.
"""

import json
import re
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = Path(__file__).resolve().parents[2]
SHEETS = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "build" / "jaeri-sprites"
OUT = ROOT / "frontend" / "public" / "assistant" / "hats"
MANIFEST = ROOT / "frontend" / "src" / "lib" / "jaeriHats.json"
CURRENT = ROOT / "frontend" / "public" / "assistant"

HATS = ["basic", "cap", "sunvisor", "rabbit", "santa", "fedora", "witch", "devil"]
SHEET_NAME = {"devil": "evil"}  # 시트 파일 이름이 다른 모자(evil = 악마 모자 devil)
OTHERS = ["groom_1", "groom_2", "groom_3", "tail_1", "tail_2", "tail_3",
          "chubby_1", "chubby_tail_1", "chubby_tail_2", "chubby_tail_3"]  # fmt: skip
WALK = ["walk_1", "walk_2", "walk_3", "walk_4"]
POSES = ["sleep", "think", "wave"]  # 시트 이름표는 hello
GROUPS = [OTHERS[0:3], OTHERS[3:6], OTHERS[6:10], WALK]
SPRITE_SCALE = 110 / 320  # lib/jaeriAntics.ts SPRITE_SCALE(지금 수박 그림 px → 화면 px)
# 지금 수박 자세 그림이 화면에 보이는 크기(JaeriAssistant: 생각·인사 96×110, 잠 150×62 상자에 맞춤)
POSE_BOX = {"sleep": (150, 62), "think": (96, 110), "wave": (96, 110)}


def foreground(path: Path) -> np.ndarray:
    """RGBA 배열(바탕 투명). 바탕 = 테두리에서 이어진 밝은 색 + 꼬리와 몸 사이에 갇힌 순백(무채색, 평균 247 이상).
    산타 모자 털(평균 239)·토끼 모자(분홍빛)·발바닥(따뜻한 색)은 남는다(2026-11-28 색 값 확인)."""
    rgb = np.array(Image.open(path).convert("RGB"))
    light = rgb.min(axis=2) > 200
    lab, n = ndimage.label(light)
    edge = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    bg = np.isin(lab, list(edge))
    for i in range(1, n + 1):
        if i in edge:
            continue
        m = lab == i
        area = int(m.sum())
        mean = rgb[m].mean(axis=0)
        # 큰 영역은 평균 247 이상, 작은 영역(앞발 옆 틈 등)은 더 엄격하게 250 이상
        if area >= 20 and mean.max() - mean.min() < 5 and mean.min() >= (247 if area >= 100 else 250):
            bg |= m
    alpha = np.where(bg, 0, 255).astype(np.uint8)
    return np.dstack([rgb, alpha])


def sprites(rgba: np.ndarray, count: int) -> list[np.ndarray]:
    """큰 덩어리(그림) count개를 줄·칸 순서로. 그림 둘레의 작은 조각(수염 등)은 붙이고 이름표 글자는 뺀다."""
    fg = rgba[:, :, 3] > 0
    lab, n = ndimage.label(fg)
    objs = ndimage.find_objects(lab)
    sizes = ndimage.sum(fg, lab, range(1, n + 1))
    big = [i for i in range(n) if sizes[i] > 4000]
    if len(big) != count:
        raise SystemExit(f"그림 {count}개를 찾아야 하는데 {len(big)}개")
    # 줄로 묶기: 세로 가운데가 줄 평균에서 그림 높이 절반 넘게 떨어지면 다음 줄(줄 안에서는 왼쪽부터)
    cy = {i: (objs[i][0].start + objs[i][0].stop) / 2 for i in big}
    half = float(np.median([objs[i][0].stop - objs[i][0].start for i in big])) / 2
    rows: list[list[int]] = []
    for i in sorted(big, key=lambda i: cy[i]):
        if rows and abs(cy[i] - np.mean([cy[j] for j in rows[-1]])) <= half:
            rows[-1].append(i)
        else:
            rows.append([i])
    big = [i for row in rows for i in sorted(row, key=lambda i: objs[i][1].start)]
    out = []
    for i in big:
        ys, xs = objs[i]
        keep = lab == i + 1
        height = ys.stop - ys.start
        label_top = None
        for j in range(n):  # 그림 상자 안의 작은 조각(수염 등). 아래쪽의 검은 조각은 이름표 글자라 뺀다
            if j != i and sizes[j] <= 4000:
                yj, xj = objs[j]
                inside = yj.start >= ys.start - 4 and yj.stop <= ys.stop + 2 and xj.start >= xs.start - 6 and xj.stop <= xs.stop + 6
                piece = lab == j + 1
                # 이름표 글자: 아래쪽의 어둡고 무채색인 조각(가장자리가 흐려 회색이라 평균 150까지)
                color = rgba[piece][:, :3].astype(int).mean(axis=0)
                label = yj.start > ys.start + height * 0.7 and color.mean() < 150 and color.max() - color.min() < 25
                if inside and not label:
                    keep |= piece
                if inside and label:
                    label_top = yj.start if label_top is None else min(label_top, yj.start)
        if label_top is not None:
            # 고양이 외곽선에 붙어 한 덩어리가 된 글자: 이름표 줄 아래의 어둡고 무채색인 픽셀(글자색)을 지운다
            # (고양이 외곽선은 갈색 기운이 있어 남는다)
            c = rgba[:, :, :3].astype(int)
            text = (c.mean(axis=2) < 215) & (c.max(axis=2) - c.min(axis=2) < 20)  # 글자 가장자리의 옅은 회색까지
            text[: max(label_top - 2, 0)] = False
            keep &= ~text
        sub = rgba[ys.start - 4 if ys.start >= 4 else 0 : ys.stop + 2, max(xs.start - 6, 0) : xs.stop + 6].copy()
        mask = keep[ys.start - 4 if ys.start >= 4 else 0 : ys.stop + 2, max(xs.start - 6, 0) : xs.stop + 6]
        sub[:, :, 3] = np.where(mask, sub[:, :, 3], 0)
        rows, cols = np.nonzero(sub[:, :, 3])
        out.append(sub[rows.min() : rows.max() + 1, cols.min() : cols.max() + 1])
    return out


def body_center(img: np.ndarray) -> float:
    """아래 40%(몸통·발) 가로 가운데: 머리·모자·꼬리 끝이 움직여도 몸은 그대로라 맞추는 기준."""
    a = img[:, :, 3] > 0
    low = a[int(a.shape[0] * 0.6) :]
    cols = np.nonzero(low.any(axis=0))[0]
    return float((cols.min() + cols.max()) / 2)


def body_width(img: np.ndarray) -> int:
    a = img[:, :, 3] > 0
    cols = np.nonzero(a[int(a.shape[0] * 0.6) :].any(axis=0))[0]
    return int(cols.max() - cols.min() + 1)


def on_canvas(frames: list[np.ndarray]) -> list[np.ndarray]:
    """같은 동작의 그림을 한 캔버스에: 아래(발)와 몸통 가운데를 맞춘다."""
    centers = [body_center(f) for f in frames]
    c = max(centers)
    right = max(f.shape[1] - ce for f, ce in zip(frames, centers))
    w, h = int(np.ceil(c + right)), max(f.shape[0] for f in frames)
    out = []
    for f, ce in zip(frames, centers):
        canvas = np.zeros((h, w, 4), np.uint8)
        x, y = int(round(c - ce)), h - f.shape[0]
        canvas[y : y + f.shape[0], x : x + f.shape[1]] = f
        out.append(canvas)
    return out


def current_width(name: str) -> int:
    im = Image.open(CURRENT / f"{name}.webp").getchannel("A")
    box = im.getbbox()
    assert box is not None
    return box[2] - box[0]


def save(img: np.ndarray, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    # 손실 압축(그림 한 장 수십 KB → 수 KB). 투명도는 그대로
    Image.fromarray(img, "RGBA").save(path, "WEBP", quality=90, alpha_quality=100, method=6)


def main() -> None:
    def sheet(h: str) -> str:
        return SHEET_NAME.get(h, h)

    others = {h: sprites(foreground(SHEETS / f"others_{sheet(h)}.png"), 10) for h in HATS}
    walk = {}
    for h in HATS:
        p = SHEETS / f"walk_{sheet(h)}.png"
        walk[h] = sprites(foreground(p if p.exists() else SHEETS / f"walk_{sheet(h)}.jpeg"), 4)
    poses: dict[str, list[np.ndarray]] = {}
    for sheet in sorted(SHEETS.glob("others2_*.png")):
        names = re.sub(r"^others2_|\.png$", "", sheet.name).split("_")
        frames = sprites(foreground(sheet), 3 * len(names))
        by_sheet = {SHEET_NAME.get(h, h): h for h in HATS}
        for k, name in enumerate(names):
            if name in by_sheet:
                poses[by_sheet[name]] = frames[3 * k : 3 * k + 3]

    # 배율: basic의 몸통 너비가 지금 수박 그림과 같게(그루밍·꼬리 중앙값, 걷기, 자세마다)
    b = dict(zip(OTHERS, others["basic"]))
    f_others = float(np.median([current_width(n) / b[n].shape[1] for n in OTHERS[0:6]]))
    f_walk = current_width("walk_1") / walk["basic"][0].shape[1]
    f_pose = {}
    for k, pose in enumerate(POSES):
        cur = Image.open(CURRENT / f"{pose}.webp")
        bw, bh = POSE_BOX[pose]
        shown = cur.width * min(bw / cur.width, bh / cur.height)  # 지금 화면에 보이는 너비
        f_pose[pose] = shown / poses["basic"][k].shape[1]

    manifest: dict[str, dict[str, list[float]]] = {}
    for h in HATS:
        # 모자마다 몸통 너비로 아주 작은 크기 차이를 맞춘다(시트마다 그린 크기가 조금 다를 수 있음)
        corr = body_width(dict(zip(OTHERS, others["basic"]))["tail_1"]) / body_width(dict(zip(OTHERS, others[h]))["tail_1"])
        corr = corr if abs(corr - 1) > 0.04 else 1.0
        sizes: dict[str, list[float]] = {}
        frames = dict(zip(OTHERS, others[h])) | dict(zip(WALK, walk[h]))
        for group in GROUPS:
            placed = on_canvas([frames[n] for n in group])
            scale = (f_walk if group is WALK else f_others) * SPRITE_SCALE * corr
            for n, img in zip(group, placed):
                save(img, OUT / h / f"{n}.webp")
                sizes[n] = [round(img.shape[1] * scale, 1), round(img.shape[0] * scale, 1)]
        if h in poses:
            # 자세 시트는 줄 수가 달라(2~4줄) 모자마다, 같은 시트에서도 자세마다 그린 크기가 다르다
            # → 자세마다 몸통 너비로 basic에 맞춘다
            for k, pose in enumerate(POSES):
                img = poses[h][k]
                pc = body_width(poses["basic"][k]) / body_width(img)
                save(img, OUT / h / f"{pose}.webp")
                sizes[pose] = [round(img.shape[1] * f_pose[pose] * pc, 1), round(img.shape[0] * f_pose[pose] * pc, 1)]
        manifest[h] = sizes
        print(h, "크기 보정", round(corr, 3), "그림", len(sizes))
    MANIFEST.write_text(json.dumps(manifest, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print("배율: 그루밍·꼬리·통통", round(f_others, 3), "걷기", round(f_walk, 3), "자세", {k: round(v, 3) for k, v in f_pose.items()})


if __name__ == "__main__":
    main()

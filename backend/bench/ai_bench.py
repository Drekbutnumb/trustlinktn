import argparse
import json
import os
import shutil
import statistics
import sys
import time
from pathlib import Path

import numpy as np
from PIL import Image, ImageOps

BENCH = Path(__file__).resolve().parent
BACKEND = BENCH.parent
REPO = BACKEND.parent
CACHE = BACKEND / "data" / "models"
CLIP_NAME = "Qdrant/clip-ViT-B-32-vision"
INT8 = BENCH / "models_int8"
CALIB = BENCH / "calib"
RESULTS = BENCH / "results"
WARMUP = int(os.environ.get("BENCH_WARMUP", "3"))
RUNS = int(os.environ.get("BENCH_RUNS", "20"))
MIN_SCORE = 0.5

IMAGES = [
    "data/demo-live/1-conversation-bijoux-hammamet.jpg",
    "data/demo-live/2-paiement-d17.jpg",
    "data/demo-live/signes/1-conversation-horloge.jpg",
    "data/demo-live/signes/2-recu-d17.jpg",
    "docs/design/screenshots/landing-desktop-ar.png",
    "docs/design/screenshots/landing-desktop-dark-empty.png",
    "docs/design/screenshots/landing-desktop-dark-report.png",
    "docs/design/screenshots/landing-desktop-dark.png",
    "docs/design/screenshots/landing-desktop-en.png",
    "docs/design/screenshots/landing-desktop-light-report.png",
    "docs/design/screenshots/landing-desktop-light.png",
    "docs/design/screenshots/landing-phone-dark-report.png",
    "docs/design/screenshots/landing-phone-dark.png",
    "backend/app/demo/photos/colis.jpg",
    "backend/app/demo/photos/samsung.jpg",
    "backend/app/demo/photos/parfum.jpg",
    "backend/app/demo/photos/veste.jpg",
    "backend/app/demo/photos/cover_promo.jpg",
    "backend/app/demo/photos/huile_olive.jpg",
    "backend/app/demo/photos/montre.jpg",
]

CALIB_IMAGES = [
    "backend/app/demo/photos/cabas.jpg",
    "backend/app/demo/photos/chemise.jpg",
    "backend/app/demo/photos/cover_bois.jpg",
    "backend/app/demo/photos/cover_tech.jpg",
    "backend/app/demo/photos/sac_promo.jpg",
    "backend/app/demo/photos/table.jpg",
    "perf/results/dashboard-results.png",
    "perf/results/dashboard-hardware.png",
    "perf/results/report-overview.png",
    "perf/results/report-stress.png",
    "perf/results/20261031-2005-demo/locust-report.png",
    "perf/results/20261031-2005-demo/grafana-light.png",
]


def load_images(paths):
    return [ImageOps.exif_transpose(Image.open(REPO / p)).convert("RGB") for p in paths]


def clip_dir_int8(kind):
    return INT8 / f"clip-{kind}"


def ocr_paths_int8(kind):
    d = INT8 / f"ocr-{kind}"
    return {
        "det_model_path": str(d / "det.onnx"),
        "cls_model_path": str(d / "cls.onnx"),
        "rec_model_path": str(d / "rec.onnx"),
    }


def make_clip(args):
    from fastembed import ImageEmbedding

    kwargs = {"cache_dir": str(CACHE)}
    if args.threads != "default":
        kwargs["threads"] = int(args.threads)
    if args.ov:
        kwargs["providers"] = [("OpenVINOExecutionProvider", {"device_type": args.ov})]
    if args.int8:
        kwargs["specific_model_path"] = str(clip_dir_int8(args.int8))
    model = ImageEmbedding(CLIP_NAME, **kwargs)

    def run(img):
        v = np.asarray(next(iter(model.embed([img]))), dtype=np.float32)
        n = float(np.linalg.norm(v))
        return (v / n if n else v).tolist()

    return run


def make_ocr(args):
    kwargs = {}
    if args.ov:
        from rapidocr_openvino import RapidOCR
    else:
        from rapidocr_onnxruntime import RapidOCR

        if args.threads != "default":
            kwargs["intra_op_num_threads"] = int(args.threads)
    if args.int8:
        kwargs.update(ocr_paths_int8(args.int8))
    engine = RapidOCR(**kwargs)

    def run(img):
        result, _ = engine(img)
        texts = []
        for _points, text, score in result or []:
            text = " ".join(str(text).split())
            if text and float(score) >= MIN_SCORE:
                texts.append(text)
        return texts

    return run


def make_ocr_app(args):
    if args.threads != "default":
        os.environ["MODEL_THREADS"] = args.threads
        os.environ["OCR_THREADS"] = args.threads
    else:
        os.environ["MODEL_THREADS"] = "0"
        os.environ["OCR_THREADS"] = "0"
    sys.path.insert(0, str(BACKEND))
    from app.services.ocr import RapidOcr

    engine = RapidOcr()

    def run(img):
        return [w.text for w in engine.read(img)]

    return run


def cmd_run(args):
    t0 = time.perf_counter()
    makers = {"clip": make_clip, "ocr": make_ocr, "ocr-app": make_ocr_app}
    run = makers[args.model](args)
    pick = os.environ.get("BENCH_PICK")
    paths = [IMAGES[int(i)] for i in pick.split(",")] if pick else IMAGES
    images = load_images(paths)
    outputs = [run(img) for img in images]
    load_s = time.perf_counter() - t0
    for _ in range(WARMUP - 1):
        for img in images:
            run(img)
    passes = []
    per_image = [[] for _ in images]
    for _ in range(RUNS):
        start = time.perf_counter()
        for i, img in enumerate(images):
            s = time.perf_counter()
            run(img)
            per_image[i].append((time.perf_counter() - s) * 1000)
        passes.append((time.perf_counter() - start) * 1000 / len(images))
    report = {
        "label": args.label,
        "model": args.model,
        "threads": args.threads,
        "int8": args.int8,
        "ov": args.ov,
        "affinity": sorted(os.sched_getaffinity(0)),
        "load_and_first_pass_s": round(load_s, 2),
        "ms_per_image_median": round(statistics.median(passes), 2),
        "ms_per_image_min": round(min(passes), 2),
        "ms_per_image_max": round(max(passes), 2),
        "per_image_median_ms": [round(statistics.median(x), 1) for x in per_image],
        "outputs": outputs,
    }
    RESULTS.mkdir(exist_ok=True)
    (RESULTS / f"{args.label}.json").write_text(json.dumps(report))
    print(f"{args.label}: {report['ms_per_image_median']} ms/image")


def cmd_capture(args):
    import onnxruntime as ort

    feeds = {}
    original = ort.InferenceSession.run

    def recording(self, output_names, input_feed, *a, **k):
        name = Path(getattr(self, "_model_path", "") or "model").name
        feeds.setdefault(name, []).append({k2: np.array(v) for k2, v in input_feed.items()})
        return original(self, output_names, input_feed, *a, **k)

    ort.InferenceSession.run = recording
    args.threads, args.int8, args.ov = "default", None, None
    clip = make_clip(args)
    ocr = make_ocr(args)
    for img in load_images(CALIB_IMAGES):
        clip(img)
        ocr(img)
    CALIB.mkdir(exist_ok=True)
    for name, items in feeds.items():
        target = CALIB / Path(name).stem
        shutil.rmtree(target, ignore_errors=True)
        target.mkdir()
        for i, feed in enumerate(items):
            np.savez(target / f"{i:04d}.npz", **feed)
        print(name, len(items))


class Reader:
    def __init__(self, folder, limit):
        self.files = sorted(Path(folder).glob("*.npz"))[:limit]
        self.i = 0

    def get_next(self):
        if self.i >= len(self.files):
            return None
        data = np.load(self.files[self.i])
        self.i += 1
        return {k: data[k] for k in data.files}

    def rewind(self):
        self.i = 0


def quantize_one(src, dst, mode, calib_folder):
    from onnxruntime.quantization import (
        CalibrationMethod,
        QuantFormat,
        QuantType,
        quant_pre_process,
        quantize_dynamic,
        quantize_static,
    )

    dst.parent.mkdir(parents=True, exist_ok=True)
    pre = dst.with_suffix(".pre.onnx")
    quant_pre_process(str(src), str(pre), skip_symbolic_shape=True)
    if mode == "dynamic":
        quantize_dynamic(str(pre), str(dst), weight_type=QuantType.QInt8)
    else:
        quantize_static(
            str(pre),
            str(dst),
            Reader(calib_folder, 200),
            quant_format=QuantFormat.QDQ,
            activation_type=QuantType.QInt8,
            weight_type=QuantType.QInt8,
            per_channel=True,
            calibrate_method=CalibrationMethod.MinMax,
            extra_options={"ActivationSymmetric": True, "WeightSymmetric": True},
        )
    pre.unlink()
    print(dst, round(dst.stat().st_size / 1e6, 1), "MB")


def cmd_quantize(args):
    snapshot = next((CACHE / "models--Qdrant--clip-ViT-B-32-vision" / "snapshots").iterdir())
    ocr_models = Path(args.ocr_models)
    for mode in args.modes.split(","):
        clip_out = clip_dir_int8(mode)
        clip_out.mkdir(parents=True, exist_ok=True)
        for f in snapshot.iterdir():
            if f.name != "model.onnx":
                shutil.copy(f.resolve(), clip_out / f.name)
        quantize_one(snapshot / "model.onnx", clip_out / "model.onnx", mode, CALIB / "model")
        out = ocr_paths_int8(mode)
        for part, src in (
            ("det", "ch_PP-OCRv4_det_infer.onnx"),
            ("cls", "ch_ppocr_mobile_v2.0_cls_infer.onnx"),
            ("rec", "ch_PP-OCRv4_rec_infer.onnx"),
        ):
            dst = Path(out[f"{part}_model_path"])
            quantize_one(ocr_models / src, dst, mode, CALIB / Path(src).stem)


def cmd_compare(args):
    base = json.loads((RESULTS / f"{args.base}.json").read_text())
    rows = []
    for label in args.labels:
        r = json.loads((RESULTS / f"{label}.json").read_text())
        row = {"label": label, "ms_per_image": r["ms_per_image_median"]}
        if r["model"] == "clip":
            cos = [float(np.dot(a, b)) for a, b in zip(base["outputs"], r["outputs"], strict=True)]
            row["cos_min"] = round(min(cos), 4)
            row["cos_mean"] = round(sum(cos) / len(cos), 4)
        else:
            same = sum(a == b for a, b in zip(base["outputs"], r["outputs"], strict=True))
            row["identical_pct"] = round(100 * same / len(base["outputs"]), 1)
            pairs = zip(base["outputs"], r["outputs"], strict=True)
            row["differs"] = [i for i, (a, b) in enumerate(pairs) if a != b]
        rows.append(row)
    print(json.dumps(rows, indent=1))


def main():
    p = argparse.ArgumentParser()
    sub = p.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("run")
    r.add_argument("--model", choices=["clip", "ocr", "ocr-app"], required=True)
    r.add_argument("--threads", default="default")
    r.add_argument("--int8", default=None)
    r.add_argument("--ov", default=None)
    r.add_argument("--label", required=True)
    sub.add_parser("capture")
    q = sub.add_parser("quantize")
    q.add_argument("--modes", default="static,dynamic")
    q.add_argument("--ocr-models", required=True)
    c = sub.add_parser("compare")
    c.add_argument("base")
    c.add_argument("labels", nargs="+")
    args = p.parse_args()
    commands = {"run": cmd_run, "capture": cmd_capture, "quantize": cmd_quantize}
    commands["compare"] = cmd_compare
    commands[args.cmd](args)


if __name__ == "__main__":
    sys.exit(main())

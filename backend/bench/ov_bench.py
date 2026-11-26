import argparse
import json
import os
import statistics
import time
from pathlib import Path

import numpy as np
from PIL import Image, ImageOps

BENCH = Path(__file__).resolve().parent
REPO = BENCH.parent.parent
CACHE = BENCH.parent / "data" / "models"
OV_CACHE = BENCH / "ov_cache"
RESULTS = BENCH / "results"
CLIP_NAME = "Qdrant/clip-ViT-B-32-vision"
WARMUP = int(os.environ.get("BENCH_WARMUP", "1"))
RUNS = int(os.environ.get("BENCH_RUNS", "5"))
MIN_SCORE = 0.5
IMAGES = [
    "data/demo-live/1-conversation-bijoux-hammamet.jpg",
    "data/demo-live/2-paiement-d17.jpg",
    "backend/app/demo/photos/samsung.jpg",
]


def make_clip(device):
    from fastembed import ImageEmbedding

    options = {"device_type": device, "cache_dir": str(OV_CACHE)}
    model = ImageEmbedding(
        CLIP_NAME,
        cache_dir=str(CACHE),
        providers=[("OpenVINOExecutionProvider", options)],
    )

    def run(img):
        v = np.asarray(next(iter(model.embed([img]))), dtype=np.float32)
        n = float(np.linalg.norm(v))
        return (v / n if n else v).tolist()

    return run


def make_ocr(device):
    import sys

    import openvino as ov

    sys.modules.setdefault("openvino.runtime", ov)
    import rapidocr_openvino
    from rapidocr_openvino import RapidOCR

    engine = RapidOCR()
    models = Path(rapidocr_openvino.__file__).parent / "models"
    core = ov.Core()
    core.set_property({"CACHE_DIR": str(OV_CACHE)})
    for part, name in (
        (engine.text_det, "ch_PP-OCRv4_det_infer.onnx"),
        (engine.text_cls, "ch_ppocr_mobile_v2.0_cls_infer.onnx"),
        (engine.text_rec, "ch_PP-OCRv4_rec_infer.onnx"),
    ):
        compiled = core.compile_model(core.read_model(str(models / name)), device)
        part.infer.session = compiled.create_infer_request()

    def run(img):
        result, _ = engine(img)
        texts = []
        for _points, text, score in result or []:
            text = " ".join(str(text).split())
            if text and float(score) >= MIN_SCORE:
                texts.append(text)
        return texts

    return run


def keep(pairs):
    texts = []
    for text, score in pairs:
        text = " ".join(str(text).split())
        if text and float(score) >= MIN_SCORE:
            texts.append(text)
    return texts


def make_ocr_ortov(device):
    import onnxruntime as ort
    import rapidocr_onnxruntime.utils.infer_engine as eng
    from rapidocr_onnxruntime import RapidOCR

    options = {"device_type": device, "cache_dir": str(OV_CACHE)}
    used = []

    def session(path, sess_options=None, providers=None, **kwargs):
        s = ort.InferenceSession(
            path,
            sess_options=sess_options,
            providers=[("OpenVINOExecutionProvider", options)],
        )
        used.append(s.get_providers()[0])
        return s

    eng.InferenceSession = session
    engine = RapidOCR()
    print("providers:", used)

    def run(img):
        result, _ = engine(img)
        return keep((text, score) for _p, text, score in result or [])

    return run


def make_ocr_rapid3(device):
    from rapidocr import EngineType, ModelType, OCRVersion, RapidOCR

    models = BENCH.parent / ".venv/lib/python3.12/site-packages/rapidocr_onnxruntime/models"
    params = {"Global.log_level": "warning"}
    for part, name in (
        ("Det", "ch_PP-OCRv4_det_infer.onnx"),
        ("Cls", "ch_ppocr_mobile_v2.0_cls_infer.onnx"),
        ("Rec", "ch_PP-OCRv4_rec_infer.onnx"),
    ):
        params[f"{part}.engine_type"] = EngineType.OPENVINO
        params[f"{part}.model_path"] = str(models / name)
        params[f"{part}.ocr_version"] = OCRVersion.PPOCRV4
        params[f"{part}.model_type"] = ModelType.MOBILE
    engine = RapidOCR(params=params)

    def run(img):
        out = engine(img)
        return keep(zip(out.txts or (), out.scores or (), strict=True))

    return run


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--model", choices=["clip", "ocr", "ocr-ortov", "ocr-rapid3"], required=True)
    p.add_argument("--device", default="CPU")
    p.add_argument("--label", required=True)
    args = p.parse_args()
    images = [ImageOps.exif_transpose(Image.open(REPO / f)).convert("RGB") for f in IMAGES]
    t0 = time.perf_counter()
    makers = {"clip": make_clip, "ocr": make_ocr, "ocr-ortov": make_ocr_ortov}
    makers["ocr-rapid3"] = make_ocr_rapid3
    run = makers[args.model](args.device)
    load_s = time.perf_counter() - t0
    t1 = time.perf_counter()
    outputs = [run(img) for img in images]
    first_pass_s = time.perf_counter() - t1
    for _ in range(WARMUP - 1):
        for img in images:
            run(img)
    passes = []
    for _ in range(RUNS):
        start = time.perf_counter()
        for img in images:
            run(img)
        passes.append((time.perf_counter() - start) * 1000 / len(images))
    report = {
        "label": args.label,
        "model": args.model,
        "device": args.device,
        "load_s": round(load_s, 2),
        "first_pass_s": round(first_pass_s, 2),
        "ms_per_image_median": round(statistics.median(passes), 2),
        "outputs": outputs,
    }
    RESULTS.mkdir(exist_ok=True)
    (RESULTS / f"{args.label}.json").write_text(json.dumps(report))
    print(f"{args.label}: load {load_s:.2f}s first pass {first_pass_s:.2f}s")
    print(f"{args.label}: {report['ms_per_image_median']} ms/image")


if __name__ == "__main__":
    main()

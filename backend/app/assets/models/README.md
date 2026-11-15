# Model files shipped with the backend

Small model files the backend loads from this folder (kept in git, so the demo runs offline).

## face_detection_yunet_2023mar.onnx (YuNet face detector)

- What: OpenCV's YuNet face detector (2023-03 version), used by `app/services/faces.py` through
  `cv2.FaceDetectorYN` to suggest face boxes on evidence photos, video still frames and community
  pictures (a moderator confirms every box).
- Source: OpenCV Model Zoo, https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet
  (file fetched from the Git LFS store:
  https://media.githubusercontent.com/media/opencv/opencv_zoo/main/models/face_detection_yunet/face_detection_yunet_2023mar.onnx)
- Licence: MIT, Copyright (c) 2020 Shiqi Yu; full text in `LICENSE-yunet` (fetched from
  https://raw.githubusercontent.com/opencv/opencv_zoo/main/models/face_detection_yunet/LICENSE).
- Size: 232,589 bytes
- SHA-256: `8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4`
- Fetched: 2026-10-08
- Needs: OpenCV 4.8 or newer (`cv2.FaceDetectorYN`).

Check the file after a copy (it must be the real ONNX file, not a Git LFS pointer of ~130 bytes):

```
uv run python -c "import hashlib,pathlib;print(hashlib.sha256(pathlib.Path('app/assets/models/face_detection_yunet_2023mar.onnx').read_bytes()).hexdigest())"
```

### How to change it

- Another model version: put the file here and set the settings row `image_face_model` to its
  file name.
- Thresholds: settings rows `image_face_score_min`, `image_face_nms_iou`, `image_face_top_k`,
  `image_face_max_side` (defaults in `app/services/settings.py`).
- Back to the old detector: settings row `image_face_detector` = `haar`.
- If the file is missing or does not load, the backend logs a warning once and uses OpenCV's
  Haar cascade (the detector before 2026-10-08): face suggestions never stop.

## ocr/ (RapidOCR text models)

- What: PaddleOCR's PP-OCRv4 Chinese/English text detector (`ch_PP-OCRv4_det_infer.onnx`), recognizer
  (`ch_PP-OCRv4_rec_infer.onnx`) and the text direction classifier (`ch_ppocr_mobile_v2.0_cls_infer.onnx`), read by
  `app/services/ocr.py` (`rapidocr` 3 with its OpenVINO engine on CPU; onnxruntime if OpenVINO can't load).
- Source: the files that shipped inside `rapidocr-onnxruntime` 1.4.4 (the OCR before 2026-11-15), copied here so the
  text stays exactly the same and nothing is downloaded at run time.
- Licence: Apache-2.0 (PaddleOCR models, RapidOCR).
- SHA-256:
  - `ch_PP-OCRv4_det_infer.onnx` `d2a7720d45a54257208b1e13e36a8479894cb74155a5efe29462512d42f49da9`
  - `ch_PP-OCRv4_rec_infer.onnx` `48fc40f24f6d2a207a2b1091d3437eb3cc3eb6b676dc3ef9c37384005483683b`
  - `ch_ppocr_mobile_v2.0_cls_infer.onnx` `e47acedf663230f8863ff1ab0e64dd2d82b838fceb5957146dab185a89d6215c`
- Lines come back in the old reading order (`reading_order` in `ocr.py`: top to bottom, left to right on the same
  line, compared on the 2000 px image the engine reads).

import io
import re
import time
from collections import defaultdict
from dataclasses import dataclass, field
from typing import Any

import joblib
import numpy as np
from sklearn.calibration import CalibratedClassifierCV
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, f1_score, precision_recall_fscore_support
from sklearn.model_selection import StratifiedKFold, train_test_split
from sklearn.pipeline import FeatureUnion, Pipeline

from app.services.ai.derja import NORMALIZER_VERSION, Glossary, normalize_derja

ALGO = "tfidf(char2-5+word1-2)+logreg+temperature(3-fold ensemble)@1"
CONFIDENT = 0.7
ARTIFACT_FORMAT = 1
RANDOM_STATE = 42
_SENTENCES = re.compile("[.!?؟\n]+|\\s[-–]\\s")  # noqa: RUF001 (sentence ends, dashes)
_STOPWORDS = frozenset(
    " ".join(
        [
            "le la les des une un est et de du en pour par que qui pas mais sur avec dans au",
            "aux ce cette il elle je me mon ma mes ai son sa ses on nous vous ils ont the an",
            "is and of to in for on my it me was that this with have has el fi fil men ala ma",
            "li elli hetha hethi howa hiya ana enti nta bel lel ken kif hatta mtaa taa aand",
            "maa ya w b l و في من على ما اللي هذا هذي انا هو هي كي باش متاع عند مع",
        ]
    ).split()
)


class TrainingError(Exception):
    pass


@dataclass
class Sample:
    text: str
    label: str
    source: str
    weight: float = 1.0
    norm: str = ""


def build_pipeline(min_class_count: int) -> Pipeline:
    features = FeatureUnion(
        [
            (
                "char",
                TfidfVectorizer(
                    analyzer="char_wb",
                    ngram_range=(2, 5),
                    sublinear_tf=True,
                    min_df=2,
                    max_features=60_000,
                    dtype=np.float32,
                ),
            ),
            (
                "word",
                TfidfVectorizer(
                    analyzer="word",
                    ngram_range=(1, 2),
                    sublinear_tf=True,
                    token_pattern=r"(?u)\b\w+\b",
                    max_features=30_000,
                    dtype=np.float32,
                ),
            ),
        ]
    )
    folds = max(2, min(3, min_class_count))
    classifier = CalibratedClassifierCV(
        LogisticRegression(C=10.0, max_iter=3000, class_weight="balanced"),
        method="temperature",
        cv=StratifiedKFold(folds, shuffle=True, random_state=RANDOM_STATE),
        ensemble=True,
    )
    return Pipeline([("features", features), ("clf", classifier)])


def _fit(samples: list[Sample]) -> Pipeline:
    counts: dict[str, int] = defaultdict(int)
    for s in samples:
        counts[s.label] += 1
    pipe = build_pipeline(min(counts.values()))
    pipe.fit(
        [s.norm for s in samples],
        [s.label for s in samples],
        clf__sample_weight=np.array([s.weight for s in samples], dtype=np.float64),
    )
    return pipe


def train(
    samples: list[Sample], *, holdout_fraction: float, min_per_class: int
) -> tuple[Pipeline, dict[str, Any]]:
    started = time.perf_counter()
    counts: dict[str, int] = defaultdict(int)
    for s in samples:
        counts[s.label] += 1
    skipped = sorted(k for k, n in counts.items() if n < min_per_class)
    kept = [s for s in samples if s.label not in skipped]
    labels = sorted({s.label for s in kept})
    if len(labels) < 2:
        raise TrainingError("at least two classes with enough examples are needed")

    y = [s.label for s in kept]
    train_part, test_part = train_test_split(
        kept, test_size=holdout_fraction, stratify=y, random_state=RANDOM_STATE
    )
    measured = _fit(train_part)
    truth = [s.label for s in test_part]
    proba = measured.predict_proba([s.norm for s in test_part])
    classes = list(measured.classes_)
    predicted = [classes[i] for i in proba.argmax(axis=1)]
    confidence = proba.max(axis=1)
    right = np.array([p == t for p, t in zip(predicted, truth, strict=True)], dtype=float)
    sure = confidence >= CONFIDENT
    precision, recall, f1, support = precision_recall_fscore_support(
        truth, predicted, labels=labels, zero_division=0
    )
    final = _fit(kept)
    per_class = [
        {
            "label": label,
            "samples": counts[label],
            "precision": round(float(precision[i]), 4),
            "recall": round(float(recall[i]), 4),
            "f1": round(float(f1[i]), 4),
            "support": int(support[i]),
        }
        for i, label in enumerate(labels)
    ]
    metrics = {
        "algo": ALGO,
        "normalizer": NORMALIZER_VERSION,
        "accuracy": round(float(accuracy_score(truth, predicted)), 4),
        "macro_f1": round(
            float(f1_score(truth, predicted, labels=labels, average="macro", zero_division=0)), 4
        ),
        "mean_confidence": round(float(confidence.mean()), 4),
        "confident_share": round(float(sure.mean()), 4),
        "confident_accuracy": round(float(right[sure].mean()), 4) if sure.any() else None,
        "classes": len(labels),
        "holdout": len(test_part),
        "samples_seed": sum(1 for s in kept if s.source == "seed"),
        "samples_real": sum(1 for s in kept if s.source == "real"),
        "samples_silver": sum(1 for s in kept if s.source == "silver"),
        "skipped_classes": skipped,
        "per_class": per_class,
        "features": len(final.named_steps["features"].get_feature_names_out()),
        "train_seconds": round(time.perf_counter() - started, 2),
    }
    return final, metrics


def dump_artifact(
    pipeline: Pipeline, *, name: str, version: int, glossary: Glossary, trained_at: str
) -> bytes:
    buf = io.BytesIO()
    joblib.dump(
        {
            "format": ARTIFACT_FORMAT,
            "algo": ALGO,
            "normalizer": NORMALIZER_VERSION,
            "name": name,
            "version": version,
            "trained_at": trained_at,
            "pipeline": pipeline,
            "glossary": glossary.pairs(),
        },
        buf,
        compress=3,
    )
    return buf.getvalue()


def load_artifact(data: bytes) -> dict[str, Any]:
    artifact = joblib.load(io.BytesIO(data))
    if not isinstance(artifact, dict) or artifact.get("format") != ARTIFACT_FORMAT:
        raise ValueError("unknown model artifact format")
    return artifact


@dataclass
class LoadedModel:
    row_id: Any
    name: str
    version: int
    pipeline: Pipeline
    glossary: Glossary
    labels: list[str] = field(default_factory=list)
    _coef: np.ndarray | None = None
    _names: np.ndarray | None = None

    @classmethod
    def from_artifact(cls, row_id: Any, artifact: dict[str, Any]) -> "LoadedModel":
        pipeline = artifact["pipeline"]
        clf = pipeline.named_steps["clf"]
        return cls(
            row_id=row_id,
            name=artifact["name"],
            version=int(artifact["version"]),
            pipeline=pipeline,
            glossary=Glossary.from_pairs(artifact["glossary"]),
            labels=[str(c) for c in clf.classes_],
        )

    @property
    def tag(self) -> str:
        return f"{self.name}@v{self.version}"

    def normalize(self, text: str) -> str:
        return normalize_derja(text, self.glossary)

    def _explainer(self) -> tuple[np.ndarray, np.ndarray]:
        if self._coef is None or self._names is None:
            fold_models = [
                c.estimator for c in self.pipeline.named_steps["clf"].calibrated_classifiers_
            ]
            coef = None
            for lr in fold_models:
                rows = np.asarray(lr.coef_, dtype=np.float32)
                if rows.shape[0] == 1:
                    rows = np.vstack([-rows[0], rows[0]])
                full = np.zeros((len(self.labels), rows.shape[1]), dtype=np.float32)
                for i, c in enumerate(lr.classes_):
                    at = int(c) if isinstance(c, (int, np.integer)) else self.labels.index(str(c))
                    full[at] = rows[i]
                coef = full if coef is None else coef + full
            self._coef = coef / len(fold_models)
            self._names = self.pipeline.named_steps["features"].get_feature_names_out()
        return self._coef, self._names

    def predict(
        self,
        text: str,
        *,
        allowed: set[str] | None = None,
        chunked: bool = False,
        explain_terms: int = 5,
    ) -> tuple[str, float, dict[str, float], list[str]] | None:
        keep = [i for i, lb in enumerate(self.labels) if allowed is None or lb in allowed]
        if not keep:
            return None
        pieces = [text]
        if chunked:
            parts = [p for p in _SENTENCES.split(text) if len(p.split()) >= 2]
            if len(parts) > 1:
                pieces += parts[:30]
        norms = [self.normalize(p) for p in pieces]
        pairs = [(p, n) for p, n in zip(pieces, norms, strict=True) if n]
        if not pairs:
            return None
        proba = self.pipeline.predict_proba([n for _, n in pairs])[:, keep]
        sums = proba.sum(axis=1, keepdims=True)
        proba = np.divide(proba, sums, out=np.zeros_like(proba), where=sums > 0)
        labels = [self.labels[i] for i in keep]
        if "neutral" in labels and len(labels) > 1:
            neutral = labels.index("neutral")
            row = int(np.argmax(1.0 - proba[:, neutral]))
        else:
            row = int(np.argmax(proba.max(axis=1)))
        probs = proba[row]
        order = np.argsort(-probs)
        best = int(order[0])
        scores = {labels[i]: float(probs[i]) for i in order}
        piece, norm = pairs[row]
        explanation = self.explain(piece, norm, labels[best], explain_terms)
        return labels[best], float(probs[best]), scores, explanation

    def explain(self, text: str, norm: str, label: str, k: int) -> list[str]:
        if k <= 0:
            return []
        coef, names = self._explainer()
        cls = self.labels.index(label)
        x = self.pipeline.named_steps["features"].transform([norm]).tocsr()
        contrib = coef[cls, x.indices] * x.data
        words = norm.split()
        grams_of: dict[str, list[str]] = defaultdict(list)
        for w in set(words):
            padded = f" {w} "
            seen: set[str] = set()
            for n in range(2, 6):
                for i in range(len(padded) - n + 1):
                    g = padded[i : i + n]
                    if g not in seen:
                        seen.add(g)
                        grams_of[g].append(w)
        score: dict[str, float] = defaultdict(float)
        for idx, c in zip(x.indices, contrib, strict=True):
            if c <= 0:
                continue
            kind, gram = str(names[idx]).split("__", 1)
            if kind == "word":
                score[gram] += float(c)
            else:
                owners = grams_of.get(gram, ())
                for w in owners:
                    score[w] += float(c) / len(owners)
        surface = self._surface_forms(text)
        chosen: list[str] = []
        taken: set[str] = set()
        for term, _ in sorted(score.items(), key=lambda kv: -kv[1]):
            parts = term.split()
            if (
                len(term) < 3
                or any(p in taken for p in parts)
                or all(p in _STOPWORDS for p in parts)
            ):
                continue
            chosen.append(" ".join(surface.get(p, p) for p in parts))
            taken.update(parts)
            if len(chosen) >= k:
                break
        return chosen

    def _surface_forms(self, text: str) -> dict[str, str]:
        raw = [t.strip(".,;:!?؟،()[]{}\"'«»") for t in text.split()]
        raw = [t for t in raw if t]
        out: dict[str, str] = {}
        for i in range(len(raw)):
            for span in (raw[i : i + 2], raw[i : i + 1]):
                written = " ".join(span)
                n = self.normalize(written)
                if n and " " not in n:
                    out.setdefault(n, written)
        return out

import { Image } from "expo-image";
import { router, type Href } from "expo-router";
import { useMemo, useRef, useState } from "react";
import { Pressable, View } from "react-native";

import { Button, Icon, Input, Kicker, Pill, Sheet, Text } from "@/components/ui";
import { FromLocker, type PickableFile } from "@/features/proofs";
import {
  acceptsMime,
  ApiError,
  checkEvidenceFile,
  documentTypes,
  isDocumentAsset,
  pickDocuments,
  pickFiles,
  toUploadSource,
  useReference,
  type Evidence,
  type UploadSource,
} from "@/lib/api";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { useLookupWords } from "@/lib/lookups";
import { ROUTES } from "@/lib/routes";
import { useTheme } from "@/theme";

import { sendRating, uploadReceipt, type Rating } from "../api";
import {
  MARKS,
  NO_MARKS,
  RECEIPT_COMMENT_MAX,
  RECEIPT_CRITERIA,
  chosenKind,
  dropsUpload,
  humanize,
  receiptErrorWord,
  receiptKinds,
  receiptReady,
  type ReceiptMarks,
} from "../data";
import { RECEIPT_ACCEPT } from "../web/data";

/** A proof of purchase is a photo or a PDF, never a video (the website's `RECEIPT_ACCEPT`). */
const RECEIPT_TYPES = documentTypes(RECEIPT_ACCEPT);

/** The picked photo or PDF: what is uploaded, and what the sheet shows of it. */
interface Picked {
  uri: string;
  name: string;
  size: number;
  source: UploadSource;
  /** A PDF: shown by its name, never drawn. */
  document: boolean;
}

/**
 * "Ajouter une preuve d'achat" (website ReceiptWindow; no window is drawn): a store bought from
 * outside the Marché. The reader sends a photo of the receipt, the delivery slip or the parcel
 * label — taken now, picked from the gallery, a photo / PDF from the phone's files ("Choisir une
 * photo ou un PDF", the website's `RECEIPT_ACCEPT`) or one already kept in "Mes preuves" ("Depuis
 * mes preuves": the same file, no re-upload) — with the four marks of how it went (`POST /ratings`
 * with the receipt's `evidence_id`). It waits for a moderator, who checks that the store, the amount
 * and the date match; the photo stays private. One file backs one rating only. A store not on
 * record gets a notice and "Déposer une réclamation" instead. Mount it only while open: each
 * opening starts a fresh slip.
 */
export function ReceiptSheet({
  open,
  onClose,
  input,
  storeName,
  known,
  onFileInstead,
}: {
  open: boolean;
  onClose: () => void;
  /** The store link of the report (`store_url`). */
  input: string;
  storeName: string;
  /** The store is on record (`store.profile_id`): a rating needs it. */
  known: boolean;
  /** "Déposer une réclamation" for a store not on record (the claim window, about a store). */
  onFileInstead: () => void;
}) {
  const t = useTranslations("verify.receipt");
  const tApp = useTranslations("app.verify.receipt");
  const criteria = useTranslations("verify.criteria");
  const errorWords = useTranslations("errors.codes");
  const format = useFormatter();
  const theme = useTheme();
  const reference = useReference();
  const lookups = useLookupWords();
  const kinds = useMemo(() => receiptKinds(reference.data ?? null), [reference.data]);
  const [kind, setKind] = useState<string | null>(null);
  const [file, setFile] = useState<Picked | null>(null);
  // or a receipt already kept in "Mes preuves" (the same file, no re-upload)
  const [kept, setKept] = useState<PickableFile | null>(null);
  const [marks, setMarks] = useState<ReceiptMarks>(NO_MARKS);
  const [comment, setComment] = useState("");
  const [picking, setPicking] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Rating | null>(null);
  // The uploaded file, kept for a retry with the same file and kind (each file is usable once).
  const uploaded = useRef<{ file: Picked; kind: string; evidence: Evidence } | null>(null);

  const picked = chosenKind(kind, kinds);
  const ready = receiptReady({
    hasFile: !!file || !!kept,
    kind: kept ? kept.evidence.kind : picked,
    marks,
  });
  const busy = progress !== null;

  const kindName = (code: string) =>
    lookups.kind(code) ?? (t.has(`kinds.${code}`) ? t(`kinds.${code}`) : humanize(code));

  const errorText = (code: string) => {
    const word = receiptErrorWord(code, (c) => errorWords.has(c));
    if (word.from === "receipt") return t(`errors.${word.code}`);
    if (word.from === "codes") return errorWords(word.code);
    return t("errors.generic");
  };

  const pick = async (from: "camera" | "library" | "file") => {
    if (picking || busy) return;
    setPicking(true);
    setError(null);
    try {
      const [asset] =
        from === "file"
          ? await pickDocuments({ types: RECEIPT_TYPES })
          : await pickFiles({ camera: from === "camera" });
      if (!asset) return;
      // a file from a drive may be anything: a photo or a PDF only
      if (from === "file" && !acceptsMime(RECEIPT_TYPES, asset.mimeType)) {
        setError(errorText("invalid_file_type"));
        return;
      }
      const source = await toUploadSource(asset);
      const problem = checkEvidenceFile(source, reference.data?.limits);
      if (problem) {
        setError(errorText(problem.code));
        return;
      }
      setFile({
        uri: asset.uri,
        name: source.name ?? asset.fileName ?? "photo",
        size: source.size,
        source,
        document: isDocumentAsset(asset),
      });
      setKept(null);
    } catch {
      setError(t("errors.generic"));
    } finally {
      setPicking(false);
    }
  };

  const send = async () => {
    if (!ready || busy) return;
    setError(null);
    setProgress(0);
    try {
      let evidenceId: string;
      if (kept) {
        evidenceId = kept.evidence.id;
      } else {
        if (!file || !picked) return;
        const last = uploaded.current;
        const evidence =
          last && last.file === file && last.kind === picked
            ? last.evidence
            : await uploadReceipt(file.source, picked, (p) => setProgress(p.ratio));
        uploaded.current = { file, kind: picked, evidence };
        evidenceId = evidence.id;
      }
      setProgress(1);
      const rating = await sendRating({
        store_url: input,
        evidence_id: evidenceId,
        matches_photos: marks.matches_photos!,
        delivery_time: marks.delivery_time!,
        communication: marks.communication!,
        packaging: marks.packaging!,
        comment: comment.trim() || null,
      });
      setDone(rating);
    } catch (e) {
      const code = e instanceof ApiError ? e.code : "network_error";
      // The same bytes already back a rating: this file can't be used again.
      if (dropsUpload(code)) {
        uploaded.current = null;
        setKept(null);
      }
      setError(errorText(code));
    } finally {
      setProgress(null);
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t("title")}
      testID="receipt-window"
      footer={
        done || !known ? (
          <Button label={t("close")} variant="outline" block size="lg" onPress={onClose} />
        ) : (
          <Button
            testID="receipt-send"
            label={busy ? t("sending") : t("send")}
            block
            size="lg"
            loading={busy}
            disabled={!ready || picking}
            onPress={() => void send()}
          />
        )
      }
    >
      <View style={{ gap: 4 }}>
        <Kicker>{t("k")}</Kicker>
        <Text size={13.5} tone="textSoft" lineHeight={20}>
          {t("lead", { store: storeName })}
        </Text>
      </View>

      {done ? (
        <View
          accessibilityRole="alert"
          testID="receipt-pending"
          style={{
            flexDirection: "row",
            gap: 12,
            padding: 14,
            borderWidth: 1,
            borderColor: theme.colors.line,
            borderRadius: theme.radii.md,
          }}
        >
          <Icon name="clock" size={18} tone="muted" strokeWidth={2.2} />
          <View style={{ flex: 1, gap: 4 }}>
            <Text weight={700} size={15}>
              {done.status === "pending" ? t("pending.title") : t("published")}
            </Text>
            {done.status === "pending" ? (
              <Text size={13.5} tone="textSoft" lineHeight={20}>
                {t("pending.text")}
              </Text>
            ) : null}
            <Text
              size={13}
              weight={700}
              accessibilityRole="link"
              testID="receipt-in-locker"
              onPress={() => {
                onClose();
                router.push(ROUTES.proofs as Href);
              }}
            >
              {t("fromLocker.inLocker")} ›
            </Text>
          </View>
        </View>
      ) : !known ? (
        <View style={{ gap: 12 }} testID="receipt-unknown">
          <View
            style={{
              padding: 14,
              borderWidth: 1,
              borderStyle: "dashed",
              borderColor: theme.colors.lineHi,
              borderRadius: theme.radii.md,
            }}
          >
            <Text size={13.5} tone="textSoft" lineHeight={20}>
              {t("unknownStore")}
            </Text>
          </View>
          <Button label={t("fileInstead")} variant="outline" onPress={onFileInstead} />
        </View>
      ) : (
        <>
          {/* 1 · the proof */}
          <View style={{ gap: 10 }}>
            <Text caps tone="faint" weight={600} accessibilityRole="header">
              {t("proofK")}
            </Text>
            <View
              accessibilityRole="radiogroup"
              accessibilityLabel={t("kindAria")}
              style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}
            >
              {kinds.map((code) => (
                <Pill
                  key={code}
                  role="radio"
                  label={kindName(code)}
                  on={code === picked}
                  onPress={() => setKind(code)}
                  testID="receipt-kind"
                />
              ))}
            </View>
            {file ? (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 12,
                  padding: 10,
                  borderWidth: 1,
                  borderColor: theme.colors.line,
                  borderRadius: theme.radii.md,
                }}
                testID="receipt-file"
              >
                {file.document ? (
                  <View
                    style={{
                      width: 56,
                      height: 56,
                      alignItems: "center",
                      justifyContent: "center",
                      borderRadius: theme.radii.sm,
                      backgroundColor: theme.colors.panel2,
                    }}
                  >
                    <Icon name="clipboard" size={22} tone="muted" />
                  </View>
                ) : (
                  <Image
                    source={{ uri: file.uri }}
                    contentFit="cover"
                    accessibilityIgnoresInvertColors
                    style={{
                      width: 56,
                      height: 56,
                      borderRadius: theme.radii.sm,
                      backgroundColor: theme.colors.panel2,
                    }}
                  />
                )}
                <View style={{ flex: 1, gap: 2 }}>
                  <Text size={14} weight={700} numberOfLines={1}>
                    {file.name}
                  </Text>
                  <Text size={12} tone="muted">
                    {t("drop.size", {
                      size: format.number(file.size / (1024 * 1024), {
                        maximumFractionDigits: 1,
                      }),
                    })}
                  </Text>
                </View>
                <Icon name="check" size={16} tone="green" strokeWidth={2.4} />
              </View>
            ) : kept ? (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 12,
                  padding: 10,
                  borderWidth: 1,
                  borderColor: theme.colors.line,
                  borderRadius: theme.radii.md,
                }}
                testID="receipt-kept"
              >
                <View
                  style={{
                    width: 56,
                    height: 56,
                    alignItems: "center",
                    justifyContent: "center",
                    borderRadius: theme.radii.sm,
                    backgroundColor: theme.colors.panel2,
                  }}
                >
                  <Icon name="bookmark" size={20} tone="muted" />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text size={14} weight={700} numberOfLines={1}>
                    {kindName(kept.evidence.kind)}
                  </Text>
                  <Text size={12} tone="muted">
                    {t("fromLocker.kept")}
                  </Text>
                </View>
                <Icon name="check" size={16} tone="green" strokeWidth={2.4} />
              </View>
            ) : null}
            <View style={{ flexDirection: "row", gap: 8 }}>
              {[
                { from: "camera" as const, icon: "picture" as const, label: tApp("camera") },
                { from: "library" as const, icon: "image" as const, label: tApp("library") },
                { from: "file" as const, icon: "clipboard" as const, label: tApp("file") },
              ].map((p) => (
                <Pressable
                  key={p.label}
                  accessibilityRole="button"
                  accessibilityLabel={file || kept ? `${t("drop.change")} · ${p.label}` : p.label}
                  disabled={picking || busy}
                  onPress={() => void pick(p.from)}
                  testID={p.from === "file" ? "receipt-document" : `receipt-${p.from}`}
                  style={({ pressed }) => ({
                    flex: 1,
                    alignItems: "center",
                    gap: 6,
                    minHeight: 64,
                    paddingVertical: 10,
                    paddingHorizontal: 6,
                    borderWidth: 1,
                    borderStyle: "dashed",
                    borderRadius: theme.radii.strip,
                    borderColor: theme.colors.lineHi,
                    backgroundColor: pressed ? theme.colors.panel2 : "transparent",
                    opacity: picking || busy ? 0.6 : 1,
                  })}
                >
                  <Icon name={p.icon} size={18} />
                  <Text size={12.5} weight={700} align="center">
                    {p.label}
                  </Text>
                </Pressable>
              ))}
            </View>
            <FromLocker
              kinds={kinds}
              images
              max={1}
              exclude={kept ? [kept.evidence.id] : []}
              onPick={(chosen) => {
                setKept(chosen[0] ?? null);
                setFile(null);
                setError(null);
              }}
            />
            <Text size={12} tone="muted">
              {file || kept ? t("drop.change") : tApp("photoOnly")}
            </Text>
            <Text size={12} tone="faint" lineHeight={18}>
              {t("private")}
            </Text>
          </View>

          {/* 2 · how it went */}
          <View style={{ gap: 10 }}>
            <Text caps tone="faint" weight={600} accessibilityRole="header">
              {t("marksK")}
            </Text>
            {RECEIPT_CRITERIA.map((c) => (
              <View key={c} style={{ gap: 6 }}>
                <Text size={13.5}>{criteria(c)}</Text>
                <View
                  accessibilityRole="radiogroup"
                  accessibilityLabel={criteria(c)}
                  style={{ flexDirection: "row", gap: 6 }}
                >
                  {MARKS.map((m) => {
                    const on = marks[c] === m;
                    return (
                      <Pressable
                        key={m}
                        accessibilityRole="radio"
                        aria-checked={on}
                        accessibilityLabel={t("markAria", { n: m })}
                        onPress={() => setMarks((prev) => ({ ...prev, [c]: m }))}
                        testID={`receipt-mark-${c}-${m}`}
                        style={({ pressed }) => ({
                          width: 48,
                          height: 44,
                          alignItems: "center",
                          justifyContent: "center",
                          borderWidth: 1,
                          borderRadius: theme.radii.sm,
                          borderColor: on ? theme.colors.text : theme.colors.line,
                          backgroundColor: on
                            ? theme.colors.text
                            : pressed
                              ? theme.colors.panel2
                              : "transparent",
                        })}
                      >
                        <Text face="mono" weight={700} size={14} tone={on ? "bg" : "muted"}>
                          {String(m)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ))}
            <Text size={12} tone="faint" lineHeight={18}>
              {t("marksHint")}
            </Text>
          </View>

          <View style={{ gap: 6 }}>
            <Text caps tone="faint" weight={600}>
              {t("commentK")}
            </Text>
            <Input
              multiline
              value={comment}
              maxLength={RECEIPT_COMMENT_MAX}
              onChangeText={setComment}
              placeholder={t("commentPlaceholder")}
              accessibilityLabel={t("commentK")}
              testID="receipt-comment"
            />
          </View>

          {progress !== null ? (
            <View
              accessibilityRole="progressbar"
              accessibilityLabel={t("sending")}
              accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}
              style={{
                height: 4,
                overflow: "hidden",
                borderRadius: theme.radii.bar,
                backgroundColor: theme.colors.line2,
              }}
            >
              <View
                style={{
                  width: `${Math.round(progress * 100)}%`,
                  height: "100%",
                  backgroundColor: theme.colors.text,
                }}
              />
            </View>
          ) : null}
          {error ? (
            <Text
              size={13.5}
              tone="redText"
              accessibilityRole="alert"
              testID="receipt-error"
              lineHeight={20}
            >
              {error}
            </Text>
          ) : null}
        </>
      )}
    </Sheet>
  );
}

/**
 * The reader's own block (website `Composer`, drawing "the composer"), on the phone: the thread
 * ends on a short "your turn" row, and writing happens in a sheet — text and at least one proof
 * (camera, gallery, a PDF or a picture from the phone's files: "Choisir un fichier", the website's
 * `PROOF_TYPES`, a screenshot pasted from the clipboard: the website's Ctrl V, or files kept in
 * "Mes preuves": "Depuis mes preuves", the same evidence without a re-upload), numbers shown
 * as "sera masqué", the public preview before publishing (label words stop it), "Aidez-moi à
 * rédiger", and the settlement proposal on a reply turn.
 */
import * as Clipboard from "expo-clipboard";
import { Image } from "expo-image";
import { useEffect, useState } from "react";
import { AppState, Platform, Pressable, View } from "react-native";

import { Button, buzz, hitSlopFor, Icon, Input, OutlineChip, Sheet, Text } from "@/components/ui";
import { FromLocker, type PickableFile } from "@/features/proofs";
import {
  acceptsMime,
  isDocumentAsset,
  pickDocuments,
  pickFiles,
  toApiError,
  type PickedAsset,
} from "@/lib/api";
import { useTranslations } from "@/lib/i18n";
import { useLookupWords } from "@/lib/lookups";
import { useTheme } from "@/theme";

import { PROOF_TYPES, SETTLE_OPTIONS } from "../data";
import {
  canPasteShots,
  canSend,
  composerVoice,
  ctaKey,
  kickerKey,
  missingKey,
  numbersIn,
  pastedAsset,
  type ComposerKind,
} from "../logic";
import type { Segment, Side } from "../web/types";
import { K, Rail, Segments } from "./bits";

/** The server's public version of a text (the author's preview). */
export interface PublicPreview {
  segments: Segment[];
  /** Label words found: publication stops until they are gone. */
  labels: string[];
  /** Something was masked (a moderator checks the masking first). */
  masked: boolean;
}

/** The short "your turn" row at the end of the thread; a tap opens the composer sheet. */
export function TurnPrompt({
  kind,
  side,
  initials,
  late,
  onOpen,
}: {
  kind: ComposerKind;
  side: Side;
  initials: string;
  late: boolean;
  onOpen: () => void;
}) {
  const t = useTranslations("dispute.composer");
  const theme = useTheme();
  const c = theme.colors;
  const voice = composerVoice(kind, side);
  return (
    <View style={{ flexDirection: "row", gap: 12 }}>
      <Rail line={false} color="transparent">
        <View
          style={{
            width: 36,
            height: 36,
            borderRadius: side === "seller" ? theme.radii.md : 18,
            backgroundColor: side === "seller" ? c.panel2 : c.red,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {side === "seller" ? (
            <Text face="display" weight={700} size={12}>
              {initials}
            </Text>
          ) : (
            <Icon name="user" size={17} tone="onRed" strokeWidth={2.3} />
          )}
        </View>
      </Rail>
      <Pressable
        testID="dispute-turn"
        accessibilityRole="button"
        accessibilityLabel={t(`aria.${voice}`)}
        onPress={onOpen}
        style={({ pressed }) => ({
          flex: 1,
          marginBottom: 4,
          padding: 12,
          gap: 8,
          borderRadius: theme.radii.strip,
          borderWidth: 1,
          borderColor: pressed ? c.lineHi : c.line,
          backgroundColor: c.input,
        })}
      >
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
          <K tone="redText">{t(`k.${kickerKey(kind, side, late)}`)}</K>
          <OutlineChip
            size="sm"
            label={
              kind === "add"
                ? t("count.add")
                : kind === "proof"
                  ? t("count.proof")
                  : t("count.reply")
            }
          />
        </View>
        <Text size={14.5} tone="faint">
          {t(`placeholder.${voice}`)}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Icon name="eyeOff" size={13} tone="muted" strokeWidth={2.2} />
          <Text size={12} tone="muted" style={{ flex: 1 }}>
            {t("publicNote")}
          </Text>
        </View>
      </Pressable>
    </View>
  );
}

export interface ComposerSheetProps {
  open: boolean;
  onClose: () => void;
  kind: ComposerKind;
  side: Side;
  /** The answer comes after the deadline (it reopens the dispute). */
  late: boolean;
  onPreview: (text: string) => Promise<PublicPreview>;
  /** `kept`: evidence ids of files from "Mes preuves" (the same files, no re-upload). */
  onPublish: (text: string, files: PickedAsset[], kept?: string[]) => Promise<void>;
  /** "Aidez-moi à rédiger" (null when the AI module is off). */
  onDraft: (() => Promise<string>) | null;
  /** "Proposer un accord" (a reply turn only). */
  onPropose: ((outcome: string) => Promise<void>) | null;
}

/** The composer in a sheet: what stays while it is closed (text, proofs) until it is published. */
export function ComposerSheet(props: ComposerSheetProps) {
  const t = useTranslations("dispute.composer");
  const tApp = useTranslations("app.dispute");
  const tErr = useTranslations("errors.codes");
  const theme = useTheme();
  const c = theme.colors;
  const [text, setText] = useState("");
  const [files, setFiles] = useState<PickedAsset[]>([]);
  // files kept in "Mes preuves", sent as they are (their evidence ids)
  const [kept, setKept] = useState<PickableFile[]>([]);
  const kindWords = useLookupWords();
  const [drafted, setDrafted] = useState(false);
  const [draftOff, setDraftOff] = useState(false);
  const [preview, setPreview] = useState<PublicPreview | null>(null);
  const [busy, setBusy] = useState<"preview" | "publish" | "draft" | "propose" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [settleOpen, setSettleOpen] = useState(false);
  const [settle, setSettle] = useState<string | null>(null);

  const voice = composerVoice(props.kind, props.side);
  const labels = preview?.labels ?? [];
  const proofCount = files.length + kept.length;
  const ready = canSend(text, proofCount, labels);
  const missing = missingKey(text, proofCount, labels);
  const numbers = numbersIn(text);
  const cta = ctaKey(props.kind, props.side, !!preview && ready);

  const change = (value: string) => {
    setText(value);
    setPreview(null); // the preview is of the text as it was
  };

  const addFiles = (picked: PickedAsset[]) => {
    if (!picked.length) return;
    setFiles((list) => [...list, ...picked]);
    setPreview(null); // the preview is of the proofs as they were
  };

  const pick = async (source: "camera" | "gallery" | "file") => {
    setError(null);
    try {
      if (source !== "file") {
        addFiles(await pickFiles(source === "camera" ? { camera: true } : { multiple: true }));
        return;
      }
      // the website's proof types only (a drive may ignore the picker's filter)
      const chosen = await pickDocuments({ types: PROOF_TYPES, multiple: true });
      const kept = chosen.filter((f) => acceptsMime(PROOF_TYPES, f.mimeType));
      if (kept.length < chosen.length) setError(tErr("invalid_file_type"));
      addFiles(kept);
    } catch {
      setError(t("error"));
    }
  };

  // "ou collez une capture": the phone's Ctrl V is a button, shown while the clipboard holds an
  // image (checked when the sheet opens and when the app comes back to the front). A browser
  // asks a permission to look, so the preview shows the button and reads only on a tap.
  const pasteOn = canPasteShots(Platform.OS);
  const probe = Platform.OS !== "web";
  const [clipImage, setClipImage] = useState(!probe);
  useEffect(() => {
    if (!pasteOn || !probe || !props.open) return;
    let live = true;
    const look = () =>
      void Clipboard.hasImageAsync().then(
        (has) => {
          if (live) setClipImage(has);
        },
        () => undefined,
      );
    look();
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "active") look();
    });
    return () => {
      live = false;
      sub.remove();
    };
  }, [pasteOn, probe, props.open]);
  const paste = async () => {
    setError(null);
    try {
      const shot = await Clipboard.getImageAsync({ format: "png" });
      const asset = shot ? pastedAsset(shot, files.length + 1) : null;
      if (!asset) {
        if (probe) setClipImage(false);
        setError(tApp("pasteNone"));
        return;
      }
      buzz("success");
      addFiles([asset]);
    } catch {
      setError(tApp("pasteNone"));
    }
  };

  const run = async () => {
    if (!ready || busy) return;
    setError(null);
    if (!preview) {
      setBusy("preview");
      try {
        setPreview(await props.onPreview(text.trim()));
      } catch {
        setError(t("error"));
      } finally {
        setBusy(null);
      }
      return;
    }
    setBusy("publish");
    try {
      await props.onPublish(
        text.trim(),
        files,
        kept.map((f) => f.evidence.id),
      );
      buzz("success");
      setText("");
      setFiles([]);
      setKept([]);
      setPreview(null);
      setDrafted(false);
      props.onClose();
    } catch {
      setError(t("error"));
    } finally {
      setBusy(null);
    }
  };

  const draft = async () => {
    if (!props.onDraft || busy) return;
    setBusy("draft");
    setError(null);
    try {
      change(await props.onDraft());
      setDrafted(true);
    } catch (e) {
      // the AI module is off (404): the button goes away, as the website hides a module that is off
      if (toApiError(e).status === 404) setDraftOff(true);
      setError(t("error"));
    } finally {
      setBusy(null);
    }
  };

  const propose = async () => {
    if (!settle || !props.onPropose || busy) return;
    setBusy("propose");
    setError(null);
    try {
      await props.onPropose(settle);
      setSettleOpen(false);
      setSettle(null);
      props.onClose();
    } catch {
      setError(t("error"));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Sheet
      open={props.open}
      onClose={props.onClose}
      title={t(`aria.${voice}`)}
      testID="dispute-composer"
      footer={
        <View style={{ gap: 8 }}>
          {missing ? (
            <Text size={12.5} tone="muted" align="center">
              {t(`missing.${missing}`)}
            </Text>
          ) : null}
          <View style={{ flexDirection: "row", gap: 8 }}>
            {preview ? (
              <Button
                label={t("edit")}
                variant="outline"
                size="lg"
                onPress={() => setPreview(null)}
                haptic={false}
              />
            ) : null}
            <View style={{ flex: 1 }}>
              <Button
                testID="composer-publish"
                label={busy === "publish" && files.length ? tApp("uploading") : t(`cta.${cta}`)}
                size="lg"
                block
                disabled={!ready}
                loading={busy === "preview" || busy === "publish"}
                onPress={() => void run()}
              />
            </View>
          </View>
        </View>
      }
    >
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
        <K tone="redText">{t(`k.${kickerKey(props.kind, props.side, props.late)}`)}</K>
        <OutlineChip
          size="sm"
          label={
            props.kind === "add"
              ? t("count.add")
              : props.kind === "proof"
                ? t("count.proof")
                : t("count.reply")
          }
        />
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Icon name="eyeOff" size={13} tone="muted" strokeWidth={2.2} />
        <Text size={12} tone="muted" style={{ flex: 1 }}>
          {t("publicNote")}
        </Text>
      </View>

      <Input
        testID="composer-text"
        multiline
        value={text}
        onChangeText={change}
        placeholder={t(`placeholder.${voice}`)}
        accessibilityLabel={t("textAria")}
        style={{ minHeight: 120 }}
      />
      {drafted ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Icon name="sparkles" size={13} tone="muted" strokeWidth={2.2} />
          <Text size={12} tone="muted" style={{ flex: 1 }}>
            {t("drafted")}
          </Text>
        </View>
      ) : null}
      {numbers.length > 0 ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
          <Text size={12.5} tone="muted">
            {t("willMask")}
          </Text>
          {numbers.map((number, i) => (
            <View
              key={`${number}-${i}`}
              style={{
                paddingHorizontal: 6,
                borderRadius: theme.radii.xs,
                borderWidth: 1,
                borderStyle: "dashed",
                borderColor: c.lineHi,
              }}
            >
              <Text face="mono" size={12} style={{ writingDirection: "ltr" }}>
                {number}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
      {labels.length > 0 ? (
        <View
          accessibilityRole="alert"
          style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}
        >
          <View style={{ marginTop: 2 }}>
            <Icon name="alert" size={15} tone="redText" strokeWidth={2.4} />
          </View>
          <Text size={13} tone="redText" style={{ flex: 1 }}>
            {t.rich("labels", {
              words: () => (
                <Text face="mono" weight={600} size={13} tone="redText">
                  {labels.join(", ")}
                </Text>
              ),
            })}
          </Text>
        </View>
      ) : null}

      {/* the proofs: at least one; from the camera or the gallery */}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {files.map((file, i) => (
          <View
            key={`${file.uri}-${i}`}
            style={{
              width: 64,
              height: 64,
              borderRadius: theme.radii.md,
              overflow: "hidden",
              backgroundColor: c.panel2,
            }}
          >
            {isDocumentAsset(file) ? (
              <View
                style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 2 }}
                accessibilityLabel={file.fileName ?? undefined}
              >
                <Icon name="clipboard" size={20} tone="muted" />
                <Text face="mono" size={10} weight={700} tone="muted">
                  PDF
                </Text>
              </View>
            ) : (
              <Image
                source={{ uri: file.uri }}
                style={{ width: "100%", height: "100%" }}
                contentFit="cover"
              />
            )}
            <View
              style={{
                position: "absolute",
                start: 4,
                top: 4,
                paddingHorizontal: 5,
                borderRadius: theme.radii.tag,
                backgroundColor: c.screen,
              }}
            >
              <Text face="mono" size={10.5} weight={600} tone="screenText">
                {i + 1}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("removeProof", { name: file.fileName ?? `${i + 1}` })}
              onPress={() => {
                setFiles((list) => list.filter((_, j) => j !== i));
                setPreview(null);
              }}
              hitSlop={11}
              style={{
                position: "absolute",
                end: 3,
                top: 3,
                width: 22,
                height: 22,
                borderRadius: 11,
                backgroundColor: c.screen,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name="close" size={11} tone="screenText" strokeWidth={2.8} />
            </Pressable>
          </View>
        ))}
        {kept.map((f) => {
          const name = kindWords.kind(f.evidence.kind) ?? f.evidence.kind;
          return (
            <View
              key={f.id}
              testID="composer-kept"
              style={{
                height: 44,
                maxWidth: "100%",
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                paddingStart: 10,
                paddingEnd: 2,
                borderRadius: theme.radii.md,
                borderWidth: 1,
                borderColor: c.lineHi,
                backgroundColor: c.paper,
              }}
            >
              <Icon name="bookmark" size={13} tone="muted" strokeWidth={2.2} />
              <Text size={12.5} weight={600} numberOfLines={1} style={{ flexShrink: 1 }}>
                {name}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("removeProof", { name })}
                onPress={() => {
                  setKept((list) => list.filter((x) => x.id !== f.id));
                  setPreview(null);
                }}
                hitSlop={hitSlopFor(40, 40)}
                style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center" }}
              >
                <Icon name="close" size={12} tone="muted" strokeWidth={2.8} />
              </Pressable>
            </View>
          );
        })}
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        <Button
          testID="composer-camera"
          label={tApp("camera")}
          icon="picture"
          variant="outline"
          onPress={() => void pick("camera")}
        />
        <Button
          testID="composer-gallery"
          label={t("addProof")}
          icon="plus"
          variant="outline"
          onPress={() => void pick("gallery")}
        />
        <Button
          testID="composer-file"
          label={tApp("file")}
          icon="clipboard"
          variant="outline"
          onPress={() => void pick("file")}
        />
        {/* "Depuis mes preuves": files kept in the proof locker, the same evidence */}
        <FromLocker
          style={{ height: 42 }}
          exclude={kept.map((f) => f.evidence.id)}
          onPick={(picked) => {
            setKept((list) => [...list, ...picked.filter((p) => !list.some((x) => x.id === p.id))]);
            setPreview(null);
          }}
        />
      </View>
      {pasteOn && clipImage ? (
        <Button
          testID="composer-paste"
          label={tApp("paste")}
          icon="clipboard"
          variant="ghost"
          size="sm"
          onPress={() => void paste()}
          style={{ alignSelf: "flex-start" }}
        />
      ) : null}

      {preview && labels.length === 0 ? (
        <View
          testID="composer-preview"
          style={{
            padding: 12,
            gap: 6,
            borderRadius: theme.radii.tile,
            borderWidth: 1,
            borderColor: c.lineHi,
            backgroundColor: c.panel,
          }}
        >
          <K>{t("previewK")}</K>
          <Text size={14.5} lineHeight={23}>
            <Segments segments={preview.segments} />
          </Text>
          <Text size={12.5} tone="muted">
            {t("previewNote", { proofs: proofCount, masked: preview.masked ? "yes" : "no" })}
          </Text>
        </View>
      ) : null}
      {error ? (
        <Text size={12.5} tone="redText" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}

      {(props.onDraft && !draftOff) || (props.onPropose && props.kind === "reply") ? (
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            gap: 8,
            paddingTop: 8,
            borderTopWidth: 1,
            borderTopColor: c.line2,
          }}
        >
          {props.onDraft && !draftOff ? (
            <Button
              testID="composer-draft"
              label={t("draft")}
              icon="sparkles"
              variant="ghost"
              size="sm"
              loading={busy === "draft"}
              onPress={() => void draft()}
            />
          ) : null}
          {props.onPropose && props.kind === "reply" ? (
            <Button
              testID="composer-propose"
              label={t("propose")}
              icon="deal"
              variant={settleOpen ? "secondary" : "ghost"}
              size="sm"
              onPress={() => setSettleOpen((o) => !o)}
            />
          ) : null}
        </View>
      ) : null}
      {settleOpen && props.onPropose ? (
        <View
          style={{
            padding: 12,
            gap: 10,
            borderRadius: theme.radii.tile,
            borderWidth: 1,
            borderStyle: "dashed",
            borderColor: c.lineHi,
          }}
        >
          <K>{t("settleK")}</K>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {SETTLE_OPTIONS.map((option) => {
              const on = settle === option.outcome;
              return (
                <Pressable
                  key={option.key}
                  accessibilityRole="button"
                  aria-selected={on}
                  onPress={() => setSettle(on ? null : option.outcome)}
                  style={{
                    height: 44,
                    paddingHorizontal: 14,
                    justifyContent: "center",
                    borderRadius: 22,
                    borderWidth: 1,
                    borderColor: on ? c.text : c.line,
                    backgroundColor: on ? c.text : "transparent",
                  }}
                >
                  <Text size={12.5} weight={700} tone={on ? "bg" : "muted"}>
                    {t(`settle.${option.key}`)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <Button
            testID="composer-send-proposal"
            label={t("send")}
            disabled={!settle}
            loading={busy === "propose"}
            onPress={() => void propose()}
          />
          <Text size={12.5} tone="muted">
            {props.side === "buyer" ? t("settleNote.buyer") : t("settleNote.seller")}
          </Text>
        </View>
      ) : null}
    </Sheet>
  );
}

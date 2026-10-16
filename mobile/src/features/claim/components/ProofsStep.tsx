import { Image } from "expo-image";
import { useState, type ReactNode } from "react";
import { Pressable, View } from "react-native";

import {
  Button,
  Chip,
  Icon,
  IconButton,
  Label,
  OptionRow,
  Pill,
  SectionLabel,
  Sheet,
  Text,
  useToast,
} from "@/components/ui";
import { FromLocker } from "@/features/proofs";
import { EVIDENCE_ACCEPT, pickDocuments, pickFiles, type PickOptions } from "@/lib/api";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { kindOptions, proofStatus, type Proof } from "../data";
import type { ClaimForm } from "../hooks/useClaimForm";
import type { RefusedFile } from "../hooks/useProofs";
import { CameraIcon } from "./parts";

const COLUMNS = 3;

/**
 * Step 3 · Les preuves (the website's part 3): what the picked type asks for (a tick per kind,
 * "Ajouter" sends a photo with that kind), the camera and the gallery for free files, "Choisir un
 * fichier" for a PDF (or a photo, a video) kept in the phone's files (the website's file input,
 * the same accepted types: `EVIDENCE_ACCEPT`), "Depuis mes preuves" (files kept in the proof
 * locker, the same evidence), the
 * thumbnails with their upload progress and masking state, the refused files with their reason. A
 * tap opens the proof: its zones, what it shows (its kind), "Masquer", "Retirer".
 */
export function ProofsStep({
  form,
  onMask,
}: {
  form: ClaimForm;
  /** Opens the masking screen of a proof (by its key). */
  onMask: (key: string) => void;
}) {
  const t = useTranslations("claim");
  const tApp = useTranslations("app.claim");
  const tErr = useTranslations("errors");
  const theme = useTheme();
  const toast = useToast();
  const [openKey, setOpenKey] = useState<string | null>(null);
  // "Ajouter" on a wanted row: where the photo comes from, sent with that row's kinds
  const [addFor, setAddFor] = useState<string[] | null>(null);
  const openIndex = form.proofs.findIndex((p) => p.key === openKey);
  const open = openIndex >= 0 ? form.proofs[openIndex] : null;
  const nameOf = (p: Proof) => p.name || form.kindName(p.kind);
  const kindsText = (kinds: readonly string[]) => kinds.map(form.kindName).join(t("proofs.or"));
  const limitsText = t("proofs.limits", {
    image: Number(form.limits?.evidence_max_image_mb ?? 0),
    video: Number(form.limits?.evidence_max_video_mb ?? 0),
    pdf: Number(form.limits?.evidence_max_pdf_mb ?? 0),
  });

  const add = async (options: PickOptions | "file", kinds: string[] | null) => {
    try {
      const assets =
        options === "file"
          ? await pickDocuments({ types: EVIDENCE_ACCEPT, multiple: true })
          : await pickFiles(options);
      if (assets.length) await form.addFiles(assets, kinds);
    } catch {
      toast.show(tErr("generic"), "error");
    }
  };

  return (
    <View style={{ gap: 16 }}>
      <Text size={13.5} tone="muted">
        {t("proofs.note", { n: form.minPhotos })}
      </Text>

      {form.wanted.length > 0 ? (
        <View style={{ gap: 8 }}>
          <SectionLabel tone="faint">
            {form.typeName ? t("proofs.wantedFor", { type: form.typeName }) : t("proofs.wanted")}
          </SectionLabel>
          <View
            testID="claim-wanted"
            style={{
              paddingStart: 12,
              paddingEnd: 8,
              borderRadius: theme.radii.tile,
              borderWidth: 1,
              borderColor: theme.colors.line2,
            }}
          >
            {form.wanted.map((w, i) => (
              <WantedLine
                key={w.kinds.join("|")}
                first={i === 0}
                label={kindsText(w.kinds)}
                ok={w.ok}
                required={w.required}
                onAdd={() => setAddFor([...w.kinds])}
              />
            ))}
          </View>
        </View>
      ) : null}

      <View style={{ flexDirection: "row", gap: 10 }}>
        <SourceButton
          testID="claim-camera"
          label={tApp("camera")}
          icon={<CameraIcon size={24} />}
          onPress={() => void add({ camera: true }, null)}
        />
        <SourceButton
          testID="claim-gallery"
          label={tApp("gallery")}
          icon={<Icon name="image" size={24} />}
          onPress={() => void add({ multiple: true, videos: true }, null)}
        />
      </View>
      <FileButton
        testID="claim-file"
        label={tApp("file")}
        hint={tApp("fileHint")}
        onPress={() => void add("file", null)}
      />
      {/* "Depuis mes preuves": files kept in the proof locker, the same evidence (no re-upload) */}
      <FromLocker
        orderId={form.order?.id ?? null}
        exclude={form.proofs.map((p) => p.id).filter(Boolean)}
        onPick={form.takeKept}
      />

      {form.refused.map((r) => (
        <RefusedLine
          key={r.key}
          file={r}
          limitsText={limitsText}
          onDismiss={() => form.dismissRefused(r.key)}
        />
      ))}

      {form.proofs.length > 0 ? (
        <View style={{ gap: 8 }}>
          <Text size={13} weight={600} tone="muted">
            {t("proofs.summary", { n: form.proofs.length })}
          </Text>
          <View
            testID="claim-proofs"
            style={{ flexDirection: "row", flexWrap: "wrap", marginHorizontal: -4 }}
          >
            {form.proofs.map((p, i) => (
              <Tile key={p.key}>
                <ProofTile
                  proof={p}
                  n={i + 1}
                  kindName={form.kindName(p.kind)}
                  toMask={!form.isPrivate && p.toMask && !p.masked}
                  onOpen={() => setOpenKey(p.key)}
                  onRemove={() => form.removeProof(p.key)}
                />
              </Tile>
            ))}
          </View>
        </View>
      ) : null}

      <Sheet
        open={addFor !== null}
        onClose={() => setAddFor(null)}
        title={addFor ? t("proofs.addKindAria", { kind: kindsText(addFor) }) : undefined}
        testID="claim-add-sheet"
      >
        {addFor ? (
          <View style={{ gap: 10 }}>
            <OptionRow
              testID="claim-add-camera"
              icon="image"
              label={tApp("camera")}
              selected={false}
              onPress={() => {
                const kinds = addFor;
                setAddFor(null);
                void add({ camera: true }, kinds);
              }}
            />
            <OptionRow
              testID="claim-add-gallery"
              icon="picture"
              label={tApp("gallery")}
              selected={false}
              onPress={() => {
                const kinds = addFor;
                setAddFor(null);
                void add({ multiple: true, videos: true }, kinds);
              }}
            />
            <OptionRow
              testID="claim-add-file"
              icon="clipboard"
              label={tApp("file")}
              selected={false}
              onPress={() => {
                const kinds = addFor;
                setAddFor(null);
                void add("file", kinds);
              }}
            />
          </View>
        ) : null}
      </Sheet>

      <Sheet
        open={open !== null}
        onClose={() => setOpenKey(null)}
        title={open ? `P${openIndex + 1} · ${nameOf(open)}` : undefined}
        testID="claim-proof-sheet"
        footer={
          open ? (
            <View style={{ flexDirection: "row", gap: 10, paddingBottom: 6 }}>
              {open.image && open.id && open.status === "ready" ? (
                <Button
                  testID="proof-mask"
                  label={open.masked ? t("proofs.maskAgain") : t("proofs.mask")}
                  icon="eyeOff"
                  variant={open.masked || open.suggestions.length === 0 ? "outline" : "primary"}
                  onPress={() => {
                    setOpenKey(null);
                    onMask(open.key);
                  }}
                  style={{ flex: 1 }}
                />
              ) : null}
              <Button
                testID="proof-remove"
                label={tApp("remove")}
                variant="outline"
                icon="close"
                haptic={false}
                accessibilityLabel={t("proofs.removeAria", { n: openIndex + 1 })}
                onPress={() => {
                  form.removeProof(open.key);
                  setOpenKey(null);
                }}
                style={open.image && open.id ? undefined : { flex: 1 }}
              />
            </View>
          ) : null
        }
      >
        {open ? (
          <View style={{ gap: 14 }}>
            <ProofView key={`${open.key}:${open.uri ?? ""}`} proof={open} />
            <StatusLine proof={open} toMask={!form.isPrivate} />
            <View style={{ gap: 8 }}>
              <Label>{t("proofs.kindAria", { n: openIndex + 1 })}</Label>
              <View
                style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}
                accessibilityRole="radiogroup"
                accessibilityLabel={t("proofs.kindAria", { n: openIndex + 1 })}
                testID="proof-kind"
              >
                {kindOptions(form.kinds, open.kind).map((k) => (
                  <Pill
                    key={k}
                    role="radio"
                    size="sm"
                    label={form.kindName(k)}
                    on={open.kind === k}
                    disabled={open.status !== "ready"}
                    onPress={() => form.changeKind(open.key, k)}
                    testID={`proof-kind-${k}`}
                  />
                ))}
              </View>
            </View>
          </View>
        ) : null}
      </Sheet>
    </View>
  );
}

/** One line of "CE QUI EST DEMANDÉ": the tick, the kinds, "requis" / "recommandé", "Ajouter". */
function WantedLine({
  first,
  label,
  ok,
  required,
  onAdd,
}: {
  first: boolean;
  label: string;
  ok: boolean;
  required: boolean;
  onAdd: () => void;
}) {
  const t = useTranslations("claim.proofs");
  const theme = useTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        minHeight: 48,
        paddingVertical: 4,
        borderTopWidth: first ? 0 : 1,
        borderTopColor: theme.colors.line2,
      }}
    >
      <Icon
        name={ok ? "check" : "circleDash"}
        size={15}
        strokeWidth={ok ? 3 : 2}
        tone={ok ? "green" : "faint"}
      />
      <Text size={13.5} weight={600} style={{ flex: 1 }}>
        {label}
      </Text>
      <View
        style={{
          height: 22,
          justifyContent: "center",
          paddingHorizontal: 8,
          borderRadius: theme.radii.tag,
          borderWidth: 1,
          borderColor: required && !ok ? theme.colors.warnText : theme.colors.line,
        }}
      >
        <Text size={11} weight={700} tone={required && !ok ? "warnText" : "muted"}>
          {required ? t("required") : t("advised")}
        </Text>
      </View>
      {!ok ? (
        <Button
          label={t("addKind")}
          variant="outline"
          size="sm"
          haptic={false}
          accessibilityLabel={t("addKindAria", { kind: label })}
          onPress={onAdd}
        />
      ) : null}
    </View>
  );
}

/** "capture.png n'a pas été ajoutée : format non accepté", dismissable. */
function RefusedLine({
  file,
  limitsText,
  onDismiss,
}: {
  file: RefusedFile;
  limitsText: string;
  onDismiss: () => void;
}) {
  const t = useTranslations("claim.proofs");
  const r = file.refusal;
  const why =
    r.reason === "format"
      ? t("refusedFormat", { limits: limitsText })
      : r.reason === "size"
        ? r.maxMb
          ? t("refusedSize", { mb: r.maxMb })
          : t("refusedSizeAny", { limits: limitsText })
        : t("refusedOther");
  return (
    <View
      testID="claim-refused"
      accessibilityRole="alert"
      style={{ flexDirection: "row", alignItems: "center", gap: 10 }}
    >
      <View style={{ flex: 1 }}>
        <Notice2>
          <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
            <Icon name="alert" size={15} tone="redText" />
            <Text size={13} style={{ flex: 1 }}>
              <Text face="mono" size={13} weight={600}>
                {file.name}
              </Text>
              {` ${why}`}
            </Text>
          </View>
        </Notice2>
      </View>
      <IconButton icon="close" label={t("dismissAria")} iconSize={13} onPress={onDismiss} />
    </View>
  );
}

/** A line with a red edge (the website's refused file). */
function Notice2({ children }: { children: ReactNode }) {
  const theme = useTheme();
  return (
    <View
      style={{
        paddingVertical: 8,
        paddingHorizontal: 10,
        borderRadius: theme.radii.lg,
        borderWidth: 1,
        borderColor: theme.colors.lineHi,
        borderStartWidth: 3,
        borderStartColor: theme.colors.red,
      }}
    >
      {children}
    </View>
  );
}

function SourceButton({
  label,
  icon,
  onPress,
  testID,
}: {
  label: string;
  icon: ReactNode;
  onPress: () => void;
  testID?: string;
}) {
  const t = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        flex: 1,
        minHeight: 92,
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        borderRadius: t.radii.tile,
        borderWidth: 1,
        borderStyle: "dashed",
        borderColor: t.colors.lineHi,
        backgroundColor: pressed ? t.colors.panel2 : t.colors.panel,
      })}
    >
      {icon}
      <Text weight={700} size={14}>
        {label}
      </Text>
    </Pressable>
  );
}

/** "Choisir un fichier": a slimmer line under the camera and the gallery (photos come first). */
function FileButton({
  label,
  hint,
  onPress,
  testID,
}: {
  label: string;
  hint: string;
  onPress: () => void;
  testID?: string;
}) {
  const t = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        minHeight: 52,
        paddingHorizontal: 14,
        paddingVertical: 8,
        borderRadius: t.radii.tile,
        borderWidth: 1,
        borderStyle: "dashed",
        borderColor: t.colors.lineHi,
        backgroundColor: pressed ? t.colors.panel2 : t.colors.panel,
      })}
    >
      <Icon name="clipboard" size={20} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text weight={700} size={14}>
          {label}
        </Text>
        <Text size={12} tone="muted">
          {hint}
        </Text>
      </View>
    </Pressable>
  );
}

function Tile({ children }: { children: ReactNode }) {
  return <View style={{ width: `${100 / COLUMNS}%`, padding: 4 }}>{children}</View>;
}

function ProofTile({
  proof,
  n,
  kindName,
  toMask,
  onOpen,
  onRemove,
}: {
  proof: Proof;
  n: number;
  kindName: string;
  /** Something personal is still to mask (never asked for a private report). */
  toMask: boolean;
  onOpen: () => void;
  onRemove: () => void;
}) {
  const t = useTranslations("claim.proofs");
  const tApp = useTranslations("app.claim");
  const theme = useTheme();
  const uploading = proof.status === "uploading";
  // A draft's view link that no longer opens: the file's icon, as before it loaded.
  const [failed, setFailed] = useState<string | null>(null);
  const picture = proof.image && proof.uri !== failed ? proof.uri : null;
  const pct = Math.round(proof.ratio * 100);
  return (
    <View style={{ gap: 4 }}>
      {/* the remove button sits beside the tile, never inside it (no button in a button) */}
      <View style={{ aspectRatio: 1 }}>
        <Pressable
          testID={`claim-proof-${n}`}
          accessibilityRole="button"
          accessibilityLabel={tApp("proofOpen", { n })}
          onPress={onOpen}
          style={{
            flex: 1,
            borderRadius: theme.radii.md,
            borderWidth: 1,
            borderColor: toMask ? theme.colors.warnText : theme.colors.line,
            backgroundColor: theme.colors.panel2,
            overflow: "hidden",
          }}
        >
          {picture ? (
            <Image
              source={{ uri: picture }}
              style={{ flex: 1, opacity: uploading ? 0.45 : 1 }}
              contentFit="cover"
              accessibilityIgnoresInvertColors
              onError={() => setFailed(picture)}
            />
          ) : (
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
              <Icon
                name={
                  proof.image ? "picture" : proof.mime.startsWith("video/") ? "image" : "clipboard"
                }
                size={26}
                tone="faint"
              />
            </View>
          )}
          <View
            style={{
              position: "absolute",
              top: 6,
              start: 6,
              paddingHorizontal: 5,
              borderRadius: theme.radii.xs,
              backgroundColor: theme.colors.paper,
            }}
          >
            <Text face="mono" weight={700} size={11}>
              {`P${n}`}
            </Text>
          </View>
          {uploading ? (
            <View style={{ position: "absolute", start: 8, end: 8, bottom: 8, gap: 4 }}>
              <Text face="mono" size={10.5} weight={700}>
                {tApp("uploading", { p: pct })}
              </Text>
              <View
                style={{
                  height: 4,
                  borderRadius: theme.radii.bar,
                  backgroundColor: theme.colors.lineHi,
                }}
              >
                <View
                  style={{
                    width: `${Math.max(4, pct)}%`,
                    height: 4,
                    borderRadius: theme.radii.bar,
                    backgroundColor: theme.colors.red,
                  }}
                />
              </View>
            </View>
          ) : toMask || proof.masked ? (
            <View style={{ position: "absolute", bottom: 6, start: 6 }}>
              <Chip
                size="sm"
                variant={proof.masked ? "green" : "warn"}
                icon={proof.masked ? "check" : "eyeOff"}
                label={proof.masked ? String(proof.boxes.length) : String(proof.suggestions.length)}
              />
            </View>
          ) : null}
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("removeAria", { n })}
          onPress={onRemove}
          hitSlop={8}
          style={{
            position: "absolute",
            top: 4,
            end: 4,
            width: 28,
            height: 28,
            borderRadius: 14,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: theme.colors.paper,
            borderWidth: 1,
            borderColor: theme.colors.lineHi,
          }}
        >
          <Icon name="close" size={13} />
        </Pressable>
      </View>
      <Text size={11.5} weight={600} tone="muted" numberOfLines={1}>
        {proof.name || kindName}
      </Text>
    </View>
  );
}

/** The proof's line (the website's card): sending, masked, zones to mask, being read, nothing. */
function StatusLine({ proof, toMask }: { proof: Proof; toMask: boolean }) {
  const t = useTranslations("claim.proofs");
  const s = proofStatus(proof);
  if (!s) return null;
  const warn = toMask && s.key === "toMaskN";
  return (
    <Text size={13} weight={warn ? 700 : 400} tone={warn ? "warnText" : "muted"}>
      {s.key === "maskedN" || s.key === "toMaskN" ? t(s.key, { n: s.n }) : t(s.key)}
    </Text>
  );
}

/** The proof in full, with the zones proposed (dotted) or masked (filled). */
function ProofView({ proof }: { proof: Proof }) {
  const theme = useTheme();
  // A restored proof's size is known once its picture loaded: the zones need the true ratio.
  const [loaded, setLoaded] = useState<{ w: number; h: number } | null>(null);
  const ratio =
    proof.width && proof.height
      ? proof.width / proof.height
      : loaded && loaded.w > 0 && loaded.h > 0
        ? loaded.w / loaded.h
        : 3 / 4;
  const zones = proof.masked
    ? proof.boxes.map((b) => ({ ...b, filled: true }))
    : proof.suggestions.map((b) => ({ ...b, filled: false }));
  if (!proof.uri || !proof.image) {
    return (
      <View style={{ alignItems: "center", paddingVertical: 24 }}>
        <Icon name="clipboard" size={30} tone="muted" />
      </View>
    );
  }
  return (
    <View
      style={{
        width: "100%",
        aspectRatio: ratio,
        alignSelf: "center",
        borderRadius: theme.radii.md,
        overflow: "hidden",
        backgroundColor: theme.colors.panel2,
      }}
    >
      <Image
        source={{ uri: proof.uri }}
        style={{ flex: 1 }}
        contentFit="contain"
        onLoad={(e) => {
          if (!proof.width || !proof.height) setLoaded({ w: e.source.width, h: e.source.height });
        }}
      />
      {/* The zones are measured on the picture itself: physical left / top, also in Arabic. */}
      {zones.map((b, i) => (
        <View
          key={i}
          style={{
            position: "absolute",
            left: `${b.x * 100}%`,
            top: `${b.y * 100}%`,
            width: `${b.w * 100}%`,
            height: `${b.h * 100}%`,
            borderWidth: b.filled ? 0 : 2,
            borderStyle: "dashed",
            borderColor: theme.colors.warnText,
            backgroundColor: b.filled ? theme.colors.mask : "transparent",
          }}
        />
      ))}
    </View>
  );
}

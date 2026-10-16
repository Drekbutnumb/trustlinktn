import { Image } from "expo-image";
import { useState, type ReactNode } from "react";
import { Pressable, View } from "react-native";

import { Button, Chip, Icon, Sheet, Text, useToast } from "@/components/ui";
import { pickFiles, type PickOptions } from "@/lib/api";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import type { Box, Pending, Proof } from "../data";
import type { ClaimForm } from "../hooks/useClaimForm";
import { CameraIcon } from "./parts";

const COLUMNS = 3;

/**
 * Step 3 · Les preuves: the camera and the gallery side by side, the thumbnails (with their upload
 * progress, the zones to mask, a remove button); a tap opens the proof with its proposed zones.
 */
export function ProofsStep({ form }: { form: ClaimForm }) {
  const t = useTranslations("claim");
  const tApp = useTranslations("app.claim");
  const tKinds = useTranslations("evidenceKinds");
  const toast = useToast();
  const [openId, setOpenId] = useState<string | null>(null);
  const openIndex = form.proofs.findIndex((p) => p.id === openId);
  const open = openIndex >= 0 ? form.proofs[openIndex] : null;
  // A proof restored from a draft has no file name: its kind says what it is.
  const nameOf = (p: Proof) =>
    p.name || (tKinds.has(p.kind) ? tKinds(p.kind) : tKinds("other"));

  const add = async (options: PickOptions) => {
    try {
      const assets = await pickFiles(options);
      if (assets.length) await form.addAssets(assets);
    } catch {
      toast.show(t("proofs.failed"), "error");
    }
  };

  return (
    <View style={{ gap: 16 }}>
      <Text size={13.5} tone="muted">
        {t("proofs.note", { n: form.minPhotos })}
      </Text>

      <View style={{ flexDirection: "row", gap: 10 }}>
        <SourceButton
          testID="claim-camera"
          label={tApp("camera")}
          icon={<CameraIcon size={24} />}
          onPress={() => void add({ camera: true })}
        />
        <SourceButton
          testID="claim-gallery"
          label={tApp("gallery")}
          icon={<Icon name="image" size={24} />}
          onPress={() => void add({ multiple: true, videos: true })}
        />
      </View>

      {form.proofs.length + form.pending.length > 0 ? (
        <View style={{ gap: 8 }}>
          <Text size={13} weight={600} tone="muted">
            {t("proofs.summary", { n: form.proofs.length })}
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", marginHorizontal: -4 }}>
            {form.proofs.map((p, i) => (
              <Tile key={p.id}>
                <ProofTile
                  proof={p}
                  n={i + 1}
                  onOpen={() => setOpenId(p.id)}
                  onRemove={() => form.removeProof(p.id)}
                />
              </Tile>
            ))}
            {form.pending.map((p) => (
              <Tile key={p.key}>
                <PendingTile pending={p} />
              </Tile>
            ))}
          </View>
        </View>
      ) : null}

      <Sheet
        open={open !== null}
        onClose={() => setOpenId(null)}
        title={open ? `P${openIndex + 1} · ${nameOf(open)}` : undefined}
        testID="claim-proof-sheet"
        footer={
          open ? (
            <View style={{ flexDirection: "row", gap: 10, paddingBottom: 6 }}>
              {open.toMask && !open.masked ? (
                <Button
                  label={t("proofs.mask")}
                  icon="eyeOff"
                  onPress={() => void form.maskProof(open.id)}
                  style={{ flex: 1 }}
                />
              ) : null}
              <Button
                label={tApp("remove")}
                variant="outline"
                icon="close"
                onPress={() => {
                  form.removeProof(open.id);
                  setOpenId(null);
                }}
                style={open.toMask && !open.masked ? undefined : { flex: 1 }}
              />
            </View>
          ) : null
        }
      >
        {open ? <ProofView key={`${open.id}:${open.uri ?? ""}`} proof={open} /> : null}
      </Sheet>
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

function Tile({ children }: { children: ReactNode }) {
  return <View style={{ width: `${100 / COLUMNS}%`, padding: 4 }}>{children}</View>;
}

function ProofTile({
  proof,
  n,
  onOpen,
  onRemove,
}: {
  proof: Proof;
  n: number;
  onOpen: () => void;
  onRemove: () => void;
}) {
  const t = useTranslations("claim");
  const tApp = useTranslations("app.claim");
  const theme = useTheme();
  const toMask = proof.toMask && !proof.masked;
  // A draft's view link that no longer opens: the file's icon, as before it loaded.
  const [failed, setFailed] = useState<string | null>(null);
  const picture = proof.image && proof.uri !== failed ? proof.uri : null;
  return (
    <Pressable
      testID={`claim-proof-${n}`}
      accessibilityRole="button"
      accessibilityLabel={tApp("proofOpen", { n })}
      onPress={onOpen}
      style={{
        aspectRatio: 1,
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
          style={{ flex: 1 }}
          contentFit="cover"
          accessibilityIgnoresInvertColors
          onError={() => setFailed(picture)}
        />
      ) : (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 4 }}>
          <Icon
            name={proof.image ? "image" : proof.mime.startsWith("video/") ? "picture" : "clipboard"}
            size={24}
            tone="muted"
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
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={tApp("remove")}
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
      {toMask || proof.masked ? (
        <View style={{ position: "absolute", bottom: 6, start: 6, end: 6 }}>
          <Chip
            size="sm"
            variant={proof.masked ? "green" : "warn"}
            icon={proof.masked ? "check" : "eyeOff"}
            label={proof.masked ? t("proofs.masked") : "!"}
          />
        </View>
      ) : null}
    </Pressable>
  );
}

function PendingTile({ pending }: { pending: Pending }) {
  const tApp = useTranslations("app.claim");
  const theme = useTheme();
  const pct = Math.round(pending.ratio * 100);
  return (
    <View
      accessibilityLabel={tApp("uploading", { p: pct })}
      style={{
        aspectRatio: 1,
        borderRadius: theme.radii.md,
        borderWidth: 1,
        borderColor: theme.colors.line,
        backgroundColor: theme.colors.panel2,
        overflow: "hidden",
      }}
    >
      {pending.image ? (
        <Image
          source={{ uri: pending.uri }}
          style={{ flex: 1, opacity: 0.45 }}
          contentFit="cover"
        />
      ) : (
        <View style={{ flex: 1 }} />
      )}
      <View style={{ position: "absolute", start: 8, end: 8, bottom: 8, gap: 4 }}>
        <Text face="mono" size={10.5} weight={700}>
          {tApp("uploading", { p: pct })}
        </Text>
        <View
          style={{ height: 4, borderRadius: theme.radii.bar, backgroundColor: theme.colors.lineHi }}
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
    </View>
  );
}

/** The proof in full, with the zones the automatic check proposes (dotted) or masked (filled). */
function ProofView({ proof }: { proof: Proof }) {
  const tApp = useTranslations("app.claim");
  const t = useTranslations("claim");
  const theme = useTheme();
  // A restored proof's size is known once its picture loaded: the zones need the true ratio.
  const [loaded, setLoaded] = useState<{ w: number; h: number } | null>(null);
  const ratio =
    proof.width && proof.height
      ? proof.width / proof.height
      : loaded && loaded.w > 0 && loaded.h > 0
        ? loaded.w / loaded.h
        : 3 / 4;
  return (
    <View style={{ gap: 12 }}>
      {proof.uri && proof.image ? (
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
              if (!proof.width || !proof.height) {
                setLoaded({ w: e.source.width, h: e.source.height });
              }
            }}
          />
          {/* The zones are measured on the picture itself: physical left / top, also in Arabic. */}
          {proof.boxes.map((b: Box, i) => (
            <View
              key={i}
              style={{
                position: "absolute",
                left: `${b.x * 100}%`,
                top: `${b.y * 100}%`,
                width: `${b.w * 100}%`,
                height: `${b.h * 100}%`,
                borderWidth: proof.masked ? 0 : 2,
                borderStyle: "dashed",
                borderColor: theme.colors.warnText,
                backgroundColor: proof.masked ? theme.colors.mask : "transparent",
              }}
            />
          ))}
        </View>
      ) : (
        <View style={{ alignItems: "center", paddingVertical: 24 }}>
          <Icon name="clipboard" size={30} tone="muted" />
        </View>
      )}
      {proof.boxes.length > 0 ? (
        <Text size={13} tone="muted">
          {tApp("maskHint")}
        </Text>
      ) : null}
      {proof.masked ? <Chip variant="green" icon="check" label={t("proofs.masked")} /> : null}
    </View>
  );
}

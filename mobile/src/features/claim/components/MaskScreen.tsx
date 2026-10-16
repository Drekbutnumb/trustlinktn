import { Image } from "expo-image";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  BackHandler,
  Pressable,
  ScrollView,
  useWindowDimensions,
  View,
  type GestureResponderEvent,
  type ViewStyle,
} from "react-native";

import { Button, Icon, Kicker, Text } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { evidenceViewUrl } from "../api";
import type { Proof } from "../data";
import { boxBetween, masksToSave, moveBox, readMasks, type Box } from "../web/rules";

type Drag =
  | { kind: "draw"; x0: number; y0: number; px: number; py: number }
  | { kind: "move"; i: number; px: number; py: number; box: Box };

/** The picture takes at most this share of the screen's height (the controls stay in view). */
const MAX_HEIGHT = 0.56;
const pct = (v: number): `${number}%` => `${Math.round(v * 100000) / 1000}%`;

/**
 * "MASQUER · P2" (drawing claim-desktop, state "masking"; the website's MaskEditor) on the phone,
 * in place of the form: the screenshot itself, the proposed zones as toggles (a tap hides or shows
 * one), "Tout masquer", zones drawn with a finger (then dragged, or removed with ×), the count,
 * "Terminé". Saved as the reporter's masks: a proposal a moderator checks before any copy is public;
 * the original is never touched. Android's back saves and goes back, as the website's Escape.
 */
export function MaskScreen({
  proof,
  n,
  isPrivate,
  onDone,
}: {
  proof: Proof;
  n: number;
  isPrivate: boolean;
  /** Saves the zones and goes back to the form. */
  onDone: (boxes: Box[]) => Promise<void>;
}) {
  const t = useTranslations("claim.mask");
  const tApp = useTranslations("app.claim");
  const theme = useTheme();
  const screen = useWindowDimensions();
  const [remote, setRemote] = useState<string | null>(null);
  const [unreadable, setUnreadable] = useState(false);
  const [loaded, setLoaded] = useState<{ w: number; h: number } | null>(null);
  // the zones as they were when the screen opened (later proposals come in unmasked)
  const [start] = useState(() => readMasks(proof.boxes, proof.suggestions));
  const [hidden, setHidden] = useState<boolean[]>(start.hidden);
  const [drawn, setDrawn] = useState<Box[]>(start.drawn);
  const [drawing, setDrawing] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [sketch, setSketch] = useState<Box | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [width, setWidth] = useState(0);
  const size = useRef({ w: 0, h: 0 });
  const drag = useRef<Drag | null>(null);

  // The file: the phone's own copy, else a short-lived link to the original (yours).
  const url = remote ?? proof.uri;
  const triedRemote = useRef(false);
  const fetchRemote = useCallback(() => {
    triedRemote.current = true;
    evidenceViewUrl(proof.id).then(
      (u) => {
        if (u) setRemote(u);
        else setUnreadable(true);
      },
      () => setUnreadable(true),
    );
  }, [proof.id]);
  const hasUri = !!proof.uri;
  useEffect(() => {
    if (!hasUri && proof.id && !triedRemote.current) fetchRemote();
  }, [hasUri, proof.id, fetchRemote]);

  const suggestions = proof.suggestions;
  const shown = suggestions.map((_, i) => hidden[i] ?? false);
  const total = suggestions.length + drawn.length;
  const masked = shown.filter(Boolean).length + drawn.length;

  const finish = async () => {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try {
      await onDone(masksToSave(suggestions, shown, drawn));
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };
  const finishRef = useRef(finish);
  useEffect(() => {
    finishRef.current = finish;
  });

  // Android's back: saves and goes back to the form (the website's Escape).
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      void finishRef.current();
      return true;
    });
    return () => sub.remove();
  }, []);

  const ratio =
    proof.width && proof.height
      ? proof.width / proof.height
      : loaded && loaded.w > 0 && loaded.h > 0
        ? loaded.w / loaded.h
        : 3 / 4;
  const frameW = width > 0 ? Math.min(width, screen.height * MAX_HEIGHT * ratio) : 0;
  const frameH = frameW / ratio;

  const share = (e: GestureResponderEvent, d: { px: number; py: number }) => {
    const { w, h } = size.current;
    return {
      dx: w > 0 ? (e.nativeEvent.pageX - d.px) / w : 0,
      dy: h > 0 ? (e.nativeEvent.pageY - d.py) / h : 0,
    };
  };

  const drop = (i: number) => {
    setDrawn((prev) => prev.filter((_, j) => j !== i));
    setSelected(null);
  };

  const zoneStyle = (b: Box): ViewStyle => ({
    position: "absolute",
    // The zones are measured on the picture itself: physical left / top, also in Arabic.
    left: pct(b.x),
    top: pct(b.y),
    width: pct(b.w),
    height: pct(b.h),
    borderRadius: theme.radii.xs,
  });
  const maskLook = {
    backgroundColor: theme.colors.mask,
    borderWidth: 1,
    borderColor: theme.colors.mask2,
  } as const;

  return (
    <ScrollView
      scrollEnabled={!drawing && !dragging}
      contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 24, gap: 12 }}
      testID="claim-mask"
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <Button
          label={t("back")}
          icon="arrowLeft"
          variant="subtle"
          size="sm"
          haptic={false}
          disabled={busy}
          onPress={() => void finish()}
          testID="mask-back"
        />
      </View>
      <View style={{ gap: 2 }}>
        <Kicker tone="muted">{t("k", { n })}</Kicker>
        {proof.name ? (
          <Text size={13.5} tone="textSoft" numberOfLines={1}>
            {proof.name}
          </Text>
        ) : null}
      </View>
      <Text size={13.5} tone="muted">
        {isPrivate ? t("notePrivate") : t("note")}
      </Text>

      <View
        onLayout={(e) => setWidth(e.nativeEvent.layout.width - 24)}
        style={{
          alignItems: "center",
          padding: 12,
          borderRadius: theme.radii.tile,
          backgroundColor: theme.colors.panel2,
        }}
      >
        {url && !unreadable && frameW > 0 ? (
          <View
            onLayout={(e) => {
              size.current = { w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height };
            }}
            style={{ width: frameW, height: frameH }}
            onStartShouldSetResponder={() => drawing}
            onMoveShouldSetResponder={() => drawing}
            onResponderTerminationRequest={() => false}
            onResponderGrant={(e) => {
              const { w, h } = size.current;
              const { locationX, locationY, pageX, pageY } = e.nativeEvent;
              drag.current = {
                kind: "draw",
                x0: w > 0 ? locationX / w : 0,
                y0: h > 0 ? locationY / h : 0,
                px: pageX,
                py: pageY,
              };
            }}
            onResponderMove={(e) => {
              const d = drag.current;
              if (d?.kind !== "draw") return;
              const { dx, dy } = share(e, d);
              setSketch(boxBetween(d.x0, d.y0, d.x0 + dx, d.y0 + dy));
            }}
            onResponderRelease={(e) => {
              const d = drag.current;
              drag.current = null;
              if (d?.kind !== "draw") return;
              const { dx, dy } = share(e, d);
              const box = boxBetween(d.x0, d.y0, d.x0 + dx, d.y0 + dy);
              setSketch(null);
              if (box) {
                setDrawn((prev) => [...prev, box]);
                setSelected(drawn.length);
              }
            }}
            accessibilityHint={drawing ? t("drawing") : undefined}
            testID="mask-frame"
          >
            <View
              style={{ flex: 1 }}
              pointerEvents={drawing ? "none" : "box-none"}
              accessible={false}
            >
              <Image
                source={{ uri: url }}
                style={{ position: "absolute", top: 0, bottom: 0, start: 0, end: 0 }}
                contentFit="fill"
                accessibilityLabel={t("imageAlt", { n })}
                onLoad={(e) => {
                  if (!proof.width || !proof.height) {
                    setLoaded({ w: e.source.width, h: e.source.height });
                  }
                }}
                onError={() => {
                  if (!triedRemote.current && proof.id) fetchRemote();
                  else setUnreadable(true);
                }}
              />
              {suggestions.map((s, i) => {
                const label = t(shown[i] ? "zoneHidden" : "zoneShown", {
                  n: i + 1,
                  kind: t(`kind.${s.kind}`),
                });
                return (
                  <Pressable
                    key={`s${i}`}
                    accessibilityRole="button"
                    aria-pressed={shown[i]}
                    accessibilityLabel={label}
                    onPress={() =>
                      setHidden(() => {
                        const next = [...shown];
                        next[i] = !next[i];
                        return next;
                      })
                    }
                    style={[
                      zoneStyle(s),
                      shown[i]
                        ? maskLook
                        : {
                            borderWidth: 1.5,
                            borderStyle: "dashed",
                            borderColor: theme.colors.warnText,
                            backgroundColor: theme.colors.warnBg,
                          },
                    ]}
                    testID="mask-zone"
                  />
                );
              })}
              {drawn.map((b, i) => (
                <View
                  key={`d${i}`}
                  style={[
                    zoneStyle(b),
                    maskLook,
                    selected === i ? { borderWidth: 2, borderColor: theme.colors.text } : null,
                  ]}
                  accessible
                  accessibilityRole="button"
                  accessibilityLabel={tApp("drawnAria", { n: i + 1 })}
                  onStartShouldSetResponder={() => !drawing}
                  onResponderTerminationRequest={() => false}
                  onResponderGrant={(e) => {
                    setSelected(i);
                    setDragging(true);
                    drag.current = {
                      kind: "move",
                      i,
                      px: e.nativeEvent.pageX,
                      py: e.nativeEvent.pageY,
                      box: b,
                    };
                  }}
                  onResponderMove={(e) => {
                    const d = drag.current;
                    if (d?.kind !== "move") return;
                    const { dx, dy } = share(e, d);
                    setDrawn((prev) =>
                      prev.map((x, j) => (j === d.i ? moveBox(d.box, dx, dy) : x)),
                    );
                  }}
                  onResponderRelease={() => {
                    drag.current = null;
                    setDragging(false);
                  }}
                  onResponderTerminate={() => {
                    drag.current = null;
                    setDragging(false);
                  }}
                  testID="mask-drawn"
                >
                  {selected === i ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t("removeAria", { n: i + 1 })}
                      onPress={() => drop(i)}
                      hitSlop={10}
                      style={{
                        position: "absolute",
                        top: -12,
                        end: -12,
                        width: 24,
                        height: 24,
                        borderRadius: 12,
                        alignItems: "center",
                        justifyContent: "center",
                        borderWidth: 1,
                        borderColor: theme.colors.lineHi,
                        backgroundColor: theme.colors.paper,
                      }}
                      testID="mask-drawn-remove"
                    >
                      <Icon name="close" size={11} strokeWidth={3} />
                    </Pressable>
                  ) : null}
                </View>
              ))}
              {sketch ? (
                <View
                  pointerEvents="none"
                  style={[zoneStyle(sketch), maskLook, { opacity: 0.8 }]}
                />
              ) : null}
            </View>
          </View>
        ) : unreadable ? (
          <Text size={13.5} tone="muted" style={{ paddingVertical: 40 }}>
            {t("unreadable")}
          </Text>
        ) : (
          <View style={{ paddingVertical: 40 }}>
            <ActivityIndicator color={theme.colors.muted} />
          </View>
        )}
      </View>

      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
        <Button
          label={t("all")}
          variant="outline"
          size="sm"
          haptic={false}
          disabled={suggestions.length === 0 || shown.every(Boolean)}
          onPress={() => setHidden(suggestions.map(() => true))}
          testID="mask-all"
        />
        <Button
          label={drawing ? t("drawing") : t("draw")}
          icon="pencil"
          variant={drawing ? "secondary" : "subtle"}
          size="sm"
          haptic={false}
          aria-pressed={drawing}
          disabled={!url || unreadable}
          onPress={() => {
            setDrawing((v) => !v);
            setSelected(null);
          }}
          testID="mask-draw"
        />
      </View>
      <Text size={12.5} tone="muted" aria-live="polite" testID="mask-count">
        {total === 0 ? t("none") : t("count", { n: masked, of: total })}
      </Text>
      {proof.processing === "pending" || proof.processing === "processing" ? (
        <Text size={12.5} tone="muted">
          {t("reading")}
        </Text>
      ) : null}
      {failed ? (
        <Text size={12.5} tone="redText" accessibilityRole="alert">
          {t("failed")}
        </Text>
      ) : null}
      <Button
        label={t("done")}
        size="lg"
        loading={busy}
        onPress={() => void finish()}
        testID="mask-done"
      />
    </ScrollView>
  );
}

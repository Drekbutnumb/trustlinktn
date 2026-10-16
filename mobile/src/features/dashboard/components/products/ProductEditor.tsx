import { useCallback, useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button, Icon, Text } from "@/components/ui";
import { ApiError, pickFiles, toUploadSource, uploadMedia, type PickedAsset } from "@/lib/api";
import { useLocale, useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import {
  addPhoto,
  createProduct,
  getProduct,
  getStoreReference,
  patchProduct,
  pause,
  publish,
  putVariants,
  removePhoto,
  type Product,
  type ProductPatch,
  type Reference,
} from "../../catalogue/api";
import { MISSING, STATUSES, type ProductStatus } from "../../catalogue/data";
import { axesFor, stepDone, STEPS, type Cell, type Step } from "../../catalogue/rules";
import { useErrorText } from "../../hooks";
import { formOf, releaseCheck, unique } from "../../logic";
import { Bar } from "../parts";
import {
  BaseStep,
  BuyerPreview,
  DeliveryStep,
  DescStep,
  PHOTO_SLOTS,
  PhotosStep,
  PriceStep,
  PublishStep,
  TagsStep,
  VariantsStep,
  type Governorate,
  type Names,
  type StepCtx,
  type When,
} from "./EditorSteps";

const SAVE_DELAY = 800;

/**
 * The product window on the phone (drawing dashboard-desktop, view product; the website's
 * ProductEditor), as a whole screen: the sheet's state and completeness with what is missing, the
 * eight steps in a strip, the step, "what the buyer will see" behind the eye. Everything saves
 * itself as a draft (PATCH 0.8 s after the last change, the stock grid with one PUT); nothing is
 * visible until "Publier". A sensitive category waits for a moderator. Photos come from the camera
 * or the gallery.
 */
export function ProductEditor({
  id,
  reference,
  onClose,
  onCreated,
}: {
  id: string;
  reference: Reference;
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const t = useTranslations("catalogue.editor");
  const tApp = useTranslations("app.dashboard");
  const locale = useLocale();
  const theme = useTheme();
  const errorText = useErrorText();
  const name = useCallback(
    (n: Names | undefined, code: string) => (n ? (n[locale as keyof Names] ?? n.fr) : code),
    [locale],
  );

  const [product, setProduct] = useState<Product | null>(null);
  const [step, setStep] = useState<Step>("photos");
  const [form, setForm] = useState<ProductPatch>({ category_code: reference.categories[0]?.code });
  const [cells, setCells] = useState<Cell[]>([]);
  const [rows, setRows] = useState<string[]>([]);
  const [cols, setCols] = useState<string[]>([]);
  const [when, setWhen] = useState<When>("now");
  const [releaseText, setReleaseText] = useState("");
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(0);
  const [preview, setPreview] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [missing, setMissing] = useState<string[]>([]);
  const [governorates, setGovernorates] = useState<Governorate[]>([]);
  const dirty = useRef<Set<keyof ProductPatch>>(new Set());
  const gridDirty = useRef(false);
  const creating = useRef<Promise<string> | null>(null);
  // The draft this window made itself: the address then names it, but it is not loaded again
  // (that would overwrite what is being typed).
  const made = useRef<string | null>(null);
  const productId = product?.id ?? null;

  const fail = useCallback((e: unknown) => setError(errorText(e)), [errorText]);

  // Load the product (or wait: a new one is made at the first change).
  useEffect(() => {
    const c = new AbortController();
    getStoreReference(c.signal).then(
      (r) => setGovernorates(r.governorates as Governorate[]),
      () => undefined,
    );
    if (id !== "new" && id !== made.current)
      getProduct(id, c.signal).then(
        (p) => {
          setProduct(p);
          setForm(formOf(p));
          setCells(
            p.variants.map((v) => ({
              options: v.options as Record<string, string>,
              stock: v.stock,
            })),
          );
          const axes = p.option_axes;
          setRows(unique(p.variants.map((v) => (v.options as Record<string, string>)[axes[0]])));
          setCols(unique(p.variants.map((v) => (v.options as Record<string, string>)[axes[1]])));
          setMissing(p.missing);
        },
        (e: unknown) => {
          if (!c.signal.aborted) fail(e);
        },
      );
    return () => c.abort();
  }, [id, fail]);

  /** The product's id, making the draft first if needed (the window's first change). */
  const ensure = useCallback(async (): Promise<string> => {
    if (productId) return productId;
    if (!creating.current) {
      creating.current = createProduct(form.category_code ?? "other").then((p) => {
        made.current = p.id;
        setProduct(p);
        setMissing(p.missing);
        onCreated(p.id);
        return p.id;
      });
      creating.current.catch(() => {
        creating.current = null;
      });
    }
    return creating.current;
  }, [productId, form.category_code, onCreated]);

  const change = (patch: ProductPatch) => {
    setForm((f) => ({ ...f, ...patch }));
    for (const k of Object.keys(patch)) dirty.current.add(k as keyof ProductPatch);
    setError(null);
  };

  const category = reference.categories.find((c) => c.code === form.category_code);
  const formKind = category?.form ?? "general";
  const axes = axesFor(formKind, form.type_code ?? null);
  const savedAxes = product?.option_axes ?? [];
  const axesKey = axes.join(",");

  // The latest values for the savers below, so their timers never restart on unrelated renders.
  const latest = useRef({ form, cells, axes, savedAxes, ensure, fail });
  useEffect(() => {
    latest.current = { form, cells, axes, savedAxes, ensure, fail };
  });

  /** Sends the fields that changed (PATCH); also called before publishing or closing. */
  const saveFields = useCallback(async () => {
    const keys = [...dirty.current];
    if (keys.length === 0) return;
    dirty.current.clear();
    const { form: now, ensure: make, fail: oops } = latest.current;
    const body: ProductPatch = {};
    for (const k of keys) (body as Record<string, unknown>)[k] = now[k];
    setSaving(true);
    try {
      const pid = await make();
      const out = await patchProduct(pid, body);
      setProduct(out);
      setMissing(out.missing);
    } catch (e) {
      oops(e);
    } finally {
      setSaving(false);
    }
  }, []);

  /** Sends the stock grid (the axes first when they changed); also called before publishing. */
  const saveGrid = useCallback(async () => {
    if (!gridDirty.current) return;
    gridDirty.current = false;
    const {
      cells: next,
      axes: gridAxes,
      savedAxes: saved,
      ensure: make,
      fail: oops,
    } = latest.current;
    try {
      const pid = await make();
      if (JSON.stringify(saved) !== JSON.stringify(gridAxes))
        await patchProduct(pid, { option_axes: gridAxes });
      const out = await putVariants(
        pid,
        (gridAxes.length ? next : next.slice(-1)).map((c) => ({
          options: c.options,
          stock: c.stock,
        })),
      );
      setProduct(out);
      setMissing(out.missing);
    } catch (e) {
      oops(e);
    }
  }, []);

  // Autosave: the fields 0.8 s after the last change, the grid 0.7 s after.
  useEffect(() => {
    if (dirty.current.size === 0) return;
    const timer = setTimeout(() => void saveFields(), SAVE_DELAY);
    return () => clearTimeout(timer);
  }, [form, saveFields]);
  useEffect(() => {
    if (!gridDirty.current) return;
    const timer = setTimeout(() => void saveGrid(), SAVE_DELAY - 100);
    return () => clearTimeout(timer);
  }, [cells, axesKey, saveGrid]);

  /** Nothing typed is lost: what waits for its timer is sent first. */
  const flush = useCallback(async () => {
    await saveFields();
    await saveGrid();
  }, [saveFields, saveGrid]);
  const close = useCallback(() => {
    void flush().finally(onClose);
  }, [flush, onClose]);

  /** A change of the grid: kept here at once, sent 0.7 s after the last change (like the fields). */
  const editCells = (next: Cell[]) => {
    setCells(next);
    gridDirty.current = true;
    setError(null);
  };

  const addAssets = async (assets: PickedAsset[]) => {
    const free = PHOTO_SLOTS - (product?.photos.length ?? 0);
    for (const asset of assets.slice(0, Math.max(0, free))) {
      setUploading((n) => n + 1);
      try {
        const pid = await ensure();
        const media = await uploadMedia((await toUploadSource(asset)) as unknown as File);
        const out = await addPhoto(pid, media.id);
        setProduct(out);
        setMissing(out.missing);
      } catch (e) {
        fail(e);
      } finally {
        setUploading((n) => n - 1);
      }
    }
  };

  const doPublish = async () => {
    setError(null);
    let at: string | null = null;
    if (when === "later") {
      const release = releaseCheck(releaseText, new Date());
      if (release.problem === "bad") {
        setError(tApp("badDate", { example: "2026-10-20 14:30" }));
        return;
      }
      if (release.problem === "pick") {
        setError(tApp("pickRelease"));
        return;
      }
      at = release.at;
    }
    setBusy(true);
    try {
      await flush();
      const pid = await ensure();
      if (when === "draft") {
        onClose();
        return;
      }
      const out = await publish(pid, at);
      setProduct(out);
      setMissing(out.missing);
    } catch (e) {
      if (e instanceof ApiError && e.code === "product_incomplete") {
        const d = (e.details ?? {}) as { missing?: string[] };
        setMissing(d.missing ?? missing);
        setError(t("incomplete"));
      } else fail(e);
    } finally {
      setBusy(false);
    }
  };

  const doPause = async (on: boolean) => {
    if (!productId) return;
    setBusy(true);
    try {
      setProduct(await pause(productId, on));
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const editorState = {
    photos: product?.photos.length ?? 0,
    name: form.name ?? "",
    typeCode: form.type_code ?? null,
    axes,
    cells: axes.length ? cells : cells.slice(-1),
    price: String(form.price ?? ""),
    description: form.description ?? "",
    hashtags: form.hashtags ?? [],
  };
  const si = STEPS.indexOf(step);
  const status: ProductStatus = (STATUSES as readonly string[]).includes(product?.status ?? "")
    ? (product?.status as ProductStatus)
    : "draft";
  const ctx: StepCtx = { reference, form, change, name, category };
  const completeness = product?.completeness ?? 0;
  const publishLabel = when === "draft" ? t("keepDraft") : t("publish");

  return (
    <Modal
      visible
      animationType={theme.reducedMotion ? "none" : "slide"}
      presentationStyle="fullScreen"
      onRequestClose={close}
    >
      <SafeAreaView
        style={{ flex: 1, backgroundColor: theme.colors.bg }}
        testID="product-editor"
        accessibilityLabel={t("aria")}
      >
        {/* a full-screen Modal is not resized by Android's keyboard: padding on both systems */}
        <KeyboardAvoidingView
          behavior={Platform.OS === "web" ? undefined : "padding"}
          style={{ flex: 1 }}
        >
          {/* the sheet: its state, its name, how complete it is */}
          <View
            style={{
              paddingHorizontal: 16,
              paddingTop: 8,
              paddingBottom: 10,
              gap: 8,
              borderBottomWidth: 1,
              borderBottomColor: theme.colors.line,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <HeadButton icon="close" label={t("close")} onPress={close} />
              <View style={{ flex: 1, gap: 1 }}>
                <Text caps size={10.5} tone="warnText">
                  {id === "new" && !product ? t("newK") : t(`status.${status}`)}
                </Text>
                <Text face="display" weight={700} size={18} numberOfLines={1}>
                  {form.name || t("newTitle")}
                </Text>
              </View>
              <HeadButton
                icon={preview ? "pencil" : "eye"}
                label={t("previewK")}
                on={preview}
                onPress={() => setPreview((p) => !p)}
              />
            </View>
            <View style={{ flexDirection: "row", alignItems: "baseline", gap: 6 }}>
              <Text face="display" weight={700} size={17} testID="editor-completeness">
                {completeness} %
              </Text>
              <Text size={12} tone="muted">
                {t("complete")}
              </Text>
            </View>
            <Bar ratio={completeness / 100} tone="warnText" />
            {missing.length > 0 ? (
              <Text size={12} tone="muted">
                {t("missing", {
                  list: missing
                    .map((m) =>
                      (MISSING as readonly string[]).includes(m)
                        ? t(`missingCodes.${m as (typeof MISSING)[number]}`)
                        : m,
                    )
                    .join(", "),
                })}
              </Text>
            ) : null}
          </View>

          {/* the eight steps */}
          <View style={{ borderBottomWidth: 1, borderBottomColor: theme.colors.line }}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ padding: 8, gap: 6 }}
              accessibilityLabel={t("stepsAria")}
            >
              {STEPS.map((s, i) => {
                const on = step === s;
                const done = stepDone(s, editorState);
                return (
                  <Pressable
                    key={s}
                    accessibilityRole="tab"
                    aria-selected={on}
                    onPress={() => {
                      setPreview(false);
                      setStep(s);
                    }}
                    hitSlop={{ top: 2, bottom: 2 }}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 8,
                      height: 40,
                      paddingHorizontal: 10,
                      borderRadius: theme.radii.md,
                      borderWidth: 1,
                      borderColor: on ? theme.colors.warnText : "transparent",
                      backgroundColor: on ? theme.colors.panel2 : "transparent",
                    }}
                  >
                    <View
                      style={{
                        width: 22,
                        height: 22,
                        borderRadius: 11,
                        alignItems: "center",
                        justifyContent: "center",
                        backgroundColor: done ? theme.colors.green : "transparent",
                        borderWidth: done ? 0 : 1,
                        borderColor: theme.colors.lineHi,
                      }}
                    >
                      {done ? (
                        <Icon name="check" size={12} tone="bg" strokeWidth={3} />
                      ) : (
                        <Text face="mono" size={11}>
                          {i + 1}
                        </Text>
                      )}
                    </View>
                    <Text size={13} weight={700} tone={on ? "text" : "textSoft"} numberOfLines={1}>
                      {t(`steps.${s}.nav`)}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>

          <ScrollView
            contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 28 }}
            keyboardShouldPersistTaps="handled"
          >
            {preview ? (
              <BuyerPreview ctx={ctx} product={product} />
            ) : (
              <>
                <View style={{ gap: 3 }}>
                  <Text face="display" weight={700} size={19} accessibilityRole="header">
                    <Text face="mono" size={12.5} tone="warnText">
                      0{si + 1}
                    </Text>{" "}
                    {t(`steps.${step}.title`)}
                  </Text>
                  <Text size={13} tone="muted">
                    {t(`steps.${step}.sub`)}
                  </Text>
                </View>
                {step === "photos" ? (
                  <PhotosStep
                    product={product}
                    uploading={uploading}
                    onPick={(camera) =>
                      void pickFiles({ camera, multiple: !camera }).then(addAssets)
                    }
                    onRemove={async (mediaId) => {
                      if (!productId) return;
                      const out = await removePhoto(productId, mediaId).catch((e: unknown) => {
                        fail(e);
                        return null;
                      });
                      if (out) {
                        setProduct(out);
                        setMissing(out.missing);
                      }
                    }}
                  />
                ) : null}
                {step === "base" ? <BaseStep ctx={ctx} /> : null}
                {step === "variants" ? (
                  <VariantsStep
                    ctx={ctx}
                    axes={axes}
                    rows={rows}
                    cols={cols}
                    setRows={setRows}
                    setCols={setCols}
                    cells={cells}
                    editCells={editCells}
                  />
                ) : null}
                {step === "price" ? <PriceStep ctx={ctx} /> : null}
                {step === "desc" ? <DescStep ctx={ctx} /> : null}
                {step === "tags" ? <TagsStep ctx={ctx} /> : null}
                {step === "delivery" ? (
                  <DeliveryStep ctx={ctx} governorates={governorates} />
                ) : null}
                {step === "publish" ? (
                  <PublishStep
                    ctx={ctx}
                    when={when}
                    setWhen={setWhen}
                    releaseText={releaseText}
                    setReleaseText={setReleaseText}
                    status={status}
                    onPause={(on) => void doPause(on)}
                    busy={busy}
                  />
                ) : null}
              </>
            )}
            {error ? (
              <Text size={13.5} tone="redText" accessibilityRole="alert">
                {error}
              </Text>
            ) : null}
          </ScrollView>

          {/* previous / next, and the main action on the last step */}
          <View
            style={{
              paddingHorizontal: 16,
              paddingVertical: 10,
              gap: 6,
              borderTopWidth: 1,
              borderTopColor: theme.colors.line,
              backgroundColor: theme.colors.paper,
            }}
          >
            <Text size={12} tone="muted" align="center" accessibilityLiveRegion="polite">
              {saving ? t("saving") : t("autosave")}
            </Text>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Button
                label={t("prev")}
                variant="secondary"
                disabled={si === 0}
                onPress={() => setStep(STEPS[si - 1]!)}
              />
              {step === "publish" || preview ? (
                <Button
                  label={publishLabel}
                  style={{ flex: 1 }}
                  loading={busy}
                  disabled={busy}
                  testID="editor-publish"
                  onPress={() => void doPublish()}
                />
              ) : (
                <Button
                  label={t("next", { step: t(`steps.${STEPS[si + 1]!}.nav`) })}
                  style={{ flex: 1 }}
                  iconEnd="chevronRight"
                  onPress={() => setStep(STEPS[si + 1]!)}
                />
              )}
            </View>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

function HeadButton({
  icon,
  label,
  onPress,
  on = false,
}: {
  icon: "close" | "eye" | "pencil";
  label: string;
  onPress: () => void;
  on?: boolean;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      aria-selected={on}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        borderRadius: theme.radii.tile,
        borderWidth: 1,
        borderColor: on ? theme.colors.warnText : theme.colors.line,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: pressed || on ? theme.colors.panel2 : "transparent",
      })}
    >
      <Icon name={icon} size={18} />
    </Pressable>
  );
}

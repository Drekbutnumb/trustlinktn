/**
 * "Mes preuves" on the phone (the website's `/proofs`; no drawing, built in the look of "Mes
 * commandes"): the purchases of the account with the proofs kept before any problem (the order
 * confirmation, the receipt, the store link and the day, the unboxing video filmed here with the
 * server's time), and for a verified store its orders' packing videos ("Mes envois"). Private; a
 * purchase's files join a claim in one tap ("Ouvrir un litige avec ces preuves"). "Ajouter un
 * achat" is the screen's main action; pull to refresh.
 */
import { router, type Href } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Linking, Pressable, View } from "react-native";

import {
  Button,
  Card,
  EmptyState,
  goBack,
  Header,
  Icon,
  Input,
  Screen,
  Segmented,
  Skeleton,
  Text,
} from "@/components/ui";
import { useGuideAnchor, useGuideStep, type GuideAnchorProps } from "@/features/guide";
import { useMe } from "@/lib/api";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { storeHref } from "@/lib/routes";
import { useTheme } from "@/theme";

import {
  listPurchases,
  patchPurchase,
  removeFile,
  removePurchase,
  type KeptFile,
  type Purchase,
  type Side,
} from "../api";
import { TILE_ROW, TILE_WIDTH } from "../data";
import {
  appendPurchases,
  canFilmPurchase,
  disputeLinkOf,
  hasUsable,
  orderLinkOf,
  replacePurchase,
  sourceOf,
} from "../logic";
import { KEEP_TIPS, PURCHASES_PAGE } from "../web/data";
import { useProofsReference } from "../web/hooks/useProofsReference";
import { hasRoom, purchaseName } from "../web/rules";
import { KeepSheet, type KeepTarget } from "./KeepSheet";
import { absolute, FileFacts, FileThumb, FilmButton, LinkText, useKindName } from "./parts";
import { RecorderSheet } from "./Recorder";

export function ProofsScreen() {
  const t = useTranslations("proofs");
  const tApp = useTranslations("app.proofs");
  const tErr = useTranslations("errors.codes");
  const tHead = useTranslations("header");
  const { me, isSignedIn, loading } = useMe();
  if (!isSignedIn) {
    return (
      <Screen>
        <Header
          titleSize={24}
          title={t("title")}
          backLabel={tApp("back")}
          back={() => goBack("/profile")}
        />
        {loading && !me ? (
          <>
            <Skeleton height={140} />
            <Skeleton height={90} />
          </>
        ) : (
          <EmptyState
            icon="lock"
            title={tErr("unauthorized")}
            action={
              <Button
                style={{ alignSelf: "center" }}
                label={tHead("signIn")}
                onPress={() => router.push("/sign-in" as Href)}
              />
            }
          />
        )}
      </Screen>
    );
  }
  return <Locker store={!!me?.verified_store} />;
}

function Locker({ store }: { store: boolean }) {
  const t = useTranslations("proofs");
  const tApp = useTranslations("app.proofs");
  const [side, setSide] = useState<Side>("buyer");
  const [items, setItems] = useState<Purchase[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [round, setRound] = useState(0);
  const [adding, setAdding] = useState(false);
  const reload = useCallback(() => setRound((n) => n + 1), []);
  // the guide "Premiers pas" lights the list (or its empty state) up; its step "Filmez vos colis"
  // shows a store's "Mes envois"
  const anchor = useGuideAnchor("proofs");
  const guideStep = useGuideStep();
  const [guided, setGuided] = useState<string | null>(null);
  if (guideStep !== guided) {
    setGuided(guideStep);
    if (guideStep === "packing" && store && side !== "store") {
      setSide("store");
      setItems(null);
      setCursor(null);
    }
  }

  useEffect(() => {
    const c = new AbortController();
    listPurchases({ side, limit: PURCHASES_PAGE }, c.signal).then(
      (page) => {
        setItems(page.items);
        setCursor(page.next_cursor);
        setFailed(false);
        setRefreshing(false);
      },
      () => {
        if (c.signal.aborted) return;
        setFailed(true);
        setRefreshing(false);
      },
    );
    return () => c.abort();
  }, [side, round]);

  const more = async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await listPurchases({ side, cursor, limit: PURCHASES_PAGE });
      setItems((prev) => appendPurchases(prev, page.items));
      setCursor(page.next_cursor);
    } catch {
      // the button stays: one more tap tries again
    } finally {
      setLoadingMore(false);
    }
  };

  const replace = (p: Purchase) => setItems((prev) => replacePurchase(prev, p));

  return (
    <Screen
      testID="proofs"
      onRefresh={() => {
        setRefreshing(true);
        reload();
      }}
      refreshing={refreshing}
      footer={
        side === "buyer" ? (
          <Button
            label={t("add")}
            icon="plus"
            size="lg"
            block
            onPress={() => setAdding(true)}
            testID="proofs-add"
          />
        ) : undefined
      }
    >
      <Header
        titleSize={24}
        title={t("title")}
        backLabel={tApp("back")}
        back={() => goBack("/profile")}
        sub={
          <Text size={12.5} tone="faint" testID="proofs-private">
            {t("private")}
          </Text>
        }
      />
      <Text size={14} tone="textSoft" lineHeight={21}>
        {t("lead")}
      </Text>
      {store ? (
        <Segmented
          testID="proofs-tabs"
          options={(["buyer", "store"] as const).map((k) => ({ id: k, label: t(`tabs.${k}`) }))}
          value={side}
          onChange={(k) => {
            setSide(k);
            setItems(null);
            setCursor(null);
          }}
        />
      ) : null}

      {failed ? (
        <View accessibilityRole="alert" style={{ gap: 10 }}>
          <Text size={13.5} tone="muted">
            {t("failed")}
          </Text>
          <Button
            label={t("retry")}
            variant="outline"
            size="sm"
            onPress={reload}
            style={{ alignSelf: "flex-start" }}
          />
        </View>
      ) : items === null ? (
        <>
          <Skeleton height={180} />
          <Skeleton height={140} />
        </>
      ) : items.length === 0 ? (
        <Empty side={side} onAdd={() => setAdding(true)} anchor={anchor} />
      ) : (
        <View {...anchor} style={{ gap: 12 }} testID="proofs-list">
          {items.map((p) => (
            <PurchaseCard
              key={p.id}
              purchase={p}
              onChanged={replace}
              onRemoved={() => setItems((prev) => (prev ?? []).filter((x) => x.id !== p.id))}
              onReload={reload}
            />
          ))}
        </View>
      )}
      {cursor ? (
        <Button
          label={t("more")}
          variant="outline"
          loading={loadingMore}
          onPress={() => void more()}
          style={{ alignSelf: "center" }}
          testID="proofs-more"
        />
      ) : null}

      <KeepSheet
        open={adding}
        onClose={() => setAdding(false)}
        target={{ outside: true }}
        onKept={replace}
      />
    </Screen>
  );
}

function Empty({
  side,
  onAdd,
  anchor,
}: {
  side: Side;
  onAdd: () => void;
  anchor: GuideAnchorProps;
}) {
  const t = useTranslations("proofs.empty");
  const theme = useTheme();
  return (
    <View
      {...anchor}
      testID="proofs-empty"
      style={{
        gap: 8,
        paddingHorizontal: 18,
        paddingVertical: 20,
        borderRadius: theme.radii.xl,
        borderWidth: 1,
        borderStyle: "dashed",
        borderColor: theme.colors.lineHi,
      }}
    >
      <Text weight={700} size={15}>
        {t("title")}
      </Text>
      {side === "store" ? (
        <Text size={13.5} tone="muted" lineHeight={20}>
          {t("storeText")}
        </Text>
      ) : (
        <>
          <Text size={13.5} tone="muted">
            {t("text")}
          </Text>
          {KEEP_TIPS.map((k) => (
            <View key={k} style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
              <View style={{ paddingTop: 3 }}>
                <Icon name="check" size={14} tone="green" strokeWidth={2.6} />
              </View>
              <Text size={13.5} lineHeight={20} style={{ flex: 1 }}>
                {t(`items.${k}`)}
              </Text>
            </View>
          ))}
          <Button
            label={t("cta")}
            size="sm"
            onPress={onAdd}
            style={{ alignSelf: "flex-start", marginTop: 4 }}
          />
        </>
      )}
    </View>
  );
}

function PurchaseCard({
  purchase: p,
  onChanged,
  onRemoved,
  onReload,
}: {
  purchase: Purchase;
  onChanged: (p: Purchase) => void;
  onRemoved: () => void;
  onReload: () => void;
}) {
  const t = useTranslations("proofs.card");
  const format = useFormatter();
  const theme = useTheme();
  const kindName = useKindName();
  const ref = useProofsReference();
  const [keep, setKeep] = useState<KeepTarget | null>(null);
  const [filming, setFilming] = useState(false);
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState(p.note ?? "");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const storeSide = p.side === "store";
  const day = p.purchased_on
    ? format.dateTime(new Date(`${p.purchased_on}T12:00:00`), {
        day: "numeric",
        month: "long",
        year: "numeric",
      })
    : null;
  const room = hasRoom(p);
  const canFilm = canFilmPurchase(p, ref?.packing_order_states ?? []);
  const orderLink = orderLinkOf(p);

  const act = async (run: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await run();
    } catch {
      setError(t("failed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card style={{ gap: 10 }} testID="proof-purchase">
      <View style={{ gap: 3 }}>
        <Text caps size={10.5} weight={600} tone="faint">
          {t(`source.${sourceOf(p)}`)}
          {p.order ? ` · ${p.order.reference}` : ""}
        </Text>
        <Text face="display" weight={700} size={19} numberOfLines={2}>
          {purchaseName(p) || t("unnamed")}
        </Text>
        <Text size={13} tone="muted">
          {[
            day ? t("on", { date: day }) : null,
            p.label && p.store ? p.store.name : null,
            t("files", { n: p.files.length, max: p.files_max }),
          ]
            .filter(Boolean)
            .join(" · ")}
        </Text>
      </View>
      {orderLink || p.store?.slug ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 16 }}>
          {orderLink ? (
            <LinkText onPress={() => router.push(orderLink as Href)}>{t("openOrder")}</LinkText>
          ) : null}
          {p.store?.slug ? (
            <LinkText onPress={() => router.push(storeHref(p.store!.slug!) as Href)}>
              {t("openStore")}
            </LinkText>
          ) : null}
        </View>
      ) : null}

      {editing ? (
        <View style={{ gap: 8 }}>
          <Input
            value={note}
            onChangeText={setNote}
            multiline
            maxLength={ref?.note_max_chars ?? 1000}
            accessibilityLabel={t("note")}
            placeholder={t("notePlaceholder")}
            style={{ minHeight: 64 }}
            testID="proof-note-input"
          />
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Button
              label={t("saveNote")}
              size="sm"
              loading={busy}
              onPress={() =>
                void act(async () => {
                  onChanged(await patchPurchase(p.id, { note: note.trim() || null }));
                  setEditing(false);
                })
              }
              testID="proof-note-save"
            />
            <Button
              label={t("cancel")}
              size="sm"
              variant="ghost"
              onPress={() => {
                setNote(p.note ?? "");
                setEditing(false);
              }}
            />
          </View>
        </View>
      ) : p.note ? (
        <View
          accessibilityLabel={`${t("note")} : ${p.note}`}
          style={{
            paddingHorizontal: 12,
            paddingVertical: 8,
            borderRadius: theme.radii.sm,
            borderWidth: 1,
            borderColor: theme.colors.line2,
            backgroundColor: theme.colors.input,
          }}
        >
          <Text size={13.5} lineHeight={20}>
            {p.note}
          </Text>
        </View>
      ) : null}

      {p.files.length ? (
        <View style={TILE_ROW}>
          {p.files.map((f) => (
            <FileTile
              key={f.id}
              file={f}
              name={kindName(f.evidence.kind)}
              onRemove={() => void act(async () => onChanged(await removeFile(p.id, f.id)))}
            />
          ))}
        </View>
      ) : null}

      {error ? (
        <Text size={13} tone="redText" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}

      <View
        style={{
          gap: 10,
          paddingTop: 10,
          borderTopWidth: 1,
          borderTopColor: theme.colors.line2,
        }}
      >
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
          {room ? (
            <Button
              label={t("addFiles")}
              icon="plus"
              size="sm"
              variant="outline"
              onPress={() => setKeep({ purchaseId: p.id })}
              testID="proof-add-files"
            />
          ) : (
            <Text size={12.5} tone="muted">
              {t("full", { max: p.files_max })}
            </Text>
          )}
          {canFilm ? (
            <FilmButton
              label={t(storeSide ? "filmPacking" : "filmUnboxing")}
              onPress={() => setFilming(true)}
              testID="proof-film"
            />
          ) : null}
          <Button
            label={t(p.note ? "editNote" : "addNote")}
            size="sm"
            variant="ghost"
            onPress={() => setEditing((e) => !e)}
          />
        </View>
        {hasUsable(p) ? (
          <LinkText onPress={() => router.push(disputeLinkOf(p) as Href)} testID="proof-dispute">
            {t("dispute")}
          </LinkText>
        ) : null}
        {confirming ? (
          <View style={{ gap: 8 }}>
            <Text size={12.5}>{t("removeConfirm")}</Text>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Button
                label={t("removeYes")}
                size="sm"
                variant="secondary"
                loading={busy}
                onPress={() =>
                  void act(async () => {
                    await removePurchase(p.id);
                    onRemoved();
                  })
                }
                testID="proof-remove-yes"
              />
              <Button
                label={t("cancel")}
                size="sm"
                variant="ghost"
                onPress={() => setConfirming(false)}
              />
            </View>
          </View>
        ) : (
          <Button
            label={t("remove")}
            size="sm"
            variant="subtle"
            onPress={() => setConfirming(true)}
            style={{ alignSelf: "flex-start" }}
            testID="proof-remove"
          />
        )}
      </View>

      <KeepSheet
        open={keep !== null}
        onClose={() => setKeep(null)}
        target={keep ?? { purchaseId: p.id }}
        onKept={onChanged}
      />
      <RecorderSheet
        open={filming}
        onClose={() => setFilming(false)}
        target={{
          purpose: storeSide ? "packing" : "unboxing",
          purchaseId: storeSide ? null : p.id,
          orderId: storeSide ? (p.order?.id ?? null) : null,
        }}
        onDone={(done) => {
          onChanged(done.purchase);
          onReload();
        }}
      />
    </Card>
  );
}

function FileTile({
  file,
  name,
  onRemove,
}: {
  file: KeptFile;
  name: string;
  onRemove: () => void;
}) {
  const t = useTranslations("proofs.file");
  const theme = useTheme();
  const url = absolute(file.view_url);
  return (
    <View
      testID="proof-file"
      style={{
        width: TILE_WIDTH,
        overflow: "hidden",
        borderRadius: theme.radii.md,
        borderWidth: 1,
        borderColor: theme.colors.line,
        backgroundColor: theme.colors.panel,
      }}
    >
      <View>
        <Pressable
          accessibilityRole={url ? "link" : undefined}
          accessibilityLabel={t("openAria", { name })}
          disabled={!url}
          onPress={() => {
            if (url) void Linking.openURL(url).catch(() => undefined);
          }}
        >
          <FileThumb file={file} height={96} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("removeAria", { name })}
          onPress={onRemove}
          hitSlop={11}
          testID="proof-file-remove"
          style={{
            position: "absolute",
            end: 6,
            top: 6,
            width: 24,
            height: 24,
            borderRadius: theme.radii.xs,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: theme.colors.screen,
          }}
        >
          <Icon name="close" size={11} tone="screenText" strokeWidth={3} />
        </Pressable>
      </View>
      <View style={{ gap: 4, paddingHorizontal: 10, paddingTop: 6, paddingBottom: 10 }}>
        <Text size={12.5} weight={700} numberOfLines={1}>
          {name}
        </Text>
        <FileFacts file={file} />
      </View>
    </View>
  );
}

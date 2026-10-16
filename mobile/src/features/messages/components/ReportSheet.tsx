/**
 * "Signaler" a message: the website's ticket window opened on a message (`openTicket({ subject:
 * "message", targetType: "message", targetId })`), so it starts at its third question: the reason,
 * then what happened with optional proofs. The reported side never learns who wrote; a moderator
 * reads this message, and nothing else of the conversation.
 */
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";

import { Button, Icon, Input, Label, Sheet, Text } from "@/components/ui";
import { ApiError, pickFiles } from "@/lib/api";
import { useLocale, useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { checkDraft, sendTicket, ticketReference, uploadProof, type TicketReference } from "../api";
import { CHECK_DEBOUNCE_MS, REPORT_PROOFS, REPORT_SUBJECT } from "../data";
import { reportHint, reportReady } from "../logic";

export interface ReportTarget {
  id: string;
  /** How the message reads on the ticket ("Un message de la commande ORD-…"). */
  label: string;
}

type Proof = { id: string; name: string; key: string };

export function ReportSheet({ target, onClose }: { target: ReportTarget | null; onClose: () => void }) {
  // a fresh ticket each time the sheet opens on a message
  return target ? <Report key={target.id} target={target} onClose={onClose} /> : null;
}

function Report({ target, onClose }: { target: ReportTarget; onClose: () => void }) {
  const t = useTranslations("shell.tickets");
  const tm = useTranslations("messages");
  const errors = useTranslations("errors.codes");
  const locale = useLocale() as "fr" | "ar" | "en";
  const theme = useTheme();
  const [ref, setRef] = useState<TicketReference | null>(null);
  const [reason, setReason] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [textBad, setTextBad] = useState(false);
  const [proofs, setProofs] = useState<Proof[]>([]);
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<{ number: string } | null>(null);

  useEffect(() => {
    const c = new AbortController();
    ticketReference(c.signal).then(setRef, () => undefined);
    return () => c.abort();
  }, []);

  // label words in the text, a little after typing stops
  useEffect(() => {
    const value = text.trim();
    const c = new AbortController();
    const timer = setTimeout(() => {
      if (!value) return setTextBad(false);
      checkDraft(value, c.signal).then(
        (r) => setTextBad((r.label_words ?? []).length > 0),
        () => undefined,
      );
    }, CHECK_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [text]);

  const subject = ref?.subjects.find((s) => s.code === REPORT_SUBJECT) ?? null;
  const name = (n: unknown) => (n as Record<string, string> | null)?.[locale] ?? "";
  const draft = { reason, text, textBad, proofRequired: !!subject?.proof_required, proofs: proofs.length };
  const ready = reportReady(draft) && !uploading && !sending;
  const hint = reportHint(draft);

  const addProof = async (key: string, kind: string) => {
    const [asset] = await pickFiles({});
    if (!asset) return;
    setUploading(true);
    setError(null);
    try {
      const ev = await uploadProof(asset, kind);
      setProofs((p) => [...p, { id: ev.id, name: asset.fileName ?? t(`proofs.${key}`), key }]);
    } catch {
      setError(t("proofFailed"));
    } finally {
      setUploading(false);
    }
  };

  const send = async () => {
    if (!reason || !ready) return;
    setSending(true);
    setError(null);
    try {
      const out = await sendTicket({
        subject: REPORT_SUBJECT,
        reason,
        target_type: "message",
        target_id: target.id,
        body: text.trim(),
        evidence_ids: proofs.map((p) => p.id),
      });
      setSent({ number: out.number });
    } catch (e) {
      setError(e instanceof ApiError && errors.has(e.code as never) ? errors(e.code as never) : t("failed"));
    } finally {
      setSending(false);
    }
  };

  const footer = sent ? (
    <Button label={t("done")} block onPress={onClose} testID="ticket-next" />
  ) : (
    <View style={{ gap: 8 }}>
      <Text size={12.5} tone={error ? "redText" : hint === "ok4" ? "muted" : "warnText"} accessibilityRole={error ? "alert" : undefined}>
        {error ?? t(`hints.${hint}`)}
      </Text>
      <Button label={t("send")} block disabled={!ready} loading={sending} onPress={() => void send()} testID="ticket-next" />
    </View>
  );

  return (
    <Sheet open onClose={onClose} title={tm("report")} footer={footer} testID="ticket-window">
      {sent ? (
        <View style={{ gap: 8 }} testID="ticket-sent">
          <View
            style={{
              alignSelf: "flex-start",
              transform: [{ rotate: "-3deg" }],
              borderWidth: 2,
              borderColor: theme.colors.green,
              borderRadius: theme.radii.sm,
              paddingHorizontal: 10,
              height: 28,
              justifyContent: "center",
            }}
          >
            <Text face="mono" size={11} weight={700} tone="green" style={{ letterSpacing: 1, textTransform: "uppercase" }}>
              {t("stamp")}
            </Text>
          </View>
          <Text face="display" size={28} weight={700}>
            #{sent.number}
          </Text>
          <Text size={14.5} tone="muted">
            {t("sentText")}
          </Text>
          <View style={{ gap: 8, marginTop: 6 }}>
            {(["received", "progress", "handled"] as const).map((k, i) => (
              <View
                key={k}
                style={{
                  borderRadius: theme.radii.tile,
                  borderWidth: 1,
                  borderColor: i ? theme.colors.line : theme.colors.green,
                  paddingHorizontal: 13,
                  paddingVertical: 10,
                }}
              >
                <Text caps size={10} tone={i ? "faint" : "green"}>
                  {t(`track.${k}`)}
                </Text>
                <Text size={12.5} tone="muted">
                  {t(`track.${k}V`)}
                </Text>
              </View>
            ))}
          </View>
        </View>
      ) : (
        <>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              padding: 12,
              borderRadius: theme.radii.strip,
              borderWidth: 1,
              borderStyle: "dashed",
              borderColor: theme.colors.lineHi,
              backgroundColor: theme.colors.input,
            }}
          >
            <Icon name="message" size={18} tone="stepBlue" />
            <View style={{ flex: 1 }}>
              <Text caps size={10.5} tone="muted">
                {t("slipK")}
              </Text>
              <Text size={13.5} weight={600}>
                {[name(subject?.name), target.label].filter(Boolean).join(" : ")}
              </Text>
            </View>
          </View>
          <Label>{t("titles.s3")}</Label>
          <View style={{ gap: 8 }}>
            {(subject?.reasons ?? []).map((r) => {
              const on = reason === r.code;
              return (
                <Pressable
                  key={r.code}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  onPress={() => setReason(r.code)}
                  testID="ticket-reason"
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 12,
                    minHeight: 48,
                    paddingHorizontal: 12,
                    paddingVertical: 10,
                    borderRadius: theme.radii.strip,
                    borderWidth: 1,
                    borderColor: on ? theme.colors.text : theme.colors.line,
                    backgroundColor: on ? theme.colors.panel2 : "transparent",
                  }}
                >
                  <View
                    style={{
                      width: 18,
                      height: 18,
                      borderRadius: 9,
                      borderWidth: on ? 6 : 1.5,
                      borderColor: on ? theme.colors.text : theme.colors.lineHi,
                    }}
                  />
                  <Text size={14} weight={600} style={{ flex: 1 }}>
                    {name(r.name)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <Label>{t("titles.s4")}</Label>
          <Input
            multiline
            value={text}
            onChangeText={setText}
            placeholder={t("textPh")}
            accessibilityLabel={t("textAria")}
            error={textBad ? t("textBad") : null}
            testID="ticket-text"
          />
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Label style={{ flex: 1 }}>{t(draft.proofRequired ? "proofNeeded" : "proofOptional")}</Label>
            <Text size={12} tone={draft.proofRequired && !proofs.length ? "warnText" : "muted"}>
              {draft.proofRequired ? (proofs.length ? t("proofAttached") : t("proofNeededFor")) : t("proofContent")}
            </Text>
          </View>
          <View style={{ flexDirection: "row", gap: 10 }}>
            {REPORT_PROOFS.map((p) => {
              const has = proofs.some((x) => x.key === p.key);
              return (
                <Pressable
                  key={p.key}
                  accessibilityRole="button"
                  disabled={uploading}
                  onPress={() => void addProof(p.key, p.kind)}
                  style={{
                    flex: 1,
                    alignItems: "center",
                    gap: 6,
                    paddingVertical: 12,
                    paddingHorizontal: 8,
                    borderRadius: theme.radii.strip,
                    borderWidth: 1,
                    borderStyle: "dashed",
                    borderColor: has ? theme.colors.green : theme.colors.lineHi,
                    opacity: uploading ? 0.6 : 1,
                  }}
                >
                  <Icon name={p.icon} size={18} tone={has ? "green" : "text"} />
                  <Text size={12.5} weight={700} tone={has ? "green" : "text"} align="center">
                    {t(`proofs.${p.key}`)}
                    {has ? " ✓" : ""}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {proofs.map((p) => (
            <Text key={p.id} size={12} tone="muted" numberOfLines={1}>
              {p.name}
            </Text>
          ))}
          <View
            style={{
              flexDirection: "row",
              gap: 10,
              paddingHorizontal: 13,
              paddingVertical: 11,
              borderRadius: theme.radii.tile,
              borderWidth: 1,
              borderColor: theme.colors.line2,
            }}
          >
            <View style={{ paddingTop: 2 }}>
              <Icon name="eyeOff" size={14} tone="green" />
            </View>
            <Text size={12.5} tone="muted" style={{ flex: 1 }}>
              {t("privacyTarget")} {tm("rules.report")}
            </Text>
          </View>
        </>
      )}
    </Sheet>
  );
}

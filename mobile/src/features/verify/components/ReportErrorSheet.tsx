import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";

import { Button, Icon, Input, Label, Sheet, Text } from "@/components/ui";
import { ApiError, pickFiles, toUploadSource } from "@/lib/api";
import { useLocale, useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import {
  checkTicketText,
  sendTicket,
  ticketReference,
  uploadProof,
  type TicketSubject,
} from "../api";
import {
  ERROR_TICKET_SUBJECT,
  TICKET_MIN_TEXT,
  TICKET_PROOFS,
  ticketLink,
  ticketReady,
} from "../data";

type Proof = { id: string; name: string; key: string };

/**
 * "Signaler une erreur dans ce rapport": the website opens its ticket window on the subject
 * "Un bug ou une idée"; the phone asks the same questions in a sheet: the reason, the link (the
 * report's own, already filled), what happened and proofs if any. Words: `shell.tickets`.
 * Mount it only while open (`{open ? <ReportErrorSheet open ... /> : null}`): each opening starts
 * a fresh slip.
 */
export function ReportErrorSheet({
  open,
  onClose,
  link: reportLink,
}: {
  open: boolean;
  onClose: () => void;
  /** The store link of the report (sent as "which one"). */
  link: string;
}) {
  const t = useTranslations("shell.tickets");
  const tReport = useTranslations("verify.report");
  const errors = useTranslations("errors.codes");
  const locale = useLocale() as "fr" | "ar" | "en";
  const theme = useTheme();
  const [subject, setSubject] = useState<TicketSubject | null>(null);
  const [reason, setReason] = useState<string | null>(null);
  const [link, setLink] = useState(reportLink);
  const [text, setText] = useState("");
  const [textBad, setTextBad] = useState(false);
  const [proofs, setProofs] = useState<Proof[]>([]);
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);

  // the subject's reasons (the parent mounts the sheet afresh each time it opens)
  useEffect(() => {
    const c = new AbortController();
    ticketReference(c.signal).then(
      (ref) => setSubject(ref.subjects.find((s) => s.code === ERROR_TICKET_SUBJECT) ?? null),
      () => undefined,
    );
    return () => c.abort();
  }, []);

  // label words in the text, a little after typing stops
  useEffect(() => {
    const value = text.trim();
    const c = new AbortController();
    const timer = setTimeout(() => {
      if (!value) return setTextBad(false);
      checkTicketText(value, c.signal).then(
        (r) => setTextBad((r.label_words ?? []).length > 0),
        () => undefined,
      );
    }, 400);
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [text]);

  const name = (n: unknown) => (n as Record<string, string> | null)?.[locale] ?? "";
  const proofRequired = !!subject?.proof_required;
  const ready = ticketReady({ reason, text, textBad, proofRequired, proofs: proofs.length });
  const hint = !reason
    ? t("hints.s3")
    : text.trim().length < TICKET_MIN_TEXT
      ? t("hints.short")
      : textBad
        ? t("hints.bad")
        : proofRequired && !proofs.length
          ? t("hints.proof")
          : t("hints.ok4");

  const addProof = async (key: string, kind: string, camera: boolean) => {
    const [asset] = await pickFiles({ camera });
    if (!asset) return;
    setUploading(true);
    setError(null);
    try {
      const file = await toUploadSource(asset);
      const ev = await uploadProof(file, kind);
      setProofs((p) => [...p, { id: ev.id, name: file.name ?? asset.fileName ?? key, key }]);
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
        subject: ERROR_TICKET_SUBJECT,
        reason,
        target_type: null,
        target_id: null,
        target_url: ticketLink(link),
        body: text.trim(),
        evidence_ids: proofs.map((p) => p.id),
      });
      setSent(out.number);
    } catch (e) {
      setError(e instanceof ApiError && errors.has(e.code) ? errors(e.code) : t("failed"));
    } finally {
      setSending(false);
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={sent ? t("titles.sent") : tReport("reportError")}
      testID="report-error-sheet"
      footer={
        sent ? (
          <Button label={t("done")} block size="lg" onPress={onClose} />
        ) : (
          <View style={{ gap: 8 }}>
            <Text
              size={12.5}
              tone={error ? "redText" : ready ? "muted" : "warnText"}
              accessibilityRole={error ? "alert" : undefined}
            >
              {error ?? hint}
            </Text>
            <Button
              testID="ticket-send"
              label={t("send")}
              block
              size="lg"
              loading={sending}
              disabled={!ready || uploading}
              onPress={() => void send()}
            />
          </View>
        )
      }
    >
      {sent ? (
        <View style={{ gap: 10 }} testID="ticket-sent">
          <View
            style={{
              alignSelf: "flex-start",
              borderWidth: 2,
              borderColor: theme.colors.green,
              borderRadius: theme.radii.sm,
              paddingHorizontal: 10,
              paddingVertical: 4,
              transform: [{ rotate: "-3deg" }],
            }}
          >
            <Text caps weight={700} tone="green">
              {t("stamp")}
            </Text>
          </View>
          <Text face="display" weight={700} size={28}>
            #{sent}
          </Text>
          <Text size={14.5} tone="muted" lineHeight={22}>
            {t("sentText")}
          </Text>
        </View>
      ) : (
        <>
          <Label>{t("titles.s3")}</Label>
          <View style={{ gap: 8 }}>
            {(subject?.reasons ?? []).map((r) => {
              const on = reason === r.code;
              return (
                <Pressable
                  key={r.code}
                  accessibilityRole="radio"
                  aria-selected={on}
                  onPress={() => setReason(r.code)}
                  testID="ticket-reason"
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 12,
                    minHeight: 48,
                    paddingHorizontal: 12,
                    borderWidth: 1,
                    borderRadius: theme.radii.strip,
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
                  <Text weight={600} size={14} style={{ flex: 1 }}>
                    {name(r.name)}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Input
            label={t("linkPh")}
            value={link}
            onChangeText={setLink}
            mono
            autoCapitalize="none"
            autoCorrect={false}
          />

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
            <Label style={{ flex: 1 }}>{t(proofRequired ? "proofNeeded" : "proofOptional")}</Label>
          </View>
          <View style={{ flexDirection: "row", gap: 8 }}>
            {TICKET_PROOFS.map((p) => {
              const has = proofs.some((x) => x.key === p.key);
              return (
                <Pressable
                  key={p.key}
                  accessibilityRole="button"
                  disabled={uploading}
                  onPress={() => void addProof(p.key, p.kind, p.camera)}
                  style={{
                    flex: 1,
                    alignItems: "center",
                    gap: 6,
                    minHeight: 64,
                    paddingVertical: 10,
                    paddingHorizontal: 6,
                    borderWidth: 1,
                    borderStyle: "dashed",
                    borderRadius: theme.radii.strip,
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
              padding: 12,
              borderWidth: 1,
              borderColor: theme.colors.line2,
              borderRadius: theme.radii.tile,
            }}
          >
            <Icon name="eyeOff" size={14} tone="green" />
            <Text size={12.5} tone="muted" lineHeight={19} style={{ flex: 1 }}>
              {t("privacy")}
            </Text>
          </View>
        </>
      )}
    </Sheet>
  );
}

/**
 * "Contacter un modérateur" on the phone (website: shell/tickets/TicketWindow, the same four
 * questions and the same rules, shared in `../shell/tickets/`): the subject, which one (things met
 * recently, or a pasted link), the reason, what happened with the proofs. The slip on the website's
 * left becomes the bar of four marks at the top. A problem with an order is a dispute: the sheet
 * says so. The reported side never learns who wrote. Phone touch: a screenshot from the gallery,
 * a photo from the camera, "Autre fichier" from the phone's files (a PDF, a picture, a video: the
 * website's `accept` of that button).
 */
import { router, type Href } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";

import { Button, Icon, Input, Kicker, Presence, Sheet, Text, tick } from "@/components/ui";
import { ApiError, pickDocuments, pickFiles, toUploadSource, uploadEvidence } from "@/lib/api";
import { useLocale, useTranslations } from "@/lib/i18n";
import { ROUTES } from "@/lib/routes";
import { useTheme } from "@/theme";

import { tokenOfVar } from "../logic";
import {
  checkTicketText,
  sendTicket,
  ticketReference,
  ticketTargets,
  type TicketReference,
  type TicketTarget,
} from "../shell/tickets/api";
import { PROOFS, SUBJECT_LOOK } from "../shell/tickets/data";
import {
  answered,
  linkOf,
  nextStep,
  previousStep,
  questionNumber,
  type TicketDraft,
  type TicketStep,
} from "../shell/tickets/rules";

type Proof = { id: string; name: string; key: string };

/**
 * What a ticket opens on (the website's `openTicket(preset)`): a subject, and the thing it is about.
 * With a subject it starts at question 2; with the thing too, at question 3 (a reported message).
 */
export interface TicketPreset {
  subject?: string;
  targetType?: string;
  targetId?: string;
  /** How the thing reads on the slip ("Un message de la commande ORD-…"). */
  targetLabel?: string;
  /**
   * The thing's link instead of an id: a public dispute is named by its public page (no claim id
   * is public), and the server makes the link that dispute.
   */
  targetUrl?: string;
}

export function TicketSheet({
  open,
  onClose,
  onSent,
  preset,
}: {
  open: boolean;
  onClose: () => void;
  onSent?: () => void;
  preset?: TicketPreset;
}) {
  // a fresh ticket each time the sheet opens (closed, the window is gone once it went down)
  return (
    <Presence open={open}>
      <TicketWindow onClose={onClose} onSent={onSent} preset={preset ?? {}} />
    </Presence>
  );
}

function TicketWindow({
  onClose,
  onSent,
  preset,
}: {
  onClose: () => void;
  onSent?: () => void;
  preset: TicketPreset;
}) {
  const t = useTranslations("shell.tickets");
  const errors = useTranslations("errors.codes");
  const locale = useLocale() as "fr" | "ar" | "en";
  const theme = useTheme();
  const [ref, setRef] = useState<TicketReference | null>(null);
  const [subject, setSubject] = useState<string | null>(preset.subject ?? null);
  const [step, setStep] = useState<TicketStep>(
    preset.subject ? (preset.targetId || preset.targetUrl ? 3 : 2) : 1,
  );
  const [targets, setTargets] = useState<TicketTarget[] | null>(null);
  const [target, setTarget] = useState<{ type: string; id: string; name: string } | null>(
    preset.targetId && preset.targetType
      ? { type: preset.targetType, id: preset.targetId, name: preset.targetLabel ?? "" }
      : null,
  );
  const [link, setLink] = useState(preset.targetUrl ?? "");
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

  // the things met recently, once a subject that points at something is chosen
  useEffect(() => {
    if (!subject) return;
    const c = new AbortController();
    ticketTargets(subject, c.signal).then(
      (r) => setTargets(r.items),
      () => setTargets([]),
    );
    return () => c.abort();
  }, [subject]);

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

  const subj = ref?.subjects.find((s) => s.code === subject) ?? null;
  const name = (n: unknown) => (n as Record<string, string> | null)?.[locale] ?? "";
  // what the slip calls the thing: the one picked, or the preset link's own label
  const targetName =
    target?.name || (preset.targetUrl && link === preset.targetUrl ? preset.targetLabel : "") || "";
  const reasonName = name(subj?.reasons.find((r) => r.code === reason)?.name);
  const draft: TicketDraft = {
    subject,
    needsTarget: !!subj?.target_type,
    proofRequired: !!subj?.proof_required,
    targetId: target?.id ?? null,
    link,
    reason,
    text,
    textBad,
    proofs: proofs.length,
  };
  const ok = answered(draft);
  const done = ok.filter(Boolean).length;
  const q = questionNumber(step, draft);
  const look = SUBJECT_LOOK[(subject ?? "") as keyof typeof SUBJECT_LOOK] ?? {
    icon: "flag" as const,
    color: "var(--red)",
  };

  const pickSubject = (code: string) => {
    const s = ref?.subjects.find((x) => x.code === code);
    tick();
    setSubject(code);
    setTarget(null);
    setTargets(null);
    setLink("");
    setReason(null);
    setStep(s?.target_type ? 2 : 3);
  };

  const addProof = async (key: string, kind: string) => {
    const accept = PROOFS.find((p) => p.key === key)?.accept ?? "";
    const assets =
      key === "file"
        ? await pickDocuments({ types: accept })
        : await pickFiles({ camera: key === "photo" });
    const asset = assets[0];
    if (!asset) return;
    setUploading(true);
    setError(null);
    try {
      const source = await toUploadSource(asset);
      const ev = await uploadEvidence(source, { kind });
      setProofs((p) => [...p, { id: ev.id, name: asset.fileName ?? source.name ?? kind, key }]);
    } catch {
      setError(t("proofFailed"));
    } finally {
      setUploading(false);
    }
  };

  const send = async () => {
    if (!subject || !reason) return;
    setSending(true);
    setError(null);
    try {
      const out = await sendTicket({
        subject,
        reason,
        target_type: target?.type ?? null,
        target_id: target?.id ?? null,
        target_url: target ? null : linkOf(link),
        body: text.trim(),
        evidence_ids: proofs.map((p) => p.id),
      });
      setSent({ number: out.number });
      onSent?.();
    } catch (e) {
      setError(
        e instanceof ApiError && errors.has(e.code as never)
          ? errors(e.code as never)
          : t("failed"),
      );
    } finally {
      setSending(false);
    }
  };

  const next = () => {
    if (sent) return onClose();
    if (!ok[step - 1]) return;
    if (step < 4) setStep(nextStep(step, draft));
    else void send();
  };

  const hint = sent
    ? t("hints.sent")
    : ok[step - 1]
      ? step === 4
        ? t("hints.ok4")
        : ""
      : step === 4
        ? text.trim().length < 20
          ? t("hints.short")
          : textBad
            ? t("hints.bad")
            : t("hints.proof")
        : t(`hints.s${step}`);
  const slip = sent
    ? t("slipSent")
    : subj
      ? `${name(subj.name)}${targetName ? ` : ${targetName}` : ""}${reason ? `. ${reasonName}.` : "."}`
      : t("slipEmpty");

  const option = (on: boolean) => ({
    borderWidth: 1,
    borderColor: on ? theme.colors.text : theme.colors.line,
    backgroundColor: on ? theme.colors.panel2 : "transparent",
    borderRadius: theme.radii.lg,
  });

  return (
    <Sheet
      open
      onClose={onClose}
      title={t("kicker")}
      testID="ticket-window"
      footer={
        <View style={{ gap: 8 }}>
          {error || hint ? (
            <Text
              size={12.5}
              tone={error ? "redText" : sent || ok[step - 1] ? "muted" : "warnText"}
              accessibilityRole={error ? "alert" : undefined}
            >
              {error ?? hint}
            </Text>
          ) : null}
          <View style={{ flexDirection: "row", gap: 8 }}>
            {!sent && step > 1 ? (
              <Button
                variant="outline"
                size="lg"
                label={t("back")}
                haptic={false}
                onPress={() => setStep(previousStep(step, draft))}
              />
            ) : null}
            <Button
              size="lg"
              label={sent ? t("done") : step === 4 ? t("send") : t("next")}
              loading={sending}
              disabled={(!sent && !ok[step - 1]) || uploading}
              onPress={next}
              style={{ flex: 1 }}
              testID="ticket-next"
            />
          </View>
        </View>
      }
    >
      {/* the slip: four marks fill while she answers */}
      <View style={{ gap: 6 }} testID="ticket-slip">
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Kicker tone={sent ? "green" : "muted"}>{sent ? t("sentK") : t("question", q)}</Kicker>
          </View>
          {sent ? (
            <Text face="mono" size={11} tone="faint">
              #{sent.number}
            </Text>
          ) : null}
        </View>
        <View style={{ flexDirection: "row", gap: 3 }}>
          {[0, 1, 2, 3].map((i) => (
            <View
              key={i}
              style={{
                flex: 1,
                height: 5,
                borderRadius: 3,
                backgroundColor: sent || i < done ? theme.colors.text : theme.colors.lineHi,
              }}
            />
          ))}
        </View>
        <Text face="display" weight={700} size={20}>
          {sent ? t("titles.sent") : t(`titles.s${step}`)}
        </Text>
        <Text size={12.5} tone="muted" numberOfLines={2}>
          {slip}
        </Text>
      </View>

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
            <Text
              face="mono"
              size={11}
              weight={700}
              tone="green"
              style={{ textTransform: "uppercase", letterSpacing: 1 }}
            >
              {t("stamp")}
            </Text>
          </View>
          <Text face="display" weight={700} size={28}>
            #{sent.number}
          </Text>
          <Text size={14.5} tone="muted">
            {t("sentText")}
          </Text>
          {(["received", "progress", "handled"] as const).map((k, i) => (
            <View
              key={k}
              style={{
                borderWidth: 1,
                borderColor: i ? theme.colors.line : theme.colors.green,
                borderRadius: theme.radii.tile,
                paddingHorizontal: 12,
                paddingVertical: 9,
                gap: 2,
              }}
            >
              <Text caps size={10} tone={i ? "faint" : "green"}>
                {t(`track.${k}`)}
              </Text>
              <Text size={13} tone="muted">
                {t(`track.${k}V`)}
              </Text>
            </View>
          ))}
        </View>
      ) : step === 1 ? (
        <View style={{ gap: 10 }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {(ref?.subjects ?? []).map((s) => {
              const l = SUBJECT_LOOK[s.code as keyof typeof SUBJECT_LOOK] ?? {
                icon: "flag" as const,
                color: "var(--muted)",
              };
              const on = subject === s.code;
              return (
                <Pressable
                  key={s.code}
                  accessibilityRole="button"
                  aria-selected={on}
                  onPress={() => pickSubject(s.code)}
                  testID={`ticket-subject-${s.code}`}
                  style={[
                    option(on),
                    {
                      width: "48.5%",
                      padding: 12,
                      gap: 8,
                      borderBottomWidth: on ? 3 : 1,
                      borderBottomColor: on ? theme.colors[tokenOfVar(l.color)] : theme.colors.line,
                    },
                  ]}
                >
                  <View
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: theme.radii.md,
                      backgroundColor: theme.colors.panel2,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Icon name={l.icon} size={17} tone={tokenOfVar(l.color)} />
                  </View>
                  <Text weight={700} size={14}>
                    {name(s.name)}
                  </Text>
                  {t.has(`subjectHints.${s.code}`) ? (
                    <Text size={12} tone="muted">
                      {t(`subjectHints.${s.code}`)}
                    </Text>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
          <Pressable
            accessibilityRole="link"
            onPress={() => {
              onClose();
              router.push(ROUTES.newClaim as Href);
            }}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 12,
              padding: 12,
              borderWidth: 1.5,
              borderStyle: "dashed",
              borderColor: theme.colors.warnText,
              borderRadius: theme.radii.lg,
            }}
          >
            <Icon name="claims" size={18} tone="warnText" />
            <View style={{ flex: 1, gap: 2 }}>
              <Text weight={700} size={13.5}>
                {t("disputeK")}
              </Text>
              <Text size={12.5} tone="muted">
                {t("disputeV")}
              </Text>
            </View>
            <Text weight={700} size={13}>
              {t("disputeGo")}
            </Text>
          </Pressable>
        </View>
      ) : step === 2 ? (
        <View style={{ gap: 8 }}>
          <Kicker tone="muted">{t("recent")}</Kicker>
          {targets && targets.length === 0 ? (
            <Text size={13} tone="muted">
              {t("noRecent")}
            </Text>
          ) : null}
          {(targets ?? []).map((x) => {
            const on = target?.id === x.id;
            return (
              <Pressable
                key={`${x.type}-${x.id}`}
                accessibilityRole="button"
                aria-selected={on}
                testID="ticket-target"
                onPress={() => {
                  tick();
                  setTarget({ type: x.type, id: x.id, name: x.name });
                  setLink("");
                  setStep(3);
                }}
                style={[
                  option(on),
                  { flexDirection: "row", alignItems: "center", gap: 12, padding: 10 },
                ]}
              >
                <View
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: theme.radii.tile,
                    backgroundColor: theme.colors.panel2,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Icon name={look.icon} size={18} strokeWidth={1.6} />
                </View>
                <View style={{ flex: 1, gap: 1 }}>
                  <Text weight={700} size={14} numberOfLines={1}>
                    {x.name}
                  </Text>
                  <Text size={12} tone="muted" numberOfLines={1}>
                    {x.sub}
                  </Text>
                </View>
                <Text face="mono" size={11} tone="faint">
                  {x.at
                    ? new Date(x.at).toLocaleDateString(locale, {
                        day: "2-digit",
                        month: "2-digit",
                      })
                    : ""}
                </Text>
              </Pressable>
            );
          })}
          <View style={{ marginTop: 8 }}>
            <Kicker tone="muted">{t("orLink")}</Kicker>
          </View>
          <Input
            value={link}
            onChangeText={(v) => {
              setLink(v);
              setTarget(null);
            }}
            placeholder={t("linkPh")}
            accessibilityLabel={t("linkPh")}
            keyboardType="url"
            autoCapitalize="none"
            autoCorrect={false}
          />
        </View>
      ) : step === 3 ? (
        <View style={{ gap: 8 }}>
          {(subj?.reasons ?? []).map((r) => {
            const on = reason === r.code;
            return (
              <Pressable
                key={r.code}
                accessibilityRole="radio"
                aria-checked={on}
                testID="ticket-reason"
                onPress={() => {
                  tick();
                  setReason(r.code);
                  setStep(4);
                }}
                style={[
                  option(on),
                  {
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 12,
                    minHeight: 48,
                    paddingHorizontal: 12,
                  },
                ]}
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
      ) : (
        <View style={{ gap: 10 }}>
          <Input
            multiline
            value={text}
            onChangeText={setText}
            placeholder={t("textPh")}
            accessibilityLabel={t("textAria")}
            error={textBad ? t("textBad") : null}
            style={{ minHeight: 130 }}
            testID="ticket-text"
          />
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Kicker tone="muted">
                {t(draft.proofRequired ? "proofNeeded" : "proofOptional")}
              </Kicker>
            </View>
            <Text size={12} tone={draft.proofRequired && !proofs.length ? "warnText" : "muted"}>
              {draft.proofRequired
                ? proofs.length
                  ? t("proofAttached")
                  : t("proofNeededFor")
                : t("proofContent")}
            </Text>
          </View>
          <View style={{ flexDirection: "row", gap: 8 }}>
            {PROOFS.map((p) => {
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
                    paddingHorizontal: 4,
                    borderWidth: 1,
                    borderStyle: "dashed",
                    borderColor: has ? theme.colors.green : theme.colors.lineHi,
                    borderRadius: theme.radii.lg,
                    opacity: uploading ? 0.6 : 1,
                  }}
                >
                  <Icon
                    name={p.key === "photo" ? "picture" : p.icon}
                    size={18}
                    tone={has ? "green" : "text"}
                  />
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
            <Text size={12.5} tone="muted" style={{ flex: 1 }}>
              {t(draft.needsTarget && subject !== "delivery" ? "privacyTarget" : "privacy")}
            </Text>
          </View>
        </View>
      )}
    </Sheet>
  );
}

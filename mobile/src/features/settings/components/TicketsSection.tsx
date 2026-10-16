/**
 * Mes tickets (website: TicketsSection; drawing: paper tickets with a stub and a state stamp). A
 * ticket opens in a sheet with its thread with the moderator, where she can add a precision while
 * it is open. "Nouveau ticket" (the screen's main action) opens the ticket window.
 */
import { useState } from "react";
import { Pressable, View } from "react-native";

import {
  Button,
  Card,
  EmptyState,
  Icon,
  Input,
  Presence,
  Segmented,
  Sheet,
  Skeleton,
  Text,
} from "@/components/ui";
import { useFormatter, useLocale, useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { appendPage, filterTickets, isOpenTicket, labelIn, type TicketFilter } from "../logic";
import { myTicket, myTickets, readTicket, writeOnTicket, type TicketRow } from "../web/api";
import { TICKET_FILTERS } from "../web/data";
import { Fact, Loading, useLoad } from "./parts";

type Ticket = TicketRow & Record<string, unknown>;

export function TicketsSection() {
  const t = useTranslations("settings.tickets");
  const tm = useTranslations("settings.tickets2");
  const { data, setData } = useLoad(myTickets);
  const [filter, setFilter] = useState<TicketFilter>("all");
  const [open, setOpen] = useState<Ticket | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  // "Voir plus": the next page of older tickets, added under the ones shown
  const more = async () => {
    if (!data?.next_cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const r = await myTickets(undefined, data.next_cursor);
      setData({
        ...data,
        items: appendPage(data.items, r.items),
        next_cursor: r.next_cursor,
      });
    } catch {
      // the button stays: she can try again
    } finally {
      setLoadingMore(false);
    }
  };
  if (!data) return <Loading rows={3} />;
  const rows = data.items as Ticket[];
  const shown = filterTickets(rows, filter);
  const openTicket = (r: Ticket) => {
    setOpen(r);
    if (r.unread_answer) {
      void readTicket(String(r.id)).catch(() => undefined);
      // the "nouvelle réponse" goes at once
      setData({
        ...data,
        items: data.items.map((x) => (x.id === r.id ? { ...x, unread_answer: false } : x)),
      });
    }
  };
  return (
    <View style={{ gap: 12 }} testID="tickets-section">
      <Segmented
        options={TICKET_FILTERS.map((f) => ({
          id: f,
          label: t(`filters.${f}`),
          count: filterTickets(rows, f).length,
        }))}
        value={filter}
        onChange={setFilter}
      />
      {rows.length === 0 ? (
        <Card>
          <EmptyState icon="clipboard" title={t("new")} text={t("none")} />
        </Card>
      ) : null}
      <View style={{ gap: 10 }}>
        {shown.map((r) => (
          <TicketCard key={String(r.id)} r={r} onOpen={() => openTicket(r)} />
        ))}
      </View>
      {data.next_cursor ? (
        <Button
          variant="outline"
          size="sm"
          label={tm("more")}
          loading={loadingMore}
          onPress={() => void more()}
          testID="tickets-more"
          style={{ alignSelf: "center" }}
        />
      ) : null}
      <ThreadSheet ticket={open} onClose={() => setOpen(null)} />
    </View>
  );
}

function TicketCard({ r, onOpen }: { r: Ticket; onOpen: () => void }) {
  const t = useTranslations("settings.tickets");
  const format = useFormatter();
  const locale = useLocale();
  const theme = useTheme();
  const handled = !isOpenTicket(r);
  const [now] = useState(() => Date.now());
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onOpen}
      testID="ticket-row"
      style={({ pressed }) => ({
        flexDirection: "row",
        borderWidth: 1,
        borderColor: pressed ? theme.colors.lineHi : theme.colors.line,
        borderRadius: theme.radii.lg,
        backgroundColor: theme.colors.panel,
        overflow: "hidden",
      })}
    >
      <View
        style={{
          width: 66,
          alignItems: "center",
          justifyContent: "center",
          gap: 4,
          paddingVertical: 12,
          backgroundColor: theme.colors.panel2,
          borderEndWidth: 1,
          borderStyle: "dashed",
          borderEndColor: theme.colors.lineHi,
        }}
      >
        <Icon name="clipboard" size={15} tone="muted" />
        <Text face="mono" size={10.5} weight={700}>
          #{String(r.number)}
        </Text>
      </View>
      <View style={{ flex: 1, padding: 12, gap: 3 }}>
        <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text caps size={10} tone="muted" numberOfLines={1}>
              {labelIn(r.subject_name, locale) || String(r.subject)}
            </Text>
            <Text weight={700} size={14.5} numberOfLines={2}>
              {labelIn(r.reason_name, locale) || String(r.reason)}
              {r.target_label ? ` (${String(r.target_label)})` : ""}
            </Text>
          </View>
          <Fact
            tone={handled ? "green" : "warn"}
            label={labelIn(r.status_name, locale) || String(r.status)}
            stamp
          />
        </View>
        <Text
          size={12}
          tone={r.unread_answer ? "green" : "muted"}
          weight={r.unread_answer ? 700 : 400}
        >
          {r.created_at ? format.relativeTime(new Date(String(r.created_at)), now) : ""}
          {r.unread_answer ? ` · ${t("newAnswer")}` : ""}
        </Text>
      </View>
    </Pressable>
  );
}

function ThreadSheet({ ticket, onClose }: { ticket: Ticket | null; onClose: () => void }) {
  // kept while it closes (the motion language: the window goes down before it goes)
  return (
    <Presence open={!!ticket}>
      {ticket ? <Thread key={String(ticket.id)} ticket={ticket} onClose={onClose} /> : null}
    </Presence>
  );
}

function Thread({ ticket, onClose }: { ticket: Ticket; onClose: () => void }) {
  const t = useTranslations("settings.tickets");
  const format = useFormatter();
  const locale = useLocale();
  const theme = useTheme();
  const id = String(ticket.id);
  const { data, reload } = useLoad((signal) => myTicket(id, signal));
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const handled = !isOpenTicket(ticket);
  const d = (data ?? null) as Record<string, unknown> | null;
  const messages =
    (d?.messages as { id: string; from_staff: boolean; body: string; at: string }[] | undefined) ??
    [];
  const send = async () => {
    if (text.trim().length < 2) return;
    setBusy(true);
    await writeOnTicket(id, text.trim()).catch(() => undefined);
    setText("");
    setBusy(false);
    reload();
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title={`#${String(ticket.number)} · ${labelIn(ticket.reason_name, locale) || String(ticket.reason)}`}
      testID="ticket-thread"
      footer={
        handled ? undefined : (
          <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Input
                value={text}
                onChangeText={setText}
                placeholder={t("addPh")}
                accessibilityLabel={t("addPh")}
                multiline
                style={{ minHeight: 46 }}
              />
            </View>
            <Button
              label={t("send")}
              loading={busy}
              disabled={text.trim().length < 2}
              onPress={() => void send()}
              style={{ height: 46 }}
            />
          </View>
        )
      }
    >
      {!d ? (
        <View style={{ gap: 8 }}>
          <Skeleton height={14} width="70%" />
          <Skeleton height={14} width="90%" />
        </View>
      ) : (
        <View style={{ gap: 12 }}>
          {d.body ? (
            <View style={{ gap: 3 }}>
              <Text caps size={10} tone="muted">
                {t("you")}
              </Text>
              <Text size={14}>{String(d.body)}</Text>
            </View>
          ) : null}
          {messages.map((m) => (
            <View
              key={m.id}
              style={{
                gap: 3,
                paddingStart: m.from_staff ? 10 : 0,
                borderStartWidth: m.from_staff ? 2 : 0,
                borderStartColor: theme.colors.green,
              }}
            >
              <Text caps size={10} tone="muted">
                {t(m.from_staff ? "moderator" : "you")} ·{" "}
                {format.dateTime(new Date(m.at), { dateStyle: "short", timeStyle: "short" })}
              </Text>
              <Text size={14}>{m.body}</Text>
            </View>
          ))}
        </View>
      )}
    </Sheet>
  );
}

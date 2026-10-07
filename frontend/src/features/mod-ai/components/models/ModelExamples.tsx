"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button, LoadMore, Skeleton, toast, useCursorPagination } from "@/components/ui";
import { refreshModCounts } from "@/features/shell";
import { Link } from "@/i18n";
import { moderationHref } from "@/lib/routes";

import { addExample, listExamples, type AiModel } from "../../api";
import { EXAMPLE_MAX, EXAMPLE_MIN } from "../../data";
import { CopyId, ErrorLine, useErrorText, When } from "../bits";
import { LabelName } from "../names";
import { LabelSelect } from "./fields";
import { Block } from "../predictions/OutputView";

/**
 * What staff taught the model (gold labels used from its next training), newest first, and the
 * form to add one: a text and its right class.
 */
export function ModelExamples({ model, version }: { model: AiModel; version: number }) {
  const t = useTranslations("modAi.models.examples");
  const common = useTranslations("modAi.common");
  const errorText = useErrorText();
  const [added, setAdded] = useState(0);
  const list = useCursorPagination((cursor, signal) => listExamples(model.name, cursor, signal), {
    key: `${model.name}|${version}|${added}`,
  });
  const [text, setText] = useState("");
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const valid = text.trim().length >= EXAMPLE_MIN && !!label;

  const submit = async () => {
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    try {
      const ex = await addExample(model.name, text.trim(), label);
      toast.success(t("added", { label: ex.label }), { description: t("addedText") });
      setText("");
      setLabel("");
      setAdded((n) => n + 1);
      refreshModCounts();
    } catch (e) {
      setError(e);
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-5" data-testid="ai-examples">
      <Block title={t("addTitle")}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
          className="flex flex-col gap-3 rounded-xl border border-line bg-input p-3.5"
          data-testid="ai-example-form"
        >
          <label className="flex flex-col gap-1.5">
            <span className="text-[12.5px] font-bold">{t("text")}</span>
            <textarea
              rows={3}
              minLength={EXAMPLE_MIN}
              maxLength={EXAMPLE_MAX}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t("placeholder")}
              className="w-full rounded-md border border-line bg-panel px-3 py-2 text-[13.5px] leading-normal text-text"
              data-testid="ai-example-text"
            />
          </label>
          <div className="flex flex-wrap items-end gap-3">
            <LabelSelect model={model} value={label} onChange={setLabel} />
            <Button
              type="submit"
              size="sm"
              loading={busy}
              disabled={!valid}
              data-testid="ai-example-add"
            >
              {t("add")}
            </Button>
            <span className="text-[11.5px] text-faint">{t("note")}</span>
          </div>
          {error ? <ErrorLine error={error} /> : null}
        </form>
      </Block>

      <Block title={t("listTitle")}>
        {list.status === "error" ? (
          <ErrorLine error={list.error} onRetry={() => void list.reload()} />
        ) : null}
        {list.loading && !list.items.length ? <Skeleton className="h-24 w-full" /> : null}
        {list.status === "ready" && !list.items.length ? (
          <p className="m-0 text-[13px] text-muted" data-testid="ai-examples-empty">
            {t("empty")}
          </p>
        ) : null}
        <ul className="m-0 flex list-none flex-col divide-y divide-line2 p-0">
          {list.items.map((ex) => (
            <li key={ex.id} className="flex flex-col gap-1 py-2.5" data-testid="ai-example">
              <span className="flex flex-wrap items-center gap-2">
                <LabelName model={model.name} label={ex.label} className="text-[13px] font-bold" />
                <span className="flex-1" />
                {ex.added_by ? (
                  <Link
                    href={moderationHref("users", ex.added_by)}
                    className="text-[12px] font-bold text-text no-underline hover:underline"
                  >
                    {t("by")}
                  </Link>
                ) : null}
                <When at={ex.created_at} />
                <CopyId id={ex.id} />
              </span>
              <p className="m-0 line-clamp-3 text-[13px] leading-normal [overflow-wrap:anywhere] text-muted">
                {ex.text}
              </p>
            </li>
          ))}
        </ul>
        <LoadMore
          pagination={list}
          label={common("more")}
          loadingLabel={common("loading")}
          errorLabel={common("failed")}
          retryLabel={common("retry")}
        />
      </Block>
    </div>
  );
}

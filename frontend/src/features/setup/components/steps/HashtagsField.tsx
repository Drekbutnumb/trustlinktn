"use client";

/**
 * "HASHTAGS DE LA BOUTIQUE · n SUR 5" (drawing `myTags`, `tagIdeas`): the shop's words as label
 * tags with "Retirer", a field with "Ajouter" (Enter adds too) while there is room, ideas under
 * it, and the line that says why they matter. A word is cleaned like the server does (no "#",
 * lower case, letters and digits) and checked before it joins; the server checks again.
 */
import { useTranslations } from "next-intl";
import { useId, useState } from "react";

import { Icon } from "@/components/ui";
import { cn } from "@/lib/utils";

import { HASHTAG_INPUT_MAX } from "./data";
import { FieldError, inputClass, labClass, noteClass, statusChipClass, toolClass } from "./parts";
import { checkHashtag, hashtagIdeas, limitOf } from "./rules";
import styles from "./steps.module.css";
import type { SetupCardProps } from "./types";

export function HashtagsField({ reference, details, onDetailsChange, errors }: SetupCardProps) {
  const t = useTranslations("setup.steps.identity");
  const id = useId();
  const [draft, setDraft] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const max = limitOf(reference, "hashtags_max");
  const tags = details.hashtags;
  const canAdd = tags.length < max;
  const ideas = canAdd ? hashtagIdeas(details.categories, tags) : [];
  const labelId = `${id}-label`;
  const hintId = `${id}-hint`;

  function add(word: string) {
    const check = checkHashtag(word, tags, max);
    if (check.ok) {
      onDetailsChange({ hashtags: [...tags, check.tag] });
      setDraft("");
      setProblem(null);
      return;
    }
    if (check.problem === "empty" || check.problem === "duplicate") {
      setDraft("");
      setProblem(null);
      return;
    }
    setProblem(check.problem);
  }

  return (
    <div role="group" aria-labelledby={labelId} data-slot="hashtags">
      <span id={labelId} className={labClass}>
        {t("hashtags", { count: tags.length, max })}
      </span>
      <div className="flex flex-wrap items-center gap-1.5">
        {tags.map((tag) => (
          <span key={tag} className={styles.tag} data-slot="hashtag">
            <bdi>#{tag}</bdi>
            <button
              type="button"
              onClick={() => onDetailsChange({ hashtags: tags.filter((item) => item !== tag) })}
              aria-label={t("removeTag", { tag: `#${tag}` })}
              className="flex cursor-pointer border-0 bg-transparent p-0.5 text-inherit opacity-60 hover:opacity-100 focus-visible:outline-2 focus-visible:outline-red"
            >
              <Icon name="close" size={10} strokeWidth={3} />
            </button>
          </span>
        ))}
        {canAdd ? (
          <span className="inline-flex gap-1.5">
            <input
              type="text"
              value={draft}
              maxLength={HASHTAG_INPUT_MAX}
              placeholder={t("hashtagPlaceholder")}
              aria-label={t("hashtagAria")}
              aria-describedby={problem ? hintId : undefined}
              aria-invalid={problem ? true : undefined}
              onChange={(event) => {
                setDraft(event.target.value);
                setProblem(null);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  add(draft);
                }
              }}
              data-slot="hashtag-input"
              dir="auto"
              className={cn(inputClass, "w-[150px] px-2.5 py-[7px] font-mono text-[13px]")}
            />
            <button
              type="button"
              onClick={() => add(draft)}
              className={cn(toolClass, "h-auto cursor-pointer")}
            >
              {t("add")}
            </button>
          </span>
        ) : null}
      </div>
      {ideas.length > 0 ? (
        <div className="mt-[7px] flex flex-wrap gap-1.5" data-slot="hashtag-ideas">
          {ideas.map((idea) => (
            <button
              key={idea}
              type="button"
              onClick={() => add(idea)}
              className={cn(
                statusChipClass,
                "cursor-pointer bg-transparent font-mono text-muted hover:border-line-hi hover:bg-panel2 hover:text-text",
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red",
              )}
            >
              + <bdi>#{idea}</bdi>
            </button>
          ))}
        </div>
      ) : null}
      <p className={cn(noteClass, "m-0 mt-[5px]")}>{t("hashtagsNote")}</p>
      <FieldError id={hintId} code={problem ?? errors.hashtags} max={max} />
    </div>
  );
}

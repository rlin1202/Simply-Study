"use client";

import { PlusIcon, XIcon } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { FieldError } from "@/components/field-error";
import { FormDialog } from "@/components/form-dialog";
import type { TextHandle } from "@/components/rich-text/use-text-editor";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Segmented } from "@/components/ui/segmented";
import type { Question } from "@/db/queries/quizzes";
import type { QuestionKind } from "@/db/schema";
import { LIMITS } from "@/lib/flashcards/limits";

import { DescriptionField } from "../../../tasks/description-field";
import { FormButtons } from "../../form-buttons";
import { useTextForm } from "../../use-text-form";
import { createQuestionAction, updateQuestionAction } from "../actions";

/** `key` stays with an option when one above it is removed. */
type Option = { key: string; textMd: string; isCorrect: boolean };
/** Both kinds have their own answers here, so switching back and forth loses nothing. */
type Draft = { kind: QuestionKind; questionMd: string; options: Option[]; answerMd: string };

const KINDS = [
  { value: "choice" as const, label: "Options" },
  { value: "self_check" as const, label: "Check yourself" },
];

const blankOption = (): Option => ({ key: crypto.randomUUID(), textMd: "", isCorrect: false });
const blankDraft = (kind: QuestionKind): Draft => ({
  kind,
  questionMd: "",
  options: [blankOption(), blankOption()],
  answerMd: "",
});
const draftOf = ({ kind, questionMd, options }: Question): Draft => ({
  ...blankDraft(kind),
  questionMd,
  ...(kind === "choice"
    ? { options: options.map((option) => ({ ...option, key: crypto.randomUUID() })) }
    : { answerMd: options[0]?.textMd ?? "" }),
});
/** What is sent to the server. */
const inputOf = ({ kind, questionMd, options, answerMd }: Draft) => ({
  kind,
  questionMd,
  options:
    kind === "choice"
      ? options.map(({ textMd, isCorrect }) => ({ textMd, isCorrect }))
      : [{ textMd: answerMd, isCorrect: true }],
});

/** Adds a question when `question` is null, and otherwise edits it. */
export function QuestionDialog({
  quizId,
  question,
  onClose,
  returnFocus,
}: {
  quizId: string;
  question: Question | null;
  onClose: () => void;
  returnFocus: (event: Event) => void;
}) {
  const id = useId();
  // Kept as it was when the form opened, also if the page behind it loads again.
  const [opened] = useState(question);
  const [start, setStart] = useState(() => (opened ? draftOf(opened) : blankDraft("choice")));
  const [draft, setDraft] = useState(start);
  /** The id of a new question. Trying again after a lost answer then can't add a second one. */
  const [newId, setNewId] = useState(() => crypto.randomUUID());
  const questionField = useRef<TextHandle>(null);
  const answerField = useRef<TextHandle>(null);
  const optionFields = useRef(new Map<string, TextHandle>());
  const addButton = useRef<HTMLButtonElement>(null);
  const edit = (change: Partial<Draft>) => setDraft((before) => ({ ...before, ...change }));

  const { error, isSaving, save, clearError } = useTextForm({
    noun: "Question",
    isNew: !opened,
    send: () =>
      opened
        ? updateQuestionAction(opened.id, opened.version, inputOf(draft))
        : createQuestionAction(quizId, newId, inputOf(draft)),
    focusOn(field) {
      if (!field?.startsWith("options")) return questionField.current?.focus();
      if (draft.kind === "self_check") return answerField.current?.focus();
      // "options" alone is about all of them, such as none that is ticked.
      const place = Number(field.split(".")[1] ?? 0);
      optionFields.current.get(draft.options[place]?.key)?.focus();
    },
    onClose,
    onNext() {
      const next = blankDraft(draft.kind);
      setStart(next);
      setDraft(next);
      setNewId(crypto.randomUUID());
    },
  });
  const errorOf = (field: string) => (error?.field === field ? error.error : null);

  /** The option that gets the focus once it is on the page, or null for the button that adds one. */
  const focusNext = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (focusNext.current === undefined) return;
    if (focusNext.current === null) addButton.current?.focus();
    else optionFields.current.get(focusNext.current)?.focus();
    focusNext.current = undefined;
  }, [draft.options]);

  const changeOption = (key: string, change: Partial<Option>) =>
    setDraft((before) => ({
      ...before,
      options: before.options.map((option) => (option.key === key ? { ...option, ...change } : option)),
    }));
  function addOption() {
    const option = blankOption();
    focusNext.current = option.key;
    edit({ options: [...draft.options, option] });
  }
  function removeOption(key: string) {
    const place = draft.options.findIndex((option) => option.key === key);
    const options = draft.options.filter((option) => option.key !== key);
    focusNext.current = options[place]?.key ?? null;
    // Errors belong to a place, and another option has that now.
    clearError();
    edit({ options });
  }

  return (
    <FormDialog
      title={opened ? "Edit question" : "New question"}
      description={
        draft.kind === "choice"
          ? "Tick every option that is correct."
          : "You think of the answer, look at it and say whether you knew it."
      }
      // With the answers of the other kind, which would be lost too.
      isDirty={JSON.stringify(draft) !== JSON.stringify(start)}
      focusFirst={() => questionField.current?.focus()}
      onClose={onClose}
      returnFocus={returnFocus}
    >
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          save(false);
        }}
      >
        {/* Disabled while saving, or edits made in that moment would be lost. */}
        <fieldset disabled={isSaving} className="flex min-w-0 flex-col gap-4">
          <Segmented
            label="How it is answered"
            options={KINDS}
            value={draft.kind}
            onChange={(kind) => {
              clearError();
              edit({ kind });
            }}
          />
          <DescriptionField
            ref={questionField}
            label="Question"
            value={draft.questionMd}
            onChange={(questionMd) => edit({ questionMd })}
            error={errorOf("questionMd")}
            disabled={isSaving}
          />
          {draft.kind === "self_check" ? (
            <DescriptionField
              ref={answerField}
              label="Answer"
              value={draft.answerMd}
              onChange={(answerMd) => edit({ answerMd })}
              error={errorOf("options.0") ?? errorOf("options")}
              disabled={isSaving}
            />
          ) : (
            <div
              role="group"
              aria-label="Options"
              aria-describedby={errorOf("options") ? `${id}-options-error` : undefined}
              className="flex flex-col gap-3"
            >
              {draft.options.map(({ key, textMd, isCorrect }, place) => (
                <div key={key} className="flex items-start gap-3">
                  <Checkbox
                    aria-label={`Option ${place + 1} is correct`}
                    checked={isCorrect}
                    onCheckedChange={(checked) => changeOption(key, { isCorrect: checked === true })}
                    // In the middle of the field's first line.
                    className="mt-10 touch:mt-10.5"
                  />
                  <div className="min-w-0 flex-1">
                    <DescriptionField
                      ref={(field) => {
                        if (field) optionFields.current.set(key, field);
                        else optionFields.current.delete(key);
                      }}
                      label={`Option ${place + 1}`}
                      hasButtons={false}
                      value={textMd}
                      onChange={(next) => changeOption(key, { textMd: next })}
                      error={errorOf(`options.${place}`)}
                      disabled={isSaving}
                    />
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove option ${place + 1}`}
                    disabled={draft.options.length <= LIMITS.minOptions}
                    className="mt-7.5 touch:mt-7"
                    onClick={() => removeOption(key)}
                  >
                    <XIcon aria-hidden />
                  </Button>
                </div>
              ))}
              {errorOf("options") && <FieldError inputId={`${id}-options`}>{errorOf("options")!}</FieldError>}
              <Button
                ref={addButton}
                type="button"
                variant="outline"
                // Disabled would lose the focus that removing an option gave it.
                aria-disabled={draft.options.length >= LIMITS.maxOptions}
                className="self-start aria-disabled:opacity-50"
                onClick={() => draft.options.length < LIMITS.maxOptions && addOption()}
              >
                <PlusIcon aria-hidden />
                {draft.options.length < LIMITS.maxOptions ? "Add option" : `${LIMITS.maxOptions} options at most`}
              </Button>
            </div>
          )}
          <FormButtons
            noun="Question"
            isNew={!opened}
            isSaving={isSaving}
            error={error}
            onSaveAndGoOn={() => save(true)}
          />
        </fieldset>
      </form>
    </FormDialog>
  );
}

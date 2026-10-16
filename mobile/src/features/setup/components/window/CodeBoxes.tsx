import { CodeBoxes as KitCodeBoxes } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";

import { CODE_LENGTH } from "../../web/components/window/data";
import { digitsOf } from "../../web/components/window/view";

export interface CodeBoxesProps {
  value: string;
  onChange: (value: string) => void;
  /** The sixth digit is in: the parent confirms. */
  onComplete: (value: string) => void;
  readOnly?: boolean;
  invalid?: boolean;
}

/**
 * The six boxes of the e-mail code (drawing `ob-boxes`): the kit's code boxes in the window's own
 * colour, small. Only digits go in; the parent sends the code at the sixth digit.
 */
export function CodeBoxes({
  value,
  onChange,
  onComplete,
  readOnly = false,
  invalid = false,
}: CodeBoxesProps) {
  const tr = useTranslations("setup.window.mail");
  return (
    <KitCodeBoxes
      label={tr("group")}
      value={value}
      onChangeText={(raw) => {
        const digits = digitsOf(raw, CODE_LENGTH);
        onChange(digits);
        if (digits.length === CODE_LENGTH && digits !== value) onComplete(digits);
      }}
      length={CODE_LENGTH}
      readOnly={readOnly}
      invalid={invalid}
      size="sm"
      activeTone="stepBlue"
      caret={false}
      inputTestID="email-code-input"
    />
  );
}

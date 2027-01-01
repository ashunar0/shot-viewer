import { Button, IconButton } from "@hisui-ui/react";
import { Hint } from "../../shared/hint";
import { DiffIcon, FocusIcon, StrobeIcon } from "../../shared/icons";
import type { DiffMode } from "../comparison";

type DiffToolsProps = { mode: DiffMode; onChange: (mode: DiffMode) => void; diffKey?: string };

export const toggleDiff = (mode: DiffMode): DiffMode => ({ diff: !mode.diff, focus: false, strobe: false });

/** フォーカス・点滅・Diff のボタン。Diff がオフの間は、ほかの 2 つを使わない */
export function DiffTools({ mode, onChange, diffKey }: DiffToolsProps) {
  return (
    <div className="flex items-center gap-0.5">
      {mode.diff && (
        <>
          <Hint text="差分にフォーカス">
            <IconButton
              label="フォーカス"
              size="sm"
              tone={mode.focus ? "accent" : undefined}
              aria-pressed={mode.focus}
              onClick={() => onChange({ ...mode, focus: !mode.focus })}
            >
              <FocusIcon />
            </IconButton>
          </Hint>
          <Hint text="Before と After を交互に表示">
            <IconButton
              label="点滅"
              size="sm"
              tone={mode.strobe ? "accent" : undefined}
              aria-pressed={mode.strobe}
              onClick={() => onChange({ ...mode, strobe: !mode.strobe })}
            >
              <StrobeIcon isOn={mode.strobe} />
            </IconButton>
          </Hint>
        </>
      )}
      <Hint text="差分を表示" keyName={diffKey}>
        <Button
          size="sm"
          emphasis="ghost"
          tone={mode.diff ? "accent" : undefined}
          aria-pressed={mode.diff}
          onClick={() => onChange(toggleDiff(mode))}
        >
          <DiffIcon />
          Diff
        </Button>
      </Hint>
    </div>
  );
}

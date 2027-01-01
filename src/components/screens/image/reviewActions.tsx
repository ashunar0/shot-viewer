import { Button } from "@hisui-ui/react";
import type { Decision, SubjectReview } from "../../../domains/report/rules";
import { Hint } from "../../shared/hint";

type ReviewActionsProps = {
  review: SubjectReview;
  /** 承認できない人には、ボタンを表示しない */
  canApprove: boolean;
  /** 画像を表示し終えるまでは、見ていない画像の承認を防ぐために false */
  isReady: boolean;
  onDecide: (decision: Decision | "none") => void;
};

const buttons = [
  { decision: "rejected", label: "却下", keyName: "D", emphasis: "subtle", tone: "neutral" },
  { decision: "approved", label: "承認", keyName: "A", emphasis: "solid", tone: "accent" },
] as const;

/**
 * 承認と却下。続けて押せるように、どの状態でも同じ位置に表示する。
 * 「取り消し」は、位置に影響しない左側に置く
 */
export function ReviewActions({ review, canApprove, isReady, onDecide }: ReviewActionsProps) {
  const isDecided = review.state !== "unreviewed";
  return (
    <div className="flex flex-wrap-reverse items-center justify-end gap-2 xl:shrink-0 xl:flex-nowrap">
      {canApprove && isDecided && (
        <Button emphasis="ghost" onClick={() => onDecide("none")}>
          取り消し
        </Button>
      )}
      {canApprove &&
        buttons.map(({ decision, label, keyName, emphasis, tone }) => (
          <Hint key={decision} text={label} keyName={keyName}>
            <Button
              emphasis={emphasis}
              tone={tone}
              disabled={isDecided || !isReady}
              onClick={() => onDecide(decision)}
            >
              {label}
            </Button>
          </Hint>
        ))}
    </div>
  );
}

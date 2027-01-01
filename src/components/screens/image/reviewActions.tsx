import { Button } from "@hisui-ui/react";
import type { Decision, Subject, SubjectReview } from "../../../domains/report/rules";
import { Hint } from "../../shared/hint";
import { SubjectReviewBadge } from "../../widgets/review";

type ReviewActionsProps = {
  subject: Subject;
  review: SubjectReview;
  /** 承認できない人には、状態だけを表示する */
  canApprove: boolean;
  /** 画像を表示し終えるまでは、見ていない画像の承認を防ぐために false */
  isReady: boolean;
  onDecide: (decision: Decision | "none") => void;
};

const buttons = [
  { decision: "rejected", label: "却下", keyName: "D", emphasis: "outline", tone: "neutral" },
  { decision: "approved", label: "承認", keyName: "A", emphasis: "solid", tone: "accent" },
] as const;

/**
 * 承認と却下。続けて押せるように、どの状態でも同じ位置に表示する。
 * 幅の変わる状態と「取り消し」は、位置に影響しない左側に置く
 */
export function ReviewActions({ subject, review, canApprove, isReady, onDecide }: ReviewActionsProps) {
  const isDecided = review.state !== "unreviewed";
  const isWhole = review.unreviewed.length === subject.items.length;
  return (
    <div className="flex flex-wrap-reverse items-center justify-end gap-2 xl:shrink-0 xl:flex-nowrap">
      {/* すべて未確認なら、押せるボタンでわかる */}
      {(!isWhole || !canApprove) && <SubjectReviewBadge subject={subject} review={review} />}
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

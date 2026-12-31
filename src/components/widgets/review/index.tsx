import { Badge, Button, Tooltip, type BadgeProps } from "@design-css/react";
import { reviewStateLabels, type Decision, type ReviewState, type Subject, type SubjectReview } from "../../../domains/report/rules";
import { formatDate } from "../runSource";
import { Hint } from "../../shared/hint";

const tones: Record<ReviewState, BadgeProps["tone"]> = {
  unreviewed: "warning",
  rejected: "danger",
  approved: "success",
};

export const ReviewBadge = ({ state }: { state: ReviewState }) => (
  <Badge size="sm" tone={tones[state]}>
    {reviewStateLabels[state]}
  </Badge>
);

/** 承認と却下。操作したあとは、状態と「取り消し」に変わる */
type ReviewActionsProps = {
  subject: Subject;
  review: SubjectReview;
  /** 承認できない人には、状態だけを表示する */
  canApprove: boolean;
  /** 画像を表示し終えるまでは、見ていない画像の承認を防ぐために false */
  isReady: boolean;
  /** キーで操作できる画面では true */
  hasKeys?: boolean;
  onDecide: (decision: Decision | "none") => void;
};

export function ReviewActions({ subject, review, canApprove, isReady, hasKeys, onDecide }: ReviewActionsProps) {
  const { state, unreviewed } = review;
  if (state !== "unreviewed") {
    return (
      <div className="flex shrink-0 items-center gap-2">
        <DecidedBadge review={review} />
        {canApprove && (
          <Button size="sm" emphasis="ghost" onClick={() => onDecide("none")}>
            取り消し
          </Button>
        )}
      </div>
    );
  }
  const buttons = [
    { decision: "rejected", label: "却下", keyName: "D", emphasis: "outline", tone: "neutral" },
    { decision: "approved", label: "承認", keyName: "A", emphasis: "solid", tone: "accent" },
  ] as const;
  return (
    <div className="flex shrink-0 items-center gap-2">
      {unreviewed.length < subject.items.length ? (
        <Badge size="sm" tone="warning">
          {unreviewed.length} 条件が未確認
        </Badge>
      ) : (
        !canApprove && <ReviewBadge state={state} />
      )}
      {canApprove &&
        buttons.map(({ decision, label, keyName, emphasis, tone }) => {
          const button = (
            <Button
              key={decision}
              size="sm"
              emphasis={emphasis}
              tone={tone}
              disabled={!isReady}
              onClick={() => onDecide(decision)}
            >
              {label}
            </Button>
          );
          return hasKeys ? (
            <Hint key={decision} text={label} keyName={keyName}>
              {button}
            </Hint>
          ) : (
            button
          );
        })}
    </div>
  );
}

function DecidedBadge({ review: { state, last } }: { review: SubjectReview }) {
  if (!last?.by) return <ReviewBadge state={state} />;
  const action = last.decision === "approved" ? "承認" : "却下";
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>
        <span tabIndex={0}>
          <ReviewBadge state={state} />
        </span>
      </Tooltip.Trigger>
      <Tooltip.Content>
        {last.pullRequest !== null && `PR #${last.pullRequest} で`}
        {action}: {last.by}（{formatDate({ createdAt: last.at })}）
      </Tooltip.Content>
    </Tooltip.Root>
  );
}

import { Badge, Tooltip, type BadgeProps } from "@hisui-ui/react";
import { reviewStateLabels, type ReviewState, type Subject, type SubjectReview } from "../../../domains/report/rules";
import { formatDate } from "../runSource";

const tones: Record<ReviewState, BadgeProps["tone"]> = {
  unreviewed: "warning",
  rejected: "danger",
  approved: "success",
};

export const ReviewBadge = ({ state }: { state: ReviewState }) => (
  <Badge size="sm" emphasis="solid" tone={tones[state]}>
    {reviewStateLabels[state]}
  </Badge>
);

/** コンポーネントの状態。一部だけが未確認なら条件の数、確認済みなら操作した人と日時も表示する */
export function SubjectReviewBadge({ subject, review }: { subject: Subject; review: SubjectReview }) {
  const { state, unreviewed, last } = review;
  if (state === "unreviewed" && unreviewed.length < subject.items.length) {
    return (
      <Badge size="sm" emphasis="solid" tone={tones[state]}>
        {unreviewed.length} 条件が未確認
      </Badge>
    );
  }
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

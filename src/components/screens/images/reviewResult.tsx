import { Alert, Button } from "@design-css/react";
import { pullRequestUrl, type ReviewState, type RunSource } from "../../../domains/report/rules";

type ReviewResultProps = {
  /** コンポーネントの数 */
  counts: Record<ReviewState, number>;
  run?: RunSource;
};

/** すべての差分を確認したあとの結果。ReviewBar の代わりに表示する */
export function ReviewResult({ counts: { approved, rejected }, run }: ReviewResultProps) {
  const url = run && pullRequestUrl(run);
  return (
    <Alert.Root
      tone={rejected ? "danger" : "success"}
      className="mt-6 grid-cols-[auto_minmax(0,1fr)_auto] py-5"
    >
      <Alert.Icon />
      <Alert.Title role="heading" aria-level={2}>
        {rejected ? "却下した差分があります" : "確認が完了しました"}
      </Alert.Title>
      <Alert.Description>
        {rejected ? `確認が完了しました（却下 ${rejected} 件、承認 ${approved} 件）` : `${approved} 件を承認`}
      </Alert.Description>
      {url && (
        <Button asChild tone="accent" className="col-start-3 row-span-2 row-start-1 ml-4 self-center">
          <a href={url} target="_blank" rel="noreferrer">
            GitHub の PR を開く
          </a>
        </Button>
      )}
    </Alert.Root>
  );
}

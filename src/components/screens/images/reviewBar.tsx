import { Button, Dialog, Switch } from "@design-css/react";

type ReviewBarProps = {
  /** 未確認のコンポーネントの数と、画像の数 */
  unreviewedCount: number;
  imageCount: number;
  total: number;
  canApprove: boolean;
  isFiltered: boolean;
  onFilter: (isFiltered: boolean) => void;
  /** 最初の未確認のコンポーネントを、1 件の画面で開く */
  onStart: () => void;
  onApproveAll: () => void;
};

/** 未確認の件数と、確認の開始、一括の操作 */
export function ReviewBar({
  unreviewedCount,
  imageCount,
  total,
  canApprove,
  isFiltered,
  onFilter,
  onStart,
  onApproveAll,
}: ReviewBarProps) {
  return (
    <div className="flex min-h-18 items-center gap-6 border-b border-border py-4">
      <p>
        未確認 <b>{unreviewedCount}</b> 件<span className="text-fg-muted"> / {total} 件</span>
      </p>
      <Switch checked={isFiltered} onChange={(event) => onFilter(event.currentTarget.checked)}>
        未確認のみ表示
      </Switch>
      {canApprove && (
        <div className="ml-auto flex items-center gap-2">
          <Dialog.Root>
            <Dialog.Trigger asChild>
              <Button size="sm" emphasis="outline" disabled={!unreviewedCount}>
                すべて承認
              </Button>
            </Dialog.Trigger>
            <Dialog.Content>
              <Dialog.Title>すべて承認</Dialog.Title>
              <Dialog.Description>
                未確認の {unreviewedCount} 件（{imageCount} 枚）を承認します。
              </Dialog.Description>
              <Dialog.Footer>
                <Dialog.CloseTrigger asChild>
                  <Button emphasis="outline">キャンセル</Button>
                </Dialog.CloseTrigger>
                <Dialog.CloseTrigger asChild>
                  <Button tone="accent" onClick={onApproveAll}>
                    承認
                  </Button>
                </Dialog.CloseTrigger>
              </Dialog.Footer>
            </Dialog.Content>
          </Dialog.Root>
          <Button tone="accent" disabled={!unreviewedCount} onClick={onStart}>
            確認を開始
          </Button>
        </div>
      )}
    </div>
  );
}

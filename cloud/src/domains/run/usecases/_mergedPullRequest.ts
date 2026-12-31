import type { Github } from "#/lib/github";
import type { Repository } from "../rules";

type Commit = {
  repositoryId: string;
  repository: string;
  branch: string;
  commit: string;
  isMain: boolean;
};

/**
 * main のコミットを取り込んだ PR の番号。
 * GitHub から取得できないときも null にする。承認を引き継がず、未確認のままにするだけで済む
 */
export const findMergedPullRequest = async (
  github: Github | undefined,
  { inheritApprovals }: Repository,
  { repositoryId, repository, branch, commit, isMain }: Commit,
) => {
  if (!github || !isMain || !inheritApprovals) return null;
  const found = await github.findMergedPullRequest(
    { id: repositoryId, name: repository },
    commit,
    branch,
  );
  return found.ok ? found.value : null;
};

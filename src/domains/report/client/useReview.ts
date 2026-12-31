import { useMemo, useRef, useState } from "react";
import type { DecisionRecord, Decisions, Review } from "../rules";
import { fetchReport, putDecisions, resendGithubStatus, type Change } from "./transport";

type Saved = Omit<Review, "decisions"> & { decisions: Decisions };

export type ReviewController = Saved & {
  /** 画面にすぐ反映し、順番に保存する */
  decide: (change: Change) => void;
  /** GitHub への反映をやり直す */
  resend: () => Promise<void>;
};

type Handlers = {
  onSaveError: (error: unknown) => void;
  /** 承認は保存できたが、GitHub に反映できなかった */
  onGithubError: () => void;
};

const toMap = (records: DecisionRecord[]) => new Map(records.map((record) => [record.name, record]));

/** names の状態だけを、records の内容に置き換える */
const replace = (decisions: Decisions, names: string[], records: DecisionRecord[]) => {
  const next = new Map(decisions);
  for (const name of names) next.delete(name);
  for (const record of records) next.set(record.name, record);
  return next;
};

/** 保存が終わるまでの表示。操作した人と日時は、保存したあとにわかる */
const applyPending = (decisions: Decisions, { names, decision }: Change) => {
  if (decision === "none") return replace(decisions, names, []);
  const changed = names.filter((name) => decisions.get(name)?.decision !== decision);
  return replace(decisions, changed, changed.map((name) => ({ name, decision, by: "", at: "", pullRequest: null })));
};

/** 承認の状態。npx shot-viewer では undefined */
export function useReview(initial: Review | undefined, { onSaveError, onGithubError }: Handlers): ReviewController | undefined {
  const [saved, setSaved] = useState<Saved | undefined>(
    () => initial && { ...initial, decisions: toMap(initial.decisions) },
  );
  const [pending, setPending] = useState<Change[]>([]);
  const queue = useRef(Promise.resolve());

  const save = async (change: Change) => {
    try {
      const { decisions, ...rest } = await putDecisions(change);
      setSaved((current) => current && { ...rest, decisions: replace(current.decisions, change.names, decisions) });
      if (rest.isGithubOutdated) onGithubError();
    } catch (error) {
      onSaveError(error);
      // 応答がない場合は、保存されたかわからないので、取得し直す
      const review = await fetchReport().then((report) => report.review, () => undefined);
      if (review) setSaved({ ...review, decisions: toMap(review.decisions) });
    }
    setPending((current) => current.filter((each) => each !== change));
  };
  const decide = (change: Change) => {
    setPending((current) => [...current, change]);
    // 同時に送ると、サーバーに届く順番が操作した順番と変わることがある
    queue.current = queue.current.then(() => save(change));
  };

  const resend = async () => {
    try {
      await resendGithubStatus();
      setSaved((current) => current && { ...current, isGithubOutdated: false });
    } catch (error) {
      console.error(error);
      onGithubError();
    }
  };

  const decisions = useMemo(
    () => saved && pending.reduce<Decisions>(applyPending, saved.decisions),
    [saved, pending],
  );
  return saved && decisions && { ...saved, decisions, decide, resend };
}

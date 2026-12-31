import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Alert, toaster, Toaster } from "@design-css/react";
import { ImageScreen } from "./components/screens/image";
import { ImagesScreen } from "./components/screens/images";
import { fetchReport, RequestError } from "./domains/report/client/transport";
import { useReview } from "./domains/report/client/useReview";
import {
  defaultItem,
  nextUnreviewed,
  summarize,
  type Decision,
  type Report,
  type ReportItem,
  type Subject,
} from "./domains/report/rules";
import { useRoute } from "./lib/useRoute";

export function App() {
  const [report, setReport] = useState<Report | "failed">();
  useEffect(() => {
    fetchReport().then(setReport, (error) => {
      console.error(error);
      setReport("failed");
    });
  }, []);
  if (!report) return null;
  if (report === "failed") {
    return (
      <Alert tone="danger" role="alert" className="m-8">
        比較結果を読み込めません
      </Alert>
    );
  }
  return <Screens report={report} />;
}

const DECISION_TOAST = "decision";
/** 操作の結果。続けて操作しても重ならないように、前の通知を消す。同じ id で更新すると、前の表示時間のまま消える */
const showDecision = (toast: Omit<Parameters<typeof toaster.create>[0], "id">) => {
  toaster.remove(DECISION_TOAST);
  toaster.create({ id: DECISION_TOAST, ...toast });
};

const showSaveError = (error: unknown) => {
  console.error(error);
  toaster.remove(DECISION_TOAST);
  const id = "save-error";
  if (error instanceof RequestError && error.status === 401) {
    const action = { label: "再読み込み", onClick: () => location.reload() };
    return toaster.error({ id, title: "ログインの有効期限が切れました", action });
  }
  toaster.error({ id, title: "保存できませんでした" });
};

const showGithubError = () => toaster.error({ id: "github-error", title: "GitHub に反映できませんでした" });

const nameOf = ({ component, state }: Subject) => (state ? `${component} : ${state}` : component);

/** コンポーネントごとの、選択中の条件。キーは Subject の id */
type Selection = Record<string, ReportItem>;

function Screens({ report }: { report: Report }) {
  const [route, navigate] = useRoute();
  const summary = useMemo(() => summarize(report), [report]);
  const { subjects } = summary;
  const index = subjects.findIndex(({ items }) => items.some(({ name }) => name === route.image));
  const subject = subjects[index];
  const item = subject?.items.find(({ name }) => name === route.image);

  const [selection, setSelection] = useState<Selection>({});
  // 未確認の条件があれば、最初に表示する。操作するたびに画像が変わらないように、開いたときの状態で決める
  const initialItems = useMemo(() => {
    const decided = new Set(report.review?.decisions.map(({ name }) => name));
    return new Map(
      subjects.map((target) => {
        const unreviewed = target.items.filter(({ name }) => !decided.has(name));
        return [target, defaultItem(unreviewed.length ? { ...target, items: unreviewed } : target)];
      }),
    );
  }, [report, subjects]);
  const itemOf = (target: Subject) => selection[target.id] ?? initialItems.get(target)!;

  const review = useReview(report.review, { onSaveError: showSaveError, onGithubError: showGithubError });
  /** 状態が変わる画像だけを対象にする。「取り消し」で、もとから承認済みの画像まで取り消さない */
  const decide = (targets: Subject[], decision: Decision | "none", title: string, description?: string) => {
    if (!review) return;
    const names = targets
      .flatMap(({ items }) => items.map(({ name }) => name))
      .filter((name) => (review.decisions.get(name)?.decision ?? "none") !== decision);
    if (!names.length) return;
    review.decide({ names, decision });
    if (decision === "none") return showDecision({ title });
    const undo = { label: "取り消し", onClick: () => review.decide({ names, decision: "none" }) };
    showDecision({ type: "success", title, description, action: undo });
  };
  const decideSubject = (target: Subject, decision: Decision | "none", description?: string) => {
    const action = { approved: "を承認しました", rejected: "を却下しました", none: "を未確認に戻しました" }[decision];
    decide([target], decision, `${nameOf(target)} ${action}`, description);
  };

  // 1 件の画面で選択した条件を一覧にも反映し、一覧に戻ったときに、見ていたカードの位置に移動する
  const lastId = useRef<string>(undefined);
  useLayoutEffect(() => {
    if (subject && item) {
      setSelection((current) => ({ ...current, [subject.id]: item }));
      lastId.current = subject.id;
    } else if (lastId.current) {
      document.getElementById(lastId.current)?.scrollIntoView();
      lastId.current = undefined;
    }
  }, [subject, item]);

  // 履歴を増やさないので、ブラウザの「戻る」で一覧に戻れる
  const show = (next: ReportItem) => navigate({ ...route, image: next.name }, { replace: true });
  const move = (step: number) => {
    const next = subjects[index + step];
    if (!next) return;
    const same = next.items.find(({ condition }) => condition === item?.condition);
    show(same ?? itemOf(next));
  };
  const nextSubject = review && subject && nextUnreviewed(subjects, subject, review.decisions);
  /** 1 件の画面での操作。続けて次の未確認を表示する */
  const decideAndMove = (target: Subject, decision: Decision | "none") => {
    if (decision === "none") return decideSubject(target, decision);
    decideSubject(target, decision, nextSubject ? undefined : "すべての差分を確認しました");
    if (nextSubject) show(itemOf(nextSubject));
    else navigate({ view: "2up" });
  };
  return (
    <>
      <Toaster />
      {/* 読み込んだ画像を残すため、1 件の画面を表示している間も消さない */}
      <div hidden={!!item}>
        <ImagesScreen
          summary={summary}
          run={report.run}
          review={review}
          onApproveAll={(targets) => decide(targets, "approved", `${targets.length} 件を承認しました`)}
          isVisible={!item}
          itemOf={itemOf}
          onSelect={(target, next) => setSelection({ ...selection, [target.id]: next })}
          onOpen={({ name }) => navigate({ image: name, view: "2up" })}
        />
      </div>
      {subject && item && (
        <ImageScreen
          subject={subject}
          item={item}
          position={index + 1}
          total={subjects.length}
          view={route.view}
          onViewChange={(view) => navigate({ ...route, view }, { replace: true })}
          onSelect={show}
          onMove={move}
          onBack={() => navigate({ view: "2up" })}
          review={review}
          unreviewedCount={review && subjects.filter(({ items }) => items.some(({ name }) => !review.decisions.has(name))).length}
          nextItem={nextSubject && itemOf(nextSubject)}
          onDecide={(decision) => decideAndMove(subject, decision)}
        />
      )}
    </>
  );
}

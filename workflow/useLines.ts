import { useEffect, useState } from "../deps/preact.tsx";
import { getPage, toTitleLc } from "../deps/scrapbox-std.ts";
import { Scrapbox, takeInternalLines } from "../deps/scrapbox-std-dom.ts";
import { isErr, unwrapErr, unwrapOk } from "../deps/option-t.ts";
declare const scrapbox: Scrapbox;

type Key = `/${string}/${string}`;
const toKey = (project: string, title: string): Key =>
  `/${project}/${toTitleLc(title)}`;
const pages = new Map<Key, string[]>();
type Listener = (lines: string[]) => void;
const listeners = new Map<Key, Set<Listener>>();
const emitChange = (key: Key, lines: string[]) => {
  pages.set(key, lines);
  for (const listener of listeners.get(key) ?? []) {
    listener(lines);
  }
};
const stopTimer = () => {
  if (timer === undefined) return;
  clearInterval(timer);
  timer = undefined;
};
const readLines = (): string[] => takeInternalLines().map((line) => line.text);
// 入力するたびに更新する
// 更新は`get()`で1回以上呼び出されたpagesのみを対象とする
const update = () => {
  stopTimer();
  const project = scrapbox.Project.name;
  const title = scrapbox.Page.title ?? "";
  const key = toKey(project, title);
  if (!pages.has(key)) return;

  // `takeInternalLines()`はキャッシュがないとき空配列を返す。
  // そのまま待機処理を始めると先頭行がundefinedのままになり、
  // タイマーが止まらないうえ毎秒例外を出すので開始しない
  if (readLines().length === 0) return;

  // 更新のタイミングの影響で、本文がまだ更新されていない可能性がある
  // その場合は`title`と本文先頭の文字列が一致するまで待機する
  timer = setInterval(() => {
    const lines = readLines();
    if (lines.length === 0) return;
    if (toTitleLc(title) !== toTitleLc(lines[0])) return;
    emitChange(key, lines);
    stopTimer();
  }, 1000);
};
let timer: ReturnType<typeof setInterval> | undefined;
{
  scrapbox.on("page:changed", () => {
    stopTimer();
    scrapbox.off("lines:changed", update);

    const project = scrapbox.Project.name;
    const title = scrapbox.Page.title ?? "";
    const key = toKey(project, title);
    if (!pages.has(key)) return;

    scrapbox.on("lines:changed", update);
  });
}

const watchCurrentPage = (project: string, title: string) => {
  if (
    project === scrapbox.Project.name &&
    title === scrapbox.Page.title &&
    !scrapbox.listeners("lines:changed").includes(update)
  ) {
    scrapbox.on("lines:changed", update);
  }
};

const get = (project: string, title: string): string[] => {
  const key = toKey(project, title);
  const result = pages.get(key);
  if (!result) {
    // 一度しか初期化処理が走らないようにする
    // dummyのから配列を入れるだけなので、 `emitChange`でlistenersは呼び出さなくていい
    pages.set(key, []);

    getPage(project, title)
      .then((result) => {
        if (isErr(result)) {
          const error = unwrapErr(result);
          if (error.name === "NotFoundError") {
            // ページが未作成なのは空のページとして扱う
            emitChange(key, []);
            watchCurrentPage(project, title);
          } else {
            // 権限エラーや通信エラーを未作成と混同しない
            console.error(
              `[/${project}/${title}] ${error.name}: ${error.message}`,
            );
            // 次回の取得で再試行できるようにする
            if (pages.get(key)?.length === 0) pages.delete(key);
          }
          return;
        }
        const page = unwrapOk(result);
        const lines = page.persistent
          ? page.lines.map((line) => line.text)
          : [];
        emitChange(key, lines);
        watchCurrentPage(project, title);
      });
  }
  return result ?? [];
};

/** scrapboxのページテキストを格納・参照するhooks */
export const useLines = (project: string, title: string): string[] => {
  const [lines, setLines] = useState<string[]>(get(project, title));

  useEffect(() => {
    const key = toKey(project, title);
    const set = listeners.get(key) ?? new Set();
    set.add(setLines);
    listeners.set(key, set);
    return () => {
      set.delete(setLines);
    };
  }, [project, title]);

  return lines;
};

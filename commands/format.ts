import { format as formatPage } from "../diary.ts";
import { useStatusBar } from "../deps/scrapbox-std-dom.ts";
import { patch } from "../deps/scrapbox-websocket.ts";
import { isErr, unwrapErr } from "../deps/option-t.ts";

/** タスクページをformatする
 *
 * @param project formatしたいページのproject name
 * @param title formatしたいページのタイトル
 */
export const format = async (
  project: string,
  title: string,
): Promise<void> => {
  // 500ms以内に処理が終わらなければ、処理中メッセージを出す
  let remove: () => void = () => {};
  const timer = setTimeout(() => {
    const { render, dispose } = useStatusBar();
    remove = dispose;
    render({ type: "spinner" }, { type: "text", text: "formatting..." });
  }, 500);
  try {
    const result = await patch(
      project,
      title,
      (lines) => formatPage(lines.map((line) => line.text)),
    );
    if (isErr(result)) throw unwrapErr(result);
  } finally {
    clearTimeout(timer);
    remove();
  }
};

import assert from "node:assert/strict";
import test from "node:test";
import { glossaryEntriesStillNeeded } from "../glossary/integrations/glossarySuggest";
import { GlossaryEntry } from "../core/types";

const entry = (term: string, translation: string): GlossaryEntry => ({
  id: term,
  term,
  translation
});

test("glossaryEntriesStillNeeded 關閉次數比對時，依原文裡第一次出現的順序列出去重後的詞條", () => {
  const glossary = [entry("リリア", "莉莉亞"), entry("剣", "劍")];
  const result = glossaryEntriesStillNeeded("剣を抜いたリリアはまた剣を抜いた", "", glossary, false);
  assert.deepEqual(
    result.map((item) => item.term),
    ["剣", "リリア"]
  );
});

test("glossaryEntriesStillNeeded 開啟次數比對時，次數補齊的詞條不再列出", () => {
  const glossary = [entry("リリア", "莉莉亞")];
  const result = glossaryEntriesStillNeeded("リリアはリリアに会った", "莉莉亞は莉莉亞に会った", glossary, true);
  assert.deepEqual(result, []);
});

test("glossaryEntriesStillNeeded 都還沒對應到任何出現位置時，維持依出現位置排序", () => {
  const glossary = [entry("A", "甲"), entry("B", "乙")];
  const result = glossaryEntriesStillNeeded("A.B.A.B.", "", glossary, true);
  assert.deepEqual(
    result.map((item) => item.term),
    ["A", "B"]
  );
});

test("glossaryEntriesStillNeeded 已經對應掉的出現位置會讓排序錨點往後移，不再一直卡在最前面", () => {
  // 原文裡 A 出現在第 0、4 個字元，B 出現在第 2、6 個字元；
  // 依出現順序本來 A 會排第一，但譯文已經對應過一次 A 的譯名，
  // 它的錨點會跳到第二次出現（位置 4），比 B 還沒對應到的第一次出現（位置 2）還後面。
  const glossary = [entry("A", "甲"), entry("B", "乙")];
  const result = glossaryEntriesStillNeeded("A.B.A.B.", "甲", glossary, true);
  assert.deepEqual(
    result.map((item) => item.term),
    ["B", "A"]
  );
});

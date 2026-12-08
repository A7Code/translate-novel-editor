import assert from "node:assert/strict";
import test from "node:test";
import {
  countPunctuationGroupOccurrences,
  extractUniquePunctuation,
  findPunctuationGroup,
  formatPunctuationGroupLabel,
  punctuationStillNeeded
} from "../compareView/extensions/punctuationGroups";
import { PunctuationGroup } from "../core/types";

const group = (id: string, marks: string[], label?: string): PunctuationGroup => ({ id, marks, label });

test("extractUniquePunctuation 取出一行裡不重複的標點並依碼位排序", () => {
  assert.deepEqual(extractUniquePunctuation("「彼は、言った。」"), ["、", "。", "「", "」"]);
});

test("findPunctuationGroup 找出字元所屬的分組，找不到時回傳 undefined", () => {
  const groups = [group("g1", ["，", "、", ","])];
  assert.equal(findPunctuationGroup("、", groups)?.id, "g1");
  assert.equal(findPunctuationGroup(",", groups)?.id, "g1");
  assert.equal(findPunctuationGroup("。", groups), undefined);
});

test("countPunctuationGroupOccurrences 加總分組內每個字元的出現次數", () => {
  assert.equal(countPunctuationGroupOccurrences("a,b，c、d", ["，", "、", ","]), 3);
});

test("formatPunctuationGroupLabel 有名稱顯示名稱，沒有就顯示組內標點", () => {
  assert.equal(formatPunctuationGroupLabel(group("g1", ["，", "、", ","], "逗號類")), "逗號類");
  assert.equal(formatPunctuationGroupLabel(group("g1", ["，", "、", ","])), "， 、 ,");
});

test("punctuationStillNeeded 關閉次數檢查時回傳原文全部標點", () => {
  assert.deepEqual(punctuationStillNeeded("彼は、言った。", "", false, []), ["、", "。"]);
});

test("punctuationStillNeeded 沒有分組時維持完全相同字元才算數的原本行為", () => {
  // 原文的「、」出現一次，譯文已經打了「，」（字元不同、沒有設分組），仍然視為需要推薦。
  const result = punctuationStillNeeded("彼は、言った。", "他，說了。", true, []);
  assert.deepEqual(result, ["、"]);
});

test("punctuationStillNeeded 設定分組後，組內任何字元的譯文次數都算數，次數補齊就不再推薦", () => {
  const groups = [group("g1", ["，", "、", ","])];
  const result = punctuationStillNeeded("彼は、言った。", "他，說了。", true, groups);
  assert.deepEqual(result, []);
});

test("punctuationStillNeeded 分組計數是跟整個分組的總和比較，不是跟單一字元比較", () => {
  const groups = [group("g1", ["，", "、", ","])];
  // 原文「、」出現兩次，譯文只用分組內的字元填了一次，還差一次，應該繼續推薦。
  const result = punctuationStillNeeded("彼は、彼女は、言った。", "他，說了。", true, groups);
  assert.deepEqual(result, ["、"]);
});

test("punctuationStillNeeded 同一分組内不同字元各自是否需要推薦仍分開判斷", () => {
  const groups = [group("g1", ["、", ","])];
  // 原文同時有「、」跟「。」，分組只覆蓋「、」；「。」沒有分組，維持原本逐字比對。
  const result = punctuationStillNeeded("彼は、言った。", "他,說了", true, groups);
  assert.deepEqual(result, ["。"]);
});

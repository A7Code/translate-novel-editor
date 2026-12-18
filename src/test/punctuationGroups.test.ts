import assert from "node:assert/strict";
import test from "node:test";
import {
  countPunctuationGroupOccurrences,
  extractUniquePunctuation,
  findPunctuationGroup,
  formatPunctuationGroupLabel,
  punctuationStillNeeded,
  punctuationStillNeededRanked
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

test("punctuationStillNeeded 已用掉的出現位置會讓錨點往後移，不再一直卡在最前面", () => {
  // 原文「、」出現在第 1、5、9 個字元，「。」出現在第 3、7 個字元；
  // 依碼位排序本來「、」會排第一，但譯文已經填過一次「、」，它的錨點
  // 會跳到第二次出現（位置 5），比「。」還沒用到的第一次出現（位置 3）還後面。
  const result = punctuationStillNeeded("一、二。三、四。五、", "、", true, []);
  assert.deepEqual(result, ["。", "、"]);
});

test("punctuationStillNeeded 兩個都還沒用到時維持依出現位置排序", () => {
  const result = punctuationStillNeeded("一、二。三、四。五、", "", true, []);
  assert.deepEqual(result, ["、", "。"]);
});

test("punctuationStillNeeded 單一字元自己的使用次數超過自己在原文的出現次數時，錨點會夾在最後一次出現，不會超出範圍", () => {
  const groups = [group("g1", ["、", "，"])];
  // 分組總數（1 + 2 = 3）還沒補齊，但「、」自己只出現一次，譯文卻打了兩次「、」。
  const result = punctuationStillNeeded("一、二，三，四。", "、、", true, groups);
  assert.deepEqual(result, ["、", "，", "。"]);
});

test("extractUniquePunctuation excludeRanges 範圍內的標點不計入（詞彙表詞條內部的標點）", () => {
  // 「マナ・マテリアル」整個詞條落在第 3～10 個字元，裡面的「・」（位置 5）不該被
  // 單獨列成候選項，句尾的「。」（位置 17）不在排除範圍內，仍然要列出。
  const result = extractUniquePunctuation("地脈はマナ・マテリアルの通り道です。", [{ start: 3, length: 8 }]);
  assert.deepEqual(result, ["。"]);
});

test("punctuationStillNeededRanked 排除詞彙表詞條內部的標點，且 anchor 是原文裡的字元位置", () => {
  const result = punctuationStillNeededRanked(
    "地脈はマナ・マテリアルの通り道です。",
    "",
    true,
    [],
    [{ start: 3, length: 8 }]
  );
  assert.deepEqual(result, [{ mark: "。", anchor: 17 }]);
});

test("punctuationStillNeededRanked 排除範圍只排除落在範圍內的那次出現，範圍外的同一字元仍會推薦", () => {
  // 「・」出現兩次：位置 1 落在排除範圍內（詞條內部），位置 5 在範圍外，應該仍會被推薦。
  const result = punctuationStillNeededRanked("A・B・C", "", true, [], [{ start: 1, length: 1 }]);
  assert.deepEqual(result, [{ mark: "・", anchor: 3 }]);
});

test("punctuationStillNeeded 排序錨點也套用分組：同組內其他字元用掉的名額會讓錨點往後移", () => {
  const groups = [group("g1", ["，", "、"])];
  // 原文「，」出現在位置 1、5，「。」沒有分組，出現在位置 3、7。
  // 譯文只打過一次「、」（分組內的另一個字元，「，」自己出現次數仍是 0）。
  // 若錨點沒套用分組，「，」會誤以為自己完全沒被用過，錨點停在第一次出現（1），
  // 排序變成「，」在「。」(3) 之前；套用分組後，「，」的名額已被同組的「、」用掉一個，
  // 錨點該跳到第二次出現（5），排在「。」(3) 之後。
  const result = punctuationStillNeeded("一，二。三，四。", "、", true, groups);
  assert.deepEqual(result, ["。", "，"]);
});

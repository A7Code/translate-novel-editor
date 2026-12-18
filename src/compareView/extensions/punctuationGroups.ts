import { PunctuationGroup } from "../../core/types";
import { countOccurrences } from "../../core/countOccurrences";

// 找出某個標點符號字元所屬的分組（使用者在設定裡自訂的「視為同一標點」清單）。
// 找不到就代表這個字元自成一組，只跟自己比對次數（維持原本的行為）。
export function findPunctuationGroup(
  mark: string,
  groups: readonly PunctuationGroup[]
): PunctuationGroup | undefined {
  return groups.find((candidate) => candidate.marks.includes(mark));
}

// 計算 text 裡，marks 這幾個字元加總出現的次數，供同一分組的標點符號合併計數使用。
export function countPunctuationGroupOccurrences(text: string, marks: readonly string[]): number {
  return marks.reduce((total, mark) => total + countOccurrences(text, mark), 0);
}

// 分組在畫面上顯示用的文字：使用者有填名稱就顯示名稱，否則直接列出組內的標點符號。
export function formatPunctuationGroupLabel(group: PunctuationGroup): string {
  return group.label || group.marks.join(" ");
}

// 取出一行文字裡全部的標點符號，去除重複後依字元碼位做簡單排序，
// 讓同一組標點符號每次顯示的順序都一致。
export function extractUniquePunctuation(lineText: string): string[] {
  const matches = lineText.match(/\p{P}/gu) ?? [];
  return Array.from(new Set(matches)).sort((a, b) => a.codePointAt(0)! - b.codePointAt(0)!);
}

// 依字元位置列出一行文字裡全部的標點符號（含重複），供排序時當錨點使用。
function punctuationOccurrences(lineText: string): { mark: string; start: number }[] {
  return Array.from(lineText.matchAll(/\p{P}/gu), (match) => ({ mark: match[0], start: match.index }));
}

// countCheckEnabled 開啟時依出現次數過濾：原文這個標點出現幾次，譯文這一行已經
// 填入的次數達到同樣次數後，就不再推薦這個標點。關閉則回到只看「有沒有出現過」。
//
// groups 是使用者在設定裡自訂的「視為同一標點」分組（例如日文的「、」、中文的「，」、
// 英文的 "," 設成同一組）：原文次數跟譯文次數都改用分組加總計算，同一組內不同字元的
// 譯文輸入也算數，但每個標點是否「還需要推薦」仍然各自判斷，不會互相排擠彼此的推薦。
//
// 篩選後的結果依「下一個還沒對應到的出現位置」排序：同一個標點符號在原文裡出現多次時，
// 用這個標點已經在譯文裡「用掉」的次數當索引，取它在原文裡「這個次序」的出現位置當錨點，
// 錨點愈前面排愈前面。這樣已經選過、用掉的那一次不會讓它一直卡在推薦清單最前面，
// 後面還沒對應到的出現位置才會被排到前面。
// 有設分組的標點，這裡的「用掉次數」跟過濾階段一樣改用分組加總計算：同組內其他字元
// 的譯文輸入也會佔用掉這個標點的名額，讓錨點往後移，而不是誤以為這個字元完全沒被用過。
export function punctuationStillNeeded(
  originalLineText: string,
  translationLineText: string,
  countCheckEnabled: boolean,
  groups: readonly PunctuationGroup[]
): string[] {
  const marks = extractUniquePunctuation(originalLineText);
  if (!countCheckEnabled) {
    return marks;
  }

  const originalCounts = new Map<string, number>();
  for (const mark of originalLineText.match(/\p{P}/gu) ?? []) {
    const group = findPunctuationGroup(mark, groups);
    const key = group ? `group:${group.id}` : mark;
    originalCounts.set(key, (originalCounts.get(key) ?? 0) + 1);
  }

  const stillNeeded = marks.filter((mark) => {
    const group = findPunctuationGroup(mark, groups);
    const key = group ? `group:${group.id}` : mark;
    const translationCount = group
      ? countPunctuationGroupOccurrences(translationLineText, group.marks)
      : countOccurrences(translationLineText, mark);
    return translationCount < (originalCounts.get(key) ?? 0);
  });

  const occurrences = punctuationOccurrences(originalLineText);
  return stillNeeded
    .map((mark) => {
      const group = findPunctuationGroup(mark, groups);
      const ownOccurrences = occurrences.filter((occurrence) => occurrence.mark === mark);
      const usedCount = group
        ? countPunctuationGroupOccurrences(translationLineText, group.marks)
        : countOccurrences(translationLineText, mark);
      const anchorIndex = Math.min(usedCount, ownOccurrences.length - 1);
      return { mark, anchor: ownOccurrences[anchorIndex].start };
    })
    .sort((a, b) => a.anchor - b.anchor)
    .map((ranked) => ranked.mark);
}

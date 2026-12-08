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

// countCheckEnabled 開啟時依出現次數過濾：原文這個標點出現幾次，譯文這一行已經
// 填入的次數達到同樣次數後，就不再推薦這個標點。關閉則回到只看「有沒有出現過」。
//
// groups 是使用者在設定裡自訂的「視為同一標點」分組（例如日文的「、」、中文的「，」、
// 英文的 "," 設成同一組）：原文次數跟譯文次數都改用分組加總計算，同一組內不同字元的
// 譯文輸入也算數，但每個標點是否「還需要推薦」仍然各自判斷，不會互相排擠彼此的推薦。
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

  return marks.filter((mark) => {
    const group = findPunctuationGroup(mark, groups);
    const key = group ? `group:${group.id}` : mark;
    const translationCount = group
      ? countPunctuationGroupOccurrences(translationLineText, group.marks)
      : countOccurrences(translationLineText, mark);
    return translationCount < (originalCounts.get(key) ?? 0);
  });
}

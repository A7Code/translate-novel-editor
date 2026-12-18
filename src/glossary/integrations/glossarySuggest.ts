import { findGlossaryTermMatches, GlossaryTermMatch } from "../glossaryHighlight";
import { GlossaryEntry } from "../../core/types";
import { countOccurrences } from "../../core/countOccurrences";

// 跟標點符號推薦共用同一個觸發文字，命中的詞條依出現順序去重後列出，避免同一個
// 詞條在原文同一行出現多次時，推薦清單裡重複列出同一個選項。
// countCheckEnabled 開啟時，再依出現次數過濾：原文這個詞條出現幾次，譯文這一行
// 已經填入的對應譯名次數達到同樣次數後，就不再推薦這個詞條。
//
// 篩選後的結果依「下一個還沒對應到的出現位置」排序：同一個詞條在原文裡出現多次時，
// 用這個詞條的譯名已經在譯文打過的次數當索引，取它在原文裡對應次序的出現位置當
// 排序錨點，已經對應掉的那幾次不會讓它一直卡在推薦清單最前面，後面還沒對應到的
// 出現位置才會被排到前面。
export interface RankedGlossaryEntry {
  entry: GlossaryEntry;
  /** 這個詞條在原文裡「還沒對應到」的那次出現位置，供跟標點符號推薦合併排序使用。 */
  anchor: number;
}

export function glossaryEntriesStillNeededRanked(
  originalLineText: string,
  translationLineText: string,
  glossary: readonly GlossaryEntry[],
  countCheckEnabled: boolean
): RankedGlossaryEntry[] {
  const matches = findGlossaryTermMatches(originalLineText, glossary);

  const occurrencesById = new Map<string, GlossaryTermMatch[]>();
  const order: string[] = [];
  for (const match of matches) {
    if (!occurrencesById.has(match.entry.id)) {
      occurrencesById.set(match.entry.id, []);
      order.push(match.entry.id);
    }
    occurrencesById.get(match.entry.id)!.push(match);
  }

  if (!countCheckEnabled) {
    return order.map((id) => {
      const first = occurrencesById.get(id)![0];
      return { entry: first.entry, anchor: first.start };
    });
  }

  const ranked: RankedGlossaryEntry[] = [];
  for (const id of order) {
    const occurrences = occurrencesById.get(id)!;
    const entry = occurrences[0].entry;
    const translationCount = countOccurrences(translationLineText, entry.translation);
    if (translationCount >= occurrences.length) {
      continue;
    }
    ranked.push({ entry, anchor: occurrences[translationCount].start });
  }

  return ranked.sort((a, b) => a.anchor - b.anchor);
}

export function glossaryEntriesStillNeeded(
  originalLineText: string,
  translationLineText: string,
  glossary: readonly GlossaryEntry[],
  countCheckEnabled: boolean
): GlossaryEntry[] {
  return glossaryEntriesStillNeededRanked(originalLineText, translationLineText, glossary, countCheckEnabled).map(
    (ranked) => ranked.entry
  );
}

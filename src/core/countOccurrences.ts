// 計算 needle 在 text 裡不重疊出現的次數，供詞彙推薦／標點符號推薦的次數比對共用：
// 原文那一行出現幾次，就看譯文那一行目前已經填入幾次，次數補齊後就不再推薦。
export function countOccurrences(text: string, needle: string): number {
  if (!needle) {
    return 0;
  }
  let count = 0;
  let from = 0;
  while (true) {
    const index = text.indexOf(needle, from);
    if (index === -1) {
      break;
    }
    count++;
    from = index + needle.length;
  }
  return count;
}

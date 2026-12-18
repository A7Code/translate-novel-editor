// 共用的「把任意字串變成合法檔名／資料夾名片段」工具。供章節／作品的實際儲存路徑產生
// （core/projectStore.ts）與匯出功能的預設檔名（epub/epubCommands.ts、export/plainTextExportCommands.ts）共用。

export function sanitizeFileName(name: string, fallback = "novel"): string {
  return name.replace(/[\\/:*?"<>|]/g, "_").trim() || fallback;
}

// base 已經存在於 taken 時依序嘗試 base-2、base-3……直到找到沒被佔用的名稱。
export function uniqueSlug(base: string, taken: ReadonlySet<string>): string {
  if (!taken.has(base)) {
    return base;
  }
  let suffix = 2;
  while (taken.has(`${base}-${suffix}`)) {
    suffix++;
  }
  return `${base}-${suffix}`;
}

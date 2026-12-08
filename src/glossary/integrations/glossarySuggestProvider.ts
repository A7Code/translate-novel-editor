import * as vscode from "vscode";
import { CompareView } from "../../compareView/compareView";
import { ProjectStore } from "../../core/projectStore";
import {
  GLOSSARY_SUGGEST_COUNT_CHECK_ENABLED_SETTING_KEY,
  GLOSSARY_SUGGEST_ENABLED_SETTING_KEY
} from "../../core/constants";
import { getPunctuationSuggestTriggerText } from "../../compareView/extensions/punctuationSuggestProvider";
import { findGlossaryTermMatches } from "../glossaryHighlight";
import { enabledGlossaryEntries } from "../glossaryCategories";
import { GlossaryEntry } from "../../core/types";
import { countOccurrences } from "../../core/countOccurrences";

// 跟標點符號推薦共用同一個觸發文字，命中的詞條依出現順序去重後列出，避免同一個
// 詞條在原文同一行出現多次時，推薦清單裡重複列出同一個選項。
// countCheckEnabled 開啟時，再依出現次數過濾：原文這個詞條出現幾次，譯文這一行
// 已經填入的對應譯名次數達到同樣次數後，就不再推薦這個詞條。
function glossaryEntriesStillNeeded(
  originalLineText: string,
  translationLineText: string,
  glossary: readonly GlossaryEntry[],
  countCheckEnabled: boolean
): GlossaryEntry[] {
  const matches = findGlossaryTermMatches(originalLineText, glossary);
  const originalCounts = new Map<string, number>();
  for (const match of matches) {
    originalCounts.set(match.entry.id, (originalCounts.get(match.entry.id) ?? 0) + 1);
  }

  const seen = new Set<string>();
  const entries: GlossaryEntry[] = [];
  for (const match of matches) {
    if (seen.has(match.entry.id)) {
      continue;
    }
    seen.add(match.entry.id);

    if (countCheckEnabled) {
      const originalCount = originalCounts.get(match.entry.id) ?? 0;
      const translationCount = countOccurrences(translationLineText, match.entry.translation);
      if (translationCount >= originalCount) {
        continue;
      }
    }

    entries.push(match.entry);
  }
  return entries;
}

// 在「譯文」工作區某一行輸入設定好的觸發文字時，到目前比對中「原文」工作區的同一行
// 找出已收錄的詞彙表詞條，推薦對應的譯名，方便使用者直接選用跟詞彙表一致的譯法，
// 不必自己切到詞彙表或原文逐字尋找。跟 PunctuationSuggestCompletionProvider
// 共用同一組觸發文字／快捷鍵，兩者的結果會合併顯示在同一份推薦清單裡。
export class GlossarySuggestCompletionProvider implements vscode.CompletionItemProvider {
  constructor(
    private readonly compareView: CompareView,
    private readonly store: ProjectStore | undefined
  ) {}

  async provideCompletionItems(
    document: vscode.TextDocument,
    position: vscode.Position
  ): Promise<vscode.CompletionList> {
    try {
      return await this.doProvideCompletionItems(document, position);
    } catch (error) {
      console.error("[novelTranslate] 推薦原文詞彙時發生未預期的錯誤：", error);
      return new vscode.CompletionList([], false);
    }
  }

  private async doProvideCompletionItems(
    document: vscode.TextDocument,
    position: vscode.Position
  ): Promise<vscode.CompletionList> {
    const enabled = vscode.workspace.getConfiguration().get<boolean>(GLOSSARY_SUGGEST_ENABLED_SETTING_KEY, true);
    if (!enabled || !this.store || this.compareView.sideOf(document.uri) !== "translation") {
      return new vscode.CompletionList([], false);
    }

    const triggerText = getPunctuationSuggestTriggerText();
    const lineStart = new vscode.Position(position.line, 0);
    const linePrefix = document.getText(new vscode.Range(lineStart, position));
    if (triggerText.length === 0 || !linePrefix.endsWith(triggerText)) {
      return new vscode.CompletionList([], false);
    }

    // 計算次數時要排除剛打的觸發文字本身，只看它前後已經存在的譯文內容。
    const lineEnd = new vscode.Position(position.line, document.lineAt(position.line).text.length);
    const translationLineText =
      linePrefix.slice(0, linePrefix.length - triggerText.length) +
      document.getText(new vscode.Range(position, lineEnd));

    const countCheckEnabled = vscode.workspace
      .getConfiguration()
      .get<boolean>(GLOSSARY_SUGGEST_COUNT_CHECK_ENABLED_SETTING_KEY, true);
    const entries = await this.glossaryEntriesOnCorrespondingOriginalLine(
      document,
      position.line,
      translationLineText,
      countCheckEnabled
    );
    if (entries.length === 0) {
      return new vscode.CompletionList([], false);
    }

    // 補完項目要把剛才打的觸發文字整段替換成選到的譯名，而不是接在後面。
    const range = new vscode.Range(position.translate(0, -triggerText.length), position);
    const items = entries.map((entry, index) => {
      const item = new vscode.CompletionItem(entry.translation, vscode.CompletionItemKind.Reference);
      item.detail = `詞彙表：${entry.term} → ${entry.translation}`;
      item.documentation = entry.note ? new vscode.MarkdownString(entry.note) : undefined;
      item.insertText = entry.translation;
      item.range = range;
      item.filterText = triggerText;
      item.sortText = String(index).padStart(3, "0");
      return item;
    });

    return new vscode.CompletionList(items, true);
  }

  private async glossaryEntriesOnCorrespondingOriginalLine(
    translationDocument: vscode.TextDocument,
    line: number,
    translationLineText: string,
    countCheckEnabled: boolean
  ): Promise<GlossaryEntry[]> {
    const pair = this.compareView.currentPair;
    if (!pair || !this.store) {
      return [];
    }
    const originalDocument = vscode.workspace.textDocuments.find(
      (candidate) => candidate.uri.toString() === pair.originalUri.toString()
    );
    if (!originalDocument) {
      return [];
    }

    const workId = await this.store.findWorkIdForDocumentUri(translationDocument.uri);
    if (!workId) {
      return [];
    }
    const config = await this.store.load();
    const work = config.works.find((candidate) => candidate.id === workId);
    if (!work) {
      return [];
    }
    const glossary = enabledGlossaryEntries(work);
    if (glossary.length === 0) {
      return [];
    }

    const clampedLine = Math.min(line, Math.max(originalDocument.lineCount - 1, 0));
    return glossaryEntriesStillNeeded(
      originalDocument.lineAt(clampedLine).text,
      translationLineText,
      glossary,
      countCheckEnabled
    );
  }
}

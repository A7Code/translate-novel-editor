import * as vscode from "vscode";
import { CompareView } from "../compareView";
import { ProjectStore } from "../../core/projectStore";
import { ProjectConfig } from "../../core/types";
import {
  PUNCTUATION_SUGGEST_COUNT_CHECK_ENABLED_SETTING_KEY,
  PUNCTUATION_SUGGEST_ENABLED_SETTING_KEY,
  PUNCTUATION_SUGGEST_TRIGGER_TEXT_SETTING_KEY
} from "../../core/constants";
import { ExcludedRange, punctuationStillNeededRanked } from "./punctuationGroups";
import { enabledGlossaryEntries } from "../../glossary/glossaryCategories";
import { findGlossaryTermMatches } from "../../glossary/glossaryHighlight";

// 預設觸發文字：反引號在小說正文裡幾乎不會用到，且單一按鍵就能輸入，不容易跟
// 使用者實際翻譯的內容搞混。使用者可以在設定裡改成其他文字。
const DEFAULT_TRIGGER_TEXT = "`";

export function getPunctuationSuggestTriggerText(): string {
  const configured = vscode.workspace
    .getConfiguration()
    .get<string>(PUNCTUATION_SUGGEST_TRIGGER_TEXT_SETTING_KEY, DEFAULT_TRIGGER_TEXT);
  return configured.length > 0 ? configured : DEFAULT_TRIGGER_TEXT;
}

// 在「譯文」工作區某一行輸入設定好的觸發文字時，到目前比對中「原文」工作區的同一行
// 找出全部標點符號，去重、簡單排序後透過自動完成清單推薦出來，方便使用者直接選用跟
// 原文一致的標點，不必自己對照原文逐字尋找。
export class PunctuationSuggestCompletionProvider implements vscode.CompletionItemProvider {
  constructor(
    private readonly compareView: CompareView,
    private readonly store: ProjectStore | undefined
  ) {}

  // VS Code 在編輯器還沒就緒、分頁正在開啟／還原的過渡狀態下也會呼叫 provider（這不是我們
  // 自己的 EventEmitter，是 VS Code 自己觸發的），跟 CompareView.runSafely() 與
  // cursorSyncExtension／scrollSyncExtension 裡對 TextEditor/TextDocument 的操作一樣，
  // 都要接住例外，不能讓它直接從這裡往外丟，波及 Extension Host 的穩定性。
  async provideCompletionItems(
    document: vscode.TextDocument,
    position: vscode.Position
  ): Promise<vscode.CompletionList> {
    try {
      return await this.doProvideCompletionItems(document, position);
    } catch (error) {
      console.error("[novelTranslate] 推薦原文標點符號時發生未預期的錯誤：", error);
      return new vscode.CompletionList([], false);
    }
  }

  private async doProvideCompletionItems(
    document: vscode.TextDocument,
    position: vscode.Position
  ): Promise<vscode.CompletionList> {
    const enabled = vscode.workspace.getConfiguration().get<boolean>(PUNCTUATION_SUGGEST_ENABLED_SETTING_KEY, true);
    if (!enabled || this.compareView.sideOf(document.uri) !== "translation") {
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
      .get<boolean>(PUNCTUATION_SUGGEST_COUNT_CHECK_ENABLED_SETTING_KEY, true);
    const rankedPunctuations = await this.punctuationOnCorrespondingOriginalLine(
      document.uri,
      position.line,
      translationLineText,
      countCheckEnabled
    );
    if (rankedPunctuations.length === 0) {
      return new vscode.CompletionList([], false);
    }

    // 補完項目要把剛才打的觸發文字整段替換成選到的標點符號，而不是接在後面。
    // sortText 用這個標點在原文裡的字元位置（anchor）排序，而不是在清單裡的索引：
    // GlossarySuggestCompletionProvider 的候選項也用同一行原文的字元位置排序，
    // 兩邊的結果合併顯示時才會依原文真正的先後順序交錯排列，不會因為各自從頭
    // 重新編號而永遠是某一邊排在前面。
    const range = new vscode.Range(position.translate(0, -triggerText.length), position);
    const items = rankedPunctuations.map(({ mark, anchor }) => {
      const item = new vscode.CompletionItem(mark, vscode.CompletionItemKind.Operator);
      item.detail = "原文同一行的標點符號";
      item.insertText = mark;
      item.range = range;
      item.filterText = triggerText;
      item.sortText = String(anchor).padStart(6, "0");
      return item;
    });

    return new vscode.CompletionList(items, true);
  }

  private async punctuationOnCorrespondingOriginalLine(
    translationDocumentUri: vscode.Uri,
    line: number,
    translationLineText: string,
    countCheckEnabled: boolean
  ) {
    const pair = this.compareView.currentPair;
    if (!pair) {
      return [];
    }
    const originalDocument = vscode.workspace.textDocuments.find(
      (candidate) => candidate.uri.toString() === pair.originalUri.toString()
    );
    if (!originalDocument) {
      return [];
    }
    const config = await this.store?.load();
    const groups = config?.punctuationGroups ?? [];
    const clampedLine = Math.min(line, Math.max(originalDocument.lineCount - 1, 0));
    const originalLineText = originalDocument.lineAt(clampedLine).text;

    const excludeRanges = await this.glossaryTermRangesOnLine(translationDocumentUri, originalLineText, config);

    return punctuationStillNeededRanked(originalLineText, translationLineText, countCheckEnabled, groups, excludeRanges);
  }

  // 詞彙表詞條內部可能本來就含有標點符號（例如「マナ・マテリアル」裡的「・」），
  // 這種標點已經隨著整個詞條一起被 GlossarySuggestCompletionProvider 推薦，這裡不需要
  // 再把它單獨列成一個候選項，避免兩份推薦重複出現、互相搶排序位置。
  private async glossaryTermRangesOnLine(
    translationDocumentUri: vscode.Uri,
    originalLineText: string,
    config: ProjectConfig | undefined
  ): Promise<ExcludedRange[]> {
    if (!this.store || !config) {
      return [];
    }
    const workId = await this.store.findWorkIdForDocumentUri(translationDocumentUri);
    const work = config.works.find((candidate) => candidate.id === workId);
    if (!work) {
      return [];
    }
    const glossary = enabledGlossaryEntries(work);
    if (glossary.length === 0) {
      return [];
    }
    return findGlossaryTermMatches(originalLineText, glossary).map((match) => ({
      start: match.start,
      length: match.length
    }));
  }
}

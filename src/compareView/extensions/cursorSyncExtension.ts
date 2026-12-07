import * as vscode from "vscode";
import { CompareSide, CompareView, otherCompareSide } from "../compareView";

// 控制比對畫面是否要把其中一側的游標行同步到另一側的設定鍵，預設開啟。
export const CURSOR_SYNC_ENABLED_SETTING_KEY = "novelTranslate.compareCursorSync.enabled";
// 被同步指到那一行的底色／外框色／文字色，留空則用預設值（跟隨目前的 VS Code 佈景主題）。
export const CURSOR_SYNC_HIGHLIGHT_BACKGROUND_SETTING_KEY =
  "novelTranslate.compareCursorSync.highlightBackgroundColor";
export const CURSOR_SYNC_HIGHLIGHT_BORDER_SETTING_KEY = "novelTranslate.compareCursorSync.highlightBorderColor";
export const CURSOR_SYNC_HIGHLIGHT_TEXT_SETTING_KEY = "novelTranslate.compareCursorSync.highlightTextColor";

// VS Code 本身就會把非焦點編輯器的目前行用較淡的樣式標示，但不容易注意到，所以額外在
// 另一側被指到的那一行加上可自訂顏色的 decoration（整行底色＋外框，文字色留給使用者選擇性覆蓋），
// 預設色沿用 VS Code 既有的「範圍標示」主題色，深淺色佈景都會自動對應到合理的顏色。
//
// 只有在設定開啟時才向 CompareView 註冊監聽，設定關閉就把訂閱全部取消，並清掉目前顯示中的高亮。
export class CursorSyncExtension implements vscode.Disposable {
  private readonly configSubscription: vscode.Disposable;
  private registrations: vscode.Disposable[] = [];
  private highlightDecorationType: vscode.TextEditorDecorationType;
  private highlightedEditor: vscode.TextEditor | undefined;
  private highlightedLine: number | undefined;

  constructor(private readonly compareView: CompareView) {
    this.highlightDecorationType = this.buildHighlightDecorationType();
    this.configSubscription = vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration(CURSOR_SYNC_ENABLED_SETTING_KEY)) {
        this.applyEnabledSetting();
      }
      if (
        event.affectsConfiguration(CURSOR_SYNC_HIGHLIGHT_BACKGROUND_SETTING_KEY) ||
        event.affectsConfiguration(CURSOR_SYNC_HIGHLIGHT_BORDER_SETTING_KEY) ||
        event.affectsConfiguration(CURSOR_SYNC_HIGHLIGHT_TEXT_SETTING_KEY)
      ) {
        this.rebuildHighlightDecorationType();
      }
    });
    this.applyEnabledSetting();
  }

  dispose(): void {
    this.configSubscription.dispose();
    this.deactivate();
    this.highlightDecorationType.dispose();
  }

  // 文字色留空時刻意不覆蓋（undefined），讓語法顏色維持原狀；底色／外框色留空則用
  // 預設的「範圍標示」主題色，跟 VS Code 既有的 Peek、尋找結果等標示風格一致。
  private buildHighlightDecorationType(): vscode.TextEditorDecorationType {
    const config = vscode.workspace.getConfiguration();
    const backgroundColor = config.get<string>(CURSOR_SYNC_HIGHLIGHT_BACKGROUND_SETTING_KEY, "").trim();
    const borderColor = config.get<string>(CURSOR_SYNC_HIGHLIGHT_BORDER_SETTING_KEY, "").trim();
    const textColor = config.get<string>(CURSOR_SYNC_HIGHLIGHT_TEXT_SETTING_KEY, "").trim();
    return vscode.window.createTextEditorDecorationType({
      isWholeLine: true,
      backgroundColor: backgroundColor || new vscode.ThemeColor("editor.rangeHighlightBackground"),
      borderWidth: "1px",
      borderStyle: "solid",
      borderColor: borderColor || new vscode.ThemeColor("editor.rangeHighlightBorder"),
      color: textColor || undefined
    });
  }

  // TextEditorDecorationType 建立後顏色就固定了，沒有「更新既有 type 顏色」的 API，
  // 所以顏色設定一變動就整個換掉重建，並用新樣式立刻重新套用目前正在顯示中的那一行，
  // 不用等使用者下一次移動游標才看到新顏色生效。
  private rebuildHighlightDecorationType(): void {
    const previous = this.highlightDecorationType;
    this.highlightDecorationType = this.buildHighlightDecorationType();
    if (this.highlightedEditor && this.highlightedLine !== undefined) {
      this.applyHighlight(this.highlightedEditor, this.highlightedLine);
    }
    previous.dispose();
  }

  // targetEditor 可能在拿到參照之後、實際寫入裝飾之前就被 VS Code 處置掉（同一塊過渡期
  // 風險見 syncTarget() 下方註解），呼叫端已經用 try/catch 包住，這裡不再重複接。
  private applyHighlight(editor: vscode.TextEditor, line: number): void {
    if (this.highlightedEditor && this.highlightedEditor !== editor) {
      this.clearHighlight(this.highlightedEditor);
    }
    const clampedLine = Math.min(Math.max(line, 0), Math.max(editor.document.lineCount - 1, 0));
    editor.setDecorations(this.highlightDecorationType, [editor.document.lineAt(clampedLine).range]);
    this.highlightedEditor = editor;
    this.highlightedLine = clampedLine;
  }

  private clearHighlight(editor: vscode.TextEditor): void {
    editor.setDecorations(this.highlightDecorationType, []);
  }

  private applyEnabledSetting(): void {
    const enabled = vscode.workspace.getConfiguration().get<boolean>(CURSOR_SYNC_ENABLED_SETTING_KEY, true);
    if (enabled) {
      this.activate();
    } else {
      this.deactivate();
    }
  }

  private activate(): void {
    if (this.registrations.length > 0) {
      return;
    }
    this.registrations = [
      this.compareView.onDidMoveIndex((event) => this.syncTarget(event.side, event.line)),
      // 開啟比對畫面、切換焦點編輯器、或重新開啟設定時，立即用目前焦點編輯器的游標行校正一次，
      // 不用等使用者先移動一次游標才會同步。
      this.compareView.onDidSetPair(() => this.syncFromActiveEditor()),
      this.compareView.onDidChangeVisibility(() => this.syncFromActiveEditor())
    ];
    this.syncFromActiveEditor();
  }

  private deactivate(): void {
    for (const registration of this.registrations) {
      registration.dispose();
    }
    this.registrations = [];
    if (this.highlightedEditor) {
      this.clearHighlight(this.highlightedEditor);
      this.highlightedEditor = undefined;
      this.highlightedLine = undefined;
    }
  }

  private syncFromActiveEditor(): void {
    const activeEditor = vscode.window.activeTextEditor;
    if (!activeEditor) {
      return;
    }
    const side = this.compareView.sideOf(activeEditor.document.uri);
    if (!side) {
      return;
    }
    this.syncTarget(side, activeEditor.selection.active.line);
  }

  // 兩側誰移動游標就同步到另一側（跟 scrollSyncExtension 一致的對稱式設計）。
  // sourceSide 一定是目前真正 focus 的那一側：CompareView 只會在 onDidMoveIndex 對
  // 目前 focus 的編輯器觸發，所以這裡寫入 targetEditor.selection 造成的回音事件
  // 不會再被 CompareView 往下派送，不需要自己額外偵測、吃掉回音。
  private syncTarget(sourceSide: CompareSide, line: number): void {
    const targetSide = otherCompareSide(sourceSide);
    const targetEditor = this.compareView.editorFor(targetSide);
    if (!targetEditor) {
      return;
    }

    // targetEditor 是透過 CompareView.editorFor() 從 visibleTextEditors 當下查出來的，
    // 在分頁正在開啟／替換的過渡期，這個參照可能在拿到之後、實際寫入 selection 之前
    // 就被 VS Code 內部處置掉，直接操作會丟例外，接住避免波及其他功能。
    try {
      const clampedLine = Math.min(Math.max(line, 0), Math.max(targetEditor.document.lineCount - 1, 0));
      this.applyHighlight(targetEditor, clampedLine);
      if (targetEditor.selection.isEmpty && targetEditor.selection.active.line === clampedLine) {
        return;
      }

      const position = new vscode.Position(clampedLine, 0);
      targetEditor.selection = new vscode.Selection(position, position);
    } catch (error) {
      console.error("[novelTranslate] 同步游標位置時發生未預期的錯誤：", error);
    }
  }
}

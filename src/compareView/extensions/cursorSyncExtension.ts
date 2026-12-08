import * as vscode from "vscode";
import { CompareSide, CompareView, otherCompareSide } from "../compareView";

// 控制比對畫面是否要把其中一側的游標行同步到另一側的設定鍵，預設開啟。
export const CURSOR_SYNC_ENABLED_SETTING_KEY = "novelTranslate.compareCursorSync.enabled";
// 「焦點區」：目前真正有游標焦點（正在輸入）的那一側，游標所在那一行的底色／外框色／文字色。
export const CURSOR_SYNC_FOCUS_HIGHLIGHT_BACKGROUND_SETTING_KEY =
  "novelTranslate.compareCursorSync.focusHighlightBackgroundColor";
export const CURSOR_SYNC_FOCUS_HIGHLIGHT_BORDER_SETTING_KEY =
  "novelTranslate.compareCursorSync.focusHighlightBorderColor";
export const CURSOR_SYNC_FOCUS_HIGHLIGHT_TEXT_SETTING_KEY =
  "novelTranslate.compareCursorSync.focusHighlightTextColor";
// 「對照區」：另一側（非焦點）被同步指到的那一行的底色／外框色／文字色。
export const CURSOR_SYNC_TARGET_HIGHLIGHT_BACKGROUND_SETTING_KEY =
  "novelTranslate.compareCursorSync.targetHighlightBackgroundColor";
export const CURSOR_SYNC_TARGET_HIGHLIGHT_BORDER_SETTING_KEY =
  "novelTranslate.compareCursorSync.targetHighlightBorderColor";
export const CURSOR_SYNC_TARGET_HIGHLIGHT_TEXT_SETTING_KEY =
  "novelTranslate.compareCursorSync.targetHighlightTextColor";

// 顏色留空時都用預設值（跟隨目前的 VS Code 佈景主題）：焦點區借用 VS Code 原生「目前行」
// 的主題色（跟內建的 editor.renderLineHighlight 疊在一起，預設看起來只是同一種顏色更明顯一點），
// 對照區借用「範圍標示」主題色（跟 Peek、尋找結果等既有標示風格一致）。兩組預設色不同，
// 即使使用者完全不調整顏色，也能從顏色上分辨「這是我正在輸入的那一側」跟「這是對照的那一側」。
function buildDecorationOptions(
  backgroundSettingKey: string,
  borderSettingKey: string,
  textSettingKey: string,
  defaultBackgroundThemeColorId: string,
  defaultBorderThemeColorId: string
): vscode.DecorationRenderOptions {
  const config = vscode.workspace.getConfiguration();
  const backgroundColor = config.get<string>(backgroundSettingKey, "").trim();
  const borderColor = config.get<string>(borderSettingKey, "").trim();
  const textColor = config.get<string>(textSettingKey, "").trim();
  return {
    isWholeLine: true,
    backgroundColor: backgroundColor || new vscode.ThemeColor(defaultBackgroundThemeColorId),
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: borderColor || new vscode.ThemeColor(defaultBorderThemeColorId),
    color: textColor || undefined
  };
}

// 針對單一編輯器、單一行的 decoration 生命週期管理（套用／清除／顏色設定變動時重建），
// 焦點區、對照區各自需要一份獨立的狀態（可能同時顯示在兩個不同的編輯器上），邏輯完全相同
// 只有顏色設定來源不同，所以抽成共用的小物件，避免同一套邏輯在這個檔案裡維護兩份。
class LineHighlightController {
  private decorationType: vscode.TextEditorDecorationType;
  private editor: vscode.TextEditor | undefined;
  private line: number | undefined;

  constructor(private readonly buildOptions: () => vscode.DecorationRenderOptions) {
    this.decorationType = vscode.window.createTextEditorDecorationType(this.buildOptions());
  }

  dispose(): void {
    this.decorationType.dispose();
  }

  // TextEditorDecorationType 建立後顏色就固定了，沒有「更新既有 type 顏色」的 API，
  // 所以顏色設定一變動就整個換掉重建，並用新樣式立刻重新套用目前正在顯示中的那一行，
  // 不用等使用者下一次移動游標才看到新顏色生效。
  rebuild(): void {
    const previous = this.decorationType;
    this.decorationType = vscode.window.createTextEditorDecorationType(this.buildOptions());
    if (this.editor && this.line !== undefined) {
      this.apply(this.editor, this.line);
    }
    previous.dispose();
  }

  apply(editor: vscode.TextEditor, line: number): void {
    if (this.editor && this.editor !== editor) {
      this.clear(this.editor);
    }
    const clampedLine = Math.min(Math.max(line, 0), Math.max(editor.document.lineCount - 1, 0));
    editor.setDecorations(this.decorationType, [editor.document.lineAt(clampedLine).range]);
    this.editor = editor;
    this.line = clampedLine;
  }

  private clear(editor: vscode.TextEditor): void {
    editor.setDecorations(this.decorationType, []);
  }

  clearCurrent(): void {
    if (this.editor) {
      this.clear(this.editor);
      this.editor = undefined;
      this.line = undefined;
    }
  }
}

// 游標同步的視覺呈現：焦點那一側（正在輸入）跟對照那一側（非焦點、被同步指到）各自用
// 可自訂顏色的 decoration（整行底色＋外框，文字色留給使用者選擇性覆蓋）標示目前行。
//
// 只有在設定開啟時才向 CompareView 註冊監聽，設定關閉就把訂閱全部取消，並清掉目前顯示中的高亮。
export class CursorSyncExtension implements vscode.Disposable {
  private readonly configSubscription: vscode.Disposable;
  private registrations: vscode.Disposable[] = [];
  private readonly focusHighlight = new LineHighlightController(() =>
    buildDecorationOptions(
      CURSOR_SYNC_FOCUS_HIGHLIGHT_BACKGROUND_SETTING_KEY,
      CURSOR_SYNC_FOCUS_HIGHLIGHT_BORDER_SETTING_KEY,
      CURSOR_SYNC_FOCUS_HIGHLIGHT_TEXT_SETTING_KEY,
      "editor.lineHighlightBackground",
      "editor.lineHighlightBorder"
    )
  );
  private readonly targetHighlight = new LineHighlightController(() =>
    buildDecorationOptions(
      CURSOR_SYNC_TARGET_HIGHLIGHT_BACKGROUND_SETTING_KEY,
      CURSOR_SYNC_TARGET_HIGHLIGHT_BORDER_SETTING_KEY,
      CURSOR_SYNC_TARGET_HIGHLIGHT_TEXT_SETTING_KEY,
      "editor.rangeHighlightBackground",
      "editor.rangeHighlightBorder"
    )
  );

  constructor(private readonly compareView: CompareView) {
    this.configSubscription = vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration(CURSOR_SYNC_ENABLED_SETTING_KEY)) {
        this.applyEnabledSetting();
      }
      if (
        event.affectsConfiguration(CURSOR_SYNC_FOCUS_HIGHLIGHT_BACKGROUND_SETTING_KEY) ||
        event.affectsConfiguration(CURSOR_SYNC_FOCUS_HIGHLIGHT_BORDER_SETTING_KEY) ||
        event.affectsConfiguration(CURSOR_SYNC_FOCUS_HIGHLIGHT_TEXT_SETTING_KEY)
      ) {
        this.focusHighlight.rebuild();
      }
      if (
        event.affectsConfiguration(CURSOR_SYNC_TARGET_HIGHLIGHT_BACKGROUND_SETTING_KEY) ||
        event.affectsConfiguration(CURSOR_SYNC_TARGET_HIGHLIGHT_BORDER_SETTING_KEY) ||
        event.affectsConfiguration(CURSOR_SYNC_TARGET_HIGHLIGHT_TEXT_SETTING_KEY)
      ) {
        this.targetHighlight.rebuild();
      }
    });
    this.applyEnabledSetting();
  }

  dispose(): void {
    this.configSubscription.dispose();
    this.deactivate();
    this.focusHighlight.dispose();
    this.targetHighlight.dispose();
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
      this.compareView.onDidMoveIndex((event) => this.syncTarget(event.side, event.editor, event.line)),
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
    this.focusHighlight.clearCurrent();
    this.targetHighlight.clearCurrent();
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
    this.syncTarget(side, activeEditor, activeEditor.selection.active.line);
  }

  // 兩側誰移動游標就同步到另一側（跟 scrollSyncExtension 一致的對稱式設計）。
  // sourceSide/sourceEditor 一定是目前真正 focus 的那一側：CompareView 只會在
  // onDidMoveIndex 對目前 focus 的編輯器觸發，所以這裡寫入 targetEditor.selection
  // 造成的回音事件不會再被 CompareView 往下派送，不需要自己額外偵測、吃掉回音。
  private syncTarget(sourceSide: CompareSide, sourceEditor: vscode.TextEditor, line: number): void {
    try {
      this.focusHighlight.apply(sourceEditor, line);
    } catch (error) {
      console.error("[novelTranslate] 標示焦點游標行時發生未預期的錯誤：", error);
    }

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
      this.targetHighlight.apply(targetEditor, clampedLine);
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

import * as vscode from "vscode";
import { SCROLL_SYNC_ENABLED_SETTING_KEY } from "../compareView/extensions/scrollSyncExtension";
import {
  CURSOR_SYNC_ENABLED_SETTING_KEY,
  CURSOR_SYNC_FOCUS_HIGHLIGHT_BACKGROUND_SETTING_KEY,
  CURSOR_SYNC_FOCUS_HIGHLIGHT_BORDER_SETTING_KEY,
  CURSOR_SYNC_FOCUS_HIGHLIGHT_TEXT_SETTING_KEY,
  CURSOR_SYNC_TARGET_HIGHLIGHT_BACKGROUND_SETTING_KEY,
  CURSOR_SYNC_TARGET_HIGHLIGHT_BORDER_SETTING_KEY,
  CURSOR_SYNC_TARGET_HIGHLIGHT_TEXT_SETTING_KEY
} from "../compareView/extensions/cursorSyncExtension";
import { LINE_ALIGNMENT_CHECK_ENABLED_SETTING_KEY } from "../compareView/extensions/lineAlignmentDiagnosticsExtension";
import { GLOSSARY_HIGHLIGHT_ENABLED_SETTING_KEY } from "../glossary/integrations/glossaryHighlightExtension";
import { GLOSSARY_CONSISTENCY_CHECK_ENABLED_SETTING_KEY } from "../glossary/integrations/consistencyDiagnosticsExtension";
import { SidebarSectionStateStore } from "../core/sidebarStateStore";
import { ProjectStore } from "../core/projectStore";
import { PunctuationGroup, WorkConfig } from "../core/types";
import {
  getCategoryCountsByUsage,
  isCategoryEnabled,
  isWorkGlossaryAutocompleteEnabled
} from "../glossary/glossaryCategories";
import { formatPunctuationGroupLabel } from "../compareView/extensions/punctuationGroups";
import {
  COMPARE_TRANSLATION_ON_LEFT_SETTING_KEY,
  DEFAULT_SOURCE_LANGUAGE_SETTING_KEY,
  DEFAULT_TARGET_LANGUAGE_SETTING_KEY,
  GLOSSARY_AUTOCOMPLETE_ENABLED_SETTING_KEY,
  GLOSSARY_AUTOCOMPLETE_MATCH_MODE_SETTING_KEY,
  GLOSSARY_SUGGEST_COUNT_CHECK_ENABLED_SETTING_KEY,
  GLOSSARY_SUGGEST_ENABLED_SETTING_KEY,
  PUNCTUATION_SUGGEST_COUNT_CHECK_ENABLED_SETTING_KEY,
  PUNCTUATION_SUGGEST_ENABLED_SETTING_KEY
} from "../core/constants";

const SCROLL_SYNC_ITEM_ID = "compareScrollSync.enabled";
const CURSOR_SYNC_ITEM_ID = "compareCursorSync.enabled";
const LINE_ALIGNMENT_CHECK_ITEM_ID = "lineAlignmentCheck.enabled";
const GLOSSARY_HIGHLIGHT_ITEM_ID = "glossaryHighlight.enabled";
const GLOSSARY_CONSISTENCY_CHECK_ITEM_ID = "glossaryConsistencyCheck.enabled";
const GLOSSARY_AUTOCOMPLETE_ITEM_ID = "glossaryAutocomplete.enabled";
const TRANSLATION_ON_LEFT_ITEM_ID = "compareView.translationOnLeft";
const GLOSSARY_PHONETIC_MATCH_ITEM_ID = "glossaryAutocomplete.matchMode.phonetic";
const PUNCTUATION_SUGGEST_ITEM_ID = "punctuationSuggest.enabled";
const PUNCTUATION_SUGGEST_COUNT_CHECK_ITEM_ID = "punctuationSuggest.countCheckEnabled";
const GLOSSARY_SUGGEST_ITEM_ID = "glossarySuggest.enabled";
const GLOSSARY_SUGGEST_COUNT_CHECK_ITEM_ID = "glossarySuggest.countCheckEnabled";
const SINGLE_LINE_SUGGEST_CONFIGURE_KEYBINDING_ITEM_ID = "singleLineSuggest.configureKeybinding";
const DEFAULT_SOURCE_LANGUAGE_ITEM_ID = "defaultLanguage.source";
const DEFAULT_TARGET_LANGUAGE_ITEM_ID = "defaultLanguage.target";
const CURSOR_FOCUS_HIGHLIGHT_BACKGROUND_ITEM_ID = "compareCursorSync.focusHighlightColor.background";
const CURSOR_FOCUS_HIGHLIGHT_BORDER_ITEM_ID = "compareCursorSync.focusHighlightColor.border";
const CURSOR_FOCUS_HIGHLIGHT_TEXT_ITEM_ID = "compareCursorSync.focusHighlightColor.text";
const CURSOR_TARGET_HIGHLIGHT_BACKGROUND_ITEM_ID = "compareCursorSync.targetHighlightColor.background";
const CURSOR_TARGET_HIGHLIGHT_BORDER_ITEM_ID = "compareCursorSync.targetHighlightColor.border";
const CURSOR_TARGET_HIGHLIGHT_TEXT_ITEM_ID = "compareCursorSync.targetHighlightColor.text";

// 讓使用者點擊整個設定項目（不只是核取方塊本身）時也能切換開關。
export const TOGGLE_CHECKBOX_COMMAND_ID = "novelTranslate.settingsTree.toggleCheckbox";
// 點擊預設語言項目時開啟輸入框；只供樹狀項目內部呼叫，不列入命令面板。
export const EDIT_DEFAULT_LANGUAGE_COMMAND_ID = "novelTranslate.settingsTree.editDefaultLanguage";
// 點擊游標同步高亮顏色項目時開啟輸入框；只供樹狀項目內部呼叫，不列入命令面板。
export const EDIT_CURSOR_HIGHLIGHT_COLOR_COMMAND_ID = "novelTranslate.settingsTree.editCursorHighlightColor";
// 點擊「新增分組…」項目時開啟新增流程；只供樹狀項目內部呼叫，不列入命令面板。
export const ADD_PUNCTUATION_GROUP_COMMAND_ID = "novelTranslate.settingsTree.addPunctuationGroup";
// 點擊既有分組項目時開啟修改流程；只供樹狀項目內部呼叫，不列入命令面板。
export const EDIT_PUNCTUATION_GROUP_COMMAND_ID = "novelTranslate.settingsTree.editPunctuationGroup";
// 分組項目右側的刪除圖示；透過 view/item/context 選單呼叫，VS Code 會自動帶入該節點。
export const DELETE_PUNCTUATION_GROUP_COMMAND_ID = "novelTranslate.settingsTree.deletePunctuationGroup";

// 單純「核取方塊 ↔ 布林設定鍵」一對一對應的項目，統一在這裡查表切換；
// GLOSSARY_PHONETIC_MATCH_ITEM_ID 不在這裡，因為它對應的設定值不是布林（"phonetic"/"exact"）。
const BOOLEAN_SETTING_ITEM_KEYS: Record<string, string> = {
  [SCROLL_SYNC_ITEM_ID]: SCROLL_SYNC_ENABLED_SETTING_KEY,
  [CURSOR_SYNC_ITEM_ID]: CURSOR_SYNC_ENABLED_SETTING_KEY,
  [LINE_ALIGNMENT_CHECK_ITEM_ID]: LINE_ALIGNMENT_CHECK_ENABLED_SETTING_KEY,
  [GLOSSARY_AUTOCOMPLETE_ITEM_ID]: GLOSSARY_AUTOCOMPLETE_ENABLED_SETTING_KEY,
  [GLOSSARY_HIGHLIGHT_ITEM_ID]: GLOSSARY_HIGHLIGHT_ENABLED_SETTING_KEY,
  [GLOSSARY_CONSISTENCY_CHECK_ITEM_ID]: GLOSSARY_CONSISTENCY_CHECK_ENABLED_SETTING_KEY,
  [TRANSLATION_ON_LEFT_ITEM_ID]: COMPARE_TRANSLATION_ON_LEFT_SETTING_KEY,
  [PUNCTUATION_SUGGEST_ITEM_ID]: PUNCTUATION_SUGGEST_ENABLED_SETTING_KEY,
  [PUNCTUATION_SUGGEST_COUNT_CHECK_ITEM_ID]: PUNCTUATION_SUGGEST_COUNT_CHECK_ENABLED_SETTING_KEY,
  [GLOSSARY_SUGGEST_ITEM_ID]: GLOSSARY_SUGGEST_ENABLED_SETTING_KEY,
  [GLOSSARY_SUGGEST_COUNT_CHECK_ITEM_ID]: GLOSSARY_SUGGEST_COUNT_CHECK_ENABLED_SETTING_KEY
};

const DEFAULT_LANGUAGE_FIELDS: Record<string, { label: string; settingKey: string; example: string }> = {
  [DEFAULT_SOURCE_LANGUAGE_ITEM_ID]: {
    label: "原文語言",
    settingKey: DEFAULT_SOURCE_LANGUAGE_SETTING_KEY,
    example: "ja、en"
  },
  [DEFAULT_TARGET_LANGUAGE_ITEM_ID]: {
    label: "譯文語言",
    settingKey: DEFAULT_TARGET_LANGUAGE_SETTING_KEY,
    example: "zh-TW"
  }
};

// 游標同步時，焦點區（正在輸入的那一側）／對照區（另一側、被同步指到的那一行）
// 要用什麼顏色標示；跟預設語言欄位同一套「點擊開輸入框、留空則不啟用（這裡是改用
// 預設值）」的 pattern。label 不重複群組名稱裡已經有的「焦點／對照」，只描述顏色種類。
const CURSOR_HIGHLIGHT_COLOR_FIELDS: Record<
  string,
  { label: string; settingKey: string; example: string; description: string }
> = {
  [CURSOR_FOCUS_HIGHLIGHT_BACKGROUND_ITEM_ID]: {
    label: "底色",
    settingKey: CURSOR_SYNC_FOCUS_HIGHLIGHT_BACKGROUND_SETTING_KEY,
    example: "#3794ff33、rgba(55,148,255,0.2)",
    description: "目前焦點（正在輸入）的那一側編輯器，游標所在那一行的底色"
  },
  [CURSOR_FOCUS_HIGHLIGHT_BORDER_ITEM_ID]: {
    label: "外框色",
    settingKey: CURSOR_SYNC_FOCUS_HIGHLIGHT_BORDER_SETTING_KEY,
    example: "#3794ff",
    description: "目前焦點（正在輸入）的那一側編輯器，游標所在那一行的外框顏色"
  },
  [CURSOR_FOCUS_HIGHLIGHT_TEXT_ITEM_ID]: {
    label: "文字色",
    settingKey: CURSOR_SYNC_FOCUS_HIGHLIGHT_TEXT_SETTING_KEY,
    example: "#ffffff",
    description: "目前焦點（正在輸入）的那一側編輯器，游標所在那一行的文字顏色"
  },
  [CURSOR_TARGET_HIGHLIGHT_BACKGROUND_ITEM_ID]: {
    label: "底色",
    settingKey: CURSOR_SYNC_TARGET_HIGHLIGHT_BACKGROUND_SETTING_KEY,
    example: "#3794ff33、rgba(55,148,255,0.2)",
    description: "另一側（對照、非焦點）編輯器被同步指到的那一行的底色"
  },
  [CURSOR_TARGET_HIGHLIGHT_BORDER_ITEM_ID]: {
    label: "外框色",
    settingKey: CURSOR_SYNC_TARGET_HIGHLIGHT_BORDER_SETTING_KEY,
    example: "#3794ff",
    description: "另一側（對照、非焦點）編輯器被同步指到的那一行的外框顏色"
  },
  [CURSOR_TARGET_HIGHLIGHT_TEXT_ITEM_ID]: {
    label: "文字色",
    settingKey: CURSOR_SYNC_TARGET_HIGHLIGHT_TEXT_SETTING_KEY,
    example: "#ffffff",
    description: "另一側（對照、非焦點）編輯器被同步指到的那一行的文字顏色"
  }
};

// 群組節點的 id，同時也是記住展開狀態用的 key。
const COMPARE_VIEW_GROUP_ID = "group.compareView";
const GLOSSARY_GROUP_ID = "group.glossary";
// 「詞語分類選擇」：依作品列出各自的詞彙分類，開關狀態存在該作品的 project.json 裡
// （ProjectStore.setGlossaryCategoryEnabled），所以每個作品可以各自獨立設定，
// 且會隨 project.json 持久化、下次開啟工作區時自動套用。
const GLOSSARY_CATEGORY_GROUP_ID = "group.glossaryCategories";
const GLOSSARY_CATEGORY_WORK_PREFIX = "glossaryCategoryGroup/";
// 「標點符號分組設定」：跨作品共用的標點符號比對分組清單，存在 project.json 的專案層級
// （ProjectStore.addPunctuationGroup／updatePunctuationGroup／deletePunctuationGroup），
// 不屬於任何單一作品，所有作品都套用同一套分組。
const PUNCTUATION_GROUPS_GROUP_ID = "group.punctuationGroups";
const PUNCTUATION_GROUP_PREFIX = "punctuationGroup/";
const PUNCTUATION_GROUP_ADD_ITEM_ID = "punctuationGroups.add";
// 「自動補完設定」底下的子群組：單行推薦（標點符號／詞彙 兩個開關＋共用的快捷鍵設定）
// 跟詞語分類選擇都收在這裡。
const AUTOCOMPLETE_SETTINGS_GROUP_ID = "group.autocompleteSettings";
const SINGLE_LINE_SUGGEST_GROUP_ID = "group.autocompleteSettings.singleLineSuggest";
const DEFAULT_LANGUAGE_GROUP_ID = "group.defaultLanguage";
// 「比對畫面設定」底下的子群組：游標同步時，焦點區（正在輸入的那一側）跟對照區
// （另一側、被同步指到的那一行）的顏色設定，各自收在一起、預設收合，避免跟上面
// 幾個常用開關擠在同一層。
const CURSOR_FOCUS_HIGHLIGHT_GROUP_ID = "group.compareView.cursorFocusHighlight";
const CURSOR_TARGET_HIGHLIGHT_GROUP_ID = "group.compareView.cursorTargetHighlight";

// 最上層（根節點）會列出的群組。
const ROOT_GROUP_IDS = [
  COMPARE_VIEW_GROUP_ID,
  GLOSSARY_GROUP_ID,
  AUTOCOMPLETE_SETTINGS_GROUP_ID,
  DEFAULT_LANGUAGE_GROUP_ID
];

// 群組底下是「其他群組」而不是設定項目時用這張表（跟 GROUP_ITEM_IDS 分開維護，
// 因為兩者 getChildren() 時建立子節點的方式不同：一個是群組節點、一個是設定項目）。
// 一個群組可以同時在這張表（有子群組）跟 GROUP_ITEM_IDS（有設定項目）裡出現，
// getChildren() 會把兩邊的子節點合併顯示，COMPARE_VIEW_GROUP_ID 就是這種情況。
const SUBGROUP_CHILDREN: Record<string, string[]> = {
  [AUTOCOMPLETE_SETTINGS_GROUP_ID]: [
    SINGLE_LINE_SUGGEST_GROUP_ID,
    GLOSSARY_CATEGORY_GROUP_ID,
    PUNCTUATION_GROUPS_GROUP_ID
  ],
  [COMPARE_VIEW_GROUP_ID]: [CURSOR_FOCUS_HIGHLIGHT_GROUP_ID, CURSOR_TARGET_HIGHLIGHT_GROUP_ID]
};

// 各群組底下有哪些設定項目 id，用於 getParent() 往上找父節點。
const GROUP_ITEM_IDS: Record<string, string[]> = {
  [COMPARE_VIEW_GROUP_ID]: [
    TRANSLATION_ON_LEFT_ITEM_ID,
    SCROLL_SYNC_ITEM_ID,
    CURSOR_SYNC_ITEM_ID,
    LINE_ALIGNMENT_CHECK_ITEM_ID
  ],
  [CURSOR_FOCUS_HIGHLIGHT_GROUP_ID]: [
    CURSOR_FOCUS_HIGHLIGHT_BACKGROUND_ITEM_ID,
    CURSOR_FOCUS_HIGHLIGHT_BORDER_ITEM_ID,
    CURSOR_FOCUS_HIGHLIGHT_TEXT_ITEM_ID
  ],
  [CURSOR_TARGET_HIGHLIGHT_GROUP_ID]: [
    CURSOR_TARGET_HIGHLIGHT_BACKGROUND_ITEM_ID,
    CURSOR_TARGET_HIGHLIGHT_BORDER_ITEM_ID,
    CURSOR_TARGET_HIGHLIGHT_TEXT_ITEM_ID
  ],
  [GLOSSARY_GROUP_ID]: [
    GLOSSARY_AUTOCOMPLETE_ITEM_ID,
    GLOSSARY_PHONETIC_MATCH_ITEM_ID,
    GLOSSARY_HIGHLIGHT_ITEM_ID,
    GLOSSARY_CONSISTENCY_CHECK_ITEM_ID
  ],
  [SINGLE_LINE_SUGGEST_GROUP_ID]: [
    PUNCTUATION_SUGGEST_ITEM_ID,
    PUNCTUATION_SUGGEST_COUNT_CHECK_ITEM_ID,
    GLOSSARY_SUGGEST_ITEM_ID,
    GLOSSARY_SUGGEST_COUNT_CHECK_ITEM_ID,
    SINGLE_LINE_SUGGEST_CONFIGURE_KEYBINDING_ITEM_ID
  ],
  [DEFAULT_LANGUAGE_GROUP_ID]: [DEFAULT_SOURCE_LANGUAGE_ITEM_ID, DEFAULT_TARGET_LANGUAGE_ITEM_ID]
};
const GROUP_LABELS: Record<string, string> = {
  [COMPARE_VIEW_GROUP_ID]: "比對畫面設定",
  [CURSOR_FOCUS_HIGHLIGHT_GROUP_ID]: "焦點區",
  [CURSOR_TARGET_HIGHLIGHT_GROUP_ID]: "對照區",
  [GLOSSARY_GROUP_ID]: "詞彙表設定",
  [GLOSSARY_CATEGORY_GROUP_ID]: "詞語分類選擇",
  [PUNCTUATION_GROUPS_GROUP_ID]: "標點符號分組設定",
  [AUTOCOMPLETE_SETTINGS_GROUP_ID]: "自動補完設定",
  [SINGLE_LINE_SUGGEST_GROUP_ID]: "單行推薦",
  [DEFAULT_LANGUAGE_GROUP_ID]: "新增作品預設語言"
};

// id 是否為任何一種群組節點（根群組、設定項目的父群組、或子群組群組），
// findItemById()／setGroupExpanded() 共用這個判斷。
function isGroupId(id: string): boolean {
  return (
    ROOT_GROUP_IDS.includes(id) ||
    id in GROUP_ITEM_IDS ||
    Object.values(SUBGROUP_CHILDREN).some((childIds) => childIds.includes(id))
  );
}

function glossaryCategoryWorkGroupId(workId: string): string {
  return `${GLOSSARY_CATEGORY_WORK_PREFIX}${workId}`;
}

function glossaryCategoryToggleId(workId: string, category: string): string {
  return `${glossaryCategoryWorkGroupId(workId)}/category/${encodeURIComponent(category)}`;
}

function punctuationGroupItemId(groupId: string): string {
  return `${PUNCTUATION_GROUP_PREFIX}${groupId}`;
}

class SettingsGroupItem extends vscode.TreeItem {
  constructor(label: string, groupId: string, collapsibleState: vscode.TreeItemCollapsibleState) {
    super(label, collapsibleState);
    this.id = groupId;
    this.contextValue = "settingsGroup";
  }
}

class ScrollSyncSettingItem extends vscode.TreeItem {
  constructor(enabled: boolean) {
    super("同步捲動", vscode.TreeItemCollapsibleState.None);
    this.id = SCROLL_SYNC_ITEM_ID;
    this.tooltip = "開啟原文／譯文比對畫面時，是否同步捲動兩側編輯器。";
    this.checkboxState = enabled
      ? vscode.TreeItemCheckboxState.Checked
      : vscode.TreeItemCheckboxState.Unchecked;
    this.command = { command: TOGGLE_CHECKBOX_COMMAND_ID, title: "切換", arguments: [this] };
  }
}

class CursorSyncSettingItem extends vscode.TreeItem {
  constructor(enabled: boolean) {
    super("同步游標行", vscode.TreeItemCollapsibleState.None);
    this.id = CURSOR_SYNC_ITEM_ID;
    this.tooltip = "開啟原文／譯文比對畫面時，是否把焦點編輯器的游標行同步到另一側編輯器（借用其原生的目前行樣式呈現對應位置）。";
    this.checkboxState = enabled
      ? vscode.TreeItemCheckboxState.Checked
      : vscode.TreeItemCheckboxState.Unchecked;
    this.command = { command: TOGGLE_CHECKBOX_COMMAND_ID, title: "切換", arguments: [this] };
  }
}

class LineAlignmentCheckSettingItem extends vscode.TreeItem {
  constructor(enabled: boolean) {
    super("行數對齊檢查", vscode.TreeItemCollapsibleState.None);
    this.id = LINE_ALIGNMENT_CHECK_ITEM_ID;
    this.tooltip =
      "開啟原文／譯文比對畫面時，是否在 Problems 面板提示可能造成整章錯位的行數問題：譯文比原文多行，或某行譯文空白但後面已經有譯文。";
    this.checkboxState = enabled
      ? vscode.TreeItemCheckboxState.Checked
      : vscode.TreeItemCheckboxState.Unchecked;
    this.command = { command: TOGGLE_CHECKBOX_COMMAND_ID, title: "切換", arguments: [this] };
  }
}

class GlossaryAutocompleteSettingItem extends vscode.TreeItem {
  constructor(enabled: boolean) {
    super("自動完成模式", vscode.TreeItemCollapsibleState.None);
    this.id = GLOSSARY_AUTOCOMPLETE_ITEM_ID;
    this.tooltip = "開啟原文／譯文比對畫面時，是否自動切換為詞彙表自動完成語言模式。關閉後維持一般自動完成。";
    this.checkboxState = enabled
      ? vscode.TreeItemCheckboxState.Checked
      : vscode.TreeItemCheckboxState.Unchecked;
    this.command = { command: TOGGLE_CHECKBOX_COMMAND_ID, title: "切換", arguments: [this] };
  }
}

class GlossaryPhoneticMatchSettingItem extends vscode.TreeItem {
  constructor(enabled: boolean) {
    super("同音建議", vscode.TreeItemCollapsibleState.None);
    this.id = GLOSSARY_PHONETIC_MATCH_ITEM_ID;
    this.tooltip =
      "開啟後，自動完成除了比對完全相同的文字，游標前一個字只要跟詞條首字同音（含聲調）也會推薦，方便修正注音輸入法選錯的同音錯字（例如打「路」也能推薦「露西亞」）。關閉則只比對完全相同的文字。";
    this.checkboxState = enabled
      ? vscode.TreeItemCheckboxState.Checked
      : vscode.TreeItemCheckboxState.Unchecked;
    this.command = { command: TOGGLE_CHECKBOX_COMMAND_ID, title: "切換", arguments: [this] };
  }
}

class GlossaryHighlightSettingItem extends vscode.TreeItem {
  constructor(enabled: boolean) {
    super("原文詞彙標示", vscode.TreeItemCollapsibleState.None);
    this.id = GLOSSARY_HIGHLIGHT_ITEM_ID;
    this.tooltip = "是否在原文中把已收錄的詞彙表詞條加底線，並在懸停時顯示譯名、分類與備註。";
    this.checkboxState = enabled
      ? vscode.TreeItemCheckboxState.Checked
      : vscode.TreeItemCheckboxState.Unchecked;
    this.command = { command: TOGGLE_CHECKBOX_COMMAND_ID, title: "切換", arguments: [this] };
  }
}

class GlossaryConsistencyCheckSettingItem extends vscode.TreeItem {
  constructor(enabled: boolean) {
    super("譯名一致性檢查", vscode.TreeItemCollapsibleState.None);
    this.id = GLOSSARY_CONSISTENCY_CHECK_ITEM_ID;
    this.tooltip =
      "開啟原文／譯文比對畫面時，是否在 Problems 面板提示「原文出現詞彙表詞條，但這行譯文沒有對應譯名」。可對單筆提示套用「忽略」快速修正。";
    this.checkboxState = enabled
      ? vscode.TreeItemCheckboxState.Checked
      : vscode.TreeItemCheckboxState.Unchecked;
    this.command = { command: TOGGLE_CHECKBOX_COMMAND_ID, title: "切換", arguments: [this] };
  }
}

class PunctuationSuggestSettingItem extends vscode.TreeItem {
  constructor(enabled: boolean) {
    super("標點符號", vscode.TreeItemCollapsibleState.None);
    this.id = PUNCTUATION_SUGGEST_ITEM_ID;
    this.tooltip =
      "在比對畫面的「譯文」編輯器某一行輸入觸發文字時（或使用快捷鍵），是否推薦原文同一行出現過的標點符號。觸發文字可以在 VS Code 設定裡的 novelTranslate.punctuationSuggest.triggerText 修改，跟「詞彙」共用同一組觸發文字與快捷鍵。";
    this.checkboxState = enabled
      ? vscode.TreeItemCheckboxState.Checked
      : vscode.TreeItemCheckboxState.Unchecked;
    this.command = { command: TOGGLE_CHECKBOX_COMMAND_ID, title: "切換", arguments: [this] };
  }
}

class PunctuationSuggestCountCheckSettingItem extends vscode.TreeItem {
  constructor(enabled: boolean) {
    super("依出現次數推薦", vscode.TreeItemCollapsibleState.None);
    this.id = PUNCTUATION_SUGGEST_COUNT_CHECK_ITEM_ID;
    this.tooltip =
      "標點符號推薦是否比對出現次數：原文同一行某個標點出現幾次，就只在譯文這一行已填入的次數少於原文次數時才繼續推薦，次數補齊後就不再推薦。關閉則只看「有沒有出現過」，不論次數都會一直推薦。";
    this.checkboxState = enabled
      ? vscode.TreeItemCheckboxState.Checked
      : vscode.TreeItemCheckboxState.Unchecked;
    this.command = { command: TOGGLE_CHECKBOX_COMMAND_ID, title: "切換", arguments: [this] };
  }
}

class GlossarySuggestSettingItem extends vscode.TreeItem {
  constructor(enabled: boolean) {
    super("詞彙", vscode.TreeItemCollapsibleState.None);
    this.id = GLOSSARY_SUGGEST_ITEM_ID;
    this.tooltip =
      "在比對畫面的「譯文」編輯器某一行輸入觸發文字時（或使用快捷鍵），是否推薦原文同一行出現過的詞彙表詞條譯名。跟「標點符號」共用同一組觸發文字與快捷鍵，結果會合併顯示在同一份推薦清單裡。";
    this.checkboxState = enabled
      ? vscode.TreeItemCheckboxState.Checked
      : vscode.TreeItemCheckboxState.Unchecked;
    this.command = { command: TOGGLE_CHECKBOX_COMMAND_ID, title: "切換", arguments: [this] };
  }
}

class GlossarySuggestCountCheckSettingItem extends vscode.TreeItem {
  constructor(enabled: boolean) {
    super("依出現次數推薦", vscode.TreeItemCollapsibleState.None);
    this.id = GLOSSARY_SUGGEST_COUNT_CHECK_ITEM_ID;
    this.tooltip =
      "詞彙推薦是否比對出現次數：原文同一行某詞條出現幾次，就只在譯文這一行已填入的對應譯名次數少於原文次數時才繼續推薦，次數補齊後就不再推薦。關閉則只看「有沒有出現過」，不論次數都會一直推薦。";
    this.checkboxState = enabled
      ? vscode.TreeItemCheckboxState.Checked
      : vscode.TreeItemCheckboxState.Unchecked;
    this.command = { command: TOGGLE_CHECKBOX_COMMAND_ID, title: "切換", arguments: [this] };
  }
}

// 不是核取方塊，單純一個可點擊的項目：點下去（或點右側的鍵盤圖示按鈕）都會呼叫
// novelTranslate.configurePunctuationSuggestKeybinding，直接打開 VS Code 原生的
// 「鍵盤快速鍵」設定頁面，並篩選到這個指令，讓使用者用內建 UI 自訂／移除快捷鍵
// （沖突偵測、改 when 條件等都是原生功能，不需要自己刻一套）。
// contextValue 對應 package.json 的 view/item/context 選單，用來在項目右側顯示
// inline 的鍵盤圖示按鈕。
class ConfigureSingleLineSuggestKeybindingSettingItem extends vscode.TreeItem {
  constructor() {
    super("設定快捷鍵…", vscode.TreeItemCollapsibleState.None);
    this.id = SINGLE_LINE_SUGGEST_CONFIGURE_KEYBINDING_ITEM_ID;
    this.contextValue = "settingsPunctuationKeybinding";
    this.tooltip =
      "開啟 VS Code 的鍵盤快速鍵設定頁面並篩選到這個指令，可以在那裡自訂或移除快捷鍵（預設 Ctrl+Alt+P／Cmd+Alt+P）。「標點符號」跟「詞彙」共用這一組快捷鍵，觸發後會合併顯示在同一份推薦清單裡。";
    this.command = {
      command: "novelTranslate.configurePunctuationSuggestKeybinding",
      title: "設定快捷鍵"
    };
  }
}

class TranslationOnLeftSettingItem extends vscode.TreeItem {
  constructor(enabled: boolean) {
    super("翻譯顯示在左側", vscode.TreeItemCollapsibleState.None);
    this.id = TRANSLATION_ON_LEFT_ITEM_ID;
    this.tooltip = "開啟原文／譯文比對畫面時，翻譯稿是否顯示在左側。取消勾選則改為原文在左、翻譯在右。";
    this.checkboxState = enabled
      ? vscode.TreeItemCheckboxState.Checked
      : vscode.TreeItemCheckboxState.Unchecked;
    this.command = { command: TOGGLE_CHECKBOX_COMMAND_ID, title: "切換", arguments: [this] };
  }
}

// 不用核取方塊：有填值就是啟用，留空就是不啟用，避免出現「勾選了卻沒有值」的狀態。
class DefaultLanguageSettingItem extends vscode.TreeItem {
  constructor(itemId: string, value: string) {
    const field = DEFAULT_LANGUAGE_FIELDS[itemId];
    super(field.label, vscode.TreeItemCollapsibleState.None);
    this.id = itemId;
    this.description = value || "未啟用";
    this.tooltip = `新增作品時預先填入的${field.label}代碼（例如 ${field.example}）。點擊修改，留空則不啟用。`;
    this.command = { command: EDIT_DEFAULT_LANGUAGE_COMMAND_ID, title: "修改預設語言", arguments: [itemId] };
  }
}

// 同樣不用核取方塊：有填值就是自訂顏色，留空就是改用預設值（跟隨目前的 VS Code 佈景主題）。
class CursorHighlightColorSettingItem extends vscode.TreeItem {
  constructor(itemId: string, value: string) {
    const field = CURSOR_HIGHLIGHT_COLOR_FIELDS[itemId];
    super(field.label, vscode.TreeItemCollapsibleState.None);
    this.id = itemId;
    this.description = value || "預設（跟隨佈景主題）";
    this.iconPath = new vscode.ThemeIcon("symbol-color");
    this.tooltip = `${field.description}。CSS 顏色字串（例如 ${field.example}），點擊修改，留空則使用預設值。`;
    this.command = {
      command: EDIT_CURSOR_HIGHLIGHT_COLOR_COMMAND_ID,
      title: "修改顏色",
      arguments: [itemId]
    };
  }
}

// 「詞語分類選擇」群組底下，每個有詞彙的作品各自一個子群組，展開後才是該作品的分類開關。
// 節點本身也是個核取方塊：這是「作品（大類型）」總開關，關閉後不論底下分類開關如何都
// 不查詢，跟下一層的分類（小類型）開關分屬不同層級、互不取代，由 GlossaryCompletionProvider
// 先判斷這個再判斷分類。
class GlossaryCategoryWorkGroupItem extends vscode.TreeItem {
  readonly workId: string;

  constructor(work: WorkConfig, collapsibleState: vscode.TreeItemCollapsibleState) {
    super(work.title, collapsibleState);
    this.workId = work.id;
    this.id = glossaryCategoryWorkGroupId(work.id);
    this.contextValue = "settingsGlossaryCategoryWork";
    this.description = `${work.glossary.length} 筆`;
    this.tooltip = `作品總開關：關閉後，不論底下分類開關如何，自動完成都不會查詢「${work.title}」的詞彙表。`;
    this.iconPath = new vscode.ThemeIcon("book");
    this.checkboxState = isWorkGlossaryAutocompleteEnabled(work)
      ? vscode.TreeItemCheckboxState.Checked
      : vscode.TreeItemCheckboxState.Unchecked;
    this.command = { command: TOGGLE_CHECKBOX_COMMAND_ID, title: "切換", arguments: [this] };
  }
}

// 單一分類的開關項目；關閉後 GlossaryCompletionProvider 自動完成時會跳過這個分類底下的詞條。
class GlossaryCategoryToggleItem extends vscode.TreeItem {
  readonly workId: string;
  readonly category: string;

  constructor(work: WorkConfig, category: string, count: number) {
    super(category, vscode.TreeItemCollapsibleState.None);
    this.workId = work.id;
    this.category = category;
    this.id = glossaryCategoryToggleId(work.id, category);
    this.description = `${count} 筆`;
    this.tooltip = `關閉後，自動完成時不會查詢「${work.title}」裡「${category}」分類底下的詞條。`;
    this.checkboxState = isCategoryEnabled(work, category)
      ? vscode.TreeItemCheckboxState.Checked
      : vscode.TreeItemCheckboxState.Unchecked;
    this.command = { command: TOGGLE_CHECKBOX_COMMAND_ID, title: "切換", arguments: [this] };
  }
}

// 單一標點符號分組的項目：點擊開啟修改流程（輸入框，預填目前的字元與名稱），
// 右側的刪除圖示（見 package.json 的 view/item/context）則呼叫 DELETE_PUNCTUATION_GROUP_COMMAND_ID。
class PunctuationGroupItem extends vscode.TreeItem {
  readonly groupId: string;

  constructor(group: PunctuationGroup) {
    super(formatPunctuationGroupLabel(group), vscode.TreeItemCollapsibleState.None);
    this.groupId = group.id;
    this.id = punctuationGroupItemId(group.id);
    this.contextValue = "settingsPunctuationGroup";
    this.description = `${group.marks.length} 個標點符號`;
    this.tooltip = `視為同一標點的字元：${group.marks.join(" ")}\n計算出現次數時會合併計為同一種。點擊修改，或用右側圖示刪除整個分組。`;
    this.iconPath = new vscode.ThemeIcon("symbol-operator");
    this.command = { command: EDIT_PUNCTUATION_GROUP_COMMAND_ID, title: "修改分組", arguments: [group.id] };
  }
}

// 不是核取方塊、也不是既有分組，單純一個可點擊的「新增」項目，固定排在分組清單最後面。
class AddPunctuationGroupItem extends vscode.TreeItem {
  constructor() {
    super("新增分組…", vscode.TreeItemCollapsibleState.None);
    this.id = PUNCTUATION_GROUP_ADD_ITEM_ID;
    this.tooltip =
      "新增一組視為同一標點符號的字元（例如日文的「、」、中文的「，」、英文的「,」），計算出現次數時會合併計為同一種；不會影響自動推薦清單本身列出的字元。";
    this.iconPath = new vscode.ThemeIcon("add");
    this.command = { command: ADD_PUNCTUATION_GROUP_COMMAND_ID, title: "新增分組" };
  }
}

export class SettingsTreeProvider implements vscode.TreeDataProvider<vscode.TreeItem>, vscode.Disposable {
  private readonly emitter = new vscode.EventEmitter<void>();
  readonly onDidChangeTreeData = this.emitter.event;
  private readonly configSubscription: vscode.Disposable;
  private readonly glossaryChangeSubscription: vscode.Disposable;

  constructor(
    private readonly stateStore: SidebarSectionStateStore,
    private readonly projectStore: ProjectStore | undefined,
    glossaryChangeEvent: vscode.Event<void>
  ) {
    this.configSubscription = vscode.workspace.onDidChangeConfiguration((event) => {
      if (
        event.affectsConfiguration(SCROLL_SYNC_ENABLED_SETTING_KEY) ||
        event.affectsConfiguration(CURSOR_SYNC_ENABLED_SETTING_KEY) ||
        event.affectsConfiguration(LINE_ALIGNMENT_CHECK_ENABLED_SETTING_KEY) ||
        event.affectsConfiguration(GLOSSARY_HIGHLIGHT_ENABLED_SETTING_KEY) ||
        event.affectsConfiguration(GLOSSARY_CONSISTENCY_CHECK_ENABLED_SETTING_KEY) ||
        event.affectsConfiguration(GLOSSARY_AUTOCOMPLETE_ENABLED_SETTING_KEY) ||
        event.affectsConfiguration(GLOSSARY_AUTOCOMPLETE_MATCH_MODE_SETTING_KEY) ||
        event.affectsConfiguration(COMPARE_TRANSLATION_ON_LEFT_SETTING_KEY) ||
        event.affectsConfiguration(PUNCTUATION_SUGGEST_ENABLED_SETTING_KEY) ||
        event.affectsConfiguration(GLOSSARY_SUGGEST_ENABLED_SETTING_KEY) ||
        event.affectsConfiguration(GLOSSARY_SUGGEST_COUNT_CHECK_ENABLED_SETTING_KEY) ||
        event.affectsConfiguration(PUNCTUATION_SUGGEST_COUNT_CHECK_ENABLED_SETTING_KEY) ||
        event.affectsConfiguration(DEFAULT_SOURCE_LANGUAGE_SETTING_KEY) ||
        event.affectsConfiguration(DEFAULT_TARGET_LANGUAGE_SETTING_KEY) ||
        event.affectsConfiguration(CURSOR_SYNC_FOCUS_HIGHLIGHT_BACKGROUND_SETTING_KEY) ||
        event.affectsConfiguration(CURSOR_SYNC_FOCUS_HIGHLIGHT_BORDER_SETTING_KEY) ||
        event.affectsConfiguration(CURSOR_SYNC_FOCUS_HIGHLIGHT_TEXT_SETTING_KEY) ||
        event.affectsConfiguration(CURSOR_SYNC_TARGET_HIGHLIGHT_BACKGROUND_SETTING_KEY) ||
        event.affectsConfiguration(CURSOR_SYNC_TARGET_HIGHLIGHT_BORDER_SETTING_KEY) ||
        event.affectsConfiguration(CURSOR_SYNC_TARGET_HIGHLIGHT_TEXT_SETTING_KEY)
      ) {
        this.emitter.fire();
      }
    });
    // 詞彙表資料變動（新增/編輯/刪除詞條）時，分類清單與各分類筆數也要跟著重新整理。
    this.glossaryChangeSubscription = glossaryChangeEvent(() => this.emitter.fire());
  }

  dispose(): void {
    this.configSubscription.dispose();
    this.glossaryChangeSubscription.dispose();
  }

  // 使用者在樹狀視圖中變更選取時呼叫，記住最後選了哪個節點。
  setSelected(id: string | undefined): void {
    this.stateStore.setSelectedId(id);
  }

  getLastSelectedId(): string | undefined {
    return this.stateStore.getSelectedId();
  }

  getTreeItem(element: vscode.TreeItem): vscode.TreeItem {
    return element;
  }

  async getChildren(element?: vscode.TreeItem): Promise<vscode.TreeItem[]> {
    if (!element) {
      return ROOT_GROUP_IDS.map((groupId) => this.createGroupItem(groupId));
    }
    if (element.id === GLOSSARY_CATEGORY_GROUP_ID) {
      return this.createGlossaryCategoryWorkGroups();
    }
    if (element instanceof GlossaryCategoryWorkGroupItem) {
      return this.createGlossaryCategoryToggleItems(element.workId);
    }
    if (element.id === PUNCTUATION_GROUPS_GROUP_ID) {
      return this.createPunctuationGroupItems();
    }
    // 一個群組可能同時有子群組（SUBGROUP_CHILDREN）跟設定項目（GROUP_ITEM_IDS），
    // 例如「比對畫面設定」底下既有同步捲動／同步游標行這些開關，也有焦點區／對照區
    // 這兩個顏色子群組，兩邊都要顯示，不是互斥關係。
    if (element.id) {
      const subgroupIds = SUBGROUP_CHILDREN[element.id] ?? [];
      const itemIds = GROUP_ITEM_IDS[element.id] ?? [];
      if (subgroupIds.length > 0 || itemIds.length > 0) {
        return [
          ...itemIds
            .map((itemId) => this.createSettingItem(itemId))
            .filter((item): item is vscode.TreeItem => item !== undefined),
          ...subgroupIds.map((groupId) => this.createGroupItem(groupId))
        ];
      }
    }
    return [];
  }

  // reveal() 還原選取狀態時，VS Code 會用這個方法往上找出完整的父節點鏈。
  async getParent(element: vscode.TreeItem): Promise<vscode.TreeItem | undefined> {
    if (!element.id) {
      return undefined;
    }
    if (element instanceof GlossaryCategoryToggleItem) {
      return this.findGlossaryCategoryWorkGroupItem(element.workId);
    }
    if (element instanceof GlossaryCategoryWorkGroupItem) {
      return this.createGroupItem(GLOSSARY_CATEGORY_GROUP_ID);
    }
    if (element instanceof PunctuationGroupItem || element instanceof AddPunctuationGroupItem) {
      return this.createGroupItem(PUNCTUATION_GROUPS_GROUP_ID);
    }
    for (const [parentGroupId, childGroupIds] of Object.entries(SUBGROUP_CHILDREN)) {
      if (childGroupIds.includes(element.id)) {
        return this.createGroupItem(parentGroupId);
      }
    }
    for (const groupId of Object.keys(GROUP_ITEM_IDS)) {
      if (GROUP_ITEM_IDS[groupId].includes(element.id)) {
        return this.createGroupItem(groupId);
      }
    }
    return undefined;
  }

  // 依照初始化時還原選取用的 id，找回對應的節點實例（可能是群組、設定項目，或作品的分類開關）。
  async findItemById(id: string): Promise<vscode.TreeItem | undefined> {
    if (isGroupId(id)) {
      return this.createGroupItem(id);
    }
    if (id.startsWith(GLOSSARY_CATEGORY_WORK_PREFIX)) {
      const config = await this.projectStore?.load();
      if (!config) {
        return undefined;
      }
      for (const work of config.works) {
        if (glossaryCategoryWorkGroupId(work.id) === id) {
          return this.createGlossaryCategoryWorkGroupItem(work);
        }
        const match = getCategoryCountsByUsage(work).find(
          ({ category }) => glossaryCategoryToggleId(work.id, category) === id
        );
        if (match) {
          return new GlossaryCategoryToggleItem(work, match.category, match.count);
        }
      }
      return undefined;
    }
    if (id === PUNCTUATION_GROUP_ADD_ITEM_ID) {
      return new AddPunctuationGroupItem();
    }
    if (id.startsWith(PUNCTUATION_GROUP_PREFIX)) {
      const config = await this.projectStore?.load();
      const group = config?.punctuationGroups?.find((candidate) => punctuationGroupItemId(candidate.id) === id);
      return group ? new PunctuationGroupItem(group) : undefined;
    }
    return this.createSettingItem(id);
  }

  // 依照使用者上次留下的展開／收合紀錄決定群組初始狀態，預設為全展開。
  private getGroupCollapsibleState(groupId: string): vscode.TreeItemCollapsibleState {
    const expanded = this.stateStore.isExpanded(groupId);
    return expanded ? vscode.TreeItemCollapsibleState.Expanded : vscode.TreeItemCollapsibleState.Collapsed;
  }

  // 使用者展開或收合群組時呼叫，把狀態寫回 globalState，下次開啟畫面時套用。
  setGroupExpanded(groupId: string, expanded: boolean): void {
    const isKnownGroup =
      isGroupId(groupId) || (groupId.startsWith(GLOSSARY_CATEGORY_WORK_PREFIX) && !groupId.includes("/category/"));
    if (!isKnownGroup) {
      return;
    }
    this.stateStore.setExpanded(groupId, expanded);
  }

  private createGroupItem(groupId: string): SettingsGroupItem {
    return new SettingsGroupItem(GROUP_LABELS[groupId], groupId, this.getGroupCollapsibleState(groupId));
  }

  private async createGlossaryCategoryWorkGroups(): Promise<vscode.TreeItem[]> {
    if (!this.projectStore) {
      return [];
    }
    const config = await this.projectStore.load();
    return config.works
      .filter((work) => work.glossary.length > 0)
      .map((work) => this.createGlossaryCategoryWorkGroupItem(work));
  }

  private createGlossaryCategoryWorkGroupItem(work: WorkConfig): GlossaryCategoryWorkGroupItem {
    return new GlossaryCategoryWorkGroupItem(work, this.getGroupCollapsibleState(glossaryCategoryWorkGroupId(work.id)));
  }

  private async createGlossaryCategoryToggleItems(workId: string): Promise<vscode.TreeItem[]> {
    const config = await this.projectStore?.load();
    const work = config?.works.find((candidate) => candidate.id === workId);
    if (!work) {
      return [];
    }
    return getCategoryCountsByUsage(work).map(({ category, count }) => new GlossaryCategoryToggleItem(work, category, count));
  }

  private async findGlossaryCategoryWorkGroupItem(workId: string): Promise<GlossaryCategoryWorkGroupItem | undefined> {
    const config = await this.projectStore?.load();
    const work = config?.works.find((candidate) => candidate.id === workId);
    return work ? this.createGlossaryCategoryWorkGroupItem(work) : undefined;
  }

  private async createPunctuationGroupItems(): Promise<vscode.TreeItem[]> {
    const config = await this.projectStore?.load();
    const groups = config?.punctuationGroups ?? [];
    return [...groups.map((group) => new PunctuationGroupItem(group)), new AddPunctuationGroupItem()];
  }

  private createSettingItem(itemId: string): vscode.TreeItem | undefined {
    const config = vscode.workspace.getConfiguration();
    switch (itemId) {
      case TRANSLATION_ON_LEFT_ITEM_ID:
        return new TranslationOnLeftSettingItem(config.get<boolean>(COMPARE_TRANSLATION_ON_LEFT_SETTING_KEY, true));
      case SCROLL_SYNC_ITEM_ID:
        return new ScrollSyncSettingItem(config.get<boolean>(SCROLL_SYNC_ENABLED_SETTING_KEY, true));
      case CURSOR_SYNC_ITEM_ID:
        return new CursorSyncSettingItem(config.get<boolean>(CURSOR_SYNC_ENABLED_SETTING_KEY, true));
      case LINE_ALIGNMENT_CHECK_ITEM_ID:
        return new LineAlignmentCheckSettingItem(config.get<boolean>(LINE_ALIGNMENT_CHECK_ENABLED_SETTING_KEY, true));
      case GLOSSARY_AUTOCOMPLETE_ITEM_ID:
        return new GlossaryAutocompleteSettingItem(
          config.get<boolean>(GLOSSARY_AUTOCOMPLETE_ENABLED_SETTING_KEY, true)
        );
      case GLOSSARY_PHONETIC_MATCH_ITEM_ID:
        return new GlossaryPhoneticMatchSettingItem(
          config.get<string>(GLOSSARY_AUTOCOMPLETE_MATCH_MODE_SETTING_KEY, "exact") === "phonetic"
        );
      case GLOSSARY_HIGHLIGHT_ITEM_ID:
        return new GlossaryHighlightSettingItem(config.get<boolean>(GLOSSARY_HIGHLIGHT_ENABLED_SETTING_KEY, true));
      case GLOSSARY_CONSISTENCY_CHECK_ITEM_ID:
        return new GlossaryConsistencyCheckSettingItem(
          config.get<boolean>(GLOSSARY_CONSISTENCY_CHECK_ENABLED_SETTING_KEY, true)
        );
      case PUNCTUATION_SUGGEST_ITEM_ID:
        return new PunctuationSuggestSettingItem(config.get<boolean>(PUNCTUATION_SUGGEST_ENABLED_SETTING_KEY, true));
      case PUNCTUATION_SUGGEST_COUNT_CHECK_ITEM_ID:
        return new PunctuationSuggestCountCheckSettingItem(
          config.get<boolean>(PUNCTUATION_SUGGEST_COUNT_CHECK_ENABLED_SETTING_KEY, true)
        );
      case GLOSSARY_SUGGEST_ITEM_ID:
        return new GlossarySuggestSettingItem(config.get<boolean>(GLOSSARY_SUGGEST_ENABLED_SETTING_KEY, true));
      case GLOSSARY_SUGGEST_COUNT_CHECK_ITEM_ID:
        return new GlossarySuggestCountCheckSettingItem(
          config.get<boolean>(GLOSSARY_SUGGEST_COUNT_CHECK_ENABLED_SETTING_KEY, true)
        );
      case SINGLE_LINE_SUGGEST_CONFIGURE_KEYBINDING_ITEM_ID:
        return new ConfigureSingleLineSuggestKeybindingSettingItem();
      case DEFAULT_SOURCE_LANGUAGE_ITEM_ID:
      case DEFAULT_TARGET_LANGUAGE_ITEM_ID:
        return new DefaultLanguageSettingItem(
          itemId,
          config.get<string>(DEFAULT_LANGUAGE_FIELDS[itemId].settingKey, "").trim()
        );
      case CURSOR_FOCUS_HIGHLIGHT_BACKGROUND_ITEM_ID:
      case CURSOR_FOCUS_HIGHLIGHT_BORDER_ITEM_ID:
      case CURSOR_FOCUS_HIGHLIGHT_TEXT_ITEM_ID:
      case CURSOR_TARGET_HIGHLIGHT_BACKGROUND_ITEM_ID:
      case CURSOR_TARGET_HIGHLIGHT_BORDER_ITEM_ID:
      case CURSOR_TARGET_HIGHLIGHT_TEXT_ITEM_ID:
        return new CursorHighlightColorSettingItem(
          itemId,
          config.get<string>(CURSOR_HIGHLIGHT_COLOR_FIELDS[itemId].settingKey, "").trim()
        );
      default:
        return undefined;
    }
  }

  // 使用者點擊樹狀視圖裡的核取方塊時觸發，依勾選狀態直接寫回設定值。
  async handleCheckboxChange(item: vscode.TreeItem, state: vscode.TreeItemCheckboxState): Promise<void> {
    const checked = state === vscode.TreeItemCheckboxState.Checked;

    if (item instanceof GlossaryCategoryWorkGroupItem) {
      await this.projectStore?.setWorkGlossaryAutocompleteEnabled(item.workId, checked);
      this.emitter.fire();
      return;
    }

    if (item instanceof GlossaryCategoryToggleItem) {
      await this.projectStore?.setGlossaryCategoryEnabled(item.workId, item.category, checked);
      this.emitter.fire();
      return;
    }

    if (item.id === GLOSSARY_PHONETIC_MATCH_ITEM_ID) {
      await vscode.workspace
        .getConfiguration()
        .update(
          GLOSSARY_AUTOCOMPLETE_MATCH_MODE_SETTING_KEY,
          checked ? "phonetic" : "exact",
          vscode.ConfigurationTarget.Global
        );
      return;
    }

    const settingKey = BOOLEAN_SETTING_ITEM_KEYS[item.id ?? ""];
    if (!settingKey) {
      return;
    }
    await vscode.workspace.getConfiguration().update(settingKey, checked, vscode.ConfigurationTarget.Global);
  }

  // 按 Esc 取消時不變更；確認空白內容則清除設定，也就是不啟用預設值。
  async editDefaultLanguage(itemId: string): Promise<void> {
    const field = DEFAULT_LANGUAGE_FIELDS[itemId];
    if (!field) {
      return;
    }
    const config = vscode.workspace.getConfiguration();
    const value = await vscode.window.showInputBox({
      prompt: `預設${field.label}代碼（留空則不啟用）`,
      placeHolder: `例如 ${field.example}`,
      value: config.get<string>(field.settingKey, "")
    });
    if (value === undefined) {
      return;
    }
    await config.update(field.settingKey, value.trim() || undefined, vscode.ConfigurationTarget.Global);
  }

  // 按 Esc 取消時不變更；確認空白內容則清除設定，改用預設值（跟隨佈景主題）。
  async editCursorHighlightColor(itemId: string): Promise<void> {
    const field = CURSOR_HIGHLIGHT_COLOR_FIELDS[itemId];
    if (!field) {
      return;
    }
    const config = vscode.workspace.getConfiguration();
    const value = await vscode.window.showInputBox({
      prompt: `${field.label}（CSS 顏色字串，留空則使用預設值並跟隨佈景主題）`,
      placeHolder: `例如 ${field.example}`,
      value: config.get<string>(field.settingKey, "")
    });
    if (value === undefined) {
      return;
    }
    await config.update(field.settingKey, value.trim() || undefined, vscode.ConfigurationTarget.Global);
  }

  // 使用者點擊設定項目本身（非核取方塊）時觸發，依目前勾選狀態反轉後套用同一套邏輯。
  async toggleCheckbox(item: vscode.TreeItem): Promise<void> {
    const next =
      item.checkboxState === vscode.TreeItemCheckboxState.Checked
        ? vscode.TreeItemCheckboxState.Unchecked
        : vscode.TreeItemCheckboxState.Checked;
    await this.handleCheckboxChange(item, next);
  }

  // 點擊「新增分組…」時觸發：先問要視為同一標點的字元，再問分組名稱（可留空），
  // 任一步驟按 Esc 取消都整個放棄新增，不會留下半完成的分組。
  async addPunctuationGroup(): Promise<void> {
    if (!this.projectStore) {
      vscode.window.showErrorMessage("請先開啟一個工作區資料夾。");
      return;
    }

    const marks = await this.promptPunctuationMarks();
    if (marks === undefined) {
      return;
    }
    const label = await this.promptPunctuationGroupLabel();
    if (label === undefined) {
      return;
    }

    await this.projectStore.addPunctuationGroup(marks, label);
    this.emitter.fire();
  }

  // 點擊既有分組項目時觸發：輸入框會預填目前的字元與名稱，確認後整組覆蓋。
  async editPunctuationGroup(groupId: string): Promise<void> {
    if (!this.projectStore) {
      return;
    }
    const config = await this.projectStore.load();
    const group = config.punctuationGroups?.find((candidate) => candidate.id === groupId);
    if (!group) {
      return;
    }

    const marks = await this.promptPunctuationMarks(group.marks);
    if (marks === undefined) {
      return;
    }
    const label = await this.promptPunctuationGroupLabel(group.label);
    if (label === undefined) {
      return;
    }

    await this.projectStore.updatePunctuationGroup(groupId, marks, label);
    this.emitter.fire();
  }

  // 分組項目右側的刪除圖示觸發；跟刪除詞條一樣先跳確認視窗，避免手滑誤刪整組設定。
  async deletePunctuationGroup(item?: vscode.TreeItem): Promise<void> {
    if (!this.projectStore || !(item instanceof PunctuationGroupItem)) {
      return;
    }
    const config = await this.projectStore.load();
    const group = config.punctuationGroups?.find((candidate) => candidate.id === item.groupId);
    if (!group) {
      return;
    }

    const confirmed = await vscode.window.showWarningMessage(
      `確定要刪除標點符號分組「${formatPunctuationGroupLabel(group)}」嗎？`,
      { modal: true },
      "刪除"
    );
    if (confirmed !== "刪除") {
      return;
    }

    await this.projectStore.deletePunctuationGroup(item.groupId);
    this.emitter.fire();
  }

  // 至少要兩個字元才有分組的意義（一個字元自成一組，跟不設定分組的結果相同）。
  // 按 Esc 取消整個流程；existingMarks 有值代表修改既有分組，輸入框會預填目前的字元。
  private async promptPunctuationMarks(existingMarks?: readonly string[]): Promise<string[] | undefined> {
    const value = await vscode.window.showInputBox({
      prompt: "輸入要視為同一標點符號的字元，用空白分隔",
      placeHolder: "例如：， 、 ,",
      value: existingMarks?.join(" "),
      validateInput: (value) => {
        const marks = value.trim().split(/\s+/).filter(Boolean);
        return marks.length >= 2 ? undefined : "請輸入至少兩個標點符號，用空白分隔";
      }
    });
    if (value === undefined) {
      return undefined;
    }
    return value.trim().split(/\s+/).filter(Boolean);
  }

  // 名稱純粹是畫面顯示用，留空則改用組內標點符號本身當標籤（見 formatPunctuationGroupLabel）。
  private async promptPunctuationGroupLabel(existingLabel?: string): Promise<string | undefined> {
    const value = await vscode.window.showInputBox({
      prompt: "分組名稱（可留空，留空則顯示組內的標點符號）",
      value: existingLabel
    });
    return value;
  }
}

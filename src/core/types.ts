export interface ChapterConfig {
  id: string;
  title: string;
  originalPath: string;
  translationPath: string;
  /** 若此章節是從 EPUB 匯入的，記錄它在 EpubSourceInfo.packageDir 底下對應的 XHTML 相對路徑。 */
  epubContentPath?: string;
  /** EPUB 段落抽取規則版本；未設定的 EPUB 章節視為 1。行號依此版本對應，不可任意更改。 */
  extractVersion?: EpubExtractVersion;
  /** 使用者標記為「忽略」的譯名一致性檢查提示（1.7），依 (行號, 詞條 id) 記錄。 */
  ignoredConsistencyIssues?: ConsistencyIssueKey[];
}

export interface ConsistencyIssueKey {
  line: number;
  entryId: string;
}

export type EpubExtractVersion = 1 | 2;

export interface EpubSourceInfo {
  /** 解壓後的 EPUB 內容存放位置，工作區相對路徑。 */
  packageDir: string;
  /** OPF（content.opf）在 packageDir 底下的相對路徑。 */
  opfPath: string;
}

export interface GlossaryEntry {
  id: string;
  term: string;
  translation: string;
  category?: string;
  note?: string;
  /** term 第一個字的讀音（含聲調，例如 "lu4"；多音字會有多個）。新增/編輯詞條時寫入，供語音比對建議使用。 */
  termInitialPinyin?: string[];
  /** translation 第一個字的讀音（含聲調）。 */
  translationInitialPinyin?: string[];
}

export interface WorkConfig {
  id: string;
  title: string;
  /** 作品資料夾在 works/ 底下的實際名稱（依標題 sanitize + 去重後產生）。改標題時會跟著重新命名，
   *  所以不一定等於目前 title 即時算出來的結果，需要這個欄位記住目前真正使用的名稱。 */
  folderName: string;
  author?: string;
  sourceLanguage?: string;
  targetLanguage?: string;
  chapters: ChapterConfig[];
  glossary: GlossaryEntry[];
  epubSource?: EpubSourceInfo;
  /** 這個作品底下被使用者關閉、自動完成時不查詢的詞彙分類名稱（對應 GlossaryEntry.category，未分類固定用「未分類」表示）。 */
  disabledGlossaryCategories?: string[];
  /** 這個作品的詞彙表是否整體參與自動完成；預設視為 true，設為 false 時不論底下個別分類開關如何都不查詢。 */
  glossaryAutocompleteEnabled?: boolean;
}

// 標點符號比對分組：同一組內的標點符號（例如日文的「、」、中文的「，」、英文的 ","）
// 在計算出現次數時視為同一種、合併計算總和，不要求完全相同字元。只影響「依出現次數過濾」
// 這一步的計數結果，自動推薦清單本身仍然只列出原文那一行實際出現的字元，不會被取代。
export interface PunctuationGroup {
  id: string;
  /** 使用者自訂的分組名稱，留空則畫面上以組內標點符號本身顯示。 */
  label?: string;
  /** 視為同一標點的字元清單，例如 ["，", "、", ","]。 */
  marks: string[];
}

export interface ProjectConfig {
  version: 1;
  works: WorkConfig[];
  /** 跨作品共用的詞彙分類名稱清單；新增/編輯詞條填了分類時會自動記錄進來，供其他作品選用，不用重新輸入。 */
  categories?: string[];
  /** 跨作品共用的標點符號比對分組清單。 */
  punctuationGroups?: PunctuationGroup[];
}

export interface CommentData {
  id: string;
  author: string;
  body: string;
  createdAt: string;
}

export interface CommentThreadData {
  id: string;
  relativePath: string;
  startLine: number;
  endLine: number;
  resolved: boolean;
  comments: CommentData[];
}

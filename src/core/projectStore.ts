import * as vscode from "vscode";
import { posix as posixPath } from "node:path";
import { randomUUID } from "node:crypto";
import {
  ChapterConfig,
  EpubExtractVersion,
  EpubSourceInfo,
  GlossaryEntry,
  ProjectConfig,
  PunctuationGroup,
  WorkConfig
} from "./types";
import { getInitialPinyin } from "./pinyinUtil";
import { JsonFileStore } from "./jsonFileStore";
import { createWorkspaceFileOps } from "./workspaceFileOps";
import { sanitizeFileName, uniqueSlug } from "./fileNaming";

const PROJECT_CONFIG_RELATIVE_PATH = ".novel-translate/project.json";
export const BACKUP_DIR = ".novel-translate/backups";
const PROJECT_BACKUP_PREFIX = "project";
const PROJECT_BACKUP_KEEP = 10;
// 刪除章節／作品（1.10）不會立即永久刪除，先把相關檔案搬到這裡，使用者需要的話可以手動救回。
const TRASH_DIR = ".novel-translate/trash";
const WORKS_DIR = "works";

// 留言檔路徑從章節的 originalPath 推算（originals/ 換成 comments/、.txt 換成 .json），
// 跟 comments/commentStore.ts 的 commentFilePathFromOriginalPath() 算法必須一致；這裡不直接
// import 那個函式，避免 core/ 反過來依賴 comments/（comments/ 已經依賴 ProjectStore，import 回去
// 會形成循環依賴）。
function commentFilePathFor(originalPath: string): string {
  return originalPath.replace("/originals/", "/comments/").replace(/\.txt$/, ".json");
}

function chapterSlugFromPath(originalPath: string): string {
  return posixPath.basename(originalPath, ".txt");
}

function isProjectConfig(value: unknown): value is ProjectConfig {
  return typeof value === "object" && value !== null && Array.isArray((value as ProjectConfig).works);
}

// 去除重複、空白字元，並保留輸入順序，供標點符號分組的新增／修改共用。
function dedupeMarks(marks: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const mark of marks) {
    const trimmed = mark.trim();
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed);
      result.push(trimmed);
    }
  }
  return result;
}

function swapWithNeighbor<T>(items: T[], index: number, delta: -1 | 1): boolean {
  const target = index + delta;
  if (target < 0 || target >= items.length) {
    return false;
  }
  [items[index], items[target]] = [items[target], items[index]];
  return true;
}

export class ProjectStore {
  /** 共用的安全讀寫層，註解等其他資料檔也透過它寫入。 */
  readonly files: JsonFileStore;
  /** project.json 第一次被判定為無法讀取時呼叫，用來提示使用者還原。 */
  onLoadFailure: ((error: Error) => void) | undefined;

  private readonly _onDidChange = new vscode.EventEmitter<void>();
  /** project.json 被寫入（新增／刪除／重新命名作品或章節等）後觸發。不帶資料，
   *  需要最新內容的訂閱者請自行呼叫 load()；翻譯進度服務用它重建 workId↔資料夾名稱的對照表。 */
  readonly onDidChange = this._onDidChange.event;

  private cache: ProjectConfig | undefined;
  private loading: Promise<ProjectConfig> | undefined;
  private failure: Error | undefined;

  constructor(private readonly workspaceFolder: vscode.WorkspaceFolder) {
    this.files = new JsonFileStore(createWorkspaceFileOps(workspaceFolder.uri));
  }

  resolveUri(relativePath: string): vscode.Uri {
    return vscode.Uri.joinPath(this.workspaceFolder.uri, relativePath);
  }

  refresh(): void {
    this.cache = undefined;
    this.loading = undefined;
  }

  /** project.json 目前是否無法讀取。此時畫面顯示空清單，但所有寫入都會被拒絕。 */
  get loadFailure(): Error | undefined {
    return this.failure;
  }

  /**
   * 讀取專案設定。只有檔案不存在才視為新專案；檔案損毀時回傳空的記憶體資料讓畫面能顯示，
   * 並由 loadForWrite 擋下寫入，避免空資料覆蓋使用者的檔案。
   */
  async load(): Promise<ProjectConfig> {
    if (this.cache) {
      return this.cache;
    }
    if (!this.loading) {
      const loading: Promise<ProjectConfig> = this.readConfig(() => this.loading === loading).finally(() => {
        if (this.loading === loading) {
          this.loading = undefined;
        }
      });
      this.loading = loading;
    }
    return this.loading;
  }

  private async readConfig(isCurrent: () => boolean): Promise<ProjectConfig> {
    const result = await this.files.readJson(PROJECT_CONFIG_RELATIVE_PATH, isProjectConfig);
    const config: ProjectConfig = result.kind === "ok" ? result.value : { version: 1, works: [] };
    config.categories ??= [];
    config.punctuationGroups ??= [];
    for (const work of config.works) {
      work.glossary ??= [];
      work.disabledGlossaryCategories ??= [];
      // 舊版 project.json（1.x 之前）沒有這個欄位；用標題現算一個預設值，資料夾實際改用
      // 新結構要等下次改標題（會觸發重新命名）才會真的套用，不在這裡做檔案搬移。
      work.folderName ??= sanitizeFileName(work.title, "未命名作品");
    }
    if (!isCurrent()) {
      return config;
    }

    this.cache = config;
    if (result.kind === "unreadable") {
      const isNewFailure = !this.failure;
      this.failure = result.error;
      if (isNewFailure) {
        this.onLoadFailure?.(result.error);
      }
    } else {
      this.failure = undefined;
    }
    return config;
  }

  private async loadForWrite(): Promise<ProjectConfig> {
    if (this.failure) {
      // 使用者可能已在外部修好檔案，寫入前重新確認一次。
      this.refresh();
    }
    const config = await this.load();
    if (this.failure) {
      throw new Error(
        `project.json 無法讀取，為避免覆蓋資料已停止寫入。請執行「小說翻譯：從備份還原專案」。（${this.failure.message}）`
      );
    }
    return config;
  }

  /** 備份目前有效的 project.json。檔案損毀或內容與最新備份相同時不會建立新備份。 */
  backupProject(): Promise<string | undefined> {
    return this.files.backup(PROJECT_CONFIG_RELATIVE_PATH, BACKUP_DIR, PROJECT_BACKUP_PREFIX, PROJECT_BACKUP_KEEP);
  }

  listProjectBackups(): Promise<string[]> {
    return this.files.listBackups(BACKUP_DIR, PROJECT_BACKUP_PREFIX);
  }

  async restoreProjectBackup(backupName: string): Promise<void> {
    await this.files.restore(PROJECT_CONFIG_RELATIVE_PATH, BACKUP_DIR, backupName, PROJECT_BACKUP_PREFIX);
    this.failure = undefined;
    this.refresh();
  }

  async setChapterExtractVersion(workId: string, chapterId: string, version: EpubExtractVersion): Promise<void> {
    const config = await this.loadForWrite();
    const work = this.findWork(config, workId);
    const chapter = work.chapters.find((candidate) => candidate.id === chapterId);
    if (!chapter) {
      throw new Error(`找不到章節：${chapterId}`);
    }
    chapter.extractVersion = version;
    await this.save(config);
  }

  async addWork(input: {
    title: string;
    author?: string;
    sourceLanguage?: string;
    targetLanguage?: string;
  }): Promise<WorkConfig> {
    const config = await this.loadForWrite();
    const existingFolders = new Set(config.works.map((candidate) => candidate.folderName));
    const folderName = uniqueSlug(sanitizeFileName(input.title, "未命名作品"), existingFolders);
    const work: WorkConfig = {
      id: `work-${randomUUID().slice(0, 8)}`,
      title: input.title,
      folderName,
      author: input.author,
      sourceLanguage: input.sourceLanguage,
      targetLanguage: input.targetLanguage,
      chapters: [],
      glossary: []
    };
    config.works.push(work);
    await this.save(config);
    return work;
  }

  // 改標題時，如果換算出來的資料夾名稱跟著變，會把整個 works/<舊名稱> 資料夾改名成
  // works/<新名稱>（原文／譯文／留言／EPUB 內容都在底下，一次搬移到位），並同步更新每個
  // 章節記錄的路徑欄位，以及留言檔內部記錄的 relativePath（否則下次開啟文件會比對不到留言）。
  async updateWork(
    workId: string,
    input: { title: string; author?: string; sourceLanguage?: string; targetLanguage?: string }
  ): Promise<WorkConfig> {
    const config = await this.loadForWrite();
    const work = this.findWork(config, workId);

    const existingFolders = new Set(
      config.works.filter((candidate) => candidate.id !== workId).map((candidate) => candidate.folderName)
    );
    const newFolderName = uniqueSlug(sanitizeFileName(input.title, "未命名作品"), existingFolders);
    if (newFolderName !== work.folderName) {
      const oldPrefix = `${WORKS_DIR}/${work.folderName}/`;
      const newPrefix = `${WORKS_DIR}/${newFolderName}/`;
      await this.renameIfExists(`${WORKS_DIR}/${work.folderName}`, `${WORKS_DIR}/${newFolderName}`);

      const replacements: Array<[string, string]> = [];
      for (const chapter of work.chapters) {
        const newOriginalPath = chapter.originalPath.replace(oldPrefix, newPrefix);
        const newTranslationPath = chapter.translationPath.replace(oldPrefix, newPrefix);
        replacements.push([chapter.originalPath, newOriginalPath], [chapter.translationPath, newTranslationPath]);
        chapter.originalPath = newOriginalPath;
        chapter.translationPath = newTranslationPath;
      }
      if (work.epubSource) {
        work.epubSource.packageDir = work.epubSource.packageDir.replace(oldPrefix, newPrefix);
      }
      for (const chapter of work.chapters) {
        await this.rewriteCommentRelativePaths(commentFilePathFor(chapter.originalPath), replacements);
      }
      work.folderName = newFolderName;
    }

    work.title = input.title;
    work.author = input.author;
    work.sourceLanguage = input.sourceLanguage;
    work.targetLanguage = input.targetLanguage;
    await this.save(config);
    return work;
  }

  async addChapter(
    workId: string,
    title: string,
    originalContent = "",
    epubContentPath?: string,
    extractVersion?: EpubExtractVersion
  ): Promise<ChapterConfig> {
    const config = await this.loadForWrite();
    const work = this.findWork(config, workId);

    // id 用隨機產生（而不是依目前章節數推算的序號），刪除章節後再新增不會撞到被移到
    // trash 底下、但 id 仍被註解等資料引用的舊章節（1.10）。只當內部穩定識別碼用，
    // 跟檔名無關；檔名改用標題 sanitize 後的結果，同作品內重複時加上流水號。
    const chapterId = `ch-${randomUUID().slice(0, 8)}`;
    const siblingSlugs = new Set(work.chapters.map((chapter) => chapterSlugFromPath(chapter.originalPath)));
    const slug = uniqueSlug(sanitizeFileName(title, "未命名章節"), siblingSlugs);
    const originalPath = `${WORKS_DIR}/${work.folderName}/originals/${slug}.txt`;
    const translationPath = `${WORKS_DIR}/${work.folderName}/translations/${slug}.txt`;

    await this.writeTextFile(originalPath, originalContent);
    await this.writeTextFile(translationPath, "");

    const chapter: ChapterConfig = {
      id: chapterId,
      title,
      originalPath,
      translationPath,
      epubContentPath,
      extractVersion
    };
    work.chapters.push(chapter);
    await this.save(config);
    return chapter;
  }

  // 改標題時，如果換算出來的檔名跟著變，會把原文／譯文檔案（及留言檔，如果有）一併重新命名，
  // 並把留言檔內部記錄的 relativePath 也同步換成新路徑，否則下次開啟文件會比對不到留言。
  // 呼叫端（workCommands.ts 的 renameChapterWithFileSync）負責在呼叫前後關閉／重開已開啟的分頁。
  async renameChapter(workId: string, chapterId: string, title: string): Promise<ChapterConfig> {
    const config = await this.loadForWrite();
    const work = this.findWork(config, workId);
    const chapter = work.chapters.find((candidate) => candidate.id === chapterId);
    if (!chapter) {
      throw new Error(`找不到章節：${chapterId}`);
    }

    const siblingSlugs = new Set(
      work.chapters
        .filter((candidate) => candidate.id !== chapterId)
        .map((candidate) => chapterSlugFromPath(candidate.originalPath))
    );
    const newSlug = uniqueSlug(sanitizeFileName(title, "未命名章節"), siblingSlugs);
    if (newSlug !== chapterSlugFromPath(chapter.originalPath)) {
      const newOriginalPath = `${WORKS_DIR}/${work.folderName}/originals/${newSlug}.txt`;
      const newTranslationPath = `${WORKS_DIR}/${work.folderName}/translations/${newSlug}.txt`;
      const oldCommentPath = commentFilePathFor(chapter.originalPath);
      const newCommentPath = commentFilePathFor(newOriginalPath);
      const replacements: Array<[string, string]> = [
        [chapter.originalPath, newOriginalPath],
        [chapter.translationPath, newTranslationPath]
      ];

      await this.renameIfExists(chapter.originalPath, newOriginalPath);
      await this.renameIfExists(chapter.translationPath, newTranslationPath);
      await this.renameIfExists(oldCommentPath, newCommentPath);

      chapter.originalPath = newOriginalPath;
      chapter.translationPath = newTranslationPath;
      await this.rewriteCommentRelativePaths(newCommentPath, replacements);
    }

    chapter.title = title;
    await this.save(config);
    return chapter;
  }

  async moveWork(workId: string, delta: -1 | 1): Promise<boolean> {
    const config = await this.loadForWrite();
    const index = config.works.findIndex((candidate) => candidate.id === workId);
    if (index < 0 || !swapWithNeighbor(config.works, index, delta)) {
      return false;
    }
    await this.save(config);
    return true;
  }

  // 只調整陣列順序，章節 id 不重新編號，檔案路徑與註解的對應才不會錯位。
  async moveChapter(workId: string, chapterId: string, delta: -1 | 1): Promise<boolean> {
    const config = await this.loadForWrite();
    const work = this.findWork(config, workId);
    const index = work.chapters.findIndex((candidate) => candidate.id === chapterId);
    if (index < 0 || !swapWithNeighbor(work.chapters, index, delta)) {
      return false;
    }
    await this.save(config);
    return true;
  }

  // 標記／取消標記一筆譯名一致性檢查提示為「忽略」，供 1.7 的 Problems 面板快速修正使用。
  // 用 (line, entryId) 當 key，不會因為同一章節其他提示而互相干擾；行號本身不會跟著文字
  // 移動（跟留言的已知限制 B7 一致），之後增刪該行以上的內容時可能需要重新忽略一次。
  async setConsistencyIssueIgnored(
    workId: string,
    chapterId: string,
    line: number,
    entryId: string,
    ignored: boolean
  ): Promise<void> {
    const config = await this.loadForWrite();
    const work = this.findWork(config, workId);
    const chapter = work.chapters.find((candidate) => candidate.id === chapterId);
    if (!chapter) {
      throw new Error(`找不到章節：${chapterId}`);
    }
    const existing = (chapter.ignoredConsistencyIssues ?? []).filter(
      (key) => !(key.line === line && key.entryId === entryId)
    );
    chapter.ignoredConsistencyIssues = ignored ? [...existing, { line, entryId }] : existing;
    await this.save(config);
  }

  // 刪除章節：先把原文、譯文與翻譯筆記搬到 trash，成功後才把章節從設定中移除並存檔
  // （跟 addChapter 「先寫檔案、再存設定」是同一種順序，確保設定不會指到不存在的檔案）。
  async deleteChapter(workId: string, chapterId: string): Promise<void> {
    const config = await this.loadForWrite();
    const work = this.findWork(config, workId);
    const index = work.chapters.findIndex((candidate) => candidate.id === chapterId);
    if (index < 0) {
      throw new Error(`找不到章節：${chapterId}`);
    }
    const chapter = work.chapters[index];

    await this.moveToTrash(chapterId, [
      chapter.originalPath,
      chapter.translationPath,
      commentFilePathFor(chapter.originalPath)
    ]);
    work.chapters.splice(index, 1);
    await this.save(config);
  }

  // 刪除作品：現在一部作品的所有內容（原文、譯文、留言、EPUB 來源）都在同一個
  // works/<folderName> 資料夾底下，整包搬到 trash 即可。
  async deleteWork(workId: string): Promise<void> {
    const config = await this.loadForWrite();
    const index = config.works.findIndex((candidate) => candidate.id === workId);
    if (index < 0) {
      throw new Error(`找不到作品：${workId}`);
    }
    const work = config.works[index];

    await this.moveToTrash(work.id, [`${WORKS_DIR}/${work.folderName}`]);
    config.works.splice(index, 1);
    await this.save(config);
  }

  // 把檔案或資料夾搬到 .novel-translate/trash/<時間戳記>-<label>/<原本的相對路徑> 底下，
  // 保留原本的相對路徑結構方便人工比對、救回。本來就不存在的路徑（例如還沒有任何留言）直接略過。
  private async moveToTrash(label: string, relativePaths: readonly string[]): Promise<void> {
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const trashRoot = `${TRASH_DIR}/${stamp}-${label}`;
    for (const relativePath of relativePaths) {
      const sourceUri = this.resolveUri(relativePath);
      try {
        await vscode.workspace.fs.stat(sourceUri);
      } catch {
        continue;
      }
      const targetRelativePath = `${trashRoot}/${relativePath}`;
      await vscode.workspace.fs.createDirectory(this.resolveUri(posixPath.dirname(targetRelativePath)));
      await vscode.workspace.fs.rename(sourceUri, this.resolveUri(targetRelativePath), { overwrite: false });
    }
  }

  // 改標題造成檔案／資料夾需要重新命名時共用：來源不存在（例如章節還沒有留言檔）就略過，不報錯。
  private async renameIfExists(oldPath: string, newPath: string): Promise<void> {
    const sourceUri = this.resolveUri(oldPath);
    try {
      await vscode.workspace.fs.stat(sourceUri);
    } catch {
      return;
    }
    await vscode.workspace.fs.createDirectory(this.resolveUri(posixPath.dirname(newPath)));
    await vscode.workspace.fs.rename(sourceUri, this.resolveUri(newPath), { overwrite: false });
  }

  // 留言檔搬到新路徑後，裡面每筆討論串記錄的 relativePath 還是指著舊的原文／譯文路徑，
  // 需要照 replacements（[舊路徑, 新路徑] 清單）換成新路徑，否則下次開啟文件時
  // novelCommentController 會因為比對不到 relativePath 而顯示不出這些討論串。
  // 直接讀寫 bytes、不透過 files.readJson()：留言檔的型別驗證邏輯在 comments/commentMerge.ts，
  // core/ 不應該反過來依賴 comments/（理由同 commentFilePathFor 上面的說明）。
  private async rewriteCommentRelativePaths(
    commentPath: string,
    replacements: ReadonlyArray<readonly [string, string]>
  ): Promise<void> {
    const bytes = await this.files.readBytes(commentPath);
    if (!bytes) {
      return;
    }
    let data: unknown;
    try {
      data = JSON.parse(Buffer.from(bytes).toString("utf8"));
    } catch {
      return;
    }
    if (!Array.isArray(data)) {
      return;
    }
    const threads = data as { relativePath: string }[];
    for (const thread of threads) {
      const match = replacements.find(([oldPath]) => thread.relativePath === oldPath);
      if (match) {
        thread.relativePath = match[1];
      }
    }
    await this.files.writeBytes(commentPath, Buffer.from(JSON.stringify(threads), "utf8"));
  }

  /** 依 workId/chapterId 查一個章節；留言等功能只有這兩個 id，需要靠它找出目前的 originalPath
   *  才能推算留言檔路徑（見 commentFilePathFor）。 */
  async getChapter(workId: string, chapterId: string): Promise<ChapterConfig | undefined> {
    const config = await this.load();
    return config.works.find((candidate) => candidate.id === workId)?.chapters.find(
      (candidate) => candidate.id === chapterId
    );
  }

  async addGlossaryEntry(
    workId: string,
    input: { term: string; translation: string; category?: string; note?: string }
  ): Promise<GlossaryEntry> {
    const config = await this.loadForWrite();
    const work = this.findWork(config, workId);

    const entry: GlossaryEntry = {
      id: `term-${randomUUID().slice(0, 8)}`,
      term: input.term,
      translation: input.translation,
      category: input.category,
      note: input.note,
      termInitialPinyin: getInitialPinyin(input.term),
      translationInitialPinyin: getInitialPinyin(input.translation)
    };
    work.glossary.push(entry);
    this.registerCategory(config, entry.category);
    await this.save(config);
    return entry;
  }

  async updateGlossaryEntry(
    workId: string,
    entryId: string,
    input: { term: string; translation: string; category?: string; note?: string }
  ): Promise<GlossaryEntry> {
    const config = await this.loadForWrite();
    const work = this.findWork(config, workId);
    const entry = work.glossary.find((candidate) => candidate.id === entryId);
    if (!entry) {
      throw new Error(`找不到詞條：${entryId}`);
    }

    entry.term = input.term;
    entry.translation = input.translation;
    entry.category = input.category;
    entry.note = input.note;
    entry.termInitialPinyin = getInitialPinyin(input.term);
    entry.translationInitialPinyin = getInitialPinyin(input.translation);
    this.registerCategory(config, entry.category);
    await this.save(config);
    return entry;
  }

  // 新增／編輯詞條只要填了分類，就記錄進跨作品共用的分類清單，之後其他作品選分類時
  // 就能直接選用、不用重新輸入（實際清單見 ProjectConfig.categories）。
  private registerCategory(config: ProjectConfig, category: string | undefined): void {
    const trimmed = category?.trim();
    if (!trimmed) {
      return;
    }
    config.categories ??= [];
    if (!config.categories.includes(trimmed)) {
      config.categories.push(trimmed);
    }
  }

  async deleteGlossaryEntry(workId: string, entryId: string): Promise<void> {
    const config = await this.loadForWrite();
    const work = this.findWork(config, workId);
    work.glossary = work.glossary.filter((candidate) => candidate.id !== entryId);
    await this.save(config);
  }

  // 設定「某作品底下的某個詞彙分類」是否在自動完成時被查詢，設定值跟作品資料一起存進
  // project.json，重啟 VS Code 後會自動還原，不需要另外處理持久化。
  async setGlossaryCategoryEnabled(workId: string, category: string, enabled: boolean): Promise<void> {
    const config = await this.loadForWrite();
    const work = this.findWork(config, workId);
    const disabled = new Set(work.disabledGlossaryCategories ?? []);
    if (enabled) {
      disabled.delete(category);
    } else {
      disabled.add(category);
    }
    work.disabledGlossaryCategories = Array.from(disabled);
    await this.save(config);
  }

  // 設定「某作品整體」是否參與自動完成；關閉後不論底下個別分類開關如何都不查詢。
  // 跟 setGlossaryCategoryEnabled 分屬不同層級、互不取代，同樣存進 project.json 自動持久化。
  async setWorkGlossaryAutocompleteEnabled(workId: string, enabled: boolean): Promise<void> {
    const config = await this.loadForWrite();
    const work = this.findWork(config, workId);
    work.glossaryAutocompleteEnabled = enabled;
    await this.save(config);
  }

  // 新增一組標點符號比對分組：組內列出的字元之後計算出現次數時會合併計為同一種。
  // 跨作品共用，存在 project.json 的專案層級，不屬於任何單一作品。
  async addPunctuationGroup(marks: string[], label?: string): Promise<PunctuationGroup> {
    const config = await this.loadForWrite();
    const dedupedMarks = dedupeMarks(marks);
    if (dedupedMarks.length === 0) {
      throw new Error("分組至少需要一個標點符號。");
    }

    const group: PunctuationGroup = {
      id: `punct-${randomUUID().slice(0, 8)}`,
      label: label?.trim() || undefined,
      marks: dedupedMarks
    };
    config.punctuationGroups ??= [];
    config.punctuationGroups.push(group);
    await this.save(config);
    return group;
  }

  async updatePunctuationGroup(id: string, marks: string[], label?: string): Promise<PunctuationGroup> {
    const config = await this.loadForWrite();
    const group = (config.punctuationGroups ?? []).find((candidate) => candidate.id === id);
    if (!group) {
      throw new Error(`找不到標點符號分組：${id}`);
    }
    const dedupedMarks = dedupeMarks(marks);
    if (dedupedMarks.length === 0) {
      throw new Error("分組至少需要一個標點符號。");
    }

    group.marks = dedupedMarks;
    group.label = label?.trim() || undefined;
    await this.save(config);
    return group;
  }

  async deletePunctuationGroup(id: string): Promise<void> {
    const config = await this.loadForWrite();
    config.punctuationGroups = (config.punctuationGroups ?? []).filter((candidate) => candidate.id !== id);
    await this.save(config);
  }

  async findWorkIdForDocumentUri(uri: vscode.Uri): Promise<string | undefined> {
    return (await this.findChapterForDocumentUri(uri))?.workId;
  }

  async findChapterForDocumentUri(
    uri: vscode.Uri
  ): Promise<{ workId: string; chapter: ChapterConfig; relativePath: string } | undefined> {
    const config = await this.load();
    const target = uri.toString();
    for (const work of config.works) {
      for (const chapter of work.chapters) {
        if (this.resolveUri(chapter.originalPath).toString() === target) {
          return { workId: work.id, chapter, relativePath: chapter.originalPath };
        }
        if (this.resolveUri(chapter.translationPath).toString() === target) {
          return { workId: work.id, chapter, relativePath: chapter.translationPath };
        }
      }
    }
    return undefined;
  }

  async findGlossaryEntryByTerm(workId: string, term: string): Promise<GlossaryEntry | undefined> {
    const config = await this.load();
    const work = this.findWork(config, workId);
    const normalized = term.trim().toLowerCase();
    return work.glossary.find((candidate) => candidate.term.trim().toLowerCase() === normalized);
  }

  async setEpubSource(workId: string, opfPath: string): Promise<EpubSourceInfo> {
    const config = await this.loadForWrite();
    const work = this.findWork(config, workId);
    const epubSource: EpubSourceInfo = { packageDir: `${WORKS_DIR}/${work.folderName}/epub/package`, opfPath };
    work.epubSource = epubSource;
    await this.save(config);
    return epubSource;
  }

  async writeEpubPackageFiles(workId: string, files: Map<string, Uint8Array>): Promise<void> {
    const config = await this.loadForWrite();
    const work = this.findWork(config, workId);
    if (!work.epubSource) {
      throw new Error(`作品尚未設定 EPUB 來源：${workId}`);
    }
    for (const [relativePath, bytes] of files) {
      await this.writeBinaryFile(`${work.epubSource.packageDir}/${relativePath}`, bytes);
    }
  }

  async listEpubPackageFiles(workId: string): Promise<Map<string, Uint8Array>> {
    const config = await this.load();
    const work = this.findWork(config, workId);
    if (!work.epubSource) {
      throw new Error(`作品尚未設定 EPUB 來源：${workId}`);
    }
    const result = new Map<string, Uint8Array>();
    await this.walkDirectory(this.resolveUri(work.epubSource.packageDir), "", result);
    return result;
  }

  private async walkDirectory(
    dirUri: vscode.Uri,
    relativePrefix: string,
    out: Map<string, Uint8Array>
  ): Promise<void> {
    const entries = await vscode.workspace.fs.readDirectory(dirUri);
    for (const [name, type] of entries) {
      const childUri = vscode.Uri.joinPath(dirUri, name);
      const childRelative = relativePrefix ? `${relativePrefix}/${name}` : name;
      if (type === vscode.FileType.Directory) {
        await this.walkDirectory(childUri, childRelative, out);
      } else {
        out.set(childRelative, await vscode.workspace.fs.readFile(childUri));
      }
    }
  }

  private findWork(config: ProjectConfig, workId: string): WorkConfig {
    const work = config.works.find((candidate) => candidate.id === workId);
    if (!work) {
      throw new Error(`找不到作品：${workId}`);
    }
    return work;
  }

  private async writeTextFile(relativePath: string, content: string): Promise<void> {
    await this.writeBinaryFile(relativePath, Buffer.from(content, "utf8"));
  }

  private async writeBinaryFile(relativePath: string, bytes: Uint8Array): Promise<void> {
    const dirUri = this.resolveUri(posixPath.dirname(relativePath));
    await vscode.workspace.fs.createDirectory(dirUri);
    await vscode.workspace.fs.writeFile(this.resolveUri(relativePath), bytes);
  }

  private async save(config: ProjectConfig): Promise<void> {
    this.cache = config;
    await this.files.writeJson(PROJECT_CONFIG_RELATIVE_PATH, config);
    this._onDidChange.fire();
  }
}

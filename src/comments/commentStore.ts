import * as vscode from "vscode";
import { CommentThreadData } from "../core/types";
import { ProjectStore } from "../core/projectStore";
import { isCommentThreadList, mergeCommentThreads } from "./commentMerge";

// 從章節原文路徑推算留言檔路徑（originals/ → comments/、.txt → .json）。跟
// core/projectStore.ts 內部同名邏輯（commentFilePathFor）必須保持一致；那邊特意不 import
// 這裡，避免 core/ 反過來依賴 comments/ 形成循環依賴。
export function commentFilePathFromOriginalPath(originalPath: string): string {
  return originalPath.replace("/originals/", "/comments/").replace(/\.txt$/, ".json");
}

export class CommentStore {
  constructor(private readonly store: ProjectStore | undefined) {}

  async load(workId: string, chapterId: string): Promise<CommentThreadData[]> {
    if (!this.store) {
      return [];
    }
    const chapter = await this.store.getChapter(workId, chapterId);
    if (!chapter) {
      return [];
    }
    const path = commentFilePathFromOriginalPath(chapter.originalPath);
    const result = await this.store.files.readJson(path, isCommentThreadList);
    if (result.kind === "unreadable") {
      vscode.window.showErrorMessage(`註解檔無法讀取，已停止寫入這個檔案以保護資料：${path}`);
      return [];
    }
    return result.kind === "ok" ? result.value : [];
  }

  /** 更新開啟中的討論串並移除 deletedIds，其他討論串原樣保留。檔案損毀時會拋錯且不寫入。 */
  async update(
    workId: string,
    chapterId: string,
    live: CommentThreadData[],
    deletedIds: ReadonlySet<string>
  ): Promise<void> {
    if (!this.store) {
      return;
    }
    const chapter = await this.store.getChapter(workId, chapterId);
    if (!chapter) {
      return;
    }
    await this.store.files.updateJson<CommentThreadData[]>(
      commentFilePathFromOriginalPath(chapter.originalPath),
      [],
      (stored) => mergeCommentThreads(stored, live, deletedIds),
      isCommentThreadList
    );
  }
}

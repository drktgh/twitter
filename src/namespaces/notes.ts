import type { PageOptions } from "../types.ts";
import type { ClientCore } from "./index.ts";

export interface NotesNamespace {
  home(): Promise<unknown>;
  sidebar(): Promise<unknown>;
  contributorProfile(alias: string): Promise<unknown>;
  contributorNotes(alias: string): Promise<unknown>;
  createNote(params: Readonly<Record<string, unknown>>): Promise<unknown>;
  rateNote(params: Readonly<Record<string, unknown>>): Promise<unknown>;
  deleteRating(noteId: string): Promise<unknown>;
  appeal(noteId: string): Promise<unknown>;
  translationFeedback(noteId: string, feedback: string): Promise<unknown>;
  mediaHistory(tweetId: string): Promise<unknown>;
  mediaHistoryMostLiked(tweetId: string, options?: PageOptions): Promise<unknown>;
  mediaHistoryRecent(tweetId: string, options?: PageOptions): Promise<unknown>;
  mediaHistorySimilar(tweetId: string, options?: PageOptions): Promise<unknown>;
}

export function createNotesNamespace(core: ClientCore): NotesNamespace {
  return {
    home: () => core.graphql("CommunityNotesHomePageQuery", { requireAuth: true }),
    sidebar: () => core.graphql("CommunityNotesSidebarQuery", { requireAuth: true }),
    contributorProfile: (alias) =>
      core.graphql("ContributorProfilePageQuery", { variables: { alias } }),
    contributorNotes: (alias) =>
      core.graphql("ContributorProfileNotesListQuery", { variables: { alias } }),
    createNote: (params) =>
      core.graphql("useNoteEditorCreateMutation", {
        method: "POST",
        requireAuth: true,
        variables: params,
      }),
    rateNote: (params) =>
      core.graphql("useNoteRatingCreateMutation", {
        method: "POST",
        requireAuth: true,
        variables: params,
      }),
    deleteRating: (noteId) =>
      core.graphql("useNoteRatingDeleteMutation", {
        method: "POST",
        requireAuth: true,
        variables: { noteId },
      }),
    appeal: (noteId) =>
      core.graphql("useAppealMutation", {
        method: "POST",
        requireAuth: true,
        variables: { noteId },
      }),
    translationFeedback: (noteId, feedback) =>
      core.graphql("noteTranslationFeedbackMutation", {
        method: "POST",
        requireAuth: true,
        variables: { noteId, feedback },
      }),
    mediaHistory: (tweetId) =>
      core.graphql("MediaHistoryPageQuery", { variables: { tweetId } }),
    mediaHistoryMostLiked: (tweetId, options = {}) =>
      core.graphql("mediaHistoryMostLikedMatchesNextPageQuery", {
        variables: {
          tweetId,
          count: options.count ?? 20,
          ...(options.cursor ? { cursor: options.cursor } : {}),
        },
      }),
    mediaHistoryRecent: (tweetId, options = {}) =>
      core.graphql("mediaHistoryRecentMatchesNextPageQuery", {
        variables: {
          tweetId,
          count: options.count ?? 20,
          ...(options.cursor ? { cursor: options.cursor } : {}),
        },
      }),
    mediaHistorySimilar: (tweetId, options = {}) =>
      core.graphql("mediaHistorySimilarMatchesNextPageQuery", {
        variables: {
          tweetId,
          count: options.count ?? 20,
          ...(options.cursor ? { cursor: options.cursor } : {}),
        },
      }),
  };
}

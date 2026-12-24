import { parseTimeline, parseUserTimeline } from "../models/parsers/index.ts";
import type { TimelinePage, Tweet, User } from "../models/types.ts";
import type { PageOptions } from "../types.ts";
import type { ClientCore } from "./index.ts";

export interface SafetyNamespace {
  blockedAccounts(options?: PageOptions): Promise<TimelinePage<User>>;
  mutedAccounts(options?: PageOptions): Promise<TimelinePage<User>>;
  downvote(tweetId: string): Promise<unknown>;
  undownvote(tweetId: string): Promise<unknown>;
  muteConversation(tweetId: string): Promise<unknown>;
  unmuteConversation(tweetId: string): Promise<unknown>;
}

export function createSafetyNamespace(core: ClientCore): SafetyNamespace {
  return {
    async blockedAccounts(options = {}) {
      const raw = await core.graphql("blockedAccountsQuery", {
        requireAuth: true,
        variables: {
          count: options.count ?? 20,
          ...(options.cursor ? { cursor: options.cursor } : {}),
        },
      });
      return parseUserTimeline(raw);
    },
    async mutedAccounts(options = {}) {
      const raw = await core.graphql("mutedAccountsQuery", {
        requireAuth: true,
        variables: {
          count: options.count ?? 20,
          ...(options.cursor ? { cursor: options.cursor } : {}),
        },
      });
      return parseUserTimeline(raw);
    },
    downvote: (tweetId) =>
      core.graphql("downvoteButtonCreateMutation", {
        method: "POST",
        requireAuth: true,
        variables: { tweetId },
      }),
    undownvote: (tweetId) =>
      core.graphql("downvoteButtonDeleteMutation", {
        method: "POST",
        requireAuth: true,
        variables: { tweetId },
      }),
    muteConversation: (tweetId) =>
      core.rest("/1.1/mutes/conversations/create.json", {
        method: "POST",
        contentType: "form",
        requireAuth: true,
        body: { tweet_id: tweetId },
      }),
    unmuteConversation: (tweetId) =>
      core.rest("/1.1/mutes/conversations/destroy.json", {
        method: "POST",
        contentType: "form",
        requireAuth: true,
        body: { tweet_id: tweetId },
      }),
  };
}

export interface ReportNamespace {
  flow(params?: Readonly<Record<string, string | number | boolean | undefined>>): Promise<unknown>;
  submit(params: Readonly<Record<string, unknown>>): Promise<unknown>;
}

export function createReportNamespace(core: ClientCore): ReportNamespace {
  return {
    flow: (params) =>
      core.rest("/1.1/report/flow.json", {
        method: "GET",
        requireAuth: true,
        query: params,
      }),
    submit: (params) =>
      core.rest("/1.1/report/flow.json", {
        method: "POST",
        contentType: "json",
        requireAuth: true,
        body: params,
      }),
  };
}

export interface TranslateNamespace {
  tweet(tweetId: string, targetLanguage?: string): Promise<unknown>;
  autoTranslateSettings(language: string): Promise<unknown>;
  setAutoTranslate(language: string, enable: boolean): Promise<unknown>;
}

export function createTranslateNamespace(core: ClientCore): TranslateNamespace {
  return {
    tweet: (tweetId, targetLanguage = "en") =>
      core.rest("/2/grok/translation.json", {
        method: "POST",
        contentType: "json",
        requireAuth: true,
        body: {
          content_type: "POST",
          post_id: tweetId,
          target_language: targetLanguage,
        },
      }),
    autoTranslateSettings: (language) =>
      core.graphql("autoTranslateSettingsButtonQuery", {
        requireAuth: true,
        variables: { language },
      }),
    setAutoTranslate: (language, enable) =>
      core.graphql("autoTranslateSettingsButtonSaveMutation", {
        method: "POST",
        requireAuth: true,
        variables: { language, enable },
      }),
  };
}

export interface TopicsNamespace {
  storyTopics(restId: string, limit?: number): Promise<unknown>;
  communityTopics(): Promise<unknown>;
}

export function createTopicsNamespace(core: ClientCore): TopicsNamespace {
  return {
    storyTopics: (restId, limit = 20) =>
      core.graphql("StoryTopicStories", { variables: { restId, limit } }),
    communityTopics: () => core.graphql("communitiesExploreTopicsQuery"),
  };
}

export interface SyndicationNamespace {
  tweet(tweetId: string, options?: { readonly lang?: string }): Promise<unknown>;
}

export function createSyndicationNamespace(core: ClientCore): SyndicationNamespace {
  return {
    tweet: (tweetId, options = {}) =>
      core.rest("/tweet-result", {
        host: "https://cdn.syndication.twimg.com",
        method: "GET",
        signTransactionId: false,
        query: {
          id: tweetId,
          lang: options.lang ?? "en",
        },
      }),
  };
}

export interface NewsNamespace {
  feed(restId: string, limit?: number): Promise<unknown>;
  storyTopics(restId: string, limit?: number): Promise<unknown>;
}

export function createNewsNamespace(core: ClientCore): NewsNamespace {
  return {
    feed: (restId, limit = 20) => core.graphql("ExploreNewsFeed", { variables: { restId, limit } }),
    storyTopics: (restId, limit = 20) =>
      core.graphql("StoryTopicStories", { variables: { restId, limit } }),
  };
}

export interface SportsNamespace {
  hub(league: string): Promise<unknown>;
  nbaLiveGame(restId: string, sinceSequence?: number): Promise<unknown>;
  mlbGame(restId: string, includeLineupSeasonStats?: boolean): Promise<unknown>;
  nflGameOdds(restId: string): Promise<unknown>;
  nhlStandings(): Promise<unknown>;
  soccerGame(restId: string): Promise<unknown>;
  followTeam(teamRestId: string, source?: string): Promise<unknown>;
}

export function createSportsNamespace(core: ClientCore): SportsNamespace {
  return {
    hub: (league) => core.graphql("SportsHubBySport", { variables: { league } }),
    nbaLiveGame: (restId, sinceSequence) =>
      core.graphql("NBALiveGame", {
        variables: {
          rest_id: restId,
          ...(sinceSequence !== undefined ? { since_sequence: sinceSequence } : {}),
        },
      }),
    mlbGame: (restId, includeLineupSeasonStats = false) =>
      core.graphql("MLBGameHydrate", {
        variables: { rest_id: restId, includeLineupSeasonStats },
      }),
    nflGameOdds: (restId) => core.graphql("NFLGameOdds", { variables: { rest_id: restId } }),
    nhlStandings: () => core.graphql("NHLStandings"),
    soccerGame: (restId) => core.graphql("SoccerGameHydrate", { variables: { rest_id: restId } }),
    followTeam: (teamRestId, source = "sports_hub") =>
      core.graphql("FollowTeamRoster", {
        method: "POST",
        requireAuth: true,
        variables: { team_rest_id: teamRestId, source },
      }),
  };
}

export interface ElectionsNamespace {
  hub(): Promise<unknown>;
  liveResults(
    electionId: string,
    options?: {
      readonly cursor?: string;
      readonly limit?: number;
      readonly updatedSinceMs?: number;
    },
  ): Promise<unknown>;
  raceForecast(raceId: string): Promise<unknown>;
  pollAverages(raceId: string, fromDate?: string): Promise<unknown>;
  races(electionId: string, chamberId?: string): Promise<unknown>;
  liveEventTimeline(
    eventId: string,
    options?: PageOptions & { readonly latest?: boolean },
  ): Promise<TimelinePage<Tweet>>;
  setLiveEventReminder(eventId: string, isSubscribe: boolean): Promise<unknown>;
}

export function createElectionsNamespace(core: ClientCore): ElectionsNamespace {
  return {
    hub: () => core.graphql("electionsHubQuery"),
    liveResults: (electionId, options = {}) =>
      core.graphql("electionLiveResultsQuery", {
        variables: {
          electionId,
          limit: options.limit ?? 20,
          ...(options.cursor ? { cursor: options.cursor } : {}),
          ...(options.updatedSinceMs !== undefined
            ? { updatedSinceMs: options.updatedSinceMs }
            : {}),
        },
      }),
    raceForecast: (raceId) => core.graphql("electionRaceForecastQuery", { variables: { raceId } }),
    pollAverages: (raceId, fromDate) =>
      core.graphql("electionPollAveragesQuery", {
        variables: { raceId, ...(fromDate ? { fromDate } : {}) },
      }),
    races: (electionId, chamberId) =>
      core.graphql("electionRacesQuery", {
        variables: { electionId, ...(chamberId ? { chamberId } : {}) },
      }),
    async liveEventTimeline(eventId, options = {}) {
      const raw = await core.graphql("liveEventTimelineQuery", {
        variables: {
          eventId,
          count: options.count ?? 20,
          latest: options.latest ?? false,
          ...(options.cursor ? { cursor: options.cursor } : {}),
          ...options.variables,
        },
        providers: options.providers,
      });
      return parseTimeline(raw, { includeAds: options.includeAds });
    },
    setLiveEventReminder: (eventId, isSubscribe) =>
      core.graphql("liveEventReminderButtonMutation", {
        method: "POST",
        requireAuth: true,
        variables: { eventId, isSubscribe },
      }),
  };
}

export interface ImmersiveNamespace {
  timeline(
    options?: PageOptions & { readonly pageName?: string; readonly pinnedTweetId?: string },
  ): Promise<TimelinePage<Tweet>>;
}

export function createImmersiveNamespace(core: ClientCore): ImmersiveNamespace {
  return {
    async timeline(options = {}) {
      const raw = await core.graphql("immersiveTimelineQuery", {
        requireAuth: true,
        variables: {
          ...(options.cursor ? { cursor: options.cursor } : {}),
          ...(options.pageName ? { pageName: options.pageName } : {}),
          ...(options.pinnedTweetId ? { pinnedTweetId: options.pinnedTweetId } : {}),
          ...options.variables,
        },
        providers: options.providers,
      });
      return parseTimeline(raw, { includeAds: options.includeAds });
    },
  };
}

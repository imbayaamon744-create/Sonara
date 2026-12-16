export interface PodcastSummary {
  id: string;
  title: string;
  publisher: string;
  imageUrl: string | null;
  categories: string[];
  explicit: boolean;
}

export interface EpisodeProgressInfo {
  positionMs: number;
  completed: boolean;
}

export interface EpisodeSummary {
  id: string;
  podcastId: string;
  title: string;
  /** Plain-text excerpt of the show notes. */
  summary: string | null;
  durationMs: number | null;
  imageUrl: string | null;
  publishedAt: string | null;
  explicit: boolean;
  progress: EpisodeProgressInfo | null;
}

export interface EpisodeWithPodcast extends EpisodeSummary {
  podcast: PodcastSummary;
}

export interface EpisodeDetail extends EpisodeWithPodcast {
  /** Sanitised HTML show notes (links, paragraphs, lists only). */
  notesHtml: string | null;
}

export interface PodcastDetail extends PodcastSummary {
  description: string | null;
  subscribed: boolean;
  subscriberCount: number;
  episodes: EpisodeSummary[];
}

export interface PodcastBrowseResponse {
  subscriptions: PodcastSummary[];
  continueListening: EpisodeWithPodcast[];
  latestFromSubscriptions: EpisodeWithPodcast[];
  categories: { name: string; podcasts: PodcastSummary[] }[];
}

/** A show from the public podcast directory; `podcastId` is set once it's in Sonara. */
export interface PodcastDirectoryResult {
  itunesId: number;
  title: string;
  publisher: string;
  imageUrl: string | null;
  podcastId: string | null;
}

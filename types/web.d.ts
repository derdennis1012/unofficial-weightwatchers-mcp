/**
 * Types of unofficial-weightwatchers-mcp (platform-neutral part). The WW API is private and
 * undocumented: response types list the fields this project has seen and allow others.
 * Hand-written; test/types.test.js checks that every method of the class is declared here.
 */

/** Any JSON object the WW API returns; known fields are typed, the rest is open. */
export type Json = Record<string, any>;

export type Region = 'de' | 'com' | 'co.uk' | 'fr' | 'nl' | 'be' | 'ch' | 'com.au' | 'ca';
export type TimeOfDay = 'morning' | 'midday' | 'evening' | 'anytime';
export type SourceType = 'WWFOOD' | 'WWVENDORFOOD' | 'MEMBERFOOD' | 'MEMBERRECIPE' | 'WWRECIPE' | (string & {});
/** Calendar date as YYYY-MM-DD. */
export type DateString = string;

export const REGIONS: readonly Region[];
export const DEFAULT_REGION: 'de';
export const TIME_OF_DAY: readonly TimeOfDay[];
export const SOURCE_PATHS: Readonly<Record<string, string>>;
export const DEFAULT_PROGRAM: string;
export const VERSION: string;
export function normalizeRegion(value: string): Region;
/** Local calendar date as YYYY-MM-DD. */
export function today(now?: Date): DateString;

/* -------------------------------------------------------------- session storage */

/**
 * The session the client persists. It grants access to the member's health data: encrypt it at rest.
 * The password is never part of it.
 */
export interface Session {
  region?: string;
  email?: string;
  /** Session token of WW (lives a few hours); renews the JWT. */
  tokenId?: string;
  /** Short-lived access token (minutes). */
  jwt?: string;
  memberId?: string | null;
  jwtExpiresAt?: string | null;
  savedAt?: string;
  [key: string]: unknown;
}

/** Where the client keeps the session. `load` may answer null when there is none. */
export interface SessionStorage {
  load(): Session | null | undefined | Promise<Session | null | undefined>;
  save(session: Session | null): void | Promise<void>;
  /** Optional; without it `logout()` calls `save(null)`. */
  clear?(): void | Promise<void>;
  /** true = reads are synchronous and cheap: the client re-reads before every call. */
  readonly sync?: boolean;
  /** Shown in `status()`. */
  readonly label?: string;
}

/** In-process storage. Use one instance per user. */
export class MemoryStorage implements SessionStorage {
  constructor(session?: Session | null);
  readonly sync: true;
  readonly label: 'memory';
  load(): Session | null;
  save(session: Session | null): void;
  clear(): void;
}

/** Credential store for an unattended re-login (Node: system keychain). */
export interface Keychain {
  readonly name?: string;
  readonly supported?: boolean;
  get(email: string): Promise<string | null>;
  has(email: string): Promise<boolean>;
  set(email: string, password: string): Promise<unknown>;
  remove(email: string): Promise<unknown>;
}
export const NO_KEYCHAIN: Keychain;

/* -------------------------------------------------------------- errors */

export class WWError extends Error {
  constructor(message: string, code?: string);
  /** Stable machine-readable code. */
  code: string;
}
export class WWAuthError extends WWError {
  constructor(message: string, code?: 'auth_failed' | 'login_required');
  code: 'auth_failed' | 'login_required' | (string & {});
}
export class WWApiError extends WWError {
  constructor(status: number, body: unknown, url: string);
  status: number;
  body: unknown;
  url: string;
  code: 'unauthorized' | 'forbidden' | 'not_found' | 'rate_limited' | 'upstream_error' | 'http_error';
}
/** Earlier names of WWAuthError and WWApiError. */
export { WWAuthError as AuthError, WWApiError as WwError };

/* -------------------------------------------------------------- options */

export interface AuthOptions {
  fetchImpl?: typeof fetch;
  env?: Record<string, string | undefined>;
  keychain?: Keychain;
  warn?: (message: string) => void;
  region?: string;
  storage?: SessionStorage;
  onSessionChange?: (session: Session) => void | Promise<void>;
}

export interface ClientOptions extends AuthOptions {
  /** Ready-made Auth; storage, keychain, env and region are then ignored. */
  auth?: Auth;
  /** Timeout per request in ms; default 30000, 0 = none. */
  timeoutMs?: number;
}

export interface LoginOptions extends ClientOptions {
  email: string;
  password: string;
  /** Node only: also store the password in the system credential store. */
  savePassword?: boolean;
}

export interface ResumeOptions extends ClientOptions {
  /** `tokenId` of an earlier session (see `ww.session()`). */
  tokenId: string;
  email?: string;
}

export interface CallOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | null>;
  /** Repeat once after a 401 with a fresh token (default true). */
  retry?: boolean;
}

export interface Paging {
  limit?: number;
  offset?: number;
  program?: string;
}

/* -------------------------------------------------------------- data */

export interface Nutrition {
  calories?: number;
  fat?: number;
  totalFat?: number;
  saturatedFat?: number;
  transFat?: number;
  cholesterol?: number;
  carbs?: number;
  sugar?: number;
  addedSugar?: number;
  sugarAlcohol?: number;
  fiber?: number;
  protein?: number;
  sodium?: number;
  salt?: number;
  alcohol?: number;
  percentAlcohol?: number;
}

export interface PointsDetails {
  dailyPointTarget?: number;
  dailyPointsUsed?: number;
  dailyPointsRemaining?: number;
  weeklyPointAllowance?: number;
  weeklyPointAllowanceUsed?: number;
  weeklyPointAllowanceRemaining?: number;
  weeklyActivityPointsEarned?: number;
  calories?: number;
  proteinGrams?: number;
  carbsGrams?: number;
  fatGrams?: number;
  fiberGrams?: number;
  weight?: number;
  weightUnit?: string;
  weightDate?: string;
  [key: string]: any;
}

export interface DaySummary {
  date: DateString;
  pointsDetails?: PointsDetails;
  [key: string]: any;
}

export interface TrackedEntry {
  entryId: string | null;
  foodId: string | null;
  versionId: string | null;
  name: string | null;
  points: number | null;
  portionId: string | null;
  portionSize: number | null;
  portionName: string | null;
  sourceType: SourceType | null;
}

export interface TrackedDay {
  date: DateString;
  totalPoints: number;
  meals: Record<TimeOfDay, TrackedEntry[]>;
}

/** Item for `track`: a food reference or a quick add. */
export type TrackItem =
  | { _id: string; versionId: string; sourceType: SourceType; portionId?: string; portionSize: number; timeOfDay: TimeOfDay; name?: string }
  | { name: string; points: number; timeOfDay: TimeOfDay; isQuickAdd: true };

export interface UntrackEntry {
  entryId: string;
  isQuickAdd?: boolean;
}

export interface SearchHit {
  _id: string;
  _displayName?: string;
  name?: string;
  sourceType: SourceType;
  points?: number;
  [key: string]: any;
}
export interface SearchResult {
  hits: SearchHit[];
  [key: string]: any;
}

export interface ListResult<T = SearchHit> {
  hits: T[];
  [key: string]: any;
}

export interface PointsResult {
  points: number;
  pointsPrecise: number;
  nutrition: Nutrition;
  /** Required nutrition fields that were missing and sent as 0. */
  assumedZero: string[];
}

export interface RecipeIngredient {
  id: string;
  versionId: string;
  sourceType: SourceType;
  portionId: string;
  quantity: number;
  note?: string;
}

/** Request body of member recipes, meals and foods: shape of the WW API (see docs/api.md). */
export type Body = Json;

export interface WaterDay {
  amount?: number;
  servingSize?: number;
  unit?: string;
  [key: string]: any;
}

export interface WeightEntry {
  weighDate: string;
  weight: number;
  units: string;
  [key: string]: any;
}

export interface AuthStatus {
  loggedIn: boolean;
  region: string;
  storage: string;
  keychain: { name?: string; supported?: boolean };
  email?: string | null;
  memberId?: string | null;
  tokenExpiresAt?: string | null;
  tokenExpired?: boolean | null;
  sessionStored?: boolean;
  passwordSource: 'env' | 'keychain' | null;
  /** Node entry with file storage only. */
  file?: string;
}

/* -------------------------------------------------------------- Auth */

export function inspectJwt(jwt: string): { jwt: boolean; expiresAt?: Date | null; memberId?: string | null };

/** Sign-in and token renewal. Most code uses `WeightWatchers.login` instead and never touches this. */
export class Auth {
  constructor(options?: AuthOptions);
  readonly storage: SessionStorage;
  keychain: Keychain;
  region(): Region;
  /** Reads the session from the storage. Done automatically before each request. */
  sync(options?: { force?: boolean }): Promise<Session | null>;
  /** The session as last read (synchronous). */
  load(): Session | null;
  save(session: Session): Promise<string | null>;
  /** The session without the JWT: keep this to `resume` later. */
  session(): Promise<Omit<Session, 'jwt'> | null>;
  logout(options?: { keychain?: boolean }): Promise<{ removedSession: boolean }>;
  login(email: string, password: string, options?: { region?: string; savePassword?: boolean }): Promise<{ jwt: string; memberId: string | null; expiresAt: Date | null; passwordSaved: boolean; region: Region }>;
  resume(options: { tokenId: string; region?: string; email?: string; memberId?: string }): Promise<{ jwt: string; memberId: string | null; expiresAt: Date | null; region: Region }>;
  /** A valid JWT, renewed when needed. */
  token(options?: { force?: boolean }): Promise<string>;
  status(): Promise<AuthStatus>;
  authenticate(email: string, password: string, region?: string): Promise<string>;
  fetchJwt(tokenId: string, region?: string): Promise<string>;
  credentials(stored?: Session | null): Promise<{ email: string; password: string; source: string } | null>;
  passwordSource(stored?: Session | null): Promise<'env' | 'keychain' | null>;
}

/* -------------------------------------------------------------- client */

export class WeightWatchers {
  constructor(options?: ClientOptions);
  readonly auth: Auth;
  /** Region of the session (or option, WW_REGION, "de"). */
  readonly region: Region;
  /** Host of the tracking API, `cmx.weightwatchers.<region>`. */
  readonly cmxHost: string;

  /**
   * Signs in with e-mail and password and returns a ready client. The password is used once and
   * never stored; the session goes to `storage`. Throws WWAuthError when WW refuses.
   */
  static login(options: LoginOptions): Promise<WeightWatchers>;
  /** Continues a stored session. Throws WWAuthError (code `auth_failed`) when it has expired. */
  static resume(options: ResumeOptions): Promise<WeightWatchers>;
  /** Session to keep in your own storage (without the JWT). Treat it like a password. */
  session(): Promise<Omit<Session, 'jwt'> | null>;
  /** Member ID of the signed-in member. */
  memberId(): Promise<string | null>;

  /**
   * Raw call. `path` is relative to the cmx host or a full https URL on cmx or api.ww.com (any other
   * host is refused). `~` stands for the signed-in member. Retries once after a 401.
   */
  call<T = any>(path: string, options?: CallOptions): Promise<T>;
  resolveUrl(path: string): URL;

  /* day, diary */
  /** Points, targets, nutrition and weight of a day. */
  daySummary(date: DateString): Promise<DaySummary>;
  /** Complete day including tracked foods (v3 shape). */
  day(date: DateString): Promise<Json>;
  /** Tracked entries of a day grouped by slot. */
  tracked(date: DateString): Promise<TrackedDay>;
  /** Adds diary entries to a day. */
  track(date: DateString, items: TrackItem | TrackItem[]): Promise<{ tracked: number; date: DateString }>;
  /** Removes entries (entry IDs or `{ entryId, isQuickAdd }`). */
  untrack(date: DateString, entries: string | UntrackEntry | Array<string | UntrackEntry>): Promise<{ untracked: number; date: DateString }>;
  /** Edits entries of a day (PATCH). Each entry is the tracked item plus `entryId`. */
  updateTracked(date: DateString, entries: Json | Json[]): Promise<{ updated: number; date: DateString }>;
  /** Copies tracked entries to another day (read + track, not atomic). */
  copyTracked(options: { fromDate: DateString; toDate: DateString; slot?: TimeOfDay; toSlot?: TimeOfDay; entryIds?: string[] }): Promise<{ fromDate: DateString; toDate: DateString; copied: number; skipped: Array<{ entryId: string; name: string | null; reason: string }> }>;
  /** One tracked entry with all details. */
  trackedEntry(date: DateString, entryId: string): Promise<Json>;
  /** Frequently and recently tracked entries (carry id, versionId and portionId). */
  frequentAndRecent(): Promise<Json>;

  /* search, foods, points */
  /** Search over foods, vendor foods and WW recipes. */
  search(query: string, options?: { limit?: number; facetFilters?: string }): Promise<SearchResult>;
  /** WW recipes only. */
  searchRecipes(query: string, options?: { limit?: number }): Promise<SearchResult>;
  /** Details and nutrition of a food or recipe. */
  foodDetail(ref: { sourceType: SourceType; id: string }): Promise<Json>;
  /** Points from nutrition per portion. Changes nothing on the account. */
  calculatePoints(options: { name?: string; nutrition: Nutrition; program?: string }): Promise<PointsResult>;

  /* account */
  profileOptions(): Promise<Json>;
  healthProviders(): Promise<Json>;

  /* own recipes */
  memberRecipes(options?: Paging): Promise<ListResult>;
  memberRecipe(id: string): Promise<Json>;
  createMemberRecipe(body: Body): Promise<Json>;
  /** Full replacement (PUT). */
  updateMemberRecipe(id: string, body: Body): Promise<Json>;
  /** Soft delete. */
  deleteMemberRecipe(id: string): Promise<{ deleted: string }>;
  calculateRecipePoints(body: Body, options?: { program?: string }): Promise<Json>;

  /* own foods */
  memberFoods(options?: Paging): Promise<ListResult>;
  memberFood(id: string): Promise<Json>;
  createMemberFood(body: Body): Promise<Json>;
  updateMemberFood(id: string, body: Body): Promise<Json>;
  deleteMemberFood(id: string): Promise<{ deleted: string }>;

  /* saved meals */
  memberMeals(options?: Paging): Promise<ListResult>;
  memberMeal(id: string): Promise<Json>;
  createMemberMeal(body: Body): Promise<Json>;
  updateMemberMeal(id: string, body: Body): Promise<Json>;
  deleteMemberMeal(id: string): Promise<{ deleted: string }>;

  /* favorites */
  favoriteFoods(options?: Paging & { sourceType?: SourceType }): Promise<ListResult>;
  addFavoriteFood(options: { id: string; versionId: string; portionId: string; sourceType: SourceType; quantity?: number }): Promise<Json>;
  removeFavoriteFood(options: { id: string; sourceType: SourceType; favoriteEntryId: string }): Promise<{ removed: string }>;

  /* water */
  /** Water of a day; an empty object when nothing is logged. */
  water(date: DateString): Promise<WaterDay>;
  /** Sets the day's water (replaces, does not add). */
  setWater(date: DateString, options: { amount: number; servingSize?: number; unit?: string }): Promise<Json>;
  deleteWater(date: DateString): Promise<{ cleared: DateString }>;

  /* weight (read only) */
  weightEntries(): Promise<WeightEntry[]>;
  weightStatus(): Promise<Json>;
  weightSettings(): Promise<Json>;

  /* activity */
  searchActivities(query: string, options?: { limit?: number; program?: string }): Promise<Json>;
  activity(id: string): Promise<Json>;
  calculateActivityPoints(options: { activityId: string; minutes: number; date?: DateString }): Promise<Json>;
  /** Seven days from `startDate` with exercises and daily metrics. */
  exercisesWeekly(startDate: DateString): Promise<{ exercises?: Array<Json>; [key: string]: any }>;
  /** Logs an exercise (not for future dates). */
  logExercise(options: { activityId: string; minutes: number; date: DateString; time?: string }): Promise<{ activityId: string; minutes: number; date: DateString }>;
  updateExercise(id: string, options: { minutes: number; date: DateString; time: string }): Promise<Json>;
  deleteExercise(id: string): Promise<{ deleted: string }>;
}

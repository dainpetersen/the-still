"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import type { User } from "@supabase/supabase-js";
import { WHISKEY_DATA } from "@/data/whiskeys";
import {
  fetchAllAverageRatings,
  fetchApprovedSubmissions,
  fetchCatalog,
  getAuthClient,
  fetchProfile,
  signOut,
} from "@/lib/supabase";
import { mergeApprovedSubmissions } from "@/lib/mergeSubmissions";
import { mergeCatalog } from "@/lib/mergeCatalog";
import { buildDistilleryColors } from "@/lib/distilleryColors";
import { Brand, ColorChoice, GroupMode, BubbleSizeMode, Profile, ViewMode } from "@/types/whiskey";
import { captureBubblePositions, type BubblePositions, type ScaleColorMode } from "@/lib/chartNodes";

import ColorLegend from "@/components/ColorLegend";
import GroupControl from "@/components/GroupControl";
import ViewControl from "@/components/ViewControl";
import RatingModal from "@/components/RatingModal";
import SubmissionModal from "@/components/SubmissionModal";
import AuthModal from "@/components/AuthModal";
import FlagModal from "@/components/FlagModal";
import TopRatedLeaderboard from "@/components/TopRatedLeaderboard";
import MobileBottleList from "@/components/MobileBottleList";
import Logo from "@/components/Logo";
import ThemeToggle from "@/components/ThemeToggle";
import { sameRatings, type RatingMap } from "@/lib/ratings";
import { useTheme } from "@/lib/theme";
import { ratingColorDomain } from "@/lib/colorScales";
import { ANY_RANGE, inRange, isAnyRange, priceRangeLabel, ratingRangeLabel, type NumRange } from "@/lib/chartRanges";

const BubbleChart = dynamic(() => import("@/components/BubbleChart"), { ssr: false });
const ValueMap = dynamic(() => import("@/components/ValueMap"), { ssr: false });
const VoronoiTreemap = dynamic(() => import("@/components/VoronoiTreemap"), { ssr: false });

/**
 * What "Color by: Auto" shows in each view, and why. Colour goes to whatever
 * the view isn't already showing some other way.
 */
const AUTO_COLOR: Record<ViewMode, { mode: ScaleColorMode; note: string }> = {
  clusters: { mode: "price", note: "Auto: price, the catalog's own palette." },
  value: { mode: "rarity", note: "Auto: rarity. Price and rating already have an axis here." },
  treemap: { mode: "rarity", note: "Auto: rarity. Cell size already shows price." },
};

/** On the value map two of the colour measures already have an axis; say so when one is picked. */
const VALUE_MAP_AXIS_NOTE: Partial<Record<ScaleColorMode, string>> = {
  price: "Price is also the horizontal axis here, so colour repeats it.",
  rating: "Rating is also the vertical axis here, so colour repeats it.",
};

/** What the bottle panel shows. Kept in state as one object so its identity is stable. */
interface BottleInfo {
  id: string;
  name: string;
  brandId?: string;
  brandName?: string;
  price?: number;
  abv?: number;
  age?: number;
  rarity?: string;
  description?: string;
}

interface Props {
  children?: React.ReactNode;
  /** Ratings as of the server render, so the first paint is already ranked. */
  initialRatings?: RatingMap;
  /**
   * Catalog as of the server render. Seeding the explorer with it means the
   * header counts and the chart match the crawlable directory from the first
   * paint, instead of showing the smaller static catalog until the client
   * refetch lands a few seconds later.
   */
  initialBrands?: Brand[];
  /** Approved community bottle submissions as of the server render. */
  initialCommunityCount?: number;
  /** Whether any review is published, which decides if the header links to them. */
  hasReviews?: boolean;
}

export default function HomeClient({ children, initialRatings, initialBrands, initialCommunityCount, hasReviews = false }: Props) {
  const [viewMode, setViewMode]     = useState<ViewMode>("value");
  const [colorChoice, setColorChoice] = useState<ColorChoice>("auto");
  const [groupMode, setGroupMode]   = useState<GroupMode>("distillery");
  const [sizeMode,  setSizeMode]    = useState<BubbleSizeMode>("price");
  const [searchQuery, setSearchQuery] = useState("");
  const [priceRange, setPriceRange] = useState<NumRange>(ANY_RANGE);
  const [ratingRange, setRatingRange] = useState<NumRange>(ANY_RANGE);
  const [selectedGroup, setSelectedGroup] = useState<string | null>(null);
  const [selectedBottle, setSelectedBottle] = useState<BottleInfo | null>(null);
  const [flaggedBottle, setFlaggedBottle] = useState<{ id: string; name: string } | null>(null);
  const [showSubmit, setShowSubmit] = useState(false);
  const [showAuth, setShowAuth] = useState(false);
  const [ratings, setRatings] = useState<RatingMap>(initialRatings ?? {});
  const [mergedBrands, setMergedBrands] = useState<Brand[]>(initialBrands ?? WHISKEY_DATA);
  const [communityCount, setCommunityCount] = useState(initialCommunityCount ?? 0);
  const theme = useTheme();

  // ── Auth state ────────────────────────────────────────────────────────────
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [showUserMenu, setShowUserMenu] = useState(false);

  // ── Filtering state ───────────────────────────────────────────────────────
  const [showDiscontinued, setShowDiscontinued] = useState(true);

  // ── Wide-screen detection ─────────────────────────────────────────────────
  // CSS decides which layout is visible (phone list below md, explorer from md
  // up), so nothing jumps after hydration. This flag only decides whether the
  // bubble chart is worth mounting; it stays null until the browser reports.
  const [isWide, setIsWide] = useState<boolean | null>(null);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    setIsWide(mq.matches);
    const fn = (e: MediaQueryListEvent) => setIsWide(e.matches);
    mq.addEventListener("change", fn);
    return () => mq.removeEventListener("change", fn);
  }, []);

  // ── Deep link: /?q=eagle+rare opens the explorer already filtered ─────────
  // (bottle pages link here so "Rate it in the Explorer" lands on the bottle).
  useEffect(() => {
    // The URL can only be read after hydration (the server render has no
    // query string to work from), so this has to be an effect.
    const q = new URLSearchParams(window.location.search).get("q");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (q) setSearchQuery(q.slice(0, 80));
  }, []);

  // ── Switching view ────────────────────────────────────────────────────────
  // The value map starts its bubbles where the clusters left them, so the
  // switch reads as the same bottles travelling to new places.
  const chartRef = useRef<HTMLDivElement>(null);
  const [travelFrom, setTravelFrom] = useState<BubblePositions | null>(null);
  const handleViewChange = useCallback((next: ViewMode) => {
    setTravelFrom(next === "value" && chartRef.current ? captureBubblePositions(chartRef.current) : null);
    setViewMode(next);
    // A zoomed-in distillery only exists in the clusters.
    setSelectedGroup(null);
  }, []);

  const colorMode: ScaleColorMode = colorChoice === "auto" ? AUTO_COLOR[viewMode].mode : colorChoice;

  const handleGroupModeChange = useCallback((mode: GroupMode) => {
    setGroupMode(mode);
    // A selected distillery means nothing in the other views.
    setSelectedGroup(null);
  }, []);

  // ── Derived display data ──────────────────────────────────────────────────
  const displayBrands = useMemo((): Brand[] => {
    // Strip discontinued bottles if the toggle is off
    const base = showDiscontinued
      ? mergedBrands
      : mergedBrands.map((b) => ({
          ...b,
          subBrands: b.subBrands.map((sb) => ({
            ...sb,
            bottles: sb.bottles.filter((bt) => bt.availability !== "discontinued"),
          })),
        }));

    return base;
  }, [mergedBrands, showDiscontinued]);

  // The Top Rated list follows the budget and rating band set on the value
  // map. The other views have neither control, so there the list covers
  // every bottle.
  const budgetActive = viewMode === "value" && !isAnyRange(priceRange);
  const bandActive = viewMode === "value" && !isAnyRange(ratingRange);
  const leaderboardBrands = useMemo((): Brand[] => {
    if (!budgetActive && !bandActive) return displayBrands;
    return displayBrands.map((b) => ({
      ...b,
      subBrands: b.subBrands.map((sb) => ({
        ...sb,
        bottles: sb.bottles.filter((bt) => {
          if (budgetActive && !inRange(bt.price, priceRange)) return false;
          const avg = ratings[bt.id]?.avg;
          return !bandActive || (avg !== undefined && inRange(avg, ratingRange));
        }),
      })),
    }));
  }, [displayBrands, budgetActive, bandActive, priceRange, ratingRange, ratings]);
  const leaderboardScope = [
    budgetActive ? priceRangeLabel(priceRange) : null,
    bandActive ? `rated ${ratingRangeLabel(ratingRange).toLowerCase()}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  // ── Stats for current view ────────────────────────────────────────────────
  const viewStats = useMemo(() => {
    const bottles = displayBrands.reduce(
      (s, b) => s + b.subBrands.reduce((ss, sb) => ss + sb.bottles.length, 0),
      0
    );
    const subBrands = displayBrands.reduce((s, b) => s + b.subBrands.length, 0);
    const distilleries = displayBrands.length;
    return { bottles, subBrands, distilleries };
  }, [displayBrands]);

  // ── Distillery color map (stable, alphabetically sorted) ──────────────────
  const distilleryColors = useMemo(
    () => buildDistilleryColors(displayBrands),
    [displayBrands]
  );

  // Prices on the chart — the price colour scale and its legend rank against these.
  const prices = useMemo(
    () => displayBrands.flatMap((b) => b.subBrands.flatMap((sb) => sb.bottles.map((bt) => bt.price))),
    [displayBrands]
  );

  // Where the rated bottles on the chart actually sit, so rating colour is
  // spread across that range instead of the mostly empty 1–10 scale.
  const ratingDomain = useMemo(
    () =>
      ratingColorDomain(
        displayBrands.flatMap((b) => b.subBrands.flatMap((sb) => sb.bottles.map((bt) => ratings[bt.id]?.avg ?? 0)))
      ),
    [displayBrands, ratings]
  );

  // ── Opening a bottle ──────────────────────────────────────────────────────
  // Anyone can open a bottle's details; only rating it needs an account.
  const openBottleById = useCallback(
    (id: string) => {
      for (const brand of mergedBrands) {
        for (const sub of brand.subBrands) {
          const bottle = sub.bottles.find((bt) => bt.id === id);
          if (!bottle) continue;
          setSelectedBottle({
            id: bottle.id,
            name: bottle.name,
            brandId: brand.id,
            brandName: brand.name,
            price: bottle.price,
            abv: bottle.abv,
            age: bottle.age,
            rarity: bottle.rarity,
            description: bottle.description,
          });
          return;
        }
      }
    },
    [mergedBrands]
  );
  const closeBottle = useCallback(() => setSelectedBottle(null), []);

  // ── Data loading ──────────────────────────────────────────────────────────
  // Public reads now go through a dedicated anonymous Supabase client that
  // never carries a session token.  This sidesteps the PostgREST 401 that
  // occurred when an expired JWT was sent on a table with `using (true)` RLS.
  const loadData = useCallback(async () => {
    try {
      const [ratingsData, approvedSubs, catalogData] = await Promise.all([
        fetchAllAverageRatings(),
        fetchApprovedSubmissions(),
        fetchCatalog(),
      ]);

      // Keep the current object when nothing changed (or the fetch came back
      // empty), so the chart isn't rebuilt for identical numbers.
      setRatings((prev) =>
        Object.keys(ratingsData).length === 0 || sameRatings(prev, ratingsData) ? prev : ratingsData
      );

      // Supabase catalog merged with the static catalog — see mergeCatalog().
      const baseData = mergeCatalog(catalogData);

      if (approvedSubs.length > 0) {
        const merged = mergeApprovedSubmissions(baseData, approvedSubs);
        setMergedBrands(merged);
        setCommunityCount(approvedSubs.filter((s) => s.type === "bottle").length);
      } else {
        setMergedBrands(baseData);
      }
    } catch {
      // Gracefully degrade without Supabase
    }
  }, []);

  useEffect(() => {
    // Load data immediately — the anon client never sends a JWT, so
    // this always succeeds regardless of auth state.
    loadData();

    const supabase = getAuthClient();
    if (!supabase) return;

    // onAuthStateChange tracks who is signed in — it does NOT drive data loading
    // (that's handled by the loadData() call above and the SIGNED_IN / TOKEN_REFRESHED
    // cases below). Keeping INITIAL_SESSION out of here avoids a duplicate
    // loadData() call that could race with the one above.
    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      const u = session?.user ?? null;
      setUser(u);
      if (u) {
        const p = await fetchProfile(u.id);
        setProfile(p);
      } else {
        setProfile(null);
      }
      // Reload data after an explicit sign-in or a token refresh so the
      // freshly-authenticated requests pick up any user-specific data.
      if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED") {
        loadData();
      }
    });

    return () => subscription.unsubscribe();
  }, [loadData]);

  return (
    <main
      className="flex flex-col"
      style={{ background: "var(--bg)", color: "var(--ink)" }}
    >
      {/* Header — sticky so it stays visible when scrolling into sections */}
      <header
        className="sticky top-0 z-40 px-4 sm:px-6 h-[52px] flex items-center gap-4 flex-shrink-0"
        style={{
          borderBottom: "1px solid rgb(var(--ink-rgb) / 0.12)",
          background: "rgb(var(--bg-rgb) / 0.94)",
          backdropFilter: "blur(8px)",
        }}
      >
        <Logo />

        {/* Live stats + one-liner — desktop only */}
        <div className="hidden md:flex items-center gap-3 min-w-0">
          <div className="flex items-center gap-2 text-[13px] flex-shrink-0">
            <Link href="/brands" style={{ color: "var(--ink-muted)" }} className="hover:opacity-80 transition-opacity">
              <span className="font-semibold" style={{ color: "var(--ink)" }}>{viewStats.distilleries}</span>
              {" "}distilleries
            </Link>
            <span style={{ color: "rgb(var(--ink-rgb) / 0.2)" }}>·</span>
            <span style={{ color: "var(--ink-muted)" }}>
              <span className="font-semibold" style={{ color: "var(--ink)" }}>{viewStats.bottles}</span>
              {" "}bottles
            </span>
            {Object.keys(ratings).length > 0 && (
              <>
                <span style={{ color: "rgb(var(--ink-rgb) / 0.2)" }}>·</span>
                <span style={{ color: "var(--ink-muted)" }}>
                  <span className="font-semibold" style={{ color: "var(--ink)" }}>{Object.keys(ratings).length}</span>
                  {" "}rated
                </span>
              </>
            )}
          </div>
          <span className="text-[13px] hidden lg:block truncate" style={{ color: "var(--ink-muted)", fontStyle: "italic" }}>
            Community-driven American whiskey catalog · No paid rankings
          </span>
        </div>

        <div className="ml-auto flex items-center gap-3">
          {/* A phone's header has no room for it; the bottle list links there instead. */}
          {hasReviews && (
            <Link href="/reviews" className="cc-link text-[13px] mr-1 hidden sm:inline" style={{ textDecoration: "none" }}>
              Reviews
            </Link>
          )}
          <ThemeToggle />

          {/* Auth control */}
          {user ? (
            <div className="relative">
              <button
                onClick={() => setShowUserMenu((v) => !v)}
                className="w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold transition-all"
                style={{
                  background: (profile?.avatarUrl ?? user.user_metadata?.avatar_url) ? "transparent" : "rgb(var(--ink-rgb) / 0.08)",
                  border: "1px solid rgb(var(--ink-rgb) / 0.25)",
                  color: "var(--ink)",
                  overflow: "hidden",
                }}
                title={profile?.displayName ?? user.email ?? "Account"}
              >
                {(profile?.avatarUrl ?? (user.user_metadata?.avatar_url as string | undefined)) ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={profile?.avatarUrl ?? (user.user_metadata?.avatar_url as string)}
                    alt="avatar"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  (profile?.displayName ?? user.email ?? "?")[0].toUpperCase()
                )}
              </button>
              {showUserMenu && (
                <div
                  className="absolute right-0 top-10 w-44 rounded-sm py-2 z-50"
                  style={{
                    background: "rgb(var(--panel-rgb) / 0.97)",
                    border: "1px solid rgb(var(--ink-rgb) / 0.15)",
                    boxShadow: "2px 4px 16px rgba(0,0,0,0.12)",
                  }}
                >
                  <div className="px-4 py-2 border-b" style={{ borderColor: "rgb(var(--ink-rgb) / 0.08)" }}>
                    <p className="text-xs font-semibold truncate" style={{ color: "var(--ink)" }}>
                      {profile?.displayName ?? user.email}
                    </p>
                    {profile?.displayName && (
                      <p className="text-xs truncate" style={{ color: "rgb(var(--ink-rgb) / 0.6)" }}>{user.email}</p>
                    )}
                  </div>
                  <button
                    onClick={() => { setShowUserMenu(false); setShowAuth(true); }}
                    className="w-full text-left px-4 py-2 text-sm transition-colors"
                    style={{ color: "rgb(var(--ink-rgb) / 0.6)" }}
                    onMouseEnter={(e) => (e.currentTarget.style.color = "var(--ink)")}
                    onMouseLeave={(e) => (e.currentTarget.style.color = "rgb(var(--ink-rgb) / 0.6)")}
                  >
                    Edit Profile
                  </button>
                  <button
                    onClick={() => {
                      setShowUserMenu(false);
                      setUser(null);
                      setProfile(null);
                      signOut().catch(() => {});
                    }}
                    className="w-full text-left px-4 py-2 text-sm transition-colors"
                    style={{ color: "rgb(var(--danger-rgb) / 0.7)" }}
                    onMouseEnter={(e) => (e.currentTarget.style.color = "rgb(var(--danger-rgb) / 1)")}
                    onMouseLeave={(e) => (e.currentTarget.style.color = "rgb(var(--danger-rgb) / 0.7)")}
                  >
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button
              onClick={() => setShowAuth(true)}
              className="cc-choice"
            >
              Sign in
            </button>
          )}
        </div>
      </header>

      {/* ── Phones: a searchable list of every bottle ── */}
      <div className="md:hidden" style={{ minHeight: "calc(100vh - 52px)" }}>
        <MobileBottleList
          brands={displayBrands}
          ratings={ratings}
          searchQuery={searchQuery}
          onSearchChange={(q) => { setSearchQuery(q); setSelectedGroup(null); }}
          onSelect={openBottleById}
          hasReviews={hasReviews}
        />
      </div>

      {/* ── Wider screens: leaderboard + bubble chart + sidebar ──
          Deliberately a little short of one viewport: the section links and the
          first line of the page below stay visible at the bottom of the screen,
          so it is obvious there is more to scroll to. */}
      <div className="hidden md:flex" style={{ height: "max(520px, calc(100vh - 52px - 100px))" }}>
            {/* Left leaderboard panel */}
            <div className="w-60 flex-shrink-0 hidden lg:block">
              <TopRatedLeaderboard
                brands={leaderboardBrands}
                budgetLabel={leaderboardScope || undefined}
                ratings={ratings}
                searchQuery={searchQuery}
                groupMode={groupMode}
                selectedGroup={selectedGroup}
                onSelect={openBottleById}
              />
            </div>

            {/* Visualization */}
            <div ref={chartRef} className="flex-1 relative min-h-0 min-w-0">
              {isWide && viewMode === "value" && (
                <ValueMap
                  brands={displayBrands}
                  ratings={ratings}
                  theme={theme}
                  colorMode={colorMode}
                  ratingDomain={ratingDomain}
                  groupMode={groupMode}
                  searchQuery={searchQuery}
                  priceRange={priceRange}
                  onPriceRangeChange={setPriceRange}
                  ratingRange={ratingRange}
                  onRatingRangeChange={setRatingRange}
                  onBottleClick={openBottleById}
                  from={travelFrom}
                />
              )}
              {isWide && viewMode === "treemap" && (
                <VoronoiTreemap
                  brands={displayBrands}
                  ratings={ratings}
                  theme={theme}
                  colorMode={colorMode}
                  ratingDomain={ratingDomain}
                  groupMode={groupMode}
                  sizeMode={sizeMode}
                  searchQuery={searchQuery}
                  onBottleClick={openBottleById}
                />
              )}
              {isWide && viewMode === "clusters" && (
                <BubbleChart
                  brands={displayBrands}
                  colorMode={colorMode}
                  ratingDomain={ratingDomain}
                  groupMode={groupMode}
                  sizeMode={sizeMode}
                  onBottleClick={(node) => openBottleById(node.id)}
                  ratings={ratings}
                  theme={theme}
                  searchQuery={searchQuery}
                  distilleryColors={distilleryColors}
                  selectedGroup={selectedGroup}
                  onLabelClick={(key) => {
                    setSelectedGroup(key);
                    // Clear text search when a label filter is activated
                    if (key) setSearchQuery("");
                  }}
                />
              )}

              {/* Submit a Bottle — top-right overlay */}
              <button
                onClick={() => { if (!user) { setShowAuth(true); return; } setShowSubmit(true); }}
                className="cc-action absolute top-4 right-4 z-10"
              >
                Submit a bottle
              </button>

              {/* Availability toggle — bottom-left overlay */}
              <div
                className="absolute bottom-4 left-5 z-10 flex items-center gap-2"
              >
                <span className="cc-mono-label flex-shrink-0">Show</span>
                <div className="cc-segments" style={{ background: "rgb(var(--bg-rgb) / 0.9)" }}>
                  {([{ label: "All", value: true }, { label: "Current", value: false }]).map(({ label, value }) => (
                    <button
                      key={label}
                      type="button"
                      className="cc-choice"
                      style={{ padding: "6px 12px" }}
                      aria-pressed={showDiscontinued === value}
                      onClick={() => setShowDiscontinued(value)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Search — top-left overlay */}
              <div
                className="absolute top-4 left-5 z-10"
                style={{ width: "220px" }}
              >
                <div className="relative">
                  {/* Search icon */}
                  <svg
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    width="14" height="14" viewBox="0 0 16 16" fill="none"
                    style={{ color: searchQuery ? "rgb(var(--ink-rgb) / 0.6)" : "rgb(var(--ink-rgb) / 0.28)" }}
                  >
                    <circle cx="6.5" cy="6.5" r="5" stroke="currentColor" strokeWidth="1.5"/>
                    <path d="M10.5 10.5L14 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
                  </svg>
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => { setSearchQuery(e.target.value); setSelectedGroup(null); }}
                    placeholder="Search bottles, brands…"
                    className="search-input w-full pl-9 pr-9 py-2.5 text-sm outline-none"
                    style={{
                      background: "rgb(var(--panel-rgb) / 0.94)",
                      backdropFilter: "blur(12px)",
                      border: searchQuery
                        ? "1px solid rgb(var(--ink-rgb) / 0.55)"
                        : "1px solid rgb(var(--ink-rgb) / 0.22)",
                      color: "var(--ink)",
                    }}
                  />
                  {searchQuery && (
                    <button
                      onClick={() => setSearchQuery("")}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs leading-none"
                      style={{ color: "rgb(var(--ink-rgb) / 0.6)" }}
                    >✕</button>
                  )}
                </div>
              </div>
            </div>

            {/* Sidebar */}
            <aside
              className="w-60 flex-shrink-0 p-4 flex flex-col gap-5 overflow-y-auto"
              style={{ borderLeft: "1px solid rgb(var(--ink-rgb) / 0.1)" }}
            >
          <ViewControl viewMode={viewMode} onChange={handleViewChange} />

          {/* Each control says what it does in the view that is showing. */}
          <GroupControl
            groupMode={groupMode}
            onChange={handleGroupModeChange}
            label={viewMode === "value" ? "Highlight by" : "Group by"}
            hint={
              viewMode === "value"
                ? "Bottles keep their place on the map. Point at one to light up the rest of its group."
                : undefined
            }
          />

          {/* Size By */}
          <div>
            <p className="cc-mono-label mb-2">Size by</p>
            {viewMode === "value" ? (
              <>
                {/* The value map sizes bubbles its own way; there is nothing to pick. */}
                <div className="cc-fixed" role="note" aria-label="Size is set by this view: number of ratings">
                  <span>Number of ratings</span>
                  <span className="cc-fixed-tag">Fixed</span>
                </div>
                <p className="cc-serif text-[12px] mt-2 leading-snug" style={{ color: "var(--ink-muted)", fontStyle: "italic" }}>
                  Set by this view: a bigger bubble has more ratings behind it. Hollow ones have fewer than five.
                </p>
              </>
            ) : (
              <div className="cc-segments">
                {(["price", "rating", "uniform"] as BubbleSizeMode[]).map((m) => (
                  <button key={m} type="button" className="cc-choice" aria-pressed={sizeMode === m} onClick={() => setSizeMode(m)}>
                    {m === "price" ? "Price" : m === "rating" ? "Rating" : "Equal"}
                  </button>
                ))}
              </div>
            )}
          </div>

          <ColorLegend
            choice={colorChoice}
            colorMode={colorMode}
            onChange={setColorChoice}
            autoNote={AUTO_COLOR[viewMode].note}
            axisNote={viewMode === "value" ? VALUE_MAP_AXIS_NOTE[colorMode] : undefined}
            ratingDomain={ratingDomain}
            prices={prices}
            theme={theme}
          />

          {/* Stats */}
          <div className="pt-4" style={{ borderTop: "1px solid rgb(var(--ink-rgb) / 0.12)" }}>
            <p className="cc-mono-label mb-3">Collection</p>
            <div className="space-y-1.5 text-sm">
              {[
                ["Distilleries", viewStats.distilleries],
                ["Sub-brands", viewStats.subBrands],
                ["Bottles", viewStats.bottles],
                ["Rated", Object.keys(ratings).length],
              ].map(([label, val]) => (
                <div key={String(label)} className="flex justify-between">
                  <span style={{ color: "rgb(var(--ink-rgb) / 0.6)" }}>{label}</span>
                  <span className="font-semibold" style={{ color: "var(--ink)" }}>{val}</span>
                </div>
              ))}
              {communityCount > 0 && (
                <div
                  className="flex justify-between pt-1"
                  style={{ borderTop: "1px solid rgb(var(--community-rgb) / 0.15)" }}
                >
                  <span className="text-xs" style={{ color: "rgb(var(--community-rgb) / 0.8)" }}>Community</span>
                  <span className="font-semibold text-xs" style={{ color: "rgb(var(--community-rgb) / 0.8)" }}>+{communityCount}</span>
                </div>
              )}
            </div>
          </div>


          {/* Legend key */}
          <div className="space-y-1.5 px-1">
            <div className="flex items-center gap-2 text-xs" style={{ color: "rgb(var(--ink-rgb) / 0.6)" }}>
              <svg width="16" height="10" className="flex-shrink-0">
                <rect
                  x="0" y="0" width="16" height="10" rx="1"
                  fill="none" stroke="rgb(var(--community-rgb) / 0.5)" strokeWidth="1.5" strokeDasharray="4,2"
                />
              </svg>
              <span>Community entry</span>
            </div>
            <div className="flex items-center gap-2 text-xs" style={{ color: "rgb(var(--ink-rgb) / 0.6)" }}>
              <span
                className="font-mono text-[11px] px-1 rounded-sm flex-shrink-0"
                style={{ background: "rgb(var(--ink-rgb) / 0.07)", color: "rgb(var(--ink-rgb) / 0.65)", border: "1px solid rgb(var(--ink-rgb) / 0.15)" }}
              >
                NDP
              </span>
              <span>Non-Distilling Producer</span>
            </div>
          </div>
        </aside>
      </div>

      {/* Server-rendered catalog directory + footer (crawlable) */}
      {children}

      {/* Bottle details — open to everyone; the rating form inside needs sign-in */}
      {selectedBottle && (
        <RatingModal
          bottle={selectedBottle}
          onClose={closeBottle}
          onRatingSubmitted={loadData}
          onFlag={
            user
              ? () => {
                  setFlaggedBottle({ id: selectedBottle.id, name: selectedBottle.name });
                  setSelectedBottle(null);
                }
              : undefined
          }
          userId={user?.id}
          onSignIn={() => setShowAuth(true)}
        />
      )}

      {/* Submission Modal */}
      {showSubmit && <SubmissionModal onClose={() => setShowSubmit(false)} userId={user?.id} />}

      {/* Auth Modal */}
      {showAuth && (
        <AuthModal
          onSuccess={() => { setShowAuth(false); }}
          onClose={() => setShowAuth(false)}
        />
      )}

      {/* Flag / Report Error Modal */}
      {flaggedBottle && (
        <FlagModal
          bottle={flaggedBottle}
          onClose={() => setFlaggedBottle(null)}
        />
      )}
    </main>
  );
}

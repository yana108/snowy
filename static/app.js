(function () {
  "use strict";

  const IS_LOCAL_HOST = ["127.0.0.1", "localhost"].includes(window.location.hostname);
  const STATIC_OVERLAY_KEY = "snowy_static_overlay_v1";
  const GACHA_STORAGE_KEY = "snowy_gacha_v1";
  const WRAPPED_STICKERS_KEY = "snowy_wrapped_stickers_v1";
  const WRAPPED_BOOPED_KEY = "snowy_wrapped_booped_v1";
  const WRAPPED_VOTES_KEY = "snowy_wrapped_votes_v1";

  function loadJsonStorage(key, fallback) {
    try {
      const parsed = JSON.parse(localStorage.getItem(key) || "null");
      return parsed ?? fallback;
    } catch {
      return fallback;
    }
  }

  function saveJsonStorage(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch {}
  }

  function loadGachaUnlocked() {
    const arr = loadJsonStorage(GACHA_STORAGE_KEY, []);
    return Array.isArray(arr) ? arr : [];
  }

  function saveGachaUnlocked(ids) {
    saveJsonStorage(GACHA_STORAGE_KEY, ids);
  }

  function loadWrappedStickers() {
    const obj = loadJsonStorage(WRAPPED_STICKERS_KEY, {});
    return obj && typeof obj === "object" && !Array.isArray(obj) ? obj : {};
  }

  function loadWrappedBooped() {
    const arr = loadJsonStorage(WRAPPED_BOOPED_KEY, []);
    return Array.isArray(arr) ? arr : [];
  }

  function loadWrappedVotes() {
    const obj = loadJsonStorage(WRAPPED_VOTES_KEY, null);
    if (obj && typeof obj.vogue === "number" && typeof obj.zoomies === "number") return obj;
    return { vogue: 12, zoomies: 15 };
  }

  const state = {
    data: null,
    staticMode: !IS_LOCAL_HOST,
    outingFilter: "all",
    outingSearch: "",
    outingLimit: 12,
    selfieFilter: "all",
    selectedSpot: null,
    arena: null,
    lightboxItems: [],
    lightboxIndex: 0,
    wrappedYear: "2026",
    wrappedProgress: 0,
    wrappedAnimRaf: null,
    wrappedMode: "story",
    wrappedVibeOn: false,
    wrappedAudioCtx: null,
    wrappedStamp: null,
    wrappedStickers: loadWrappedStickers(),
    wrappedBooped: loadWrappedBooped(),
    wrappedSeasonFilter: null,
    wrappedVotes: loadWrappedVotes(),
    wrappedReceiptStamped: false,
    wrappedPassportStamped: false,
    wrappedTilt: { tx: 2.5, ty: 0, px: 0, py: 0, cx: 2.5, cy: 0, cpx: 0, cpy: 0, raf: null },
    wrappedDrag: { active: false, startX: 0, startY: 0, startP: 0, suppressUntil: 0 },
    plTab: "grow",
    plGrowView: "timelapse",
    plGrowIdx: 0,
    plGrowPlaying: false,
    plGrowTimer: null,
    plGrowSpeed: 380,
    plGrowPreloaded: false,
    plCompareL: 0,
    plCompareR: -1,
    plCompareSlot: "A",
    plCompareSplit: 50,
    plGachaCurrent: null,
    plGachaSpinning: false,
    plGachaUnlocked: loadGachaUnlocked(),
    plGameMode: "age",
    plGameRound: 0,
    plGameScore: 0,
    plGameStreak: 0,
    plGameAnswered: false,
    plGameGuessAge: 14,
    plGamePickedBreed: null,
    plGameDeck: [],
  };

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  function assetUrl(src) {
    if (!src) return "";
    const s = String(src);
    if (s.startsWith("http://") || s.startsWith("https://") || s.startsWith("./") || s.startsWith("data:")) return s;
    return s.startsWith("/") ? `.${s}` : `./${s}`;
  }

  function loadStaticOverlay() {
    try {
      return JSON.parse(localStorage.getItem(STATIC_OVERLAY_KEY) || "null") || { extraGraveyard: [], customStories: [], outingNotes: {} };
    } catch {
      return { extraGraveyard: [], customStories: [], outingNotes: {} };
    }
  }

  function saveStaticOverlay(ov) {
    try {
      localStorage.setItem(STATIC_OVERLAY_KEY, JSON.stringify(ov));
    } catch {}
  }

  function applyStaticOverlay(data) {
    const ov = loadStaticOverlay();
    if (ov.extraGraveyard.length && data.gigwi) {
      data.gigwi.total_destroyed = (data.gigwi.total_destroyed || 0) + ov.extraGraveyard.length;
      data.gigwi.graveyard = [...ov.extraGraveyard, ...(data.gigwi.graveyard || [])];
    }
    if (ov.outingNotes && data.outings) {
      for (const o of data.outings) {
        const note = ov.outingNotes[o.id];
        if (note) {
          o.story = note.note || "";
          o.mood = note.mood || "";
          o.gigwi_broken = !!note.gigwi_broken;
        }
      }
    }
    if (ov.customStories.length && data.outings) {
      data.outings = [...ov.customStories, ...data.outings];
    }
    return data;
  }

  function recordStaticToyDestroyed(toyType, colorway, source = "arena", lifespanDays = null, cause = "") {
    const num = (state.data?.gigwi?.total_destroyed ?? 0) + 1;
    const labelMap = { ball: "Ball", frisbee: "Sky-Blue Frisbee", ring: "Plastic Ring" };
    const defaultCause =
      source === "arena"
        ? toyType === "ring"
          ? "Chewed through mid-ring-toss in the Play Yard"
          : toyType === "frisbee"
          ? "Retired during a heroic frisbee leap"
          : "Popped live in Snowy's interactive Play Yard!"
        : "Bravely chewed through on duty";
    const entry = {
      id: `local-toy-${Date.now()}`,
      name: `${labelMap[toyType] || "Toy"} #${num}`,
      toy_type: toyType,
      colorway,
      date: new Date().toISOString().slice(0, 10),
      lifespan_days: lifespanDays,
      cause: cause || defaultCause,
      source,
    };
    const ov = loadStaticOverlay();
    ov.extraGraveyard.unshift(entry);
    saveStaticOverlay(ov);
    if (state.data && state.data.gigwi) {
      state.data.gigwi.total_destroyed = num;
      state.data.gigwi.graveyard = [entry, ...(state.data.gigwi.graveyard || [])];
    }
    return state.data.gigwi;
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function computeSnowyAge() {
    const birth = new Date("2024-04-25T00:00:00");
    const now = new Date();
    let years = now.getFullYear() - birth.getFullYear();
    let months = now.getMonth() - birth.getMonth();
    if (now.getDate() < birth.getDate()) months -= 1;
    if (months < 0) {
      years -= 1;
      months += 12;
    }
    return `${years}Y ${months}M`;
  }

  function displayPlace(obj) {
    // Prefer natural English place label when available, keeping names crisp
    const en = obj.en_place || obj.en || "";
    const zh = obj.zh_place || obj.zh || "";
    if (en === "Unlocated Moment" || zh === "未记录定位") return "Cozy Snap";
    if (en && en !== "Field Note · Manual Log" && en !== "Chat Field Note") return en;
    return zh || "Out & About";
  }

  function jumpToJournalSearch(query) {
    state.outingFilter = "all";
    state.outingLimit = 12;
    state.outingSearch = query;
    const input = $("#outing-search");
    if (input) input.value = query;
    $$("#outing-filters .pill").forEach((p) => p.classList.toggle("active", p.dataset.filter === "all"));
    renderOutings();
    $("#outings")?.scrollIntoView({ behavior: "smooth" });
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = $("#toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
  }

  function renderLightboxCurrent() {
    const items = state.lightboxItems;
    if (!items.length) return;
    const idx = ((state.lightboxIndex % items.length) + items.length) % items.length;
    state.lightboxIndex = idx;
    const cur = items[idx];
    $("#lightbox-img").src = assetUrl(cur.src);
    $("#lightbox-caption").textContent = cur.caption || "";
    const multi = items.length > 1;
    $("#lightbox-prev").style.display = multi ? "inline-flex" : "none";
    $("#lightbox-next").style.display = multi ? "inline-flex" : "none";
    const counter = $("#lightbox-counter");
    if (counter) {
      counter.style.display = multi ? "inline-block" : "none";
      counter.textContent = `${idx + 1} / ${items.length}`;
    }
  }

  function openLightbox(src, caption, items = null, startIndex = 0) {
    if (Array.isArray(items) && items.length) {
      state.lightboxItems = items;
      state.lightboxIndex = startIndex;
    } else {
      state.lightboxItems = [{ src, caption }];
      state.lightboxIndex = 0;
    }
    renderLightboxCurrent();
    $("#lightbox").classList.add("open");
  }

  function stepLightbox(delta) {
    if (!$("#lightbox").classList.contains("open") || state.lightboxItems.length <= 1) return;
    state.lightboxIndex = (state.lightboxIndex + delta + state.lightboxItems.length) % state.lightboxItems.length;
    renderLightboxCurrent();
  }

  function closeLightbox() {
    $("#lightbox").classList.remove("open");
  }

  async function apiJson(url, opts = {}) {
    const res = await fetch(url, {
      headers: { "Content-Type": "application/json" },
      ...opts,
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Request failed");
    return data;
  }

  function isHomePhoto(p) {
    return Boolean(p && p.zh_place && (p.zh_place === "Home" || String(p.zh_place).includes("家")));
  }

  function renderBackfillBanner() {
    const banner = $("#backfill-banner");
    if (!banner) return;
    const feed = state.data.daily_feed || {
      total_snowy_days: 0,
      published_days_count: 0,
    };
    const total = feed.total_snowy_days || 0;
    const pub = feed.published_days_count || 0;
    if (state.staticMode || !total) {
      banner.style.display = "none";
      return;
    }
    banner.style.display = "";
    const pct = Math.min(100, Math.round((pub / total) * 100));

    banner.innerHTML = `
      <div>
        <div style="font-size:13.5px; font-weight:700;">
          <strong>${pub}</strong> / ${total} days archived
        </div>
      </div>
      <div class="backfill-progress-wrap">
        <div class="backfill-bar"><div class="backfill-fill" style="width:${pct}%"></div></div>
        <span style="font-family:var(--font-mono); font-size:12px; font-weight:700;">${pct}%</span>
      </div>
    `;
  }

  function renderStats() {
    const { stats, wrapped } = state.data;
    const c = stats.counts || {};
    const share2026 = wrapped?.years?.["2026"]?.takeover?.share_pct;
    const heroShareEl = $("#hero-wrapped-share");
    if (heroShareEl && share2026 != null) heroShareEl.textContent = `${share2026}%`;
    const syncEl = $("#sync-status-label");
    if (syncEl) syncEl.textContent = `Synced ${stats.synced_at || "now"}`;
    const ageEl = $("#snowy-age-label");
    if (ageEl) ageEl.textContent = computeSnowyAge();

    const allTak = wrapped?.years?.all?.takeover;
    const totalHours = allTak ? (allTak.video_minutes / 60).toFixed(1) : ((c.videos || 0) * 0.3 / 60).toFixed(1);
    const totalMovies = allTak ? allTak.movies_equiv : "2.5";

    const cards = [
      {
        num: (c.photos || 0).toLocaleString(),
        label: "Snowy Photos",
        sub: `+ ${c.videos || 0} videos · ${c.favorites || 0} favorites`,
        accent: false,
      },
      {
        num: (c.outings_logged || 0).toLocaleString(),
        label: "Adventures Logged",
        sub: `${c.unique_places || 0} real GPS spots unlocked`,
        accent: false,
      },
      {
        num: (c.yana_selfies || 0).toLocaleString(),
        label: "Yana × Snowy Selfies",
        sub: "Auto-detected co-appearances",
        accent: false,
      },
      {
        num: `${totalHours} hrs`,
        label: "Video Runtime",
        sub: `${c.videos || 0} clips · ≈ ${totalMovies} feature films`,
        accent: true,
      },
    ];

    $("#stats-grid").innerHTML = cards
      .map(
        (card) => `
      <div class="stat-card ${card.accent ? "accent" : ""}">
        <div class="stat-num">${escapeHtml(card.num)}</div>
        <div class="stat-label">${escapeHtml(card.label)}</div>
        <div class="stat-sub">${escapeHtml(card.sub)}</div>
      </div>`
      )
      .join("");

    // Highlights 8-card gallery
    const highlights = state.data.highlights || [];
    $("#highlights-strip").innerHTML = highlights
      .map(
        (h) => `
      <article class="hl-card" data-lightbox="${escapeHtml(assetUrl(h.src))}" data-caption="${escapeHtml(h.date + " — " + (h.en_caption || h.zh_caption))}">
        <img src="${escapeHtml(assetUrl(h.src))}" alt="${escapeHtml(h.en_caption || h.zh_caption)}" loading="lazy" />
        <div class="hl-caption">
          <strong>${escapeHtml(h.en_caption || h.zh_caption)}</strong>
          <span>${escapeHtml(h.date)}</span>
        </div>
      </article>`
      )
      .join("");

    // Monthly rhythm bar chart (clickable to jump to month in Journal!)
    const series = stats.monthly_series || [];
    const maxCount = Math.max(1, ...series.map((s) => s.count));
    $("#rhythm-bars").innerHTML = series
      .map((s) => {
        const pct = Math.max(6, Math.round((s.count / maxCount) * 100));
        return `<div class="rhythm-bar" data-jump-month="${escapeHtml(s.month)}" style="height:${pct}%" title="${escapeHtml(s.month)}: ${s.count} snaps — Click to view in Journal"></div>`;
      })
      .join("");
    if (series.length) {
      $("#rhythm-axis").innerHTML = `<span>${escapeHtml(series[0].month)}</span><span>${series.length} active months</span><span>${escapeHtml(series[series.length - 1].month)}</span>`;
    }

    // Top 4 named away-from-home spots summary (clickable to filter Journal)
    const topSpots = (stats.territory_spots || [])
      .filter((s) => s.category !== "home" && s.en !== "Shanghai Outing" && s.zh !== "上海外出散步")
      .slice(0, 4);
    $("#rhythm-top-places").innerHTML = `
      ${topSpots
        .map(
          (s) => `
        <div class="rhythm-place-row clickable" data-jump-place="${escapeHtml(displayPlace(s))}" role="button" tabindex="0">
          <strong>${escapeHtml(displayPlace(s))}</strong>
          <span>${s.visit_days}d · ${s.photo_count} →</span>
        </div>`
        )
        .join("")}
    `;

    // Behavioral analytics row
    const an = stats.analytics;
    if (an && $("#analytics-grid")) {
      const maxH = Math.max(1, ...(an.hourly_series || []).map((x) => x.count));
      const maxW = Math.max(1, ...(an.weekday_series || []).map((x) => x.count));
      $("#analytics-grid").innerHTML = `
        <article class="an-card">
          <div>
            <h4>Peak Hours · ${escapeHtml(an.peak_hour_label)}</h4>
          </div>
          <div>
            <div class="mini-bars">
              ${(an.hourly_series || [])
                .map((x) => {
                  const pct = Math.max(6, Math.round((x.count / maxH) * 100));
                  const peak = x.hour >= 15 && x.hour <= 17 ? "peak" : "";
                  return `<div class="mini-bar ${peak}" style="height:${pct}%" title="${x.hour}:00 (${x.count} snaps)"></div>`;
                })
                .join("")}
            </div>
            <div class="mini-axis"><span>00:00</span><span>08:00</span><span>16:00 ★</span><span>23:00</span></div>
          </div>
        </article>

        <article class="an-card">
          <div>
            <h4>Top Day · ${escapeHtml(an.peak_weekday)}</h4>
          </div>
          <div>
            <div class="mini-bars" style="gap:7px;">
              ${(an.weekday_series || [])
                .map((x, idx) => {
                  const pct = Math.max(10, Math.round((x.count / maxW) * 100));
                  const peak = idx >= 5 ? "peak" : "";
                  return `<div class="mini-bar ${peak}" style="height:${pct}%" title="${x.label}: ${x.count} snaps"></div>`;
                })
                .join("")}
            </div>
            <div class="mini-axis">${(an.weekday_series || []).map((x) => `<span>${escapeHtml(x.label)}</span>`).join("")}</div>
          </div>
        </article>

        <article class="an-card">
          <div>
            <h4>Milestones</h4>
          </div>
          <div class="milestone-list">
            <div class="milestone-item"><span>Birthday</span><strong>Apr 25, 2024</strong></div>
            <div class="milestone-item"><span>Camera days</span><strong>${an.unique_days} days</strong></div>
            <div class="milestone-item"><span>Longest streak</span><strong>${an.longest_streak_days} days</strong></div>
            <div class="milestone-item"><span>Biggest shoot</span><strong>${escapeHtml(an.biggest_day)} · ${an.biggest_day_count}</strong></div>
          </div>
        </article>
      `;
    }
  }

  function getUnifiedJournalEntries() {
    const outings = state.data.outings || [];
    const feedEntries = state.data.daily_feed?.entries || [];
    const noteMap = { ...(state.data.outing_notes || {}) };
    if (state.staticMode) {
      Object.assign(noteMap, loadStaticOverlay().outingNotes || {});
    }

    const outingDates = new Set(outings.map((o) => o.date));
    const dailyCards = [];

    for (const e of feedEntries) {
      if (!e.is_outing || !outingDates.has(e.date)) {
        const isOuting = Boolean(e.is_outing);
        const noteObj = noteMap[e.id];
        dailyCards.push({
          id: e.id,
          date: e.date,
          time_range: e.time_range || "",
          zh_place: isOuting ? e.zh_place : "Home",
          en_place: isOuting ? e.en_place : "Home",
          city: e.city || "Shanghai",
          category: isOuting ? e.category || "city" : "home",
          lat: isOuting ? e.lat : null,
          lon: isOuting ? e.lon : null,
          photo_count: e.raw_photo_count || (e.photos || []).length,
          has_selfie: Boolean(e.has_selfie),
          photos: e.photos || [],
          is_daily: true,
          source_mode: e.source_mode || "backfill",
          curation_note: e.curation_note || "",
          story: noteObj ? noteObj.note || "" : e.ai_caption || "",
          mood: noteObj ? noteObj.mood || "" : "",
          gigwi_broken: Boolean(noteObj && noteObj.gigwi_broken),
        });
      } else {
        const homePhotos = (e.photos || []).filter(isHomePhoto);
        if (homePhotos.length > 0) {
          const homeId = `${e.id}-home`;
          const noteObj = noteMap[homeId];
          const firstTime = homePhotos[0].time || "";
          const lastTime = homePhotos[homePhotos.length - 1].time || "";
          const timeRange = firstTime === lastTime ? firstTime : `${firstTime}–${lastTime}`;
          dailyCards.push({
            id: homeId,
            date: e.date,
            time_range: timeRange,
            zh_place: "Home",
            en_place: "Home",
            city: e.city || "Shanghai",
            category: "home",
            lat: null,
            lon: null,
            photo_count: homePhotos.length,
            has_selfie: homePhotos.some((p) => p.has_yana),
            photos: homePhotos,
            is_daily: true,
            source_mode: e.source_mode || "backfill",
            curation_note: e.curation_note || "",
            story: noteObj && noteObj.note !== undefined ? noteObj.note || "" : "Cozy evening back home.",
            mood: noteObj ? noteObj.mood || "" : "",
            gigwi_broken: Boolean(noteObj && noteObj.gigwi_broken),
          });
        }
      }
    }

    return [...outings, ...dailyCards].sort((a, b) => {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      const aHome = a.category === "home" ? 1 : 0;
      const bHome = b.category === "home" ? 1 : 0;
      return aHome - bHome;
    });
  }

  function getFilteredOutings() {
    const q = state.outingSearch.trim().toLowerCase();
    return getUnifiedJournalEntries().filter((o) => {
      if (state.outingFilter === "daily" && !(o.is_daily || o.category === "home")) return false;
      if (state.outingFilter === "park" && o.category !== "park") return false;
      if (state.outingFilter === "travel" && o.category !== "travel") return false;
      if (state.outingFilter === "selfie" && !o.has_selfie) return false;
      if (state.outingFilter === "story" && !o.story) return false;
      if (q) {
        const hay = `${o.date} ${o.zh_place} ${o.en_place} ${o.city} ${o.story || ""} ${o.mood || ""} ${o.curation_note || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function renderOutings() {
    const allEntries = getUnifiedJournalEntries();
    const filterCounts = {
      all: allEntries.length,
      daily: allEntries.filter((o) => o.is_daily || o.category === "home").length,
      park: allEntries.filter((o) => o.category === "park").length,
      travel: allEntries.filter((o) => o.category === "travel").length,
      selfie: allEntries.filter((o) => o.has_selfie).length,
      story: allEntries.filter((o) => Boolean(o.story)).length,
    };
    const pillLabels = {
      all: "All",
      daily: "Daily",
      park: "Parks",
      travel: "Trips",
      selfie: "Selfies",
    };
    $$("#outing-filters .pill").forEach((btn) => {
      const f = btn.dataset.filter;
      if (pillLabels[f] != null) {
        btn.innerHTML = `${pillLabels[f]} <span class="pill-cnt">${filterCounts[f] ?? 0}</span>`;
      }
    });

    const filtered = getFilteredOutings();
    const visible = filtered.slice(0, state.outingLimit);
    const grid = $("#outings-grid");

    const activeBar = $("#outing-active-filter");
    const qTrim = state.outingSearch.trim();
    if (activeBar) {
      if (qTrim) {
        activeBar.style.display = "flex";
        activeBar.innerHTML = `
          <span>Showing <strong>${filtered.length}</strong> entries matching “<strong>${escapeHtml(qTrim)}</strong>”</span>
          <button id="btn-clear-search" class="btn btn-sm btn-ghost" type="button">✕ Clear filter</button>
        `;
      } else {
        activeBar.style.display = "none";
      }
    }

    if (!visible.length) {
      grid.innerHTML = `<div style="grid-column:1/-1; padding:34px; text-align:center; background:var(--paper-soft); border:1.5px dashed var(--line-strong); border-radius:16px; color:var(--ink-muted);">No entries match that filter yet — try switching tags or click "+ Add Story".</div>`;
      $("#btn-load-more").style.display = "none";
      return;
    }

    grid.innerHTML = visible
      .map((o) => {
        const catTag =
          o.category === "home"
            ? `<span class="tag tag-home">Home</span>`
            : o.category === "travel"
            ? `<span class="tag tag-travel">Trip</span>`
            : o.category === "park"
            ? `<span class="tag tag-park">Park</span>`
            : `<span class="tag">Walk</span>`;
        const ballTag = o.gigwi_broken ? `<span class="tag tag-ball">Toy chewed</span>` : "";
        const moodTag = o.mood ? `<span class="tag">${escapeHtml(o.mood)}</span>` : "";
        const isHomeCard = o.category === "home";
        const gpsStr = !isHomeCard && o.lat && o.lon ? ` · ${o.lat.toFixed(3)}°N, ${o.lon.toFixed(3)}°E` : "";
        const placeTitle = isHomeCard ? "Home" : displayPlace(o);
        const photos = o.photos || [];
        const extraPhotos = o.photo_count && o.photo_count > photos.length ? o.photo_count - photos.length : 0;
        const photosHtml = photos.length
          ? `<div class="outing-photos count-${Math.min(photos.length, 4)}">
              ${photos
                .map((p, idx) => {
                  const picPlace = isHomeCard || isHomePhoto(p) ? "Home" : placeTitle;
                  const moreBadge = extraPhotos > 0 && idx === photos.length - 1 ? `<span class="photo-more-badge">+${extraPhotos}</span>` : "";
                  return `
                <button class="outing-photo-btn" type="button" data-lightbox="${escapeHtml(assetUrl(p.src))}" data-caption="${escapeHtml(o.date + " " + (p.time || "") + " · " + picPlace)}">
                  <img src="${escapeHtml(assetUrl(p.src))}" alt="${escapeHtml(picPlace)}" loading="lazy" />${moreBadge}
                </button>`;
                })
                .join("")}
            </div>`
          : "";
        const curationHtml = o.curation_note
          ? `<div class="curation-note">✨ ${escapeHtml(o.curation_note)}</div>`
          : "";

        return `
        <article class="outing-card" data-outing-id="${escapeHtml(o.id)}">
          <div class="outing-head">
            <div>
              <div class="outing-date">${escapeHtml(o.date)} · ${escapeHtml(o.time_range || "")}${escapeHtml(gpsStr)}</div>
              <h3 class="outing-place">${escapeHtml(placeTitle)}</h3>
              <div class="outing-en">${escapeHtml(o.city || "Shanghai")} ${o.photo_count ? `· ${o.photo_count} photos` : "· Story"}</div>
            </div>
            <div class="outing-tags">
              ${catTag}${moodTag}${ballTag}
            </div>
          </div>

          ${photosHtml}
          ${curationHtml}

          <div class="story-box ${o.story ? "has-story" : "empty-story"}">
            ${
              o.story
                ? `<div class="story-display">
                    <div class="story-text">${escapeHtml(o.story)}</div>
                    <button class="btn btn-sm btn-ghost btn-edit-story" type="button" data-id="${escapeHtml(o.id)}">Edit</button>
                  </div>`
                : `<div class="story-display empty">
                    <button class="btn-note-quiet btn-edit-story" type="button" data-id="${escapeHtml(o.id)}">+ Note</button>
                  </div>`
            }

            <div class="story-editor" data-editor-for="${escapeHtml(o.id)}">
              <textarea placeholder="What happened on this outing? New dog friends, silly ball chases, or a ring-stacking record...">${escapeHtml(o.story || "")}</textarea>
              <div class="story-editor-bar">
                <div class="story-meta-row">
                  <select class="story-mood-select">
                    <option value="" ${!o.mood ? "selected" : ""}>Vibe tag</option>
                    <option value="Ball Crazy" ${o.mood === "Ball Crazy" ? "selected" : ""}>Ball Crazy</option>
                    <option value="Pure Joy" ${o.mood === "Pure Joy" ? "selected" : ""}>Pure Joy</option>
                    <option value="Social Butterfly" ${o.mood === "Social Butterfly" ? "selected" : ""}>Social Butterfly</option>
                    <option value="No Take Only Throw" ${o.mood === "No Take Only Throw" ? "selected" : ""}>No Take Only Throw</option>
                    <option value="Ring Master" ${o.mood === "Ring Master" ? "selected" : ""}>Ring Master</option>
                    <option value="Travel Boy" ${o.mood === "Travel Boy" || o.mood === "Good Flight Boy" ? "selected" : ""}>Travel Boy</option>
                  </select>
                  <label style="display:inline-flex; align-items:center; gap:5px; cursor:pointer;">
                    <input type="checkbox" class="story-ball-check" ${o.gigwi_broken ? "checked" : ""} />
                    Toy chewed
                  </label>
                </div>
                <div style="display:flex; gap:6px;">
                  <button class="btn btn-sm btn-ghost btn-cancel-story" type="button">Cancel</button>
                  <button class="btn btn-sm btn-primary btn-save-story" type="button" data-id="${escapeHtml(o.id)}">Save</button>
                </div>
              </div>
            </div>
          </div>
        </article>`;
      })
      .join("");

    const loadMoreBtn = $("#btn-load-more");
    if (filtered.length > visible.length) {
      loadMoreBtn.style.display = "inline-flex";
      loadMoreBtn.textContent = `Load More (${filtered.length - visible.length})`;
    } else {
      loadMoreBtn.style.display = "none";
    }
  }

  function renderTerritory() {
    const route = state.data.stats.transpacific_route || [];

    const pts = [
      { x: 54, y: 50, lx: 56, ly: 31, label: "SF · 2024.4.25" },
      { x: 118, y: 102, lx: 118, ly: 126, label: "LA · HOME BASE" },
      { x: 324, y: 84, lx: 324, ly: 110, label: "SHANGHAI · TURF" },
      { x: 406, y: 46, lx: 406, ly: 28, label: "SUZHOU" },
      { x: 466, y: 116, lx: 460, ly: 138, label: "BANGKOK" },
    ];
    $("#route-svg").innerHTML = `
      <defs>
        <pattern id="rgrid" width="26" height="26" patternUnits="userSpaceOnUse">
          <path d="M 26 0 L 0 0 0 26" fill="none" stroke="rgba(25,22,20,0.05)" stroke-width="1"/>
        </pattern>
      </defs>
      <rect width="520" height="155" fill="url(#rgrid)" />
      <text x="220" y="34" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="9.5" fill="rgba(25,22,20,0.4)">PACIFIC OCEAN · 10,400 KM</text>
      <path d="M ${pts[0].x} ${pts[0].y} Q 78 82 ${pts[1].x} ${pts[1].y}" fill="none" stroke="#9A5A32" stroke-width="2" stroke-dasharray="4 4"/>
      <path d="M ${pts[1].x} ${pts[1].y} Q 222 22 ${pts[2].x} ${pts[2].y}" fill="none" stroke="#5B3CE8" stroke-width="2.5" stroke-dasharray="6 4"/>
      <path d="M ${pts[2].x} ${pts[2].y} Q 368 50 ${pts[3].x} ${pts[3].y}" fill="none" stroke="#8FB30F" stroke-width="2"/>
      <path d="M ${pts[2].x} ${pts[2].y} Q 408 118 ${pts[4].x} ${pts[4].y}" fill="none" stroke="#9A5A32" stroke-width="2" stroke-dasharray="4 3"/>
      ${pts
        .map(
          (p, i) => `
        <g>
          <circle cx="${p.x}" cy="${p.y}" r="${i === 2 ? 8 : 6}" fill="${i === 2 ? "#C7EA2F" : i === 1 ? "#5B3CE8" : "#FFFDF7"}" stroke="#191614" stroke-width="2" />
          <text x="${p.lx}" y="${p.ly}" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="9.2" font-weight="700" fill="#191614">${p.label}</text>
        </g>`
        )
        .join("")}
    `;

    $("#route-list").innerHTML = route
      .map(
        (r) => `
      <div class="route-stop">
        <div>
          <small>${escapeHtml(r.role)}</small>
          <strong>${escapeHtml(r.city_en)}</strong>
          <p>${escapeHtml(r.note)}</p>
        </div>
        <span class="route-badge">${escapeHtml(r.badge)}</span>
      </div>`
      )
      .join("");

    // Never expose private Home GPS coordinates on the public turf radar map!
    const spots = (state.data.stats.territory_spots || []).filter(
      (s) =>
        s.category !== "home" &&
        s.city === "Shanghai" &&
        s.lat != null &&
        s.lon != null &&
        s.lat >= 31.14 &&
        s.lat <= 31.36 &&
        s.lon >= 121.38 &&
        s.lon <= 121.68
    );
    if (!spots.length) return;

    const minLat = 31.145, maxLat = 31.335;
    const minLon = 121.425, maxLon = 121.645;
    const projX = (lon) => 44 + ((lon - minLon) / (maxLon - minLon)) * 512;
    const projY = (lat) => 328 - ((lat - minLat) / (maxLat - minLat)) * 290;

    if (!state.selectedSpot) {
      state.selectedSpot = spots.find((s) => s.category !== "home" && s.en !== "Shanghai Outing" && s.zh !== "上海外出散步") || spots[0];
    }

    // Accurate WGS-84 Huangpu River path (Xuhui West Bund on west bank, Lujiazui/Biyun/Jinqiao on east bank)
    const riverPts = [
      [121.464, 31.145],
      [121.474, 31.161],
      [121.476, 31.170],
      [121.480, 31.186],
      [121.488, 31.199],
      [121.503, 31.213],
      [121.504, 31.225],
      [121.495, 31.236],
      [121.504, 31.247],
      [121.538, 31.260],
      [121.556, 31.278],
      [121.564, 31.305],
      [121.528, 31.335],
    ];
    const rXY = riverPts.map(([lon, lat]) => [projX(lon), projY(lat)]);
    let riverD = `M ${rXY[0][0].toFixed(1)} ${rXY[0][1].toFixed(1)}`;
    for (let i = 1; i < rXY.length - 1; i++) {
      const mx = (rXY[i][0] + rXY[i + 1][0]) / 2;
      const my = (rXY[i][1] + rXY[i + 1][1]) / 2;
      riverD += ` Q ${rXY[i][0].toFixed(1)} ${rXY[i][1].toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)}`;
    }
    const lastPt = rXY[rXY.length - 1];
    riverD += ` L ${lastPt[0].toFixed(1)} ${lastPt[1].toFixed(1)}`;

    const maxCnt = Math.max(10, ...spots.filter((s) => s.category !== "home").map((s) => s.photo_count));
    const placedLabels = [];
    const canPlaceLabel = (lx, ly, w) => {
      for (const box of placedLabels) {
        if (Math.abs(lx - box.x) < (w + box.w) * 0.5 + 8 && Math.abs(ly - box.y) < 22) return false;
      }
      placedLabels.push({ x: lx, y: ly, w });
      return true;
    };

    const spotNodes = spots.map((s, idx) => {
      const x = projX(s.lon);
      const y = projY(s.lat);
      const isHome = s.category === "home";
      const r = isHome ? 13 : Math.max(7, Math.min(18, 6.5 + Math.sqrt(s.photo_count / maxCnt) * 12));
      const isSel = state.selectedSpot && state.selectedSpot.zh === s.zh;
      const fill = isHome ? "#9A5A32" : s.category === "park" ? "#C7EA2F" : "#5B3CE8";
      return { s, idx, x, y, r, isSel, fill };
    });

    const labelTags = [];
    const orderedForLabel = [...spotNodes].sort((a, b) => (b.isSel ? 1 : 0) - (a.isSel ? 1 : 0) || b.s.photo_count - a.s.photo_count);
    for (const node of orderedForLabel) {
      if (labelTags.length >= 6 && !node.isSel) continue;
      const rawLabel = node.s.category === "home" ? "Home Base" : displayPlace(node.s);
      const text = rawLabel.length > 22 ? rawLabel.slice(0, 21) + "…" : rawLabel;
      const estW = text.length * 6.5 + 18;
      const candidates = [
        [node.x, node.y - node.r - 12],
        [node.x, node.y + node.r + 16],
        [node.x + node.r + estW * 0.45 + 6, node.y + 3],
        [node.x - node.r - estW * 0.45 - 6, node.y + 3],
      ];
      for (const [cx, cy] of candidates) {
        const clampedX = Math.max(estW * 0.5 + 8, Math.min(592 - estW * 0.5, cx));
        const clampedY = Math.max(38, Math.min(344, cy));
        if (canPlaceLabel(clampedX, clampedY, estW) || node.isSel) {
          labelTags.push({ ...node, lx: clampedX, ly: clampedY, estW, text });
          break;
        }
      }
    }

    const svgEl = $("#shanghai-map-svg");
    svgEl.innerHTML = `
      <defs>
        <pattern id="shgrid" width="36" height="36" patternUnits="userSpaceOnUse">
          <path d="M 36 0 L 0 0 0 36" fill="none" stroke="rgba(25,22,20,0.06)" stroke-width="1"/>
        </pattern>
      </defs>
      <rect width="600" height="360" fill="url(#shgrid)" />
      <path d="${riverD}" fill="none" stroke="#BDD6DF" stroke-width="10" stroke-linecap="round" stroke-linejoin="round" />
      <path d="${riverD}" fill="none" stroke="#93B7C4" stroke-width="1.3" stroke-dasharray="4 4" />
      <text x="${projX(121.494).toFixed(1)}" y="${projY(31.206).toFixed(1)}" font-family="JetBrains Mono, monospace" font-size="9.5" font-weight="600" fill="#527885" transform="rotate(-48 ${projX(121.494).toFixed(1)} ${projY(31.206).toFixed(1)})">HUANGPU RIVER</text>
      <text x="82" y="135" font-family="JetBrains Mono, monospace" font-size="11" font-weight="700" fill="rgba(25,22,20,0.28)">PUXI · 浦西</text>
      <text x="468" y="305" font-family="JetBrains Mono, monospace" font-size="11" font-weight="700" fill="rgba(25,22,20,0.28)">PUDONG · 浦东</text>
      <text x="16" y="24" font-family="JetBrains Mono, monospace" font-size="10" fill="rgba(25,22,20,0.48)">SHANGHAI</text>
      ${spotNodes
        .map(
          (n) => `
          <g class="sh-spot" data-spot-idx="${n.idx}" style="cursor:pointer;">
            ${n.isSel ? `<circle class="sh-spot-pulse" cx="${n.x.toFixed(1)}" cy="${n.y.toFixed(1)}" r="${(n.r + 6).toFixed(1)}" fill="none" stroke="#191614" stroke-width="2" stroke-dasharray="4 3" />` : ""}
            <circle cx="${n.x.toFixed(1)}" cy="${n.y.toFixed(1)}" r="${n.r.toFixed(1)}" fill="${n.fill}" fill-opacity="0.88" stroke="#191614" stroke-width="${n.isSel ? 2.4 : 1.5}" />
          </g>`
        )
        .join("")}
      <g transform="translate(14, 326)">
        <rect x="0" y="0" width="212" height="24" rx="12" fill="rgba(251,248,241,0.94)" stroke="rgba(25,22,20,0.2)" />
        <circle cx="16" cy="12" r="5" fill="#C7EA2F" stroke="#191614" stroke-width="1.3" />
        <text x="26" y="15.5" font-family="JetBrains Mono, monospace" font-size="9.5" font-weight="600" fill="#191614">Park / Lawn</text>
        <circle cx="118" cy="12" r="5" fill="#5B3CE8" stroke="#191614" stroke-width="1.3" />
        <text x="128" y="15.5" font-family="JetBrains Mono, monospace" font-size="9.5" font-weight="600" fill="#191614">City Walk</text>
      </g>
      ${labelTags
        .map(
          (t) => `
          <g class="sh-spot" data-spot-idx="${t.idx}" style="cursor:pointer;">
            <rect x="${(t.lx - t.estW / 2).toFixed(1)}" y="${(t.ly - 10).toFixed(1)}" width="${t.estW.toFixed(1)}" height="20" rx="10" fill="${t.isSel ? "#191614" : "rgba(251,248,241,0.92)"}" stroke="#191614" stroke-width="${t.isSel ? 1.5 : 1}" />
            <text x="${t.lx.toFixed(1)}" y="${(t.ly + 3.5).toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="700" fill="${t.isSel ? "#FBF8F1" : "#191614"}">${escapeHtml(t.text)}</text>
          </g>`
        )
        .join("")}
    `;

    svgEl.querySelectorAll(".sh-spot").forEach((el) => {
      el.addEventListener("click", () => {
        state.selectedSpot = spots[Number(el.dataset.spotIdx)];
        renderTerritory();
      });
    });

    $("#spot-chips").innerHTML = spots
      .slice(0, 6)
      .map((s, idx) => {
        const active = state.selectedSpot && state.selectedSpot.zh === s.zh;
        return `<button class="spot-chip ${active ? "active" : ""}" data-chip-idx="${idx}" type="button">${escapeHtml(displayPlace(s))}</button>`;
      })
      .join("");
    $("#spot-chips").querySelectorAll(".spot-chip").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.selectedSpot = spots[Number(btn.dataset.chipIdx)];
        renderTerritory();
      });
    });

    const sp = state.selectedSpot;
    const spLabel = displayPlace(sp);
    const spPreview = assetUrl(sp.preview);
    $("#spot-inspector").innerHTML = `
      ${spPreview ? `<img src="${escapeHtml(spPreview)}" alt="${escapeHtml(spLabel)}" data-lightbox="${escapeHtml(spPreview)}" data-caption="${escapeHtml(spLabel + " · Last visited " + sp.latest_date)}" style="cursor:pointer;" />` : ""}
      <div style="flex:1; min-width:0;">
        <div style="font-family:var(--font-mono); font-size:10.5px; color:var(--caramel);">${sp.lat.toFixed(4)}°N, ${sp.lon.toFixed(4)}°E · Last visit ${escapeHtml(sp.latest_date)}</div>
        <div style="font-size:16px; font-weight:700; margin-top:2px;">${escapeHtml(spLabel)}</div>
        <div style="font-size:13px; color:var(--ink-muted); margin-top:2px;"><strong>${sp.visit_days}</strong> visits · <strong>${sp.photo_count}</strong> Snowy snaps</div>
      </div>
      ${
        sp.category !== "home"
          ? `<button class="btn btn-sm" id="btn-filter-spot" type="button">Journal →</button>`
          : ""
      }
    `;

    const filterBtn = $("#btn-filter-spot");
    if (filterBtn) {
      filterBtn.addEventListener("click", () => {
        jumpToJournalSearch(spLabel);
      });
    }
  }

  function renderSelfies() {
    const all = state.data.selfies || [];
    const isOutdoorSelfie = (s) => {
      const zh = s.zh_place || "";
      const en = s.en_place || "";
      return !zh.includes("家") && zh !== "Home" && en !== "Home" && zh !== "未记录定位" && en !== "Unlocated Moment";
    };
    const counts = {
      all: all.length,
      fav: all.filter((s) => s.fav).length,
      outdoor: all.filter(isOutdoorSelfie).length,
    };
    const sLabels = { all: "All", fav: "Favorites", outdoor: "Outdoors" };
    $$("#selfie-filters .pill").forEach((btn) => {
      const k = btn.dataset.sfilter;
      if (sLabels[k]) {
        btn.innerHTML = `${sLabels[k]} <span class="pill-cnt">${counts[k] ?? 0}</span>`;
      }
    });

    const list = all.filter((s) => {
      if (state.selfieFilter === "fav") return s.fav;
      if (state.selfieFilter === "outdoor") return isOutdoorSelfie(s);
      return true;
    });

    $("#selfie-grid").innerHTML = list
      .map((s) => {
        const placeLabel = displayPlace(s);
        const selfieSrc = assetUrl(s.src);
        return `
        <article class="polaroid" data-lightbox="${escapeHtml(selfieSrc)}" data-caption="${escapeHtml(s.date + " " + s.time + " · " + placeLabel + (s.fav ? " ★" : ""))}">
          <img src="${escapeHtml(selfieSrc)}" alt="Yana & Snowy Selfie ${escapeHtml(s.date)}" loading="lazy" />
          <div class="polaroid-meta">
            <span>${escapeHtml(s.date)}</span>
            <span>${s.fav ? "★" : s.is_front_cam ? "FRONT" : "CO"}</span>
          </div>
          <div class="polaroid-place">${escapeHtml(placeLabel)}</div>
        </article>`;
      })
      .join("");
  }

  const ZINE_SPREADS = [
    { id: "cover", num: "COVER", label: "Cover · 2026 Scrapbook" },
    { id: "s1", num: "p.01–02", label: "Camera Roll Takeover & Receipt" },
    { id: "s2", num: "p.03–04", label: "12-Month Scrapbook" },
    { id: "s3", num: "p.05–06", label: "365-Day Rhythm & Biggest Day" },
    { id: "s4", num: "p.07–08", label: "Night Owl & Early Bird" },
    { id: "s5", num: "p.09–10", label: "Yana × Snowy & Passport Turf" },
    { id: "s6", num: "p.11–12", label: "Vogue Doodle vs. Zoomies" },
    { id: "back", num: "BACK", label: "Storybook Finale" },
  ];

  function zineSpreadLabel(spreadIdx, yrLabel) {
    if (spreadIdx === 0) return `Cover · ${yrLabel} Scrapbook`;
    return ZINE_SPREADS[spreadIdx]?.label || "";
  }

  function playWrappedChime(kind = "step") {
    if (!state.wrappedVibeOn) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!state.wrappedAudioCtx) state.wrappedAudioCtx = new AC();
      const ctx = state.wrappedAudioCtx;
      if (ctx.state === "suspended") ctx.resume().catch(() => {});
      if (kind === "flip") {
        const dur = 0.085;
        const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < data.length; i++) {
          data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (data.length * 0.42));
        }
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const filter = ctx.createBiquadFilter();
        filter.type = "bandpass";
        filter.frequency.value = 1800;
        filter.Q.value = 0.8;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.06, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
        src.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        src.start();
        return;
      }
      const seqMap = {
        step: [523.25, 659.25],
        correct: [587.33, 783.99, 1046.5],
        wrong: [329.63, 261.63],
        finale: [523.25, 659.25, 783.99, 1046.5],
      };
      const notes = seqMap[kind] || seqMap.step;
      const now = ctx.currentTime;
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = kind === "wrong" ? "triangle" : "sine";
        osc.frequency.setValueAtTime(freq, now + i * 0.065);
        gain.gain.setValueAtTime(0.001, now + i * 0.065);
        gain.gain.exponentialRampToValueAtTime(0.055, now + i * 0.065 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0008, now + i * 0.065 + 0.24);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.065);
        osc.stop(now + i * 0.065 + 0.26);
      });
    } catch {}
  }

  function buildWeekdayBarsHtml(cal) {
    const counts = cal?.weekday_counts || [0, 0, 0, 0, 0, 0, 0];
    const labels = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"];
    const maxC = Math.max(1, ...counts);
    const peakIdx = counts.indexOf(Math.max(...counts));
    return `
      <div class="w-weekday-strip">
        <div class="w-wd-head">
          <span>WEEKLY RHYTHM · Peak: <strong style="color:#b43e0d;">${escapeHtml(cal?.peak_weekday || "Saturday")}</strong></span>
          <span>Weekend Share: <strong>${cal?.weekend_pct ?? 0}%</strong></span>
        </div>
        <div class="w-wd-bars">
          ${counts
            .map((cnt, idx) => {
              const hPct = Math.max(10, Math.round((cnt / maxC) * 100));
              const cls = [idx === peakIdx ? "peak" : "", idx >= 5 ? "weekend" : ""].filter(Boolean).join(" ");
              return `
                <div class="w-wd-col ${cls}" title="${labels[idx]}: ${cnt.toLocaleString()} snaps">
                  <div class="w-wd-track"><div class="w-wd-fill" style="height:${hPct}%"></div></div>
                  <span class="w-wd-lbl">${labels[idx]}</span>
                </div>`;
            })
            .join("")}
        </div>
      </div>`;
  }

  function triggerWrappedConfetti() {
    if (state.wrappedMode !== "story") return;
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const bodyEl = $("#wrapped-stage .zine-viewport");
    if (!bodyEl) return;
    const layer = document.createElement("div");
    layer.className = "w-confetti-layer";
    const colors = ["#f06423", "#c9f269", "#5b3ce8", "#ffd166", "#ff6b9a"];
    for (let i = 0; i < 22; i++) {
      const dot = document.createElement("span");
      dot.className = "w-confetti-dot";
      dot.style.left = `${4 + (i * 4.3 + (i % 3) * 2) % 92}%`;
      dot.style.background = colors[i % colors.length];
      dot.style.animationDelay = `${(i % 6) * 0.06}s`;
      layer.appendChild(dot);
    }
    bodyEl.appendChild(layer);
    setTimeout(() => layer.remove(), 1850);
  }

  function buildHeatmapSvg(cal) {
    const daysMap = cal?.days || {};
    const dates = Object.keys(daysMap).sort();
    let startDate;
    let endDate;
    if (state.wrappedYear === "2026" || state.wrappedYear === "2025") {
      startDate = new Date(`${state.wrappedYear}-01-01T12:00:00Z`);
      endDate = new Date(`${state.wrappedYear}-12-31T12:00:00Z`);
    } else {
      endDate = dates.length ? new Date(`${dates[dates.length - 1]}T12:00:00Z`) : new Date("2026-12-31T12:00:00Z");
      startDate = new Date(endDate);
      startDate.setUTCDate(startDate.getUTCDate() - 364);
    }

    const startDow = startDate.getUTCDay();
    const cell = 11;
    const gap = 3;
    const pitch = cell + gap;
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const rects = [];
    const monthLabels = [];
    let lastMonth = -1;
    let lastLabelCol = -4;
    let maxCol = 0;

    const cursor = new Date(startDate);
    let dayIdx = 0;
    while (cursor <= endDate) {
      const col = Math.floor((dayIdx + startDow) / 7);
      const row = cursor.getUTCDay();
      if (col > maxCol) maxCol = col;
      const m = cursor.getUTCMonth();
      if (m !== lastMonth) {
        if (col - lastLabelCol >= 3 && col < 52) {
          monthLabels.push(`<text x="${col * pitch}" y="10" fill="#70665e" font-size="9" font-family="JetBrains Mono, monospace">${months[m]}</text>`);
          lastLabelCol = col;
        }
        lastMonth = m;
      }
      const iso = cursor.toISOString().slice(0, 10);
      const cnt = daysMap[iso] || 0;
      const fill = cnt === 0 ? "#ece6d9" : cnt <= 5 ? "#fdd1b8" : cnt <= 20 ? "#fb9b6b" : cnt <= 50 ? "#f06423" : "#a83607";
      rects.push(`<rect x="${col * pitch}" y="${16 + row * pitch}" width="${cell}" height="${cell}" rx="2.5" fill="${fill}" data-hdate="${iso}" data-hcnt="${cnt}"><title>${iso}: ${cnt} snaps</title></rect>`);
      cursor.setUTCDate(cursor.getUTCDate() + 1);
      dayIdx += 1;
    }
    const w = Math.max((maxCol + 1) * pitch, 720);
    return `<svg viewBox="0 0 ${w} 118" style="width:100%; height:auto; display:block;" role="img" aria-label="Snowy daily camera activity heatmap">${monthLabels.join("")}${rects.join("")}</svg>`;
  }

  function buildClockSvg(clock) {
    const hourly = clock?.hourly || Array(24).fill(0);
    const maxH = Math.max(1, ...hourly);
    const cx = 120;
    const cy = 120;
    const rInner = 34;
    const rOuterMax = 96;
    const spokes = hourly.map((cnt, h) => {
      const a0 = ((h - 0.38) / 24) * Math.PI * 2 - Math.PI / 2;
      const a1 = ((h + 0.38) / 24) * Math.PI * 2 - Math.PI / 2;
      const r1 = rInner + Math.max(4, (cnt / maxH) * (rOuterMax - rInner));
      const x1 = cx + Math.cos(a0) * rInner;
      const y1 = cy + Math.sin(a0) * rInner;
      const x2 = cx + Math.cos(a0) * r1;
      const y2 = cy + Math.sin(a0) * r1;
      const x3 = cx + Math.cos(a1) * r1;
      const y3 = cy + Math.sin(a1) * r1;
      const x4 = cx + Math.cos(a1) * rInner;
      const y4 = cy + Math.sin(a1) * rInner;
      const isPeak = h === clock?.peak_hour;
      const isNight = h < 5;
      const fill = isPeak ? "#f06423" : isNight ? "#5d46e8" : cnt > maxH * 0.45 ? "#e09f3e" : "#d8cfc1";
      return `<path data-hour="${h}" data-hcnt="${cnt}" d="M${x1.toFixed(1)},${y1.toFixed(1)} L${x2.toFixed(1)},${y2.toFixed(1)} L${x3.toFixed(1)},${y3.toFixed(1)} L${x4.toFixed(1)},${y4.toFixed(1)} Z" fill="${fill}"><title>${String(h).padStart(2, "0")}:00 — ${cnt} snaps</title></path>`;
    });
    return `
      <svg viewBox="0 0 240 240" style="width:100%; max-width:230px; margin:0 auto; display:block;" role="img" aria-label="24 hour Snowy photo clock">
        <circle cx="120" cy="120" r="102" fill="none" stroke="rgba(25,22,20,0.08)" stroke-dasharray="3 3"/>
        <circle cx="120" cy="120" r="66" fill="none" stroke="rgba(25,22,20,0.06)"/>
        ${spokes.join("")}
        <circle cx="120" cy="120" r="28" fill="#fbf8f1" stroke="#191614" stroke-width="1.5"/>
        <text x="120" y="118" text-anchor="middle" font-family="Fredoka,sans-serif" font-weight="700" font-size="13" fill="#191614">${escapeHtml(String(clock?.peak_hour ?? 15).padStart(2, "0"))}:00</text>
        <text x="120" y="131" text-anchor="middle" font-family="JetBrains Mono,monospace" font-size="8" fill="#6f655c">PEAK</text>
        <text x="120" y="12" text-anchor="middle" font-family="JetBrains Mono,monospace" font-size="9" fill="#5d46e8">00:00 🌙</text>
        <text x="224" y="123" text-anchor="middle" font-family="JetBrains Mono,monospace" font-size="9" fill="#6f655c">06</text>
        <text x="120" y="235" text-anchor="middle" font-family="JetBrains Mono,monospace" font-size="9" fill="#6f655c">12:00 ☀️</text>
        <text x="16" y="123" text-anchor="middle" font-family="JetBrains Mono,monospace" font-size="9" fill="#f06423">18</text>
      </svg>`;
  }

  const WRAPPED_STAMPS = [
    { id: "paw", emoji: "🐾", label: "Paw" },
    { id: "ball", emoji: "🎾", label: "Ball" },
    { id: "heart", emoji: "🫶", label: "Love" },
    { id: "star", emoji: "⭐", label: "Star" },
    { id: "bone", emoji: "🦴", label: "Treat" },
    { id: "plane", emoji: "✈️", label: "Trip" },
  ];

  const WRAPPED_STANDEES = {
    1: { src: "/media/sprites/body_hold_ball.png", burst: ["🎾", "🐾", "✨"], msg: "Ball is life! 🎾" },
    2: { src: "/media/sprites/expr_laugh.png", burst: ["🌸", "☀️", "🍂", "❄️"], msg: "12 months of smiles!" },
    3: { src: "/media/sprites/body_run.png", burst: ["💨", "🔥", "🎈"], msg: "Full-speed streak!" },
    4: { src: "/media/sprites/expr_wink.png", burst: ["🌙", "✨", "☀️"], msg: "Wink! Cozy clock check" },
    5: { src: "/media/sprites/expr_puppy.png", burst: ["🫶", "❤️", "🐾"], msg: "Best duo forever 🫶" },
    6: { src: "/media/sprites/body_ring_ready.png", burst: ["🌀", "⚡", "👑"], msg: "Vogue & Zoomies champion!" },
  };

  function seasonOfMonth(monthKey) {
    const m = parseInt(String(monthKey || "").split("-")[1], 10);
    if (m >= 3 && m <= 5) return "spring";
    if (m >= 6 && m <= 8) return "summer";
    if (m >= 9 && m <= 11) return "autumn";
    return "winter";
  }

  function clockMoodNote(h) {
    if (h < 5) return "🌙 Midnight cuddle check";
    if (h < 10) return "☀️ Early morning stretch";
    if (h < 14) return "🎾 Midday walk & fetch";
    if (h < 18) return "⚡ Golden-hour peak zoomies!";
    if (h < 21) return "🌆 Sunset stroll";
    return "🛋️ Evening belly rubs";
  }

  function renderFaceStickersHtml(yr, faceId) {
    const list = state.wrappedStickers[`${yr}:${faceId}`] || [];
    return list
      .map(
        (s, idx) =>
          `<button class="z-placed-sticker" type="button" data-sticker-idx="${idx}" style="left:${s.x}%; top:${s.y}%; --srot:${s.rot}deg;" aria-label="Sticker ${escapeHtml(s.emoji)}">${escapeHtml(s.emoji)}</button>`
      )
      .join("");
  }

  function spawnWrappedBurst(clientX, clientY, emojis) {
    const theater = $("#wrapped-stage .zine-theater");
    if (!theater) return;
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const rect = theater.getBoundingClientRect();
    const ox = clientX - rect.left;
    const oy = clientY - rect.top;
    const pool = emojis && emojis.length ? emojis : ["🐾", "✨"];
    for (let i = 0; i < 7; i++) {
      const sp = document.createElement("span");
      sp.className = "z-burst-particle";
      sp.textContent = pool[i % pool.length];
      const ang = (Math.PI * 2 * i) / 7 + (Math.random() - 0.5) * 0.4;
      const dist = 34 + Math.random() * 44;
      sp.style.left = `${ox.toFixed(1)}px`;
      sp.style.top = `${oy.toFixed(1)}px`;
      sp.style.setProperty("--bx", `${(Math.cos(ang) * dist).toFixed(1)}px`);
      sp.style.setProperty("--by", `${(Math.sin(ang) * dist - 24).toFixed(1)}px`);
      sp.style.setProperty("--br", `${Math.round((Math.random() - 0.5) * 46)}deg`);
      theater.appendChild(sp);
      setTimeout(() => sp.remove(), 860);
    }
  }

  function renderZineSheets(d, yrLabel) {
    const t = d.takeover || {};
    const cal = d.calendar || {};
    const clk = d.clock || {};
    const turf = d.turf || {};
    const duo = d.duo || {};
    const gvc = d.glamour_vs_chaos || {};
    const per = d.persona || {};
    const awards = (d.awards || []).slice(0, 4);
    const big = cal.biggest_day || {};
    const pm = cal.peak_month || {};
    const votes = state.wrappedVotes || { vogue: 12, zoomies: 15 };

    // Sheet 0 Front: Full-Bleed Indie Zine Cover
    const coverSrc = big.src || per.cover_src || "";
    const coverPos = big.pos || per.cover_pos || "50% 45%";
    const f0Front = `
      <div class="zine-face front z-stock-cover" data-face="0-front">
        <div class="z-cover-wrap">
          ${coverSrc ? `<img class="z-cover-photo" src="${escapeHtml(assetUrl(coverSrc))}" style="object-position:${escapeHtml(coverPos)};" alt="Snowy ${escapeHtml(yrLabel)} Zine Cover"/>` : ""}
          <div class="z-cover-vignette" aria-hidden="true"></div>
          <div class="z-cover-top">
            <span class="z-cover-tag dark">ISSUE NO. 01 · ${escapeHtml(yrLabel.toUpperCase())}</span>
            <span class="z-cover-tag lime">ICLOUD ARCHIVE</span>
          </div>
          <div class="z-cover-stickers">
            <div class="z-dymo big">SNOWY</div>
            <div class="z-dymo accent" style="--rot:-2.8deg;">${escapeHtml(yrLabel.toUpperCase())} SCRAPBOOK</div>
            <div class="z-dymo" style="--rot:2deg;">${(t.snowy_total || 0).toLocaleString()} MOMENTS · ${escapeHtml(t.share_pct)}% OF ROLL</div>
            <div class="z-cover-colophon">
              <span>SF → LA ↔ SHANGHAI · AUSTRALIAN LABRADOODLE</span>
              <span class="z-cover-cta">OPEN 🐾</span>
            </div>
          </div>
        </div>
      </div>`;

    // Page 01 (Sheet 0 Back): Camera Roll Takeover
    const r = 36;
    const circ = 2 * Math.PI * r;
    const dash = ((t.share_pct || 0) / 100) * circ;
    const yoyHtml = t.yoy_growth_pct != null
      ? `<span class="w-yoy-pill">📈 ${t.yoy_growth_pct >= 0 ? "+" : ""}${t.yoy_growth_pct}% vs prior year (${t.yoy_multiplier}×)</span>`
      : "";
    const f0Back = `
      <div class="zine-face back z-stock-espresso" data-face="0-back">
        <div class="zine-page-inner z-gutter-right z-col-between">
          <div>
            <div class="z-kicker">01 · CAMERA ROLL TAKEOVER · ${escapeHtml(yrLabel)}</div>
            <div class="z-hero-num"><span data-countup="${escapeHtml(t.share_pct)}" data-decimals="1" data-suffix="%">${escapeHtml(t.share_pct)}%</span></div>
            <h3 class="z-h3">Every ${(100 / Math.max(1, t.share_pct || 25)).toFixed(1)} shots, one was Snowy.</h3>
            <p class="z-lead">
              Out of <strong>${(t.library_total || 0).toLocaleString()}</strong> total items in Yana's ${escapeHtml(yrLabel)} iCloud library,
              <strong data-countup="${t.snowy_total || 0}">${(t.snowy_total || 0).toLocaleString()}</strong> starred Snowy — plus
              <strong>${escapeHtml(t.video_minutes)} minutes</strong> of video (≈ ${escapeHtml(t.movies_equiv)} feature films).
            </p>
          </div>
          <div class="z-takeover-foot">
            <div class="z-donut-row">
              <svg viewBox="0 0 92 92" style="width:82px; height:82px; flex-shrink:0;" aria-hidden="true">
                <circle cx="46" cy="46" r="${r}" fill="none" stroke="rgba(166, 108, 62, 0.16)" stroke-width="10"/>
                <circle cx="46" cy="46" r="${r}" fill="none" stroke="#f06423" stroke-width="10" stroke-linecap="round"
                  stroke-dasharray="${dash.toFixed(1)} ${circ.toFixed(1)}" transform="rotate(-90 46 46)"/>
                <text x="46" y="44" text-anchor="middle" font-family="Fredoka,sans-serif" font-size="15" font-weight="700" fill="#3b2e26">${escapeHtml(t.share_pct)}%</text>
                <text x="46" y="56" text-anchor="middle" font-family="JetBrains Mono,monospace" font-size="6.5" fill="#8a6c56">SHARE</text>
              </svg>
              <div style="display:flex; flex-direction:column; gap:7px;">
                ${yoyHtml}
                <div style="font-size:12px; color:#5f4b3e;">
                  ★ <strong>${(t.favorites || 0).toLocaleString()}</strong> Hearted · Longest clip <strong>${Math.round(t.longest_video_sec || 0)}s</strong>
                </div>
              </div>
            </div>
            <div class="z-folio">01</div>
          </div>
        </div>
      </div>`;

    // Page 02 (Sheet 1 Front): Year Receipt
    const receiptRows = [
      ["Photos Snapped", `${(t.photos || 0).toLocaleString()} shots`],
      ["Video Moments", `${(t.videos || 0).toLocaleString()} (${escapeHtml(t.video_minutes)}m)`],
      ["Hearted Favorites", `★ ${(t.favorites || 0).toLocaleString()}`],
      ["Yana × Snowy", `${(t.yana_co_count || 0).toLocaleString()} frames`],
      ["Places Explored", `${(turf.unique_spots || 0).toLocaleString()} pins`],
      ["iCloud Space Taken", `${escapeHtml(t.storage_gb || 0)} GB`],
    ];
    const f1Front = `
      <div class="zine-face front z-stock-cream" data-face="1-front">
        <div class="zine-page-inner z-gutter-left z-col-between">
          <div class="z-kicker">01 · ITEMIZED CAMERA ROLL AUDIT</div>
          <aside class="w-receipt-slip z-receipt-center" data-receipt-interactive="1" title="Tap to stamp receipt" aria-label="Snowy iCloud itemized audit receipt">
            <div class="w-rcpt-head">
              <div style="font-weight:700; font-size:13px; letter-spacing:0.06em;">SNOWY CAM STUDIO</div>
              <div style="font-size:10px; opacity:0.68;">ICLOUD AUDIT · ${escapeHtml(yrLabel)} EDITION</div>
            </div>
            ${receiptRows
              .map(
                ([lbl, val]) => `
              <div class="w-rcpt-row">
                <span>${lbl}</span>
                <span class="w-rcpt-dots" aria-hidden="true"></span>
                <strong>${val}</strong>
              </div>`
              )
              .join("")}
            <div class="w-rcpt-total">
              <span>TOTAL SNOWY ASSETS</span>
              <span>${(t.snowy_total || 0).toLocaleString()}</span>
            </div>
            <div style="display:flex; justify-content:space-between; font-size:9.5px; opacity:0.65; margin-top:4px;">
              <span>HEARTED ITEMS: ★ ${(t.favorites || 0).toLocaleString()}</span>
              <span>${escapeHtml(yrLabel)} ARCHIVE</span>
            </div>
            <div class="w-rcpt-barcode" aria-hidden="true"></div>
            <span class="z-ink-seal ${state.wrappedReceiptStamped ? "stamped" : ""}" id="z-receipt-seal">PAID IN BELLY RUBS 🐾</span>
          </aside>
          <div class="z-folio right">02</div>
        </div>
      </div>`;

    // Pages 03 & 04: 12-Month Reel split cleanly across Left Page (JAN-JUN) & Right Page (JUL-DEC)
    const covers = cal.monthly_covers || [];
    const seasons = cal.seasons || [];
    const halfCut = Math.ceil(covers.length / 2);
    const firstHalf = covers.slice(0, halfCut);
    const secondHalf = covers.slice(halfCut);
    const renderMonthCell = (m) => {
      const sId = seasonOfMonth(m.month);
      const sCls = state.wrappedSeasonFilter ? (state.wrappedSeasonFilter === sId ? "season-hi" : "season-dim") : "";
      return `
      <div class="z-reel-card ${sCls}" data-season="${sId}" ${m.src ? `data-lightbox="${escapeHtml(assetUrl(m.src))}" data-caption="${escapeHtml(m.short_label + " (" + m.date + ") · " + m.place + " — " + m.count + " snaps")}"` : ""}>
        <div class="z-reel-thumb">
          ${m.src ? `<img src="${escapeHtml(assetUrl(m.src))}" style="object-position:${escapeHtml(m.pos || "50% 45%")};" alt="Snowy ${escapeHtml(m.short_label)}" loading="lazy"/>` : ""}
          <span class="w-reel-cnt">${m.count}</span>
        </div>
        <div class="z-reel-cap">
          <strong>${escapeHtml(m.short_label)}</strong>
          <span>${escapeHtml(m.place || "")}</span>
        </div>
      </div>`;
    };

    const sFirst = seasons.slice(0, 2);
    const sSecond = seasons.slice(2, 4);
    const renderSeasonBtn = (s) =>
      `<button class="z-season-btn ${state.wrappedSeasonFilter === s.id ? "active" : ""}" data-season-pick="${escapeHtml(s.id)}" type="button">${s.emoji} ${escapeHtml(s.label)} <strong>${s.pct}%</strong></button>`;
    const f1Back = `
      <div class="zine-face back z-stock-film" data-face="1-back">
        <div class="zine-page-inner z-gutter-right z-col-between">
          <div>
            <div class="z-kicker">02 · CONTACT SHEET · PART I</div>
            <h3 class="z-h3">${escapeHtml(firstHalf[0]?.short_label || "JAN")} — ${escapeHtml(firstHalf[firstHalf.length - 1]?.short_label || "JUN")}</h3>
            <div class="z-reel-grid wrapped-photo-group">
              ${firstHalf.map(renderMonthCell).join("")}
            </div>
          </div>
          <div>
            <div class="z-season-mini">
              ${sFirst.map(renderSeasonBtn).join("")}
            </div>
            <div class="z-folio">03</div>
          </div>
        </div>
      </div>`;

    const f2Front = `
      <div class="zine-face front z-stock-film" data-face="2-front">
        <div class="zine-page-inner z-gutter-left z-col-between">
          <div>
            <div class="z-kicker">02 · CONTACT SHEET · PART II</div>
            <h3 class="z-h3">${escapeHtml(secondHalf[0]?.short_label || "JUL")} — ${escapeHtml(secondHalf[secondHalf.length - 1]?.short_label || "DEC")}</h3>
            <div class="z-reel-grid wrapped-photo-group">
              ${secondHalf.map(renderMonthCell).join("")}
            </div>
          </div>
          <div>
            <div class="z-season-mini">
              ${sSecond.map(renderSeasonBtn).join("")}
            </div>
            <div class="z-folio right">04</div>
          </div>
        </div>
      </div>`;

    // Page 05 (Sheet 2 Back): 365-Day Field Log Heatmap + Weekly Rhythm
    const f2Back = `
      <div class="zine-face back z-stock-grid" data-face="2-back">
        <div class="zine-page-inner z-gutter-right z-col-between">
          <div>
            <div class="z-kicker">03 · FIELD NOTEBOOK · 365 DAYS</div>
            <h3 class="z-h3"><span data-countup="${cal.active_days || 0}">${cal.active_days || 0}</span> active days · ${cal.longest_streak || 0}d streak</h3>
            ${pm.label ? `<div style="margin-top:6px;"><button class="w-peak-month-pill z-peak-btn" data-peak-burst="1" type="button">🔥 Peak Month: ${escapeHtml(pm.label)} (${(pm.count || 0).toLocaleString()} snaps)</button></div>` : ""}
            <div class="z-heat-box">
              <div class="w-heat-grid">${buildHeatmapSvg(cal)}</div>
              <div class="w-heat-legend">
                <span class="w-heat-readout" id="w-heat-readout">Hover any square · ${escapeHtml(cal.label || "")}</span>
                <div class="w-heat-scale">
                  <span>Less</span>
                  <span class="w-heat-swatch" style="background:#ece6d9;"></span>
                  <span class="w-heat-swatch" style="background:#fdd1b8;"></span>
                  <span class="w-heat-swatch" style="background:#fb9b6b;"></span>
                  <span class="w-heat-swatch" style="background:#f06423;"></span>
                  <span class="w-heat-swatch" style="background:#a83607;"></span>
                  <span>More</span>
                </div>
              </div>
              ${buildWeekdayBarsHtml(cal)}
            </div>
          </div>
          <div class="z-folio">05</div>
        </div>
      </div>`;

    // Page 06 (Sheet 3 Front): Biggest Shoot Day Polaroid
    const f3Front = `
      <div class="zine-face front z-stock-cream" data-face="3-front">
        <div class="zine-page-inner z-gutter-left z-col-between">
          <div class="z-kicker">03 · BIGGEST SHOOT OF ${escapeHtml(yrLabel)}</div>
          <div class="z-feature-polaroid wrapped-photo-group" ${big.src ? `data-lightbox="${escapeHtml(assetUrl(big.src))}" data-caption="${escapeHtml((big.date || "") + " — Biggest Shoot Day (" + (big.count || 0) + " snaps)")}"` : ""}>
            ${big.src ? `<img src="${escapeHtml(assetUrl(big.src))}" style="object-position:${escapeHtml(big.pos || "50% 45%")};" alt="Biggest shoot day Snowy" loading="lazy"/>` : ""}
            <div style="font-family:var(--font-mono); font-size:11px; color:var(--caramel); font-weight:700; margin-top:4px;">👑 ${escapeHtml(big.date || "")} · ${(big.count || 0)} SNAPS IN ONE DAY</div>
            <strong style="font-size:16px; color:#191614;">${escapeHtml(big.label || "")}</strong>
          </div>
          <p class="z-note">The single busiest shutter day across all ${cal.active_days || 0} active days in ${escapeHtml(yrLabel)} — tap print to inspect full size.</p>
          <div class="z-folio right">06</div>
        </div>
      </div>`;

    // Page 07 (Sheet 3 Back): Night Owl + 24h Dial (Pure Deep Midnight Indigo Page)
    const night = clk.night_owl;
    const early = clk.early_bird;
    const f3Back = `
      <div class="zine-face back z-stock-midnight" data-face="3-back">
        <div class="zine-page-inner z-gutter-right z-col-between">
          <div>
            <div class="z-kicker" style="color:#b197fc;">04 · AFTER HOURS · 24H CLOCK</div>
            ${
              night
                ? `<div class="z-night-card wrapped-photo-group" data-lightbox="${escapeHtml(assetUrl(night.src))}" data-caption="${escapeHtml(night.date + " " + night.time + " · Latest Night Owl Snap (" + night.place + ")")}">
                    <div class="z-photo-meta"><span>🌙 NIGHT OWL · ${escapeHtml(night.time)}</span><strong>${escapeHtml(night.date)} · ${escapeHtml(night.place)}</strong></div>
                    <img src="${escapeHtml(assetUrl(night.src))}" style="object-position:${escapeHtml(night.pos || "50% 45%")};" alt="Late night Snowy" loading="lazy"/>
                  </div>`
                : `<div class="z-night-card">No midnight camera shots in ${escapeHtml(yrLabel)} — good sleep discipline!</div>`
            }
          </div>
          <div class="z-clock-compact">
            ${buildClockSvg(clk)}
            <div class="w-clock-readout z-clock-readout" id="w-clock-readout">Peak: ${escapeHtml(clk.peak_hour_label || "")} · Hover spokes</div>
          </div>
          <div class="z-folio light">07</div>
        </div>
      </div>`;

    // Page 08 (Sheet 4 Front): Early Bird Portrait (Pure Warm Dawn Cream Page)
    const f4Front = `
      <div class="zine-face front z-stock-dawn" data-face="4-front">
        <div class="zine-page-inner z-gutter-left z-col-between">
          <div>
            <div class="z-kicker">04 · FIRST LIGHT · PEAK ZOOMIES</div>
            ${
              early
                ? `<div class="z-dawn-card wrapped-photo-group" data-lightbox="${escapeHtml(assetUrl(early.src))}" data-caption="${escapeHtml(early.date + " " + early.time + " · Earliest Morning Snap (" + early.place + ")")}">
                    <div class="z-photo-meta dark"><span>☀️ EARLY BIRD · ${escapeHtml(early.time)}</span><strong>${escapeHtml(early.date)} · ${escapeHtml(early.place)}</strong></div>
                    <img src="${escapeHtml(assetUrl(early.src))}" style="object-position:${escapeHtml(early.pos || "50% 45%")};" alt="Early morning Snowy" loading="lazy"/>
                  </div>`
                : `<div class="z-dawn-card">No crack-of-dawn camera shots in ${escapeHtml(yrLabel)}.</div>`
            }
          </div>
          <div class="z-dawn-callout">
            <span style="font-family:var(--font-mono); font-size:10px; font-weight:700; color:#b43e0d;">PRIME ZOOMIE WINDOW</span>
            <strong style="font-family:var(--font-display); font-size:24px; color:#191614;">${escapeHtml(clk.peak_hour_label || "15:00–16:00")}</strong>
            <span style="font-size:12px; color:#6f655c;">Golden-hour walks &amp; after-nap energy peak.</span>
          </div>
          <div class="z-folio right">08</div>
        </div>
      </div>`;

    const renderEditorialShot = (item, idxShot, badgeTxt, clsName = "") => `
      <div class="z-ed-shot ${clsName}" data-lightbox="${escapeHtml(assetUrl(item.src))}" data-caption="${escapeHtml(badgeTxt + " · " + item.date + " · " + item.place)}">
        <img src="${escapeHtml(assetUrl(item.src))}" style="object-position:${escapeHtml(item.pos || "50% 45%")};" alt="Snowy editorial ${idxShot + 1}" loading="lazy"/>
        <div class="z-ed-foot">
          <div><strong>${escapeHtml(item.date)}</strong> · ${escapeHtml(item.place)}</div>
          <span class="w-gvc-badge" style="margin-top:2px;">${escapeHtml(badgeTxt)}</span>
        </div>
      </div>`;

    // Page 09 (Sheet 4 Back): Yana x Snowy · Best Duo Collage
    const duoPhotos = duo.photos || [];
    const f4Back = `
      <div class="zine-face back z-stock-duo" data-face="4-back">
        <div class="zine-page-inner z-gutter-right z-col-between wrapped-photo-group">
          <div>
            <div class="z-kicker">05 · YANA × SNOWY · BEST DUO</div>
            <h3 class="z-h3"><span data-countup="${duo.count || t.yana_co_count || 0}">${(duo.count || t.yana_co_count || 0).toLocaleString()}</span> moments together</h3>
            <div class="z-duo-stats">
              <span class="z-duo-pill">🫶 ${duo.days || 0} days side by side</span>
              <span class="z-duo-pill mint">📸 ${duo.pct || 0}% of Snowy's roll</span>
            </div>
            <div class="z-ed-collage duo" style="margin-top:10px;">
              ${duoPhotos
                .map((p, k) => renderEditorialShot(p, k, p.fav ? "★ Hearted" : "Together", k === 0 ? "hero" : ""))
                .join("")}
            </div>
          </div>
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
            <p class="z-note" style="margin:0;">Walks, park breaks &amp; couch cuddles — always in the same frame.</p>
            <div class="z-folio">09</div>
          </div>
        </div>
      </div>`;

    // Page 10 (Sheet 5 Front): Boarding Pass & Visa Page
    const spots = (turf.top_spots || []).slice(0, 5);
    const maxSpot = Math.max(1, ...spots.map((s) => s.photos || 0));
    const farKm = turf.furthest_trip?.km || 0;
    const farCode = (turf.cities || []).includes("Bangkok") ? "BKK" : "AWAY";
    const f5Front = `
      <div class="zine-face front z-stock-sage" data-face="5-front">
        <div class="zine-page-inner z-gutter-left z-col-between">
          <div>
            <div class="z-kicker">06 · PASSPORT &amp; TURF · ${turf.unique_spots || 0} PINS</div>
            <div class="z-ticket-card" data-passport-interactive="1" title="Tap to stamp passport">
              <div class="w-bp-head" style="padding:7px 12px;">
                <span>✈ SNOWY AIRWAYS</span>
                <span>${farKm.toLocaleString()} KM TRIP</span>
              </div>
              <div style="padding:10px 12px; display:flex; flex-direction:column; gap:8px; position:relative;">
                <div class="w-boarding-route" style="padding:7px 10px;">
                  <div><div style="font-size:9px; opacity:0.65;">BASE</div><strong style="font-size:18px;">SHA</strong></div>
                  <svg class="w-boarding-arc" viewBox="0 0 160 32" aria-hidden="true">
                    <path d="M 6 22 Q 80 0 154 22" fill="none" stroke="#ff8c55" stroke-width="2" stroke-dasharray="4 3"/>
                    <text x="80" y="29" text-anchor="middle" font-size="10.5" font-weight="700" fill="#ff8c55">✈ ${farKm.toLocaleString()} KM</text>
                  </svg>
                  <div style="text-align:right;"><div style="font-size:9px; opacity:0.65;">FARTHEST</div><strong style="font-size:18px;">${farCode}</strong></div>
                </div>
                <div class="w-stamp-row" style="gap:6px;">
                  ${(turf.cities || []).map((c) => `<span class="w-passport-stamp" style="padding:4px 9px; font-size:11px;">✈ ${escapeHtml(c)}</span>`).join("")}
                </div>
                <span class="z-ink-seal passport ${state.wrappedPassportStamped ? "stamped" : ""}" id="z-passport-seal">GOOD BOY CLEARED ✈</span>
              </div>
            </div>
            <div style="font-family:var(--font-mono); font-size:10px; color:var(--ink-muted); font-weight:700; margin:12px 0 6px;">TOP OUTDOOR TURF (EXCL. HOME)</div>
            <div style="display:flex; flex-direction:column; gap:7px;">
              ${spots
                .map(
                  (sp, i) => `
                <div class="w-turf-item" style="font-size:12px;">
                  <span style="font-family:var(--font-mono); font-weight:700; color:#f06423;">#${i + 1}</span>
                  <div>
                    <div style="font-weight:700;">${escapeHtml(sp.name)}</div>
                    <div class="w-lens-bar-bg" style="height:5px; margin-top:2px;"><div class="w-lens-bar-fill" style="width:${Math.max(8, Math.round(((sp.photos || 0) / maxSpot) * 100))}%"></div></div>
                  </div>
                  <span style="font-family:var(--font-mono); font-size:10.5px; color:var(--ink-muted);">${sp.days}d · ${sp.photos}</span>
                </div>`
                )
                .join("")}
            </div>
          </div>
          <div class="z-folio right">10</div>
        </div>
      </div>`;

    // Pages 11 & 12: VOGUE DOODLE vs ZOOMIES TABLOID
    const glam = gvc.glamour || [];
    const chs = gvc.chaos || [];

    const f5Back = `
      <div class="zine-face back z-stock-gallery" data-face="5-back">
        <div class="zine-page-inner z-gutter-right z-col-between wrapped-photo-group">
          <div>
            <div class="z-kicker">07 · COVER STAR EDITION</div>
            <div class="w-vogue-masthead" style="font-size:18px; margin-bottom:8px;">VOGUE DOODLE · TOP 3</div>
            <div class="z-ed-collage">
              ${glam.map((g, k) => renderEditorialShot(g, k, g.fav ? "★ Hearted" : `Score ${g.score}`, k === 0 ? "hero" : "")).join("")}
            </div>
          </div>
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
            <button class="z-vote-btn vogue" data-vote="vogue" type="button">✨ Team Vogue <strong data-vcount="vogue">${votes.vogue}</strong></button>
            <div class="z-folio" style="margin:0;">11</div>
          </div>
        </div>
      </div>`;

    const f6Front = `
      <div class="zine-face front z-stock-kraft" data-face="6-front">
        <div class="zine-page-inner z-gutter-left z-col-between wrapped-photo-group">
          <div>
            <span class="w-tabloid-stamp" style="margin-bottom:8px;">💨 SHUTTER COULDN'T KEEP UP</span>
            <div class="z-ed-collage chaos">
              ${chs
                .map((c, k) =>
                  renderEditorialShot(
                    c,
                    k,
                    c.caption.replace(/\s*[\u{2600}-\u{27BF}\u{1F300}-\u{1FAFF}\uFE0F]+$/gu, ""),
                    k === 0 ? "hero" : ""
                  )
                )
                .join("")}
            </div>
          </div>
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
            <button class="z-vote-btn zoomies" data-vote="zoomies" type="button">💨 Team Zoomies <strong data-vcount="zoomies">${votes.zoomies}</strong></button>
            <div class="z-folio right" style="margin:0;">12</div>
          </div>
        </div>
      </div>`;

    // Sheet 6 Back: Back Cover (Storybook Finale & 2x2 Superlative Stickers)
    const superBooper = state.wrappedBooped.length >= 6;
    const f6Back = `
      <div class="zine-face back z-stock-velvet" data-face="6-back" data-cover="back">
        <div class="zine-page-inner z-col-between">
          <div>
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
              <div class="z-kicker">08 · STORYBOOK FINALE &amp; SUPERLATIVES</div>
              <div style="display:flex; align-items:center; gap:6px;">
                ${superBooper ? `<span class="z-boop-trophy">🏆 Super Booper 6/6</span>` : ""}
                <button class="z-tag-celebrate" data-celebrate="1" type="button" title="Launch celebration confetti">#0425-SNOWY 🎉</button>
              </div>
            </div>
            <div class="w-holo-card z-back-holo" id="w-holo-card">
              <span class="w-holo-sheen" aria-hidden="true"></span>
              ${
                per.cover_src
                  ? `<img class="w-persona-cover z-back-cover-img wrapped-photo-group" src="${escapeHtml(assetUrl(per.cover_src))}" style="object-position:${escapeHtml(per.cover_pos || "50% 45%")};" alt="Snowy ${escapeHtml(yrLabel)} Cover" data-lightbox="${escapeHtml(assetUrl(per.cover_src))}" data-caption="${escapeHtml("Snowy · " + yrLabel + " Storybook Cover")}"/>`
                  : ""
              }
              <div style="position:relative; z-index:1; min-width:0;">
                <span class="w-holo-foil-bar" style="font-size:9px;">✦ ${escapeHtml(yrLabel.toUpperCase())} EDITION · GOOD BOY SCRAPBOOK</span>
                <h4 style="margin:5px 0 3px; font-family:var(--font-display); font-size:19px; line-height:1.1; color:#3b2e26;">${escapeHtml(per.title || "Main-Character Fluffy Boy")}</h4>
                <p style="margin:0; font-size:11.5px; color:#6b5749; line-height:1.38;">${escapeHtml(per.subtitle || "")}</p>
                <div class="z-back-badges">
                  ${(per.badges || []).map((b) => `<div class="w-pbadge" style="padding:4px 7px; font-size:10.5px;">${escapeHtml(b)}</div>`).join("")}
                </div>
              </div>
            </div>
            <div class="z-awards-grid">
              ${awards
                .map(
                  (aw, idx) => `
                <button class="z-award-sticker" type="button" data-award-idx="${idx}" data-award-icon="${aw.icon}" title="Tap to pop!">
                  <div class="z-aw-top">
                    <span class="z-aw-icon">${aw.icon}</span>
                    <span class="z-aw-title">${escapeHtml(aw.title)}</span>
                  </div>
                  <div class="z-aw-stat">${escapeHtml(aw.stat)}</div>
                  <div class="z-aw-detail">${escapeHtml(aw.detail)}</div>
                </button>`
                )
                .join("")}
            </div>
          </div>
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
            <div style="display:flex; gap:7px; flex-wrap:wrap;">
              <button id="btn-download-wrapped" class="btn btn-primary btn-sm" type="button">Save Poster</button>
              <button id="btn-copy-wrapped" class="btn btn-tangerine btn-sm" type="button">Copy</button>
            </div>
            <div class="z-folio">FIN 🐾</div>
          </div>
        </div>
      </div>`;

    const decorateFace = (faceHtml, faceId, addCurl = false) => {
      const curlHtml = addCurl ? `<span class="z-page-curl" aria-hidden="true"></span>` : "";
      const stickerLayer = `<div class="z-sticker-layer" data-sticker-face="${faceId}">${renderFaceStickersHtml(state.wrappedYear, faceId)}</div>`;
      return faceHtml.replace(/<\/div>\s*$/, `${curlHtml}${stickerLayer}</div>`);
    };

    return [
      [decorateFace(f0Front, "0-front"), decorateFace(f0Back, "0-back")],
      [decorateFace(f1Front, "1-front", true), decorateFace(f1Back, "1-back")],
      [decorateFace(f2Front, "2-front", true), decorateFace(f2Back, "2-back")],
      [decorateFace(f3Front, "3-front", true), decorateFace(f3Back, "3-back")],
      [decorateFace(f4Front, "4-front", true), decorateFace(f4Back, "4-back")],
      [decorateFace(f5Front, "5-front", true), decorateFace(f5Back, "5-back")],
      [decorateFace(f6Front, "6-front", true), decorateFace(f6Back, "6-back")],
    ];
  }

  function animateWrappedCounters() {
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    $$("#wrapped-stage [data-countup]").forEach((el) => {
      const target = parseFloat(el.dataset.countup);
      if (!Number.isFinite(target) || target <= 0) return;
      const dec = Number(el.dataset.decimals || 0);
      const suffix = el.dataset.suffix || "";
      const start = performance.now();
      const dur = 480;
      const step = (now) => {
        const p = Math.min(1, (now - start) / dur);
        const eased = 1 - Math.pow(1 - p, 3);
        const val = target * eased;
        el.textContent = (dec > 0 ? val.toFixed(dec) : Math.round(val).toLocaleString()) + suffix;
        if (p < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
  }

  function applyZineProgress(rawP) {
    const maxP = ZINE_SPREADS.length - 1;
    const p = Math.max(0, Math.min(maxP, Number.isFinite(rawP) ? rawP : 0));
    state.wrappedProgress = p;
    const book = $("#zine-book");
    if (!book) return;

    const lastInner = maxP - 1;
    const tx = p < 1 ? -25 * (1 - p) : p > lastInner ? 25 * (p - lastInner) : 0;
    book.style.setProperty("--book-tx", `${tx.toFixed(3)}%`);

    const leftStack = p < 0.35 ? 0 : Math.max(0, Math.min(6, p - 0.3));
    const rightStack = p > maxP - 0.35 ? 0 : Math.max(0, Math.min(6, (maxP - 0.7) - p));
    book.style.setProperty("--left-stack", leftStack.toFixed(2));
    book.style.setProperty("--right-stack", rightStack.toFixed(2));

    const sheets = Array.from(book.querySelectorAll(".zine-sheet"));
    const N = sheets.length;
    const settled = Math.max(0, Math.min(maxP, Math.round(p)));
    const pop = Math.max(0, 1 - Math.abs(p - settled) * 2.2);
    book.dataset.spread = String(settled);
    book.style.setProperty("--pop", pop.toFixed(3));

    const standee = $("#zine-popup-standee");
    const standeeImg = $("#zine-standee-img");
    const standeeTip = $("#zine-standee-tip");
    const standeeData = WRAPPED_STANDEES[settled];
    if (standee && standeeImg) {
      if (standeeData && pop > 0.12) {
        const targetSrc = assetUrl(standeeData.src);
        if (standeeImg.getAttribute("src") !== targetSrc) {
          standeeImg.setAttribute("src", targetSrc);
        }
        if (standeeTip) {
          const isBooped = state.wrappedBooped.includes(settled);
          standeeTip.textContent = isBooped ? "Booped! 🐾" : "Boop me!";
          standee.classList.toggle("booped", isBooped);
        }
        standee.classList.remove("hidden");
        standee.style.setProperty("--standee-pop", pop.toFixed(3));
      } else {
        standee.classList.add("hidden");
        standee.style.setProperty("--standee-pop", "0");
      }
    }

    sheets.forEach((sh, i) => {
      const t = Math.max(0, Math.min(1, p - i));
      const angle = -180 * t;
      const shade = Math.sin(t * Math.PI) * 0.22;
      sh.style.transform = `rotateY(${angle.toFixed(2)}deg)`;
      sh.style.zIndex = String(t <= 0.5 ? N - i + 10 : i + 11);
      sh.style.setProperty("--turn-shade", shade.toFixed(3));

      const front = sh.querySelector(".zine-face.front");
      const back = sh.querySelector(".zine-face.back");
      const fActive = i === settled;
      const bActive = i === settled - 1;
      if (front) {
        front.dataset.active = fActive ? "true" : "false";
        front.style.pointerEvents = fActive && t < 0.05 ? "auto" : "none";
      }
      if (back) {
        back.dataset.active = bActive ? "true" : "false";
        back.style.pointerEvents = bActive && t > 0.95 ? "auto" : "none";
      }
    });

    const yr = state.wrappedYear === "all" ? "All-Time" : state.wrappedYear;
    const cap = $("#zine-caption");
    const numEl = $("#zine-spread-num");
    if (cap) cap.textContent = zineSpreadLabel(settled, yr);
    if (numEl) numEl.textContent = ZINE_SPREADS[settled]?.num || "";

    const rng = $("#w-zine-scrubber");
    if (rng && Math.abs(parseFloat(rng.value) - p) > 0.002) {
      rng.value = p.toFixed(3);
    }
    const prevBtn = $("#btn-w-prev");
    const nextBtn = $("#btn-w-next");
    if (prevBtn) prevBtn.disabled = settled === 0;
    if (nextBtn) nextBtn.textContent = settled === maxP ? "↺ Cover" : "Next →";

    $$(".zine-tick").forEach((dot, i) => {
      dot.classList.toggle("active", i === settled);
    });
  }

  function cancelZineAnim() {
    if (state.wrappedAnimRaf) {
      cancelAnimationFrame(state.wrappedAnimRaf);
      state.wrappedAnimRaf = null;
    }
  }

  function animateZineTo(targetIdx, { playSound = true } = {}) {
    const maxP = ZINE_SPREADS.length - 1;
    const clampedTarget = Math.max(0, Math.min(maxP, Math.round(targetIdx)));
    const startP = state.wrappedProgress;
    if (Math.abs(clampedTarget - startP) < 0.005) {
      applyZineProgress(clampedTarget);
      return;
    }
    cancelZineAnim();
    if (playSound) playWrappedChime("flip");
    const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      applyZineProgress(clampedTarget);
      if (clampedTarget === maxP) triggerWrappedConfetti();
      return;
    }
    const dur = Math.max(240, Math.min(620, Math.abs(clampedTarget - startP) * 440));
    const t0 = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - t0) / dur);
      const eased = 1 - Math.pow(1 - k, 3);
      applyZineProgress(startP + (clampedTarget - startP) * eased);
      if (k < 1) {
        state.wrappedAnimRaf = requestAnimationFrame(step);
      } else {
        state.wrappedAnimRaf = null;
        applyZineProgress(clampedTarget);
        if (clampedTarget === maxP) {
          triggerWrappedConfetti();
          playWrappedChime("finale");
        }
      }
    };
    state.wrappedAnimRaf = requestAnimationFrame(step);
  }

  function renderWrapped() {
    const wrapped = state.data.wrapped;
    const stage = $("#wrapped-stage");
    const chaps = $("#wrapped-chapters");
    if (!stage || !wrapped || !wrapped.years) return;

    const yr = wrapped.years[state.wrappedYear] ? state.wrappedYear : wrapped.default_year || "2026";
    state.wrappedYear = yr;
    const d = wrapped.years[yr];
    const yrLabel = yr === "all" ? "All-Time" : yr;

    const titleYr = $("#wrapped-title-year");
    if (titleYr) titleYr.textContent = yrLabel;
    $$("#wrapped-year-tabs .pill").forEach((b) => b.classList.toggle("active", b.dataset.wyear === yr));
    const modeBtn = $("#btn-wrapped-mode");
    if (modeBtn) modeBtn.textContent = state.wrappedMode === "story" ? "Grid" : "Book";
    if (chaps) chaps.style.display = "none";

    cancelZineAnim();
    const sheetPairs = renderZineSheets(d, yrLabel);

    if (state.wrappedMode === "all") {
      const flatRows = [];
      flatRows.push(`
        <div class="zine-flat-single">
          <div class="zine-flat-label">${escapeHtml(zineSpreadLabel(0, yrLabel))}</div>
          <div class="zine-flat-card single">${sheetPairs[0][0]}</div>
        </div>`);
      for (let s = 1; s < sheetPairs.length; s++) {
        flatRows.push(`
          <div class="zine-flat-spread-row">
            <div class="zine-flat-label">${escapeHtml(ZINE_SPREADS[s].num)} · ${escapeHtml(ZINE_SPREADS[s].label)}</div>
            <div class="zine-flat-pair">
              <div class="zine-flat-card">${sheetPairs[s - 1][1]}</div>
              <div class="zine-flat-card">${sheetPairs[s][0]}</div>
            </div>
          </div>`);
      }
      flatRows.push(`
        <div class="zine-flat-single">
          <div class="zine-flat-label">BACK · ${escapeHtml(ZINE_SPREADS[ZINE_SPREADS.length - 1].label)}</div>
          <div class="zine-flat-card single">${sheetPairs[sheetPairs.length - 1][1]}</div>
        </div>`);
      stage.innerHTML = `<div class="zine-theater flat"><div class="zine-flat-grid">${flatRows.join("")}</div></div>`;
      animateWrappedCounters();
      return;
    }

    const p = Math.max(0, Math.min(ZINE_SPREADS.length - 1, state.wrappedProgress || 0));
    state.wrappedProgress = p;
    const sheetsHtml = sheetPairs
      .map(
        ([frontHtml, backHtml], i) => `
      <div class="zine-sheet" data-sheet="${i}">
        ${frontHtml}
        ${backHtml}
      </div>`
      )
      .join("");

    const boopCnt = state.wrappedBooped.length;
    const craftStampsHtml = WRAPPED_STAMPS.map(
      (st) =>
        `<button class="z-stamp-btn ${state.wrappedStamp === st.id ? "active" : ""}" data-stamp="${st.id}" type="button" title="Stamp ${st.label} onto page">${st.emoji}</button>`
    ).join("");

    stage.innerHTML = `
      <div class="zine-theater ${state.wrappedStamp ? "stamping" : ""}">
        <div class="zine-viewport">
          <div id="zine-book" class="zine-book">
            <div class="z-book-edge left" aria-hidden="true"></div>
            <div class="z-book-edge right" aria-hidden="true"></div>
            ${sheetsHtml}
            <button id="zine-popup-standee" class="z-popup-standee hidden" type="button" aria-label="Pet pop-up Snowy">
              <img id="zine-standee-img" src="" alt="Pop-up Snowy" />
              <span id="zine-standee-tip" class="z-standee-tip">Boop me!</span>
            </button>
          </div>
        </div>
        <div class="zine-controls">
          <div class="zine-controls-meta">
            <span id="zine-spread-num" class="zine-spread-num">COVER</span>
            <strong id="zine-caption" class="zine-caption">${escapeHtml(zineSpreadLabel(Math.round(p), yrLabel))}</strong>
          </div>
          <div class="zine-scrubber-bar">
            <button id="btn-w-prev" class="zine-nav-btn" type="button" aria-label="Previous spread">← Prev</button>
            <div class="zine-track-box">
              <input id="w-zine-scrubber" class="zine-scrubber" type="range" min="0" max="${ZINE_SPREADS.length - 1}" step="0.01" value="${p.toFixed(2)}" aria-label="Turn 3D zine pages" />
              <div class="zine-ticks" aria-label="Jump to spread">
                ${ZINE_SPREADS.map((sp, i) => `<button class="zine-tick" data-wtick="${i}" type="button" title="${escapeHtml(sp.num + " · " + sp.label)}"></button>`).join("")}
              </div>
            </div>
            <button id="btn-w-next" class="zine-nav-btn primary" type="button">Next →</button>
          </div>
          <div class="z-craft-bar" aria-label="Interactive sticker craft tray and pop-up hunt progress">
            <span class="z-craft-lbl">Stickers</span>
            <div class="z-stamp-tray">${craftStampsHtml}</div>
            <button id="btn-clear-stickers" class="z-craft-clear" type="button" title="Clear stickers on this spread">🧹</button>
            <span id="z-boop-pill" class="z-boop-pill ${boopCnt >= 6 ? "complete" : ""}" title="Find & boop Pop-Up Snowy across all 6 spreads">🐾 ${boopCnt}/6</span>
          </div>
        </div>
      </div>`;

    applyZineProgress(p);
    animateWrappedCounters();
  }

  async function downloadWrappedPoster() {
    const d = state.data.wrapped?.years?.[state.wrappedYear];
    if (!d) return;
    const yrLabel = state.wrappedYear === "all" ? "ALL-TIME" : state.wrappedYear;
    const t = d.takeover || {};
    const per = d.persona || {};

    const canvas = document.createElement("canvas");
    canvas.width = 1080;
    canvas.height = 1440;
    const ctx = canvas.getContext("2d");

    // Warm storybook pastel backdrop + soft watercolor caramel border
    ctx.fillStyle = "#faf3e6";
    ctx.fillRect(0, 0, 1080, 1440);
    ctx.strokeStyle = "#ead6ba";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.roundRect(36, 36, 1008, 1368, 32);
    ctx.stroke();

    // Tangerine-caramel storybook header band
    ctx.fillStyle = "#f06423";
    ctx.beginPath();
    ctx.roundRect(36, 36, 1008, 220, [32, 32, 0, 0]);
    ctx.fill();
    ctx.fillStyle = "#fff3c4";
    ctx.font = "700 26px 'JetBrains Mono', monospace";
    ctx.fillText(`SNOWY ♂ · BORN APR 25, 2024 · ${yrLabel} SCRAPBOOK`, 78, 96);
    ctx.fillStyle = "#fffdf8";
    ctx.font = "700 60px 'Fredoka', sans-serif";
    ctx.fillText(per.title || "Main-Character Fluffy Boy", 78, 174);
    ctx.fillStyle = "rgba(255, 253, 248, 0.9)";
    ctx.font = "600 24px 'Nunito', sans-serif";
    ctx.fillText("Australian Labradoodle · SF → LA ↔ Shanghai", 78, 222);

    // Load cover photo if available
    const coverSrc = per.cover_src ? assetUrl(per.cover_src) : "";
    if (coverSrc) {
      try {
        const img = await new Promise((resolve, reject) => {
          const im = new Image();
          im.crossOrigin = "anonymous";
          im.onload = () => resolve(im);
          im.onerror = reject;
          im.src = coverSrc;
        });
        const px = 78;
        const py = 292;
        const pw = 924;
        const ph = 660;
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(px, py, pw, ph, 28);
        ctx.clip();
        const scale = Math.max(pw / img.width, ph / img.height);
        const dw = img.width * scale;
        const dh = img.height * scale;
        ctx.drawImage(img, px + (pw - dw) / 2, py + (ph - dh) / 2, dw, dh);
        ctx.restore();
      } catch {}
    }

    // 4 Meaningful Storybook Stat Cards
    const duo = d.duo || {};
    const boxes = [
      { k: "CAMERA ROLL SHARE", v: `${t.share_pct || 0}%`, sub: `${(t.snowy_total || 0).toLocaleString()} items · ${t.storage_gb || 0} GB`, bg: "#fff8df" },
      { k: "VIDEO & HEARTED", v: `${t.video_minutes || 0}m`, sub: `≈ ${t.movies_equiv || 0} movies · ★ ${t.favorites || 0} hearted`, bg: "#eef7ff" },
      { k: "YANA × SNOWY", v: `${(duo.count || t.yana_co_count || 0).toLocaleString()}`, sub: `${duo.days || 0} days side by side`, bg: "#fff1ea" },
      { k: "#1 OUTDOOR TURF", v: per.top_spot || "Pudong Riverside", sub: `${d.turf?.unique_spots || 0} pins · ${d.turf?.furthest_trip?.km || 0} km max`, bg: "#f1fae6" },
    ];
    boxes.forEach((b, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const bx = 78 + col * 472;
      const by = 980 + row * 165;
      ctx.fillStyle = b.bg;
      ctx.beginPath();
      ctx.roundRect(bx, by, 452, 144, 24);
      ctx.fill();

      ctx.fillStyle = "#d9581e";
      ctx.font = "700 19px 'JetBrains Mono', monospace";
      ctx.fillText(b.k, bx + 26, by + 40);
      ctx.fillStyle = "#3b2e26";
      ctx.font = "700 37px 'Fredoka', sans-serif";
      const valTxt = String(b.v).length > 18 ? String(b.v).slice(0, 17) + "…" : String(b.v);
      ctx.fillText(valTxt, bx + 26, by + 90);
      ctx.fillStyle = "#6b5749";
      ctx.font = "600 20px 'Nunito', sans-serif";
      ctx.fillText(b.sub, bx + 26, by + 124);
    });

    ctx.fillStyle = "#7a6556";
    ctx.font = "700 21px 'JetBrains Mono', monospace";
    ctx.fillText("yana108.github.io/snowy · READ-ONLY ICLOUD SCRAPBOOK", 78, 1368);

    canvas.toBlob((blob) => {
      if (!blob) return;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `snowy-${state.wrappedYear}-wrapped.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      showToast(`Saved snowy-${state.wrappedYear}-wrapped.png! 🖼️`);
    }, "image/png");
  }

  function formatAgeMonths(m) {
    const mo = Math.max(1, Math.round(Number(m) || 1));
    if (mo < 12) return `${mo} mo`;
    const yr = Math.floor(mo / 12);
    const rem = mo % 12;
    return `${yr}y ${rem}m`;
  }

  function stopGrowPlayback() {
    state.plGrowPlaying = false;
    if (state.plGrowTimer) {
      clearInterval(state.plGrowTimer);
      state.plGrowTimer = null;
    }
    const btn = $("#btn-pl-grow-play");
    if (btn) {
      btn.textContent = "▶ Play";
      btn.setAttribute("aria-pressed", "false");
    }
  }

  function toggleGrowPlayback() {
    if (state.plGrowPlaying) {
      stopGrowPlayback();
      return;
    }
    state.plGrowPlaying = true;
    const btn = $("#btn-pl-grow-play");
    if (btn) {
      btn.textContent = "⏸ Pause";
      btn.setAttribute("aria-pressed", "true");
    }
    state.plGrowTimer = setInterval(() => {
      setGrowFrame(state.plGrowIdx + 1);
    }, state.plGrowSpeed);
  }

  function setGrowFrame(idx) {
    const growth = state.data?.photolab?.growth || [];
    if (!growth.length) return;
    const clamped = ((idx % growth.length) + growth.length) % growth.length;
    state.plGrowIdx = clamped;
    const item = growth[clamped];
    const img = $("#pl-grow-img");
    const ageEl = $("#pl-grow-age");
    const metaEl = $("#pl-grow-meta");
    const rng = $("#pl-grow-range");
    if (img) img.src = assetUrl(item.src);
    if (ageEl) ageEl.textContent = item.age_label;
    if (metaEl) metaEl.textContent = `${item.date} · ${item.place}`;
    if (rng && Number(rng.value) !== clamped) rng.value = String(clamped);
    $$("#pl-contact-grid [data-plgidx]").forEach((btn, i) => {
      btn.classList.toggle("is-active", i === clamped);
    });
  }

  function setCurtainSplit(pct) {
    const clamped = Math.max(0, Math.min(100, Math.round(pct * 2) / 2));
    state.plCompareSplit = clamped;
    const wrap = $("#pl-curtain-wrap");
    const before = $("#pl-curtain-before");
    const line = $("#pl-curtain-line");
    const knobWrap = $("#pl-curtain-knob-wrap");
    const tagL = $("#pl-curtain-tag-l");
    const tagR = $("#pl-curtain-tag-r");
    if (wrap) wrap.setAttribute("aria-valuenow", String(Math.round(clamped)));
    if (before) before.style.clipPath = `inset(0 ${100 - clamped}% 0 0)`;
    if (line) {
      line.style.left = `${clamped}%`;
      line.style.opacity = clamped <= 0.5 || clamped >= 99.5 ? "0" : "1";
    }
    if (knobWrap) knobWrap.style.left = `${clamped}%`;
    if (tagL) tagL.style.opacity = clamped < 18 ? "0" : "1";
    if (tagR) tagR.style.opacity = clamped > 82 ? "0" : "1";
  }

  function buildGameDeck(mode) {
    const det = state.data?.photolab?.detective || {};
    const pool = mode === "breed" ? [...(det.breed_rounds || [])] : [...(det.age_rounds || [])];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool.slice(0, Math.min(5, pool.length));
  }

  function initDetectiveSession(mode) {
    state.plGameMode = mode || state.plGameMode || "age";
    state.plGameRound = 0;
    state.plGameScore = 0;
    state.plGameStreak = 0;
    state.plGameAnswered = false;
    state.plGameGuessAge = 14;
    state.plGamePickedBreed = null;
    state.plGameDeck = buildGameDeck(state.plGameMode);
  }

  async function downloadFortuneCard(card) {
    if (!card) return;
    const canvas = document.createElement("canvas");
    canvas.width = 900;
    canvas.height = 1180;
    const ctx = canvas.getContext("2d");

    ctx.fillStyle = "#fbf8f1";
    ctx.fillRect(0, 0, 900, 1180);
    ctx.strokeStyle = "#191614";
    ctx.lineWidth = 6;
    ctx.strokeRect(28, 28, 844, 1124);

    // Header bar
    ctx.fillStyle = card.rarity === "SSR" ? "#f06423" : card.rarity === "SR" ? "#191614" : "#3a3530";
    ctx.fillRect(28, 28, 844, 118);
    ctx.fillStyle = "#fffdf8";
    ctx.font = "700 22px 'JetBrains Mono', monospace";
    ctx.fillText(`SNOWY FORTUNE GACHA · ${card.rarity} · VIBE ${card.vibe_pct}%`, 64, 78);
    ctx.font = "700 40px 'Fredoka', sans-serif";
    ctx.fillText(card.title, 64, 126);

    try {
      const img = await new Promise((resolve, reject) => {
        const im = new Image();
        im.crossOrigin = "anonymous";
        im.onload = () => resolve(im);
        im.onerror = reject;
        im.src = assetUrl(card.src);
      });
      const px = 64, py = 176, pw = 772, ph = 580;
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(px, py, pw, ph, 18);
      ctx.clip();
      const scale = Math.max(pw / img.width, ph / img.height);
      const dw = img.width * scale;
      const dh = img.height * scale;
      ctx.drawImage(img, px + (pw - dw) / 2, py + (ph - dh) * 0.42, dw, dh);
      ctx.restore();
      ctx.strokeStyle = "#191614";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(px, py, pw, ph, 18);
      ctx.stroke();
    } catch {}

    ctx.fillStyle = "#b43e0d";
    ctx.font = "700 20px 'JetBrains Mono', monospace";
    ctx.fillText(`${card.date} · AGE ${card.age_label.toUpperCase()} · ${card.place.toUpperCase()}`, 64, 804);

    ctx.fillStyle = "#191614";
    ctx.font = "700 30px 'Fredoka', sans-serif";
    const words = card.fortune.split(" ");
    let line = "";
    let ly = 860;
    for (const w of words) {
      const test = line ? `${line} ${w}` : w;
      if (ctx.measureText(test).width > 760) {
        ctx.fillText(line, 64, ly);
        line = w;
        ly += 42;
      } else {
        line = test;
      }
    }
    if (line) ctx.fillText(line, 64, ly);

    ctx.fillStyle = "#c9f269";
    ctx.beginPath();
    ctx.roundRect(64, 1004, 772, 74, 16);
    ctx.fill();
    ctx.strokeStyle = "#191614";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = "#191614";
    ctx.font = "700 24px 'JetBrains Mono', monospace";
    ctx.fillText(`LUCKY ITEM: ${card.lucky_item.toUpperCase()}`, 94, 1050);

    ctx.fillStyle = "#6f655c";
    ctx.font = "700 18px 'JetBrains Mono', monospace";
    ctx.fillText("yana108.github.io/snowy/#photolab · REAL ICLOUD ARCHIVE", 64, 1126);

    canvas.toBlob((blob) => {
      if (!blob) return;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `snowy-fortune-${card.id}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      showToast(`Saved ${card.title} fortune card! 🎴`);
    }, "image/png");
  }

  async function downloadComparePoster(leftG, rightG) {
    if (!leftG || !rightG) return;
    const canvas = document.createElement("canvas");
    canvas.width = 1200;
    canvas.height = 820;
    const ctx = canvas.getContext("2d");

    ctx.fillStyle = "#fbf8f1";
    ctx.fillRect(0, 0, 1200, 820);
    ctx.strokeStyle = "#191614";
    ctx.lineWidth = 5;
    ctx.strokeRect(24, 24, 1152, 772);

    ctx.fillStyle = "#191614";
    ctx.font = "700 32px 'Fredoka', sans-serif";
    ctx.fillText("SNOWY · THEN & NOW", 56, 86);
    ctx.fillStyle = "#6f655c";
    ctx.font = "700 18px 'JetBrains Mono', monospace";
    ctx.textAlign = "right";
    ctx.fillText("SF → LA ↔ SHANGHAI", 1144, 84);
    ctx.textAlign = "left";

    const loadImg = (src) =>
      new Promise((resolve, reject) => {
        const im = new Image();
        im.crossOrigin = "anonymous";
        im.onload = () => resolve(im);
        im.onerror = reject;
        im.src = assetUrl(src);
      });

    const slots = [
      { g: leftG, x: 56, y: 124, pillBg: "#f06423", pillFg: "#fffdf8" },
      { g: rightG, x: 634, y: 124, pillBg: "#191614", pillFg: "#c7ea2f" },
    ];
    const size = 510;

    for (const s of slots) {
      ctx.fillStyle = "#191614";
      ctx.beginPath();
      ctx.roundRect(s.x + 6, s.y + 6, size, size, 22);
      ctx.fill();

      ctx.fillStyle = "#ebe3d3";
      ctx.beginPath();
      ctx.roundRect(s.x, s.y, size, size, 22);
      ctx.fill();

      try {
        const img = await loadImg(s.g.src);
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(s.x, s.y, size, size, 22);
        ctx.clip();
        const sc = Math.max(size / img.width, size / img.height);
        const dw = img.width * sc;
        const dh = img.height * sc;
        ctx.drawImage(img, s.x + (size - dw) / 2, s.y + (size - dh) / 2, dw, dh);
        ctx.restore();
      } catch {}

      ctx.strokeStyle = "#191614";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(s.x, s.y, size, size, 22);
      ctx.stroke();

      // Age pill at top-left
      const label = String(s.g.age_label || "");
      ctx.font = "700 18px 'JetBrains Mono', monospace";
      const tw = ctx.measureText(label).width + 28;
      ctx.fillStyle = s.pillBg;
      ctx.beginPath();
      ctx.roundRect(s.x + 18, s.y + 18, tw, 36, 18);
      ctx.fill();
      ctx.strokeStyle = "#191614";
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.fillStyle = s.pillFg;
      ctx.textBaseline = "middle";
      ctx.fillText(label, s.x + 32, s.y + 37);
      ctx.textBaseline = "alphabetic";

      // Date & place caption below photo
      ctx.fillStyle = "#191614";
      ctx.font = "700 22px 'Fredoka', sans-serif";
      ctx.fillText(s.g.date || "", s.x + 4, s.y + size + 44);
      ctx.fillStyle = "#5f564d";
      ctx.font = "600 17px 'Nunito', sans-serif";
      ctx.fillText(s.g.place || "", s.x + 4, s.y + size + 74);
    }

    // Center tangerine bridge badge
    ctx.fillStyle = "#f06423";
    ctx.beginPath();
    ctx.arc(600, 379, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#191614";
    ctx.lineWidth = 3.5;
    ctx.stroke();
    ctx.fillStyle = "#fffdf8";
    ctx.font = "700 24px 'JetBrains Mono', monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("→", 600, 380);
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";

    ctx.fillStyle = "#8c8176";
    ctx.font = "700 15px 'JetBrains Mono', monospace";
    ctx.fillText("yana108.github.io/snowy/#photolab", 56, 766);

    canvas.toBlob((blob) => {
      if (!blob) return;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `snowy-then-vs-now-${leftG.month || "a"}-${rightG.month || "b"}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      showToast("Saved Then & Now PNG ✨");
    }, "image/png");
  }

  function renderPhotoLab() {
    const lab = state.data?.photolab;
    const stage = $("#photolab-stage");
    if (!stage || !lab) return;

    $$("#photolab-tabs .pill").forEach((b) => {
      b.classList.toggle("active", b.dataset.pltab === state.plTab);
    });

    const growth = lab.growth || [];
    const gacha = lab.gacha || [];
    if (state.plTab !== "grow") stopGrowPlayback();

    if (state.plTab === "grow") {
      if (!growth.length) {
        stage.innerHTML = `<div class="pl-card">No growth frames loaded yet.</div>`;
        return;
      }
      if (!state.plGrowPreloaded) {
        state.plGrowPreloaded = true;
        growth.forEach((g) => {
          const im = new Image();
          im.src = assetUrl(g.src);
        });
      }
      const gIdx = Math.max(0, Math.min(growth.length - 1, state.plGrowIdx));
      state.plGrowIdx = gIdx;
      const curG = growth[gIdx];
      const lIdx = Math.max(0, Math.min(growth.length - 1, state.plCompareL));
      const rIdx = state.plCompareR < 0 ? growth.length - 1 : Math.max(0, Math.min(growth.length - 1, state.plCompareR));
      state.plCompareL = lIdx;
      state.plCompareR = rIdx;
      const leftG = growth[lIdx];
      const rightG = growth[rIdx];
      const isTL = state.plGrowView !== "compare";
      if (!isTL) stopGrowPlayback();
      const split = Math.max(0, Math.min(100, state.plCompareSplit));
      state.plCompareSplit = split;
      const speedLabel = state.plGrowSpeed <= 220 ? "2×" : state.plGrowSpeed >= 600 ? "0.6×" : "1×";

      const stageCanvasHtml = isTL
        ? `<div class="pl-cinema-box clickable" title="Click to play or pause">
            <img id="pl-grow-img" src="${escapeHtml(assetUrl(curG.src))}" alt="Snowy growth ${escapeHtml(curG.age_label)}" />
            <span id="pl-grow-age" class="pl-float-tag top">${escapeHtml(curG.age_label)}</span>
            <span id="pl-grow-meta" class="pl-float-tag bot">${escapeHtml(curG.date)} · ${escapeHtml(curG.place)}</span>
          </div>`
        : `<div id="pl-curtain-wrap" class="pl-curtain-wrap" tabindex="0" role="slider" aria-label="Compare Then and Now" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(split)}">
            <div id="pl-curtain-box" class="pl-curtain-box">
              <img src="${escapeHtml(assetUrl(rightG.src))}" alt="Snowy B ${escapeHtml(rightG.age_label)}" />
              <span id="pl-curtain-tag-r" class="pl-float-tag right" style="opacity:${split > 82 ? 0 : 1};">${escapeHtml(rightG.age_label)}</span>
              <div id="pl-curtain-before" class="pl-curtain-before" style="clip-path: inset(0 ${100 - split}% 0 0);">
                <img src="${escapeHtml(assetUrl(leftG.src))}" alt="Snowy A ${escapeHtml(leftG.age_label)}" />
                <span id="pl-curtain-tag-l" class="pl-float-tag top" style="opacity:${split < 18 ? 0 : 1};">${escapeHtml(leftG.age_label)}</span>
              </div>
              <div id="pl-curtain-line" class="pl-curtain-line" style="left:${split}%; opacity:${split <= 0.5 || split >= 99.5 ? 0 : 1};"></div>
            </div>
            <div id="pl-curtain-knob-wrap" class="pl-curtain-knob-wrap" style="left:${split}%;">
              <span class="pl-curtain-knob" aria-hidden="true">↔</span>
            </div>
          </div>`;

      const rightActionsHtml = isTL
        ? `<button id="btn-pl-grow-play" class="btn btn-primary btn-sm" type="button" aria-pressed="${String(state.plGrowPlaying)}">${state.plGrowPlaying ? "⏸ Pause" : "▶ Play"}</button>
           <button id="btn-pl-grow-speed" class="btn btn-sm" type="button">${speedLabel}</button>`
        : `<button id="btn-pl-slot-a" class="pl-slot-chip slot-a ${state.plCompareSlot === "A" ? "active" : ""}" type="button"><b>A</b> ${escapeHtml(leftG.age_label)}</button>
           <button id="btn-pl-slot-b" class="pl-slot-chip slot-b ${state.plCompareSlot === "B" ? "active" : ""}" type="button"><b>B</b> ${escapeHtml(rightG.age_label)}</button>
           <button id="btn-pl-cmp-swap" class="btn btn-sm btn-icon" type="button" title="Swap A and B" aria-label="Swap A and B">⇄</button>`;

      const footHtml = isTL
        ? `<span class="pl-foot-mono">${escapeHtml(growth[0].month)}</span>
           <input id="pl-grow-range" class="pl-range" type="range" min="0" max="${growth.length - 1}" value="${gIdx}" aria-label="Scrub Snowy's growth timeline" />
           <span class="pl-foot-mono">${escapeHtml(growth[growth.length - 1].month)}</span>`
        : `<span class="pl-foot-mono">${escapeHtml(leftG.date)} vs ${escapeHtml(rightG.date)}</span>
           <div style="display:flex; align-items:center; gap:8px;">
             <button id="btn-pl-split-reset" class="btn-note-quiet" type="button">50/50</button>
             <button id="btn-pl-save-compare" class="btn btn-primary btn-sm" type="button">Save PNG</button>
           </div>`;

      stage.innerHTML = `
        <div class="pl-studio pl-studio-grow">
          <div class="pl-stage-col">${stageCanvasHtml}</div>
          <div class="pl-side-col">
            <div class="pl-side-bar">
              <div class="pl-mode-seg" role="tablist" aria-label="Grow-Up View">
                <button id="btn-pl-view-tl" class="pl-seg-btn ${isTL ? "active" : ""}" type="button" aria-selected="${String(isTL)}">Time-Lapse</button>
                <button id="btn-pl-view-cmp" class="pl-seg-btn ${!isTL ? "active" : ""}" type="button" aria-selected="${String(!isTL)}">Compare</button>
              </div>
              <div class="pl-side-actions">${rightActionsHtml}</div>
            </div>

            <div id="pl-contact-grid" class="pl-contact-grid">
              ${growth
                .map((g, i) => {
                  let cls = "pl-tile";
                  let badge = "";
                  if (isTL) {
                    if (i === gIdx) cls += " is-active";
                  } else {
                    if (i === lIdx) {
                      cls += " is-slot-a";
                      badge = `<span class="pl-tile-tag tag-a">A</span>`;
                    }
                    if (i === rIdx) {
                      cls += " is-slot-b";
                      badge += `<span class="pl-tile-tag tag-b${i === lIdx ? " second" : ""}">B</span>`;
                    }
                  }
                  const stamp = escapeHtml(g.month.slice(2).replace("-", "."));
                  return `
                <button class="${cls}" data-plgidx="${i}" type="button" title="${escapeHtml(g.date + " · " + g.age_label)}">
                  <img src="${escapeHtml(assetUrl(g.src))}" alt="${escapeHtml(g.month)}" loading="lazy" />
                  ${badge}
                  <span class="pl-tile-date">${stamp}</span>
                </button>`;
                })
                .join("")}
            </div>

            <div class="pl-side-foot">${footHtml}</div>
          </div>
        </div>`;
      return;
    }

    if (state.plTab === "gacha") {
      if (!gacha.length) {
        stage.innerHTML = `<div class="pl-card">No gacha cards available yet.</div>`;
        return;
      }
      if (!state.plGachaCurrent) {
        const firstUnlocked = gacha.find((c) => state.plGachaUnlocked.includes(c.id));
        state.plGachaCurrent = firstUnlocked || gacha[0];
      }
      const card = state.plGachaCurrent;
      const unlockedSet = new Set(state.plGachaUnlocked);
      const rarityLower = (card.rarity || "R").toLowerCase();
      stage.innerHTML = `
        <div class="pl-studio pl-studio-gacha">
          <div class="pl-gacha-split">
            <div class="pl-gacha-pane">
              <div class="pl-card-head">
                <h3 class="pl-card-title">Fortune Dispenser</h3>
                <span id="pl-gacha-count" class="pl-pill-mono">${unlockedSet.size} / ${gacha.length}</span>
              </div>
              <div id="pl-gacha-machine" class="pl-gacha-machine ${state.plGachaSpinning ? "shaking" : ""}">
                <div class="pl-dome">
                  <span class="pl-cap c1"></span>
                  <span class="pl-cap c2"></span>
                  <span class="pl-cap c3"></span>
                  <span class="pl-cap c4"></span>
                  <span class="pl-cap c5"></span>
                  <span class="pl-cap c6"></span>
                </div>
                <button id="btn-pl-pull" class="btn btn-tangerine" type="button" ${state.plGachaSpinning ? "disabled" : ""}>Pull Capsule</button>
              </div>
              <div class="pl-album-grid">
                ${gacha
                  .map((c) => {
                    const has = unlockedSet.has(c.id);
                    const isCur = c.id === card.id;
                    return has
                      ? `<button class="pl-album-slot unlocked ${isCur ? "active" : ""}" data-plcard="${escapeHtml(c.id)}" type="button" title="${escapeHtml(c.rarity + " · " + c.title)}">
                          <img src="${escapeHtml(assetUrl(c.src))}" style="object-position:${escapeHtml(c.pos || "50% 45%")};" alt="${escapeHtml(c.title)}" loading="lazy"/>
                          <span class="pl-slot-r ${c.rarity.toLowerCase()}">${c.rarity}</span>
                        </button>`
                      : `<span class="pl-album-slot locked" title="Locked ${c.rarity} capsule">?</span>`;
                  })
                  .join("")}
              </div>
            </div>

            <div class="pl-fortune-pane ${rarityLower}">
              <div class="pl-fortune-top">
                <span class="pl-rarity-badge ${rarityLower}">${card.rarity === "SSR" ? "✦ SSR" : card.rarity === "SR" ? "★ SR" : "● R"}</span>
                <span class="pl-pill-mono">VIBE ${card.vibe_pct}%</span>
              </div>
              <div class="pl-fortune-img-wrap" data-lightbox="${escapeHtml(assetUrl(card.src))}" data-caption="${escapeHtml(card.title + " · " + card.date + " (" + card.age_label + ") · " + card.place)}">
                <img src="${escapeHtml(assetUrl(card.src))}" style="object-position:${escapeHtml(card.pos || "50% 45%")};" alt="${escapeHtml(card.title)}" />
              </div>
              <div class="pl-fortune-body">
                <div class="pl-fortune-meta">${escapeHtml(card.date)} · ${escapeHtml(card.age_label)} · ${escapeHtml(card.place)}</div>
                <h4 class="pl-fortune-title">${escapeHtml(card.title)}</h4>
                <p class="pl-fortune-mood">${escapeHtml(card.mood)}</p>
                <div class="pl-fortune-quote">“${escapeHtml(card.fortune)}”</div>
                <div class="pl-fortune-foot">
                  <span class="pl-lucky-pill">Lucky: <strong>${escapeHtml(card.lucky_item)}</strong></span>
                  <button id="btn-pl-save-fortune" class="btn btn-primary btn-sm" type="button">Save PNG</button>
                </div>
              </div>
            </div>
          </div>
        </div>`;
      return;
    }

    // Tab 3: Photo Detective (5-Round Age Guess OR AI Breed Mix-Up)
    if (!state.plGameDeck.length) {
      initDetectiveSession(state.plGameMode);
    }
    const deck = state.plGameDeck;
    const isFinished = state.plGameRound >= deck.length;
    const isBreed = state.plGameMode === "breed";
    const curQ = deck[Math.min(state.plGameRound, Math.max(0, deck.length - 1))] || {};

    let rightPanelHtml = "";
    if (isFinished) {
      const maxPts = deck.length * 100;
      const rank = state.plGameScore >= maxPts * 0.85 ? "🏆 Certified Snowy Mom/Dad!" : state.plGameScore >= maxPts * 0.55 ? "🐾 Sharp-Eyed Buddy!" : "👀 Cozy Casual Viewer!";
      rightPanelHtml = `
        <div class="pl-game-done">
          <h3 style="margin:6px 0; font-family:var(--font-display); font-size:32px;">${state.plGameScore} / ${maxPts} pts</h3>
          <p style="font-size:15px; font-weight:700; color:#b43e0d; margin:0 0 14px;">${rank}</p>
          <button id="btn-pl-game-restart" class="btn btn-primary" type="button">Play Again ↻</button>
        </div>`;
    } else if (isBreed) {
      const answered = state.plGameAnswered;
      rightPanelHtml = `
        <div>
          <h3 class="pl-card-title" style="margin:4px 0 8px;">What breed did Apple Photos guess?</h3>
          <div class="pl-breed-opts">
            ${(curQ.options || [])
              .map((opt) => {
                let cls = "pl-breed-btn";
                if (answered) {
                  if (opt === curQ.ai_breed) cls += " correct";
                  else if (opt === state.plGamePickedBreed) cls += " wrong";
                  else cls += " dimmed";
                }
                return `<button class="${cls}" data-plbreed="${escapeHtml(opt)}" type="button" ${answered ? "disabled" : ""}>${escapeHtml(opt)}</button>`;
              })
              .join("")}
          </div>
          ${
            answered
              ? `<div class="pl-reveal-box">
                  <strong>${state.plGamePickedBreed === curQ.ai_breed ? "✅ Nailed it! (+100 pts)" : `Tagged: ${escapeHtml(curQ.ai_breed)}`}</strong>
                  <p>${escapeHtml(curQ.quip)} · ${escapeHtml(curQ.date)} (${escapeHtml(curQ.place)})</p>
                  <button id="btn-pl-game-next" class="btn btn-primary btn-sm" type="button">${state.plGameRound + 1 >= deck.length ? "Finish →" : "Next →"}</button>
                </div>`
              : ``
          }
        </div>`;
    } else {
      const answered = state.plGameAnswered;
      const diff = Math.abs(state.plGameGuessAge - (curQ.age_months || 12));
      const ptsEarned = diff <= 1 ? 100 : diff <= 3 ? 75 : diff <= 6 ? 45 : 15;
      rightPanelHtml = `
        <div>
          <h3 class="pl-card-title" style="margin:4px 0 10px;">How old was Snowy here?</h3>
          <div class="pl-age-readout">${formatAgeMonths(state.plGameGuessAge)} <span style="opacity:0.6; font-size:13px;">(${state.plGameGuessAge} months)</span></div>
          <input id="pl-age-guess" class="pl-range" type="range" min="3" max="32" value="${state.plGameGuessAge}" ${answered ? "disabled" : ""} aria-label="Guess Snowy's age in months" />
          <div style="display:flex; justify-content:space-between; font-family:var(--font-mono); font-size:10px; color:var(--ink-muted); margin:4px 0 14px;">
            <span>3 mo</span><span>1.5 yr</span><span>2y 8m</span>
          </div>
          ${
            answered
              ? `<div class="pl-reveal-box">
                  <strong>${diff <= 1 ? `🎯 Spot on! Off by ${diff} mo (+${ptsEarned} pts)` : `Actual: ${escapeHtml(curQ.age_label)} (off by ${diff} mo · +${ptsEarned} pts)`}</strong>
                  <p>${escapeHtml(curQ.date)} · ${escapeHtml(curQ.place)}</p>
                  <button id="btn-pl-game-next" class="btn btn-primary btn-sm" type="button">${state.plGameRound + 1 >= deck.length ? "Finish →" : "Next →"}</button>
                </div>`
              : `<button id="btn-pl-lock-age" class="btn btn-primary" type="button">Guess</button>`
          }
        </div>`;
    }

    stage.innerHTML = `
      <div class="pl-studio">
        <div class="pl-game-bar">
          <div class="filter-pills">
            <button id="btn-pl-mode-age" class="pill ${!isBreed ? "active" : ""}" type="button">Age</button>
            <button id="btn-pl-mode-breed" class="pill ${isBreed ? "active" : ""}" type="button">AI Breed</button>
          </div>
          <div class="pl-game-stats">
            <span class="pl-pill-mono" id="pl-game-score">Round ${Math.min(state.plGameRound + 1, deck.length)}/${deck.length} · ${state.plGameScore} pts</span>
          </div>
        </div>
        <div class="pl-game-grid">
          <div class="pl-mystery-frame">
            ${curQ.src ? `<img src="${escapeHtml(assetUrl(curQ.src))}" style="object-position:${escapeHtml(curQ.pos || "50% 45%")};" alt="Mystery Snowy snap" />` : ""}
            ${!state.plGameAnswered && !isFinished ? `<span class="pl-float-tag top">?</span>` : curQ.date ? `<span class="pl-float-tag top">${escapeHtml(curQ.date)} · ${escapeHtml(curQ.age_label)}</span>` : ""}
          </div>
          <div class="pl-game-side">${rightPanelHtml}</div>
        </div>
      </div>`;
  }

  function renderAll() {
    renderBackfillBanner();
    renderStats();
    renderOutings();
    renderTerritory();
    renderSelfies();
    renderPhotoLab();
    renderWrapped();
  }

  function initArena() {
    const canvas = $("#gigwi-canvas");
    const stageEl = $("#rameerez-stage");
    state.arena = new window.GigwiArena(canvas, {
      stageEl,
      onHudUpdate(info) {
        $("#arena-state-text").textContent = info.stateText;
        $("#arena-state-dot").style.background = info.stateColor;
        $("#ball-color-label").textContent = info.toyLabel;
        $("#ball-hp-text").textContent = `${info.hp}%`;
        $("#ball-hp-fill").style.width = `${info.hp}%`;
        $("#ball-hp-fill").style.background =
          info.toyMode === "hand"
            ? "linear-gradient(90deg, #ff7eb3, #f06423)"
            : info.hp < 35
            ? "#d64536"
            : "linear-gradient(90deg, var(--gigwi-purple), var(--gigwi-lime-deep))";
        const ralliesEl = $("#arena-rallies");
        if (ralliesEl) ralliesEl.textContent = info.rallies;
        const airEl = $("#arena-air-catches");
        if (airEl) airEl.textContent = info.airCatches;
        const neckEl = $("#neck-ring-count");
        if (neckEl) neckEl.textContent = info.neckRingCount ?? 0;
      },
      onMoodChange(moodId) {
        $$("#mood-pills .mood-pill").forEach((b) => {
          b.classList.toggle("active", b.dataset.mood === moodId);
        });
      },
      async onToyDestroyed(toyType, colorway) {
        const tName = toyType === "ring" ? "plastic ring" : toyType === "frisbee" ? "frisbee" : "ball";
        showToast(`💥 Snowy chewed right through that ${tName}! Dropping a fresh one!`);
      },
      onRingGameUpdate(rg) {
        const hud = $("#ring-game-hud");
        const overCard = $("#ring-gameover-card");
        const bestTop = $("#ring-best-score");
        if (bestTop) bestTop.textContent = String(rg.best || 0);
        if (hud) hud.style.display = rg.active && !rg.over ? "flex" : "none";
        if (overCard) overCard.style.display = rg.over ? "block" : "none";
        const scEl = $("#rg-score");
        if (scEl) scEl.textContent = String(rg.score || 0);
        const rnEl = $("#rg-rings");
        if (rnEl) rnEl.textContent = String(rg.caught || 0);
        const bsEl = $("#rg-best");
        if (bsEl) bsEl.textContent = String(rg.best || 0);
        const cbEl = $("#rg-combo");
        if (cbEl) cbEl.style.display = rg.combo >= 5 ? "inline-flex" : "none";
        if (rg.over) {
          const badge = $("#rg-over-badge");
          if (badge) badge.textContent = rg.isNewBest ? "NEW BEST 🏆" : "BOOM 💣";
          const oSc = $("#rg-over-score");
          if (oSc) oSc.textContent = `${rg.score} pts`;
          const oMeta = $("#rg-over-meta");
          if (oMeta) oMeta.textContent = `${rg.caught === 1 ? "1 ring" : `${rg.caught} rings`} stacked · Best ${rg.best}`;
        }
      },
    });

    const bestInit = $("#ring-best-score");
    if (bestInit && state.arena?.ringGame) {
      bestInit.textContent = String(state.arena.ringGame.best || 0);
    }

    const syncToyUI = (toy) => {
      $$("#toy-switcher .toy-tab").forEach((b) => {
        const active = b.dataset.toy === toy;
        b.classList.toggle("active", active);
        b.setAttribute("aria-selected", String(active));
      });
      $("#frisbee-subbar").style.display = toy === "frisbee" ? "flex" : "none";
      $("#ring-subbar").style.display = toy === "ring" ? "flex" : "none";
      const handBar = $("#hand-subbar");
      if (handBar) handBar.style.display = toy === "hand" ? "flex" : "none";
      $("#btn-quick-throw").textContent = toy === "hand" ? "Squish" : toy === "ring" ? "Start Game" : "Toss";
      const newBtn = $("#btn-new-ball");
      if (newBtn) newBtn.style.display = toy === "hand" ? "none" : "inline-flex";
    };

    $("#toy-switcher").addEventListener("click", (e) => {
      const btn = e.target.closest(".toy-tab");
      if (!btn) return;
      const toy = btn.dataset.toy;
      state.arena.setToyMode(toy);
      syncToyUI(toy);
    });

    $("#btn-reveal-ball").addEventListener("click", () => {
      state.arena.setToyMode("ball", true);
      syncToyUI("ball");
    });

    $("#ring-color-dots")?.addEventListener("click", (e) => {
      const dot = e.target.closest(".ring-dot");
      if (!dot) return;
      $$("#ring-color-dots .ring-dot").forEach((d) => d.classList.toggle("active", d === dot));
      state.arena.setRingColor(dot.dataset.rcolor);
    });

    $("#ring-count-btns")?.addEventListener("click", (e) => {
      const btn = e.target.closest(".rc-btn");
      if (!btn) return;
      $$("#ring-count-btns .rc-btn").forEach((b) => b.classList.toggle("active", b === btn));
      state.arena.setRingCount(Number(btn.dataset.rcount));
    });

    $("#btn-shake-rings")?.addEventListener("click", () => state.arena.shakeOffNeckRings());
    $("#btn-ring-exit")?.addEventListener("click", () => state.arena.exitRingGame());
    $("#btn-ring-exit-over")?.addEventListener("click", () => state.arena.exitRingGame());
    $("#btn-ring-restart")?.addEventListener("click", () => state.arena.startRingGame());
    $("#btn-auto-pet")?.addEventListener("click", () => state.arena.triggerAutoPet());
    $("#mood-pills")?.addEventListener("click", (e) => {
      const pill = e.target.closest(".mood-pill");
      if (!pill) return;
      state.arena.setMood(pill.dataset.mood);
    });
    $("#btn-quick-throw")?.addEventListener("click", () => state.arena.quickThrow());
    $("#btn-new-ball")?.addEventListener("click", () => state.arena.spawnFreshToy());
    $("#btn-sound-toggle")?.addEventListener("click", (e) => {
      const on = state.arena.toggleSound();
      e.currentTarget.textContent = on ? "🔊" : "🔇";
      e.currentTarget.setAttribute("aria-pressed", String(on));
    });
  }

  function bindGlobalEvents() {
    document.addEventListener("click", (e) => {
      const lb = e.target.closest("[data-lightbox]");
      if (lb) {
        // Group-aware lightbox: browse all photos in the same outing, daily pick, highlights strip, selfie grid, or wrapped chapter!
        const groupEl = lb.closest(".outing-photos, #highlights-strip, #selfie-grid, .wrapped-photo-group");
        if (groupEl) {
          const nodes = Array.from(groupEl.querySelectorAll("[data-lightbox]"));
          const items = nodes.map((n) => ({
            src: n.dataset.lightbox,
            caption: n.dataset.caption || "",
          }));
          const startIdx = Math.max(0, nodes.indexOf(lb));
          openLightbox(lb.dataset.lightbox, lb.dataset.caption || "", items, startIdx);
        } else {
          openLightbox(lb.dataset.lightbox, lb.dataset.caption || "");
        }
        return;
      }

      const jumpMonth = e.target.closest("[data-jump-month]");
      if (jumpMonth) {
        jumpToJournalSearch(jumpMonth.dataset.jumpMonth || "");
        return;
      }

      const jumpPlace = e.target.closest("[data-jump-place]");
      if (jumpPlace) {
        jumpToJournalSearch(jumpPlace.dataset.jumpPlace || "");
        return;
      }

      if (e.target.closest("#btn-clear-search")) {
        state.outingSearch = "";
        const sInput = $("#outing-search");
        if (sInput) sInput.value = "";
        renderOutings();
        return;
      }

      const editBtn = e.target.closest(".btn-edit-story");
      if (editBtn) {
        const card = editBtn.closest(".outing-card");
        card.querySelector(".story-display").style.display = "none";
        card.querySelector(".story-editor").classList.add("open");
        card.querySelector("textarea").focus();
        return;
      }

      const cancelBtn = e.target.closest(".btn-cancel-story");
      if (cancelBtn) {
        const card = cancelBtn.closest(".outing-card");
        card.querySelector(".story-editor").classList.remove("open");
        card.querySelector(".story-display").style.display = "flex";
        return;
      }

      const saveBtn = e.target.closest(".btn-save-story");
      if (saveBtn) {
        const id = saveBtn.dataset.id;
        const card = saveBtn.closest(".outing-card");
        const note = card.querySelector("textarea").value.trim();
        const mood = card.querySelector(".story-mood-select").value;
        const gigwi_broken = card.querySelector(".story-ball-check").checked;
        if (state.staticMode) {
          const ov = loadStaticOverlay();
          ov.outingNotes[id] = { note, mood, gigwi_broken };
          saveStaticOverlay(ov);
          state.data.outing_notes = state.data.outing_notes || {};
          state.data.outing_notes[id] = { note, mood, gigwi_broken };
          const target = state.data.outings.find((o) => o.id === id);
          if (target) {
            target.story = note;
            target.mood = mood;
            target.gigwi_broken = gigwi_broken;
          }
          renderOutings();
          showToast("Story saved in your browser ✨");
          return;
        }
        saveBtn.disabled = true;
        apiJson(`/api/outings/${encodeURIComponent(id)}/story`, {
          method: "POST",
          body: JSON.stringify({ note, mood, gigwi_broken }),
        })
          .then(() => {
            state.data.outing_notes = state.data.outing_notes || {};
            state.data.outing_notes[id] = { note, mood, gigwi_broken };
            const target = state.data.outings.find((o) => o.id === id);
            if (target) {
              target.story = note;
              target.mood = mood;
              target.gigwi_broken = gigwi_broken;
            }
            renderOutings();
            showToast("Story saved ✨");
          })
          .catch((err) => showToast("Save failed: " + err.message))
          .finally(() => {
            saveBtn.disabled = false;
          });
      }
    });

    $("#lightbox-close").addEventListener("click", closeLightbox);
    $("#lightbox-prev").addEventListener("click", (e) => {
      e.stopPropagation();
      stepLightbox(-1);
    });
    $("#lightbox-next").addEventListener("click", (e) => {
      e.stopPropagation();
      stepLightbox(1);
    });
    $("#lightbox").addEventListener("click", (e) => {
      if (e.target.id === "lightbox") closeLightbox();
    });
    // Touch swipe left/right inside lightbox
    let lbTouchX = null;
    $("#lightbox").addEventListener("touchstart", (e) => {
      lbTouchX = e.touches?.[0]?.clientX ?? null;
    }, { passive: true });
    $("#lightbox").addEventListener("touchend", (e) => {
      if (lbTouchX === null) return;
      const dx = (e.changedTouches?.[0]?.clientX ?? lbTouchX) - lbTouchX;
      lbTouchX = null;
      if (Math.abs(dx) > 40) stepLightbox(dx < 0 ? 1 : -1);
    }, { passive: true });
    document.addEventListener("keydown", (e) => {
      if ($("#lightbox").classList.contains("open")) {
        if (e.key === "ArrowLeft") {
          e.preventDefault();
          stepLightbox(-1);
          return;
        }
        if (e.key === "ArrowRight") {
          e.preventDefault();
          stepLightbox(1);
          return;
        }
      } else if (
        state.wrappedMode === "story" &&
        !$("#story-modal").classList.contains("open") &&
        !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName || "") &&
        (e.key === "ArrowLeft" || e.key === "ArrowRight")
      ) {
        const wRect = $("#wrapped")?.getBoundingClientRect();
        if (wRect && wRect.top < window.innerHeight * 0.85 && wRect.bottom > window.innerHeight * 0.15) {
          e.preventDefault();
          const cur = Math.round(state.wrappedProgress);
          const nxt = e.key === "ArrowLeft"
            ? Math.max(0, cur - 1)
            : (cur + 1) % ZINE_SPREADS.length;
          animateZineTo(nxt);
          return;
        }
      }
      if (e.key === "Escape") {
        closeLightbox();
        $("#story-modal").classList.remove("open");
      }
    });

    $("#outing-filters").addEventListener("click", (e) => {
      const btn = e.target.closest(".pill");
      if (!btn) return;
      state.outingFilter = btn.dataset.filter;
      state.outingLimit = 12;
      $$("#outing-filters .pill").forEach((p) => p.classList.toggle("active", p === btn));
      renderOutings();
    });

    $("#outing-search").addEventListener("input", (e) => {
      state.outingSearch = e.target.value;
      state.outingLimit = 12;
      renderOutings();
    });

    $("#btn-load-more").addEventListener("click", () => {
      state.outingLimit += 14;
      renderOutings();
    });

    $("#selfie-filters").addEventListener("click", (e) => {
      const btn = e.target.closest(".pill");
      if (!btn) return;
      state.selfieFilter = btn.dataset.sfilter;
      $$("#selfie-filters .pill").forEach((p) => p.classList.toggle("active", p === btn));
      renderSelfies();
    });

    const openStoryModal = () => {
      $("#ms-date").value = new Date().toISOString().slice(0, 10);
      $("#story-modal").classList.add("open");
      $("#ms-place").focus();
    };
    $("#btn-open-story")?.addEventListener("click", openStoryModal);
    $("#btn-open-story-2")?.addEventListener("click", openStoryModal);
    $("#btn-close-story").addEventListener("click", () => $("#story-modal").classList.remove("open"));
    $("#story-modal").addEventListener("click", (e) => {
      if (e.target.id === "story-modal") $("#story-modal").classList.remove("open");
    });

    $("#manual-story-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const payload = {
        date: $("#ms-date").value,
        place: $("#ms-place").value.trim(),
        mood: $("#ms-mood").value,
        note: $("#ms-note").value.trim(),
        gigwi_broken: $("#ms-broken").checked,
      };
      if (state.staticMode) {
        const entry = {
          id: `local-story-${Date.now()}`,
          date: payload.date,
          time_range: "Story",
          zh_place: payload.place,
          en_place: payload.place,
          city: "Shanghai",
          category: "city",
          story: payload.note,
          mood: payload.mood,
          gigwi_broken: payload.gigwi_broken,
          photos: [],
        };
        const ov = loadStaticOverlay();
        ov.customStories.unshift(entry);
        saveStaticOverlay(ov);
        state.data.outings.unshift(entry);
        if (payload.gigwi_broken) {
          recordStaticToyDestroyed("ball", "purple-lime", "manual", null, `${payload.place}: ${payload.note.slice(0, 56)}`);
        }
        renderAll();
        $("#manual-story-form").reset();
        $("#story-modal").classList.remove("open");
        showToast("Saved in your browser preview 🐾");
        $("#outings").scrollIntoView({ behavior: "smooth" });
        return;
      }
      try {
        const res = await apiJson("/api/stories", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        state.data.outings.unshift(res.entry);
        if (payload.gigwi_broken) {
          const gres = await apiJson("/api/toys/destroy", {
            method: "POST",
            body: JSON.stringify({
              source: "manual",
              toy_type: "ball",
              colorway: "purple-lime",
              cause: `${payload.place}: ${payload.note.slice(0, 56)}`,
            }),
          });
          state.data.gigwi = gres.gigwi;
        }
        renderAll();
        $("#manual-story-form").reset();
        $("#story-modal").classList.remove("open");
        showToast("Added to Snowy's story log 🐾");
        $("#outings").scrollIntoView({ behavior: "smooth" });
      } catch (err) {
        showToast("Save failed: " + err.message);
      }
    });

    $("#photolab-tabs")?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-pltab]");
      if (!btn) return;
      state.plTab = btn.dataset.pltab;
      renderPhotoLab();
    });

    $("#photolab-stage")?.addEventListener("input", (e) => {
      if (e.target.id === "pl-grow-range") {
        stopGrowPlayback();
        setGrowFrame(Number(e.target.value));
      } else if (e.target.id === "pl-age-guess") {
        state.plGameGuessAge = Number(e.target.value);
        const ro = $(".pl-age-readout");
        if (ro) ro.innerHTML = `${formatAgeMonths(state.plGameGuessAge)} <span style="opacity:0.6; font-size:13px;">(${state.plGameGuessAge} months)</span>`;
      }
    });

    $("#photolab-stage")?.addEventListener("keydown", (e) => {
      if (e.target.closest("#pl-curtain-wrap")) {
        if (e.key === "ArrowLeft") {
          e.preventDefault();
          setCurtainSplit(state.plCompareSplit - 5);
        } else if (e.key === "ArrowRight") {
          e.preventDefault();
          setCurtainSplit(state.plCompareSplit + 5);
        } else if (e.key === "Home") {
          e.preventDefault();
          setCurtainSplit(0);
        } else if (e.key === "End") {
          e.preventDefault();
          setCurtainSplit(100);
        }
      }
    });

    let curtainDragging = false;
    const updateCurtainFromClientX = (clientX) => {
      const box = $("#pl-curtain-box");
      if (!box) return;
      const rect = box.getBoundingClientRect();
      if (rect.width <= 0) return;
      const pct = ((clientX - rect.left) / rect.width) * 100;
      setCurtainSplit(pct);
    };
    $("#photolab-stage")?.addEventListener("pointerdown", (e) => {
      const wrap = e.target.closest("#pl-curtain-wrap");
      if (!wrap) return;
      e.preventDefault();
      wrap.focus({ preventScroll: true });
      curtainDragging = true;
      updateCurtainFromClientX(e.clientX);
    });
    window.addEventListener("pointermove", (e) => {
      if (!curtainDragging) return;
      updateCurtainFromClientX(e.clientX);
    });
    window.addEventListener("pointerup", () => {
      curtainDragging = false;
    });
    window.addEventListener("pointercancel", () => {
      curtainDragging = false;
    });

    $("#photolab-stage")?.addEventListener("click", (e) => {
      if (e.target.closest("#btn-pl-view-tl")) {
        state.plGrowView = "timelapse";
        renderPhotoLab();
        return;
      }
      if (e.target.closest("#btn-pl-view-cmp")) {
        stopGrowPlayback();
        state.plGrowView = "compare";
        renderPhotoLab();
        return;
      }
      if (e.target.closest("#btn-pl-slot-a")) {
        state.plCompareSlot = "A";
        renderPhotoLab();
        return;
      }
      if (e.target.closest("#btn-pl-slot-b")) {
        state.plCompareSlot = "B";
        renderPhotoLab();
        return;
      }
      if (e.target.closest("#btn-pl-cmp-swap")) {
        const len = (state.data?.photolab?.growth || []).length;
        const r = state.plCompareR < 0 ? Math.max(0, len - 1) : state.plCompareR;
        const l = state.plCompareL;
        state.plCompareL = r;
        state.plCompareR = l;
        renderPhotoLab();
        return;
      }
      if (e.target.closest("#btn-pl-split-reset")) {
        setCurtainSplit(50);
        return;
      }
      if (e.target.closest("#btn-pl-save-compare")) {
        const growth = state.data?.photolab?.growth || [];
        const lIdx = Math.max(0, Math.min(growth.length - 1, state.plCompareL));
        const rIdx = state.plCompareR < 0 ? growth.length - 1 : Math.max(0, Math.min(growth.length - 1, state.plCompareR));
        downloadComparePoster(growth[lIdx], growth[rIdx]);
        return;
      }
      if (e.target.closest(".pl-cinema-box") && state.plTab === "grow" && state.plGrowView === "timelapse") {
        toggleGrowPlayback();
        return;
      }
      const thBtn = e.target.closest("[data-plgidx]");
      if (thBtn) {
        const idx = Number(thBtn.dataset.plgidx);
        if (state.plGrowView === "compare") {
          if (state.plCompareSlot === "A") state.plCompareL = idx;
          else state.plCompareR = idx;
          renderPhotoLab();
        } else {
          stopGrowPlayback();
          setGrowFrame(idx);
        }
        return;
      }
      if (e.target.closest("#btn-pl-grow-play")) {
        toggleGrowPlayback();
        return;
      }
      if (e.target.closest("#btn-pl-grow-speed")) {
        const wasPlaying = state.plGrowPlaying;
        stopGrowPlayback();
        state.plGrowSpeed = state.plGrowSpeed === 380 ? 200 : state.plGrowSpeed === 200 ? 640 : 380;
        const speedBtn = $("#btn-pl-grow-speed");
        if (speedBtn) speedBtn.textContent = state.plGrowSpeed <= 220 ? "2×" : state.plGrowSpeed >= 600 ? "0.6×" : "1×";
        if (wasPlaying) {
          state.plGrowPlaying = true;
          const pBtn = $("#btn-pl-grow-play");
          if (pBtn) pBtn.textContent = "⏸ Pause";
          state.plGrowTimer = setInterval(() => setGrowFrame(state.plGrowIdx + 1), state.plGrowSpeed);
        }
        return;
      }
      if (e.target.closest("#btn-pl-pull") && !state.plGachaSpinning) {
        const gacha = state.data?.photolab?.gacha || [];
        if (!gacha.length) return;
        state.plGachaSpinning = true;
        const mach = $("#pl-gacha-machine");
        if (mach) mach.classList.add("shaking");
        const pullBtn = $("#btn-pl-pull");
        if (pullBtn) pullBtn.disabled = true;
        playWrappedChime("flip");
        setTimeout(() => {
          state.plGachaSpinning = false;
          const unlocked = new Set(state.plGachaUnlocked);
          const lockedPool = gacha.filter((c) => !unlocked.has(c.id));
          const pool = lockedPool.length && Math.random() < 0.8 ? lockedPool : gacha;
          const picked = pool[Math.floor(Math.random() * pool.length)];
          state.plGachaCurrent = picked;
          if (!unlocked.has(picked.id)) {
            state.plGachaUnlocked = [...state.plGachaUnlocked, picked.id];
            saveGachaUnlocked(state.plGachaUnlocked);
          }
          playWrappedChime(picked.rarity === "SSR" ? "finale" : "correct");
          renderPhotoLab();
          showToast(`Pulled ${picked.rarity}: ${picked.title}! 🎰`);
        }, 420);
        return;
      }
      const cardBtn = e.target.closest("[data-plcard]");
      if (cardBtn) {
        const gacha = state.data?.photolab?.gacha || [];
        const found = gacha.find((c) => c.id === cardBtn.dataset.plcard);
        if (found) {
          state.plGachaCurrent = found;
          renderPhotoLab();
        }
        return;
      }
      if (e.target.closest("#btn-pl-save-fortune")) {
        downloadFortuneCard(state.plGachaCurrent);
        return;
      }
      if (e.target.closest("#btn-pl-mode-age")) {
        initDetectiveSession("age");
        renderPhotoLab();
        return;
      }
      if (e.target.closest("#btn-pl-mode-breed")) {
        initDetectiveSession("breed");
        renderPhotoLab();
        return;
      }
      if (e.target.closest("#btn-pl-lock-age") && !state.plGameAnswered) {
        const curQ = state.plGameDeck[state.plGameRound];
        if (!curQ) return;
        const diff = Math.abs(state.plGameGuessAge - (curQ.age_months || 12));
        const pts = diff <= 1 ? 100 : diff <= 3 ? 75 : diff <= 6 ? 45 : 15;
        state.plGameAnswered = true;
        state.plGameScore += pts;
        state.plGameStreak = diff <= 3 ? state.plGameStreak + 1 : 0;
        playWrappedChime(diff <= 3 ? "correct" : "wrong");
        renderPhotoLab();
        return;
      }
      const breedBtn = e.target.closest("[data-plbreed]");
      if (breedBtn && !state.plGameAnswered && !breedBtn.disabled) {
        const curQ = state.plGameDeck[state.plGameRound];
        if (!curQ) return;
        state.plGameAnswered = true;
        state.plGamePickedBreed = breedBtn.dataset.plbreed;
        const ok = state.plGamePickedBreed === curQ.ai_breed;
        if (ok) {
          state.plGameScore += 100;
          state.plGameStreak += 1;
        } else {
          state.plGameStreak = 0;
        }
        playWrappedChime(ok ? "correct" : "wrong");
        renderPhotoLab();
        return;
      }
      if (e.target.closest("#btn-pl-game-next")) {
        state.plGameRound += 1;
        state.plGameAnswered = false;
        state.plGamePickedBreed = null;
        renderPhotoLab();
        return;
      }
      if (e.target.closest("#btn-pl-game-restart")) {
        initDetectiveSession(state.plGameMode);
        renderPhotoLab();
        return;
      }
    });

    $("#btn-wrapped-vibe")?.addEventListener("click", (e) => {
      state.wrappedVibeOn = !state.wrappedVibeOn;
      const btn = e.currentTarget;
      btn.textContent = state.wrappedVibeOn ? "🔊" : "🔇";
      btn.setAttribute("aria-pressed", String(state.wrappedVibeOn));
      if (state.wrappedVibeOn) playWrappedChime("flip");
    });

    $("#wrapped-year-tabs")?.addEventListener("click", (e) => {
      const btn = e.target.closest(".pill");
      if (!btn) return;
      cancelZineAnim();
      state.wrappedYear = btn.dataset.wyear;
      state.wrappedProgress = 0;
      playWrappedChime("step");
      renderWrapped();
    });

    $("#btn-wrapped-mode")?.addEventListener("click", () => {
      cancelZineAnim();
      state.wrappedMode = state.wrappedMode === "story" ? "all" : "story";
      renderWrapped();
    });

    $("#wrapped-stage")?.addEventListener("input", (e) => {
      const rng = e.target.closest("#w-zine-scrubber");
      if (!rng) return;
      cancelZineAnim();
      applyZineProgress(parseFloat(rng.value));
    });

    $("#wrapped-stage")?.addEventListener("change", (e) => {
      const rng = e.target.closest("#w-zine-scrubber");
      if (!rng) return;
      const raw = parseFloat(rng.value);
      // Only snap automatically when user ends drag/nudges near an intermediate spread
      if (Math.abs(raw - Math.round(raw)) > 0.02) {
        animateZineTo(Math.round(raw), { playSound: false });
      } else {
        applyZineProgress(Math.round(raw));
      }
    });

    $("#wrapped-stage")?.addEventListener("mouseover", (e) => {
      const rect = e.target.closest("rect[data-hdate]");
      if (rect) {
        const ro = $("#w-heat-readout");
        if (ro) {
          const cnt = Number(rect.dataset.hcnt || 0);
          ro.textContent = `${rect.dataset.hdate} · ${cnt} snap${cnt === 1 ? "" : "s"}${cnt >= 50 ? " 🔥" : ""}`;
        }
        return;
      }
      const spoke = e.target.closest("path[data-hour]");
      if (spoke) {
        const cr = $("#w-clock-readout");
        if (cr) {
          const h = Number(spoke.dataset.hour || 0);
          const nextH = (h + 1) % 24;
          const cnt = Number(spoke.dataset.hcnt || 0);
          cr.textContent = `${String(h).padStart(2, "0")}:00–${String(nextH).padStart(2, "0")}:00 · ${cnt} snaps`;
        }
      }
    });

    function startWrappedTiltLoop() {
      const tilt = state.wrappedTilt;
      if (tilt.raf) return;
      const tick = () => {
        const book = $("#zine-book");
        if (!book) {
          tilt.raf = null;
          return;
        }
        tilt.cx += (tilt.tx - tilt.cx) * 0.14;
        tilt.cy += (tilt.ty - tilt.cy) * 0.14;
        tilt.cpx += (tilt.px - tilt.cpx) * 0.16;
        tilt.cpy += (tilt.py - tilt.cpy) * 0.16;
        book.style.setProperty("--tilt-x", `${tilt.cx.toFixed(2)}deg`);
        book.style.setProperty("--tilt-y", `${tilt.cy.toFixed(2)}deg`);
        book.style.setProperty("--px", tilt.cpx.toFixed(3));
        book.style.setProperty("--py", tilt.cpy.toFixed(3));
        book.style.setProperty("--book-sx", `${(-tilt.cy * 1.6).toFixed(1)}px`);
        book.style.setProperty("--book-sy", `${(20 + tilt.cx * 1.4).toFixed(1)}px`);
        const done =
          Math.abs(tilt.tx - tilt.cx) < 0.04 &&
          Math.abs(tilt.ty - tilt.cy) < 0.04 &&
          Math.abs(tilt.px - tilt.cpx) < 0.005 &&
          Math.abs(tilt.py - tilt.cpy) < 0.005;
        if (done) {
          tilt.raf = null;
        } else {
          tilt.raf = requestAnimationFrame(tick);
        }
      };
      tilt.raf = requestAnimationFrame(tick);
    }

    $("#wrapped-stage")?.addEventListener("mousemove", (e) => {
      const vp = e.target.closest(".zine-viewport");
      const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (vp && !reduced && window.innerWidth > 860 && !state.wrappedDrag.active) {
        const vr = vp.getBoundingClientRect();
        if (vr.width > 0 && vr.height > 0) {
          const nx = ((e.clientX - vr.left) / vr.width) * 2 - 1;
          const ny = ((e.clientY - vr.top) / vr.height) * 2 - 1;
          state.wrappedTilt.tx = 2.5 - ny * 4.2;
          state.wrappedTilt.ty = nx * 6.2;
          state.wrappedTilt.px = nx;
          state.wrappedTilt.py = ny;
          startWrappedTiltLoop();
        }
      }

      const card = e.target.closest("#w-holo-card");
      if (!card) {
        const flat = $("#w-holo-card");
        if (flat) {
          flat.style.setProperty("--rx", "0deg");
          flat.style.setProperty("--ry", "0deg");
        }
        return;
      }
      const rect = card.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = (e.clientX - rect.left) / rect.width - 0.5;
      const ny = (e.clientY - rect.top) / rect.height - 0.5;
      card.style.setProperty("--ry", `${(nx * 11).toFixed(2)}deg`);
      card.style.setProperty("--rx", `${(-ny * 9).toFixed(2)}deg`);
      card.style.setProperty("--mx", `${((nx + 0.5) * 100).toFixed(1)}%`);
      card.style.setProperty("--my", `${((ny + 0.5) * 100).toFixed(1)}%`);
    });
    $("#wrapped-stage")?.addEventListener("mouseleave", () => {
      state.wrappedTilt.tx = 2.5;
      state.wrappedTilt.ty = 0;
      state.wrappedTilt.px = 0;
      state.wrappedTilt.py = 0;
      startWrappedTiltLoop();
      const card = $("#w-holo-card");
      if (card) {
        card.style.setProperty("--rx", "0deg");
        card.style.setProperty("--ry", "0deg");
      }
    });

    $("#wrapped-stage")?.addEventListener("pointerdown", (e) => {
      if (state.wrappedMode !== "story" || state.wrappedStamp || e.button !== 0 || window.innerWidth <= 860) return;
      if (e.target.closest("button, a, input, [data-lightbox], rect[data-hdate], path[data-hour], .z-popup-standee, .z-placed-sticker, [data-receipt-interactive], [data-passport-interactive]")) {
        return;
      }
      const face = e.target.closest(".zine-face");
      if (!face) return;
      state.wrappedDrag = {
        active: false,
        pending: true,
        startX: e.clientX,
        startY: e.clientY,
        startP: state.wrappedProgress,
        suppressUntil: 0,
      };
    });

    window.addEventListener("pointermove", (e) => {
      const dr = state.wrappedDrag;
      if (!dr || (!dr.pending && !dr.active)) return;
      const dx = e.clientX - dr.startX;
      const dy = e.clientY - dr.startY;
      if (!dr.active) {
        if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.15) {
          dr.active = true;
          dr.pending = false;
          cancelZineAnim();
          $("#zine-book")?.classList.add("is-dragging");
        } else if (Math.abs(dy) > 12) {
          dr.pending = false;
        }
        return;
      }
      const book = $("#zine-book");
      const bw = Math.max(360, book?.getBoundingClientRect().width || 940);
      const deltaP = -dx / (bw * 0.45);
      applyZineProgress(dr.startP + deltaP);
    });

    const finishWrappedDrag = () => {
      const dr = state.wrappedDrag;
      if (!dr) return;
      const wasActive = dr.active;
      dr.pending = false;
      dr.active = false;
      $("#zine-book")?.classList.remove("is-dragging");
      if (wasActive) {
        dr.suppressUntil = performance.now() + 140;
        const curP = state.wrappedProgress;
        const delta = curP - dr.startP;
        const target =
          delta > 0.22
            ? Math.ceil(dr.startP + 0.05)
            : delta < -0.22
            ? Math.floor(dr.startP - 0.05)
            : Math.round(dr.startP);
        animateZineTo(target, { playSound: target !== Math.round(dr.startP) });
      }
    };
    window.addEventListener("pointerup", finishWrappedDrag);
    window.addEventListener("pointercancel", finishWrappedDrag);

    $("#wrapped-stage")?.addEventListener("click", (e) => {
      if (performance.now() < (state.wrappedDrag?.suppressUntil || 0)) return;

      const stampPick = e.target.closest("[data-stamp]");
      if (stampPick) {
        const sid = stampPick.dataset.stamp;
        state.wrappedStamp = state.wrappedStamp === sid ? null : sid;
        $$("#wrapped-stage .z-stamp-btn").forEach((b) => b.classList.toggle("active", b.dataset.stamp === state.wrappedStamp));
        $("#wrapped-stage .zine-theater")?.classList.toggle("stamping", Boolean(state.wrappedStamp));
        playWrappedChime("step");
        return;
      }

      if (e.target.closest("#btn-clear-stickers")) {
        const settled = Math.max(0, Math.min(ZINE_SPREADS.length - 1, Math.round(state.wrappedProgress)));
        const activeFaces = Array.from($$("#wrapped-stage .zine-face[data-active='true']")).map((f) => f.dataset.face).filter(Boolean);
        activeFaces.forEach((fid) => {
          delete state.wrappedStickers[`${state.wrappedYear}:${fid}`];
          const layer = $(`#wrapped-stage .zine-face[data-face="${fid}"] .z-sticker-layer`);
          if (layer) layer.innerHTML = "";
        });
        saveJsonStorage(WRAPPED_STICKERS_KEY, state.wrappedStickers);
        playWrappedChime("step");
        showToast(settled === 0 ? "Cleared cover stickers" : "Cleared spread stickers 🧹");
        return;
      }

      const placedSt = e.target.closest(".z-placed-sticker");
      if (placedSt && !state.wrappedStamp) {
        placedSt.classList.remove("wiggle");
        void placedSt.offsetWidth;
        placedSt.classList.add("wiggle");
        playWrappedChime("step");
        spawnWrappedBurst(e.clientX, e.clientY, [placedSt.textContent, "✨"]);
        return;
      }

      const standeeBtn = e.target.closest("#zine-popup-standee");
      if (standeeBtn) {
        const settled = Math.max(0, Math.min(ZINE_SPREADS.length - 1, Math.round(state.wrappedProgress)));
        const data = WRAPPED_STANDEES[settled];
        standeeBtn.classList.remove("boop-jump");
        void standeeBtn.offsetWidth;
        standeeBtn.classList.add("boop-jump");
        const firstTime = settled >= 1 && settled <= 6 && !state.wrappedBooped.includes(settled);
        if (firstTime) {
          state.wrappedBooped = [...state.wrappedBooped, settled].sort((a, b) => a - b);
          saveJsonStorage(WRAPPED_BOOPED_KEY, state.wrappedBooped);
          standeeBtn.classList.add("booped");
          const tip = $("#zine-standee-tip");
          if (tip) tip.textContent = "Booped! 🐾";
          const pill = $("#z-boop-pill");
          if (pill) {
            pill.textContent = `🐾 ${state.wrappedBooped.length}/6`;
            pill.classList.toggle("complete", state.wrappedBooped.length >= 6);
          }
        }
        const rect = standeeBtn.getBoundingClientRect();
        spawnWrappedBurst(e.clientX || rect.left + rect.width / 2, e.clientY || rect.top + 30, data?.burst || ["🐾", "✨"]);
        if (firstTime && state.wrappedBooped.length >= 6) {
          playWrappedChime("finale");
          triggerWrappedConfetti();
          showToast("🏆 Super Booper! You found Snowy on all 6 spreads!");
        } else {
          playWrappedChime("correct");
          showToast(data?.msg || "Woof! 🐾");
        }
        return;
      }

      const rcptEl = e.target.closest("[data-receipt-interactive]");
      if (rcptEl && !state.wrappedStamp) {
        state.wrappedReceiptStamped = true;
        const seal = $("#z-receipt-seal");
        if (seal) {
          seal.classList.remove("stamped");
          void seal.offsetWidth;
          seal.classList.add("stamped");
        }
        playWrappedChime("correct");
        spawnWrappedBurst(e.clientX, e.clientY, ["🐾", "🧾", "✨"]);
        showToast("Receipt stamped: Paid in belly rubs! 🐾");
        return;
      }

      const seasonBtn = e.target.closest("[data-season-pick]");
      if (seasonBtn) {
        const sId = seasonBtn.dataset.seasonPick;
        state.wrappedSeasonFilter = state.wrappedSeasonFilter === sId ? null : sId;
        $$("#wrapped-stage [data-season-pick]").forEach((b) =>
          b.classList.toggle("active", b.dataset.seasonPick === state.wrappedSeasonFilter)
        );
        $$("#wrapped-stage .z-reel-card[data-season]").forEach((card) => {
          card.classList.toggle("season-hi", Boolean(state.wrappedSeasonFilter) && card.dataset.season === state.wrappedSeasonFilter);
          card.classList.toggle("season-dim", Boolean(state.wrappedSeasonFilter) && card.dataset.season !== state.wrappedSeasonFilter);
        });
        playWrappedChime("step");
        return;
      }

      const peakBtn = e.target.closest("[data-peak-burst]");
      if (peakBtn) {
        playWrappedChime("correct");
        spawnWrappedBurst(e.clientX, e.clientY, ["🔥", "🎈", "📸", "🐾"]);
        return;
      }

      const heatRect = e.target.closest("rect[data-hdate]");
      if (heatRect) {
        const ro = $("#w-heat-readout");
        if (ro) {
          const cnt = Number(heatRect.dataset.hcnt || 0);
          ro.textContent = `${heatRect.dataset.hdate} · ${cnt} snap${cnt === 1 ? "" : "s"}${cnt >= 50 ? " 🔥" : " 🐾"}`;
        }
        playWrappedChime("step");
        return;
      }

      const spoke = e.target.closest("path[data-hour]");
      if (spoke) {
        $$("#wrapped-stage path[data-hour]").forEach((pEl) => pEl.classList.remove("selected"));
        spoke.classList.add("selected");
        const h = Number(spoke.dataset.hour || 0);
        const cnt = Number(spoke.dataset.hcnt || 0);
        const cr = $("#w-clock-readout");
        if (cr) {
          cr.textContent = `${String(h).padStart(2, "0")}:00 (${cnt} snaps) · ${clockMoodNote(h)}`;
        }
        playWrappedChime("step");
        return;
      }

      const passEl = e.target.closest("[data-passport-interactive]");
      if (passEl && !state.wrappedStamp) {
        state.wrappedPassportStamped = true;
        const seal = $("#z-passport-seal");
        if (seal) {
          seal.classList.remove("stamped");
          void seal.offsetWidth;
          seal.classList.add("stamped");
        }
        playWrappedChime("correct");
        spawnWrappedBurst(e.clientX, e.clientY, ["✈️", "🐾", "🌍"]);
        showToast("Passport stamped: Good boy cleared! ✈️");
        return;
      }

      const voteBtn = e.target.closest("[data-vote]");
      if (voteBtn) {
        const side = voteBtn.dataset.vote;
        if (side === "vogue" || side === "zoomies") {
          state.wrappedVotes[side] = (state.wrappedVotes[side] || 0) + 1;
          saveJsonStorage(WRAPPED_VOTES_KEY, state.wrappedVotes);
          const cntEl = voteBtn.querySelector(`[data-vcount="${side}"]`);
          if (cntEl) cntEl.textContent = String(state.wrappedVotes[side]);
          voteBtn.classList.remove("popped");
          void voteBtn.offsetWidth;
          voteBtn.classList.add("popped");
          playWrappedChime("correct");
          spawnWrappedBurst(e.clientX, e.clientY, side === "vogue" ? ["✨", "👑", "📸"] : ["💨", "⚡", "🌀"]);
        }
        return;
      }

      const awBtn = e.target.closest("[data-award-idx]");
      if (awBtn && !state.wrappedStamp) {
        awBtn.classList.remove("award-pop");
        void awBtn.offsetWidth;
        awBtn.classList.add("award-pop");
        playWrappedChime("correct");
        spawnWrappedBurst(e.clientX, e.clientY, [awBtn.dataset.awardIcon || "⭐", "✨", "🐾"]);
        return;
      }

      if (e.target.closest("[data-celebrate]")) {
        playWrappedChime("finale");
        triggerWrappedConfetti();
        spawnWrappedBurst(e.clientX, e.clientY, ["🎉", "🐾", "🎈", "✨"]);
        showToast("Happy Snowy Storybook Finale! 🎉");
        return;
      }

      const tickBtn = e.target.closest("[data-wtick]");
      if (tickBtn) {
        animateZineTo(Number(tickBtn.dataset.wtick));
        return;
      }
      if (e.target.closest("#btn-w-prev")) {
        animateZineTo(Math.max(0, Math.round(state.wrappedProgress) - 1));
        return;
      }
      if (e.target.closest("#btn-w-next")) {
        const cur = Math.round(state.wrappedProgress);
        const nxt = cur === ZINE_SPREADS.length - 1 ? 0 : cur + 1;
        animateZineTo(nxt);
        return;
      }
      if (e.target.closest("#btn-download-wrapped")) {
        downloadWrappedPoster();
        return;
      }
      if (e.target.closest("#btn-copy-wrapped")) {
        const d = state.data.wrapped?.years?.[state.wrappedYear];
        if (!d) return;
        const yrLabel = state.wrappedYear === "all" ? "All-Time" : state.wrappedYear;
        const txt = `🐾 Snowy ${yrLabel} Wrapped — ${d.persona?.title}\n${d.persona?.subtitle}\n${(d.persona?.badges || []).join(" · ")}`;
        navigator.clipboard?.writeText(txt).then(
          () => showToast("Copied Snowy Wrapped summary! 📋"),
          () => showToast("Ready to share! 🐾")
        );
        return;
      }
      if (state.wrappedMode === "story") {
        const face = e.target.closest(".zine-face");
        if (face && state.wrappedStamp && !e.target.closest("button, a, input")) {
          const faceId = face.dataset.face;
          const stampObj = WRAPPED_STAMPS.find((s) => s.id === state.wrappedStamp);
          if (faceId && stampObj) {
            const rect = face.getBoundingClientRect();
            const x = Math.max(8, Math.min(92, Math.round(((e.clientX - rect.left) / Math.max(1, rect.width)) * 1000) / 10));
            const y = Math.max(8, Math.min(92, Math.round(((e.clientY - rect.top) / Math.max(1, rect.height)) * 1000) / 10));
            const rot = Math.round((Math.random() - 0.5) * 32);
            const key = `${state.wrappedYear}:${faceId}`;
            const list = [...(state.wrappedStickers[key] || [])].slice(-17);
            list.push({ id: stampObj.id, emoji: stampObj.emoji, x, y, rot });
            state.wrappedStickers[key] = list;
            saveJsonStorage(WRAPPED_STICKERS_KEY, state.wrappedStickers);
            const layer = face.querySelector(".z-sticker-layer");
            if (layer) {
              layer.innerHTML = renderFaceStickersHtml(state.wrappedYear, faceId);
              const lastEl = layer.lastElementChild;
              if (lastEl) lastEl.classList.add("pop-in");
            }
            playWrappedChime("step");
            spawnWrappedBurst(e.clientX, e.clientY, [stampObj.emoji, "✨"]);
          }
          return;
        }
        if (face && !e.target.closest("button, a, input, [data-lightbox], rect[data-hdate], path[data-hour]")) {
          const cur = Math.round(state.wrappedProgress);
          if (face.classList.contains("front")) {
            animateZineTo(Math.min(ZINE_SPREADS.length - 1, cur + 1));
          } else if (face.classList.contains("back")) {
            animateZineTo(Math.max(0, cur - 1));
          }
        }
      }
    });

    let wTouchX = null;
    $("#wrapped-stage")?.addEventListener("touchstart", (e) => {
      if (state.wrappedMode !== "story" || e.target.closest("#w-zine-scrubber")) return;
      wTouchX = e.touches?.[0]?.clientX ?? null;
    }, { passive: true });
    $("#wrapped-stage")?.addEventListener("touchend", (e) => {
      if (wTouchX === null || state.wrappedMode !== "story") return;
      const dx = (e.changedTouches?.[0]?.clientX ?? wTouchX) - wTouchX;
      wTouchX = null;
      if (Math.abs(dx) > 45) {
        const cur = Math.round(state.wrappedProgress);
        const nxt = dx < 0
          ? Math.min(ZINE_SPREADS.length - 1, cur + 1)
          : Math.max(0, cur - 1);
        animateZineTo(nxt);
      }
    }, { passive: true });

    const curateBtn = $("#btn-run-curate");
    if (curateBtn) {
      curateBtn.addEventListener("click", async () => {
        curateBtn.disabled = true;
        const prev = curateBtn.textContent;
        curateBtn.textContent = "Curating...";
        try {
          const res = await apiJson("/api/curate", {
            method: "POST",
            body: JSON.stringify({ backfill_days: 1 }),
          });
          state.data = res.data;
          renderAll();
          const added = (res.summary.added || []).map((a) => `${a.date} (${a.selected}/${a.raw})`).join(", ");
          showToast(added ? `Curated & published: ${added}` : "Every Snowy photo day is already archived!");
        } catch (err) {
          showToast("Curate failed: " + err.message);
        } finally {
          curateBtn.disabled = false;
          curateBtn.textContent = prev;
        }
      });
    }

    $("#btn-sync")?.addEventListener("click", async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      const prev = btn.textContent;
      btn.textContent = "…";
      try {
        const res = await apiJson("/api/sync", { method: "POST" });
        state.data = res.data;
        renderAll();
        showToast(`Synced in ${res.summary.elapsed_sec}s`);
      } catch (err) {
        showToast("Sync failed: " + err.message);
      } finally {
        btn.disabled = false;
        btn.textContent = prev || "↻";
      }
    });
  }

  function initNavigationPolish() {
    const sections = ["arena", "archive", "outings", "territory", "selfies", "photolab", "wrapped"]
      .map((id) => document.getElementById(id))
      .filter(Boolean);
    const navLinks = $$(".nav-links a[href^='#']");

    if (sections.length && navLinks.length && "IntersectionObserver" in window) {
      const ratios = new Map();
      const io = new IntersectionObserver(
        (entries) => {
          for (const ent of entries) ratios.set(ent.target.id, ent.isIntersecting ? ent.intersectionRatio : 0);
          let bestId = null;
          let bestRatio = 0;
          for (const [id, r] of ratios.entries()) {
            if (r > bestRatio) {
              bestRatio = r;
              bestId = id;
            }
          }
          if (bestId) {
            navLinks.forEach((a) => a.classList.toggle("active", a.getAttribute("href") === `#${bestId}`));
          }
        },
        { threshold: [0.15, 0.35, 0.6], rootMargin: "-70px 0px -35% 0px" }
      );
      sections.forEach((sec) => io.observe(sec));
    }

    const backBtn = $("#btn-back-top");
    if (backBtn) {
      const updateBack = () => backBtn.classList.toggle("show", window.scrollY > 560);
      window.addEventListener("scroll", updateBack, { passive: true });
      updateBack();
      backBtn.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));
    }
  }

  async function boot() {
    initArena();
    bindGlobalEvents();
    initNavigationPolish();
    try {
      if (IS_LOCAL_HOST) {
        try {
          state.data = await apiJson("/api/data");
          state.staticMode = false;
        } catch {
          state.staticMode = true;
        }
      }
      if (state.staticMode || !state.data) {
        state.staticMode = true;
        const res = await fetch("./data/site_data.json");
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        state.data = applyStaticOverlay(await res.json());
        // Hide local-Mac-only iCloud sync buttons cleanly on GitHub Pages
        const syncBtn = $("#btn-sync");
        if (syncBtn) syncBtn.style.display = "none";
        const curateBtn = $("#btn-run-curate");
        if (curateBtn) curateBtn.style.display = "none";
      }
      renderAll();
    } catch (err) {
      showToast("Could not load Snowy's data: " + err.message);
    }
  }

  boot();
})();

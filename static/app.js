(function () {
  "use strict";

  const IS_LOCAL_HOST = ["127.0.0.1", "localhost"].includes(window.location.hostname);
  const STATIC_OVERLAY_KEY = "snowy_static_overlay_v1";
  const GACHA_STORAGE_KEY = "snowy_gacha_v1";

  function loadGachaUnlocked() {
    try {
      const arr = JSON.parse(localStorage.getItem(GACHA_STORAGE_KEY) || "[]");
      return Array.isArray(arr) ? arr : [];
    } catch {
      return [];
    }
  }

  function saveGachaUnlocked(ids) {
    try {
      localStorage.setItem(GACHA_STORAGE_KEY, JSON.stringify(ids));
    } catch {}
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
    wrappedVibeOn: false,
    wrappedAudioCtx: null,
    wrappedEnvOpen: false,
    wrappedSelectedObj: null,
    wrappedArcIdx: 0,
    wrappedArcCurrent: 0,
    wrappedArcVel: 0,
    wrappedArcRaf: null,
    wrappedFwRaf: null,
    wrappedFwShells: [],
    wrappedFwParticles: [],
    wrappedFwImgs: [],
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

  function stopWrappedLoops() {
    if (state.wrappedArcRaf) {
      cancelAnimationFrame(state.wrappedArcRaf);
      state.wrappedArcRaf = null;
    }
    if (state.wrappedFwRaf) {
      cancelAnimationFrame(state.wrappedFwRaf);
      state.wrappedFwRaf = null;
    }
  }

  function buildBeadWordHtml(word) {
    const rots = [-6, 4, -3, 5, -5, 4];
    const ys = [0, -3, 2, -2, 1, -3];
    return String(word)
      .split("")
      .map(
        (ch, i) =>
          `<span class="sw-bead" style="--brot:${rots[i % rots.length]}deg; --by:${ys[i % ys.length]}px;">${escapeHtml(ch)}</span>`
      )
      .join("");
  }

  function buildMeadowObjects(d, yrLabel) {
    const t = d.takeover || {};
    const cal = d.calendar || {};
    const clk = d.clock || {};
    const duo = d.duo || {};
    const turf = d.turf || {};
    const gvc = d.glamour_vs_chaos || {};
    const big = cal.biggest_day || {};
    const topSpots = (turf.top_spots || []).slice(0, 3).map((s) => s.name).join(" · ");
    const glam = gvc.glamour?.[0] || {};
    const night = clk.night_owl || {};
    const duoLead = duo.photos?.[1] || duo.photos?.[0] || {};

    return [
      {
        id: "ball",
        label: "Ball #1",
        kicker: "CAMERA ROLL TAKEOVER",
        title: `${t.share_pct || 0}% of Yana's ${yrLabel} Library`,
        copy: `Out of ${(t.library_total || 0).toLocaleString()} items, ${(t.snowy_total || 0).toLocaleString()} starred Snowy (${(t.photos || 0).toLocaleString()} photos, ${t.video_minutes || 0}m video, ${t.storage_gb || 0} GB).`,
        thumb: big.src || glam.src || "",
        thumbPos: big.pos || "50% 45%",
        renderThumb: `<img class="sw-obj-img" src="./media/sprites/gigwi_ball_real.png" alt="Snowy's favorite ball" />`,
      },
      {
        id: "streak",
        label: "Biggest Day",
        kicker: `${cal.active_days || 0} ACTIVE DAYS · ${cal.longest_streak || 0}D STREAK`,
        title: `${big.date || ""} — ${big.count || 0} snaps`,
        copy: `${big.label || "Record shutter day!"} Peak month was ${cal.peak_month?.label || "June"} with ${(cal.peak_month?.count || 0).toLocaleString()} moments.`,
        thumb: big.src || "",
        thumbPos: big.pos || "50% 45%",
        renderThumb: `<img class="sw-obj-img" src="./media/sprites/body_hold_ball.png" alt="Snowy holding ball" />`,
      },
      {
        id: "rhythm",
        label: "Zoomies Hour",
        kicker: "24H RHYTHM",
        title: `Prime window: ${clk.peak_hour_label || "15:00–16:00"}`,
        copy: `${night.time ? `Night owl check-in at ${night.time} (${night.date}). ` : ""}Early bird wake-up at ${clk.early_bird?.time || "08:00"} — happiest on golden-hour walks.`,
        thumb: clk.early_bird?.src || night.src || "",
        thumbPos: clk.early_bird?.pos || "50% 45%",
        renderThumb: `<img class="sw-obj-img" src="./media/sprites/frisbee_real.png" alt="Backup frisbee" />`,
      },
      {
        id: "duo",
        label: "Yana × Snowy",
        kicker: "BEST DUO",
        title: `${(duo.count || t.yana_co_count || 0).toLocaleString()} frames together`,
        copy: `${duo.days || 0} days side by side (${duo.pct || 0}% of Snowy's entire roll). Walks, park naps, and couch selfies in the same frame.`,
        thumb: duoLead.src || "",
        thumbPos: duoLead.pos || "50% 42%",
        renderThumb: `
          <div class="sw-obj-polaroid">
            ${duoLead.src ? `<img src="${escapeHtml(assetUrl(duoLead.src))}" style="object-position:${escapeHtml(duoLead.pos || "50% 42%")};" alt="Yana and Snowy" />` : ""}
          </div>`,
      },
      {
        id: "passport",
        label: "Passport",
        kicker: `${turf.unique_spots || 0} GPS PINS · ${(turf.cities || []).join(" · ")}`,
        title: `${(turf.furthest_trip?.km || 0).toLocaleString()} km to ${turf.furthest_trip?.name || "Bangkok"}`,
        copy: `Top outdoor lawns (excluding home): ${topSpots || "Shanghai Riverside"}.`,
        thumb: glam.src || "",
        thumbPos: glam.pos || "50% 45%",
        renderThumb: `
          <div class="sw-obj-ticket">
            <div style="font-family:var(--font-mono); font-size:9px; color:#f06423; font-weight:700;">SNOWY AIR</div>
            <div style="font-family:var(--font-display); font-size:16px; margin:2px 0;">SHA → BKK</div>
            <div style="font-family:var(--font-mono); font-size:9px; color:#6c6359;">${(turf.furthest_trip?.km || 0).toLocaleString()} KM</div>
          </div>`,
      },
      {
        id: "editorial",
        label: "Moods",
        kicker: "VOGUE VS. ZOOMIES",
        title: `${(gvc.glamour || []).length} Cover Stars vs. ${(gvc.chaos || []).length} Blurs`,
        copy: `Collected ★ ${(t.favorites || 0).toLocaleString()} hearted portraits alongside chaotic mid-sprint shutter blurs.`,
        thumb: gvc.chaos?.[0]?.src || glam.src || "",
        thumbPos: gvc.chaos?.[0]?.pos || "50% 45%",
        renderThumb: `<img class="sw-obj-img" src="./media/sprites/expr_laugh.png" alt="Laughing Snowy" />`,
      },
    ];
  }

  function renderSwEnvelope(d, yrLabel) {
    const t = d.takeover || {};
    return `
      <div class="sw-envelope" id="sw-envelope" style="--tear-pct:0;">
        <div class="sw-env-top">
          <span class="sw-env-chip coral" style="--srot:-5deg;">EDITION ${escapeHtml(yrLabel.toUpperCase())}</span>
          <img class="sw-env-sticker" src="./media/sprites/body_hold_ball.png" style="--srot:3deg;" alt="Snowy sticker" />
          <span class="sw-env-chip lime" style="--srot:4deg;">${(t.snowy_total || 0).toLocaleString()} MOMENTS</span>
        </div>
        <div class="sw-tear-band" id="sw-tear-band" role="button" tabindex="0" aria-label="Pull or click to open Snowy's year in review">
          <div class="sw-tear-fill"></div>
          <span class="sw-pull-handle" id="sw-pull-handle">→ Pull to open ${escapeHtml(yrLabel)}</span>
          <span class="sw-tear-hint">Drag across or tap to open</span>
        </div>
        <div class="sw-env-bottom">
          <img class="sw-env-sticker" src="./media/sprites/gigwi_ball_real.png" style="--srot:-10deg; height:84px;" alt="Ball sticker" />
          <span class="sw-env-chip" style="--srot:2deg;">SF → LA ↔ SHANGHAI</span>
          <img class="sw-env-sticker" src="./media/sprites/expr_laugh.png" style="--srot:6deg;" alt="Happy Snowy sticker" />
        </div>
      </div>`;
  }

  function renderSwMeadow(d, yrLabel) {
    const t = d.takeover || {};
    const cal = d.calendar || {};
    const duo = d.duo || {};
    const objects = buildMeadowObjects(d, yrLabel);
    const activeObj = objects.find((o) => o.id === state.wrappedSelectedObj) || null;
    const beadYr = state.wrappedYear === "all" ? "ALL" : state.wrappedYear;

    const hillsSvg = `
      <svg class="sw-meadow-svg" viewBox="0 0 1120 560" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0,180 Q180,90 420,160 T880,140 T1120,170 L1120,560 L0,560 Z" fill="#92ba5b"/>
        <path d="M0,250 Q290,150 610,235 T1120,210 L1120,560 L0,560 Z" fill="#84ad4f"/>
        <path d="M0,330 Q220,250 520,310 T960,290 T1120,330 L1120,560 L0,560 Z" fill="#9ec568"/>
        <path d="M0,415 Q380,360 760,420 T1120,395 L1120,560 L0,560 Z" fill="#8ab353"/>
        <g stroke="rgba(42,60,18,0.22)" stroke-width="2" stroke-linecap="round">
          <line x1="92" y1="210" x2="88" y2="196"/><line x1="240" y1="145" x2="245" y2="131"/>
          <line x1="410" y1="280" x2="404" y2="266"/><line x1="680" y1="190" x2="686" y2="176"/>
          <line x1="890" y1="260" x2="896" y2="246"/><line x1="1010" y1="365" x2="1004" y2="352"/>
          <line x1="160" y1="380" x2="165" y2="366"/><line x1="560" y1="400" x2="554" y2="386"/>
        </g>
      </svg>`;

    const bubbleHtml = activeObj
      ? `
        <div class="sw-paper-bubble">
          ${
            activeObj.thumb
              ? `<img class="sw-bubble-thumb" src="${escapeHtml(assetUrl(activeObj.thumb))}" style="object-position:${escapeHtml(activeObj.thumbPos)};" data-lightbox="${escapeHtml(assetUrl(activeObj.thumb))}" data-caption="${escapeHtml(activeObj.title)}" alt="${escapeHtml(activeObj.title)}" />`
              : ""
          }
          <div class="sw-bubble-body">
            <div class="sw-bubble-kicker">${escapeHtml(activeObj.kicker)}</div>
            <h3 class="sw-bubble-title">${escapeHtml(activeObj.title)}</h3>
            <p class="sw-bubble-copy">${escapeHtml(activeObj.copy)}</p>
          </div>
          <button class="sw-bubble-close" id="sw-bubble-close" type="button" aria-label="Close note">×</button>
        </div>`
      : `<p class="sw-meadow-prompt">click on each object below to explore snowy's ${escapeHtml(yrLabel)} ↓</p>`;

    return `
      <section class="sw-meadow" aria-label="Snowy meadow object collage">
        ${hillsSvg}
        <button class="sw-reseal-btn" id="btn-sw-reseal" type="button">Reseal envelope</button>

        <div class="sw-meadow-head">
          <div class="sw-bead-row">
            ${buildBeadWordHtml("SNOWY")}
            <span class="sw-bead-gap" aria-hidden="true"></span>
            ${buildBeadWordHtml(beadYr)}
          </div>
          <p class="sw-meadow-lead">
            hi! snowy claimed <strong>${escapeHtml(t.share_pct)}%</strong> of yana's ${escapeHtml(yrLabel.toLowerCase())} camera roll —
            ${(t.snowy_total || 0).toLocaleString()} moments, ${cal.active_days || 0} active days,
            and ${(duo.count || t.yana_co_count || 0).toLocaleString()} frames together :)
          </p>
        </div>

        <div class="sw-bubble-stage" id="sw-bubble-slot">
          ${bubbleHtml}
        </div>

        <div class="sw-objects-shelf">
          ${objects
            .map(
              (o) => `
            <button class="sw-obj-btn ${state.wrappedSelectedObj === o.id ? "active" : ""}" data-sw-obj="${o.id}" type="button">
              ${o.renderThumb}
              <span class="sw-obj-label">${escapeHtml(o.label)}</span>
            </button>`
            )
            .join("")}
        </div>
      </section>`;
  }

  function renderSwArcCarousel(d) {
    const cal = d.calendar || {};
    const covers = cal.monthly_covers || [];
    if (state.wrappedArcIdx >= covers.length) state.wrappedArcIdx = Math.max(0, Math.floor(covers.length / 2));
    state.wrappedArcCurrent = state.wrappedArcIdx;
    const focusM = covers[state.wrappedArcIdx] || {};

    const cloudsSvg = `
      <svg class="sw-cloud-top-left" viewBox="0 0 220 120" aria-hidden="true">
        <path d="M0,0 L205,0 Q208,42 170,56 Q162,90 120,86 Q95,112 52,98 Q18,105 0,78 Z" fill="#f7f4eb"/>
      </svg>
      <svg class="sw-cloud-top-right" viewBox="0 0 230 120" aria-hidden="true">
        <path d="M230,0 L24,0 Q20,46 60,58 Q74,94 118,86 Q152,110 192,94 Q220,98 230,72 Z" fill="#f7f4eb"/>
      </svg>
      <svg class="sw-cloud-bottom" viewBox="0 0 1120 100" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0,100 L0,44 Q48,8 108,38 Q170,2 246,42 Q324,8 408,44 Q488,10 568,46 Q646,12 728,44 Q810,6 894,42 Q978,10 1054,40 Q1090,26 1120,46 L1120,100 Z" fill="#f7f4eb"/>
      </svg>`;

    return `
      <section class="sw-arc-section" aria-label="12-month watercolor 3D arc gallery">
        ${cloudsSvg}
        <div class="sw-arc-head">
          <div class="sw-arc-kicker">12 MONTHS OF SNOWY · DRAG THE ARCH</div>
          <h3 class="sw-arc-title" id="sw-arc-title">${escapeHtml(focusM.short_label || "2026")}</h3>
          <p class="sw-arc-sub" id="sw-arc-sub">${focusM.count || 0} snaps · ${escapeHtml(focusM.place || "Shanghai")} · ${escapeHtml(focusM.date || "")}</p>
        </div>

        <div class="sw-arc-viewport" id="sw-arc-viewport">
          ${covers
            .map(
              (m, i) => `
            <div class="sw-arc-card" data-sw-card="${i}">
              <img src="${escapeHtml(assetUrl(m.src))}" style="object-position:${escapeHtml(m.pos || "50% 45%")};" alt="Snowy ${escapeHtml(m.short_label)}" loading="lazy" />
              <div class="sw-arc-cap">
                <strong>${escapeHtml(m.short_label)}</strong>
                <span>${m.count} snaps</span>
              </div>
            </div>`
            )
            .join("")}
        </div>

        <div class="sw-arc-nav">
          <button class="sw-nav-pill" id="btn-sw-prev" type="button">← Prev</button>
          <span class="sw-arc-counter" id="sw-arc-counter">${state.wrappedArcIdx + 1} / ${covers.length}</span>
          <button class="sw-nav-pill" id="btn-sw-next" type="button">Next →</button>
        </div>
      </section>`;
  }

  function renderSwFireworks(d, yrLabel) {
    const per = d.persona || {};
    const duo = d.duo || {};
    const t = d.takeover || {};
    const cal = d.calendar || {};
    return `
      <section class="sw-fireworks-section" aria-label="Snowy photo fireworks finale">
        <div class="sw-fw-sky">
          <div class="sw-fw-hud">
            <div>
              <div class="sw-fw-title">${escapeHtml(yrLabel)} Photo Fireworks</div>
              <div class="sw-fw-sub">Every burst blooms from Snowy's real camera roll — click anywhere in the sky</div>
            </div>
            <button class="sw-fw-btn" id="btn-sw-fireworks" type="button">Launch Fireworks</button>
          </div>
          <canvas id="sw-fireworks" aria-label="Interactive Snowy photo fireworks canvas"></canvas>
        </div>

        <div class="sw-finale-foot">
          <div>
            <div class="sw-finale-kicker">STORYBOOK FINALE · ${escapeHtml(yrLabel.toUpperCase())}</div>
            <h3 class="sw-finale-title">${escapeHtml(per.title || "Main-Character Fluffy Boy")}</h3>
            <p class="sw-finale-sub">${escapeHtml(per.subtitle || "")}</p>
            <div class="sw-finale-stats">
              <span>${escapeHtml(t.share_pct)}% Camera Roll</span>
              <span>${t.video_minutes || 0}m Video</span>
              <span>${(duo.count || t.yana_co_count || 0).toLocaleString()} With Yana</span>
              <span>${cal.longest_streak || 0}d Streak</span>
            </div>
          </div>
          <div class="sw-finale-actions">
            <button id="btn-download-wrapped" class="btn btn-primary" type="button">Save Poster</button>
            <button id="btn-copy-wrapped" class="btn btn-tangerine" type="button">Copy</button>
          </div>
        </div>
      </section>`;
  }

  function updateSwArcPositions(d) {
    const covers = d.calendar?.monthly_covers || [];
    const cards = $$("#sw-arc-viewport .sw-arc-card");
    if (!cards.length) return;
    const stepDeg = window.innerWidth <= 860 ? 15 : 13.5;

    cards.forEach((el, i) => {
      const off = i - state.wrappedArcCurrent;
      const abs = Math.abs(off);
      const ang = off * stepDeg;
      const sc = abs < 0.8 ? 1.07 - abs * 0.1 : Math.max(0.84, 0.99 - abs * 0.045);
      const ty = abs * abs * 4.5;
      const sat = abs < 0.6 ? 1 : Math.max(0.32, 0.75 - abs * 0.14);
      el.style.transform = `translateY(${ty.toFixed(1)}px) rotate(${ang.toFixed(2)}deg) scale(${sc.toFixed(3)})`;
      el.style.zIndex = String(100 - Math.round(abs * 10));
      el.style.opacity = abs > 4.4 ? "0" : "1";
      el.style.pointerEvents = abs > 4.2 ? "none" : "auto";
      el.style.filter = `saturate(${sat.toFixed(2)})`;
    });

    const settled = Math.max(0, Math.min(covers.length - 1, Math.round(state.wrappedArcCurrent)));
    const m = covers[settled];
    if (m) {
      const titleEl = $("#sw-arc-title");
      const subEl = $("#sw-arc-sub");
      const cntEl = $("#sw-arc-counter");
      if (titleEl) titleEl.textContent = m.short_label || "";
      if (subEl) subEl.textContent = `${m.count} snaps · ${m.place || "Shanghai"} · ${m.date || ""}`;
      if (cntEl) cntEl.textContent = `${settled + 1} / ${covers.length}`;
    }
  }

  function startSwArcLoop(d) {
    const covers = d.calendar?.monthly_covers || [];
    if (state.wrappedArcRaf || !covers.length) return;
    const step = () => {
      if (!$("#sw-arc-viewport")) {
        state.wrappedArcRaf = null;
        return;
      }
      if (Math.abs(state.wrappedArcVel) > 0.002) {
        state.wrappedArcCurrent = Math.max(-0.2, Math.min(covers.length - 0.8, state.wrappedArcCurrent + state.wrappedArcVel));
        state.wrappedArcVel *= 0.88;
        state.wrappedArcIdx = Math.max(0, Math.min(covers.length - 1, Math.round(state.wrappedArcCurrent)));
      } else {
        state.wrappedArcVel = 0;
        const diff = state.wrappedArcIdx - state.wrappedArcCurrent;
        if (Math.abs(diff) < 0.004) {
          state.wrappedArcCurrent = state.wrappedArcIdx;
          updateSwArcPositions(d);
          state.wrappedArcRaf = null;
          return;
        }
        state.wrappedArcCurrent += diff * 0.16;
      }
      updateSwArcPositions(d);
      state.wrappedArcRaf = requestAnimationFrame(step);
    };
    state.wrappedArcRaf = requestAnimationFrame(step);
  }

  function bindSwTearBand() {
    const band = $("#sw-tear-band");
    const env = $("#sw-envelope");
    if (!band || !env) return;
    let dragging = false;
    let moved = false;
    let startX = 0;

    band.addEventListener("pointerdown", (e) => {
      dragging = true;
      moved = false;
      startX = e.clientX;
      band.setPointerCapture?.(e.pointerId);
    });
    band.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      const dx = Math.max(0, e.clientX - startX);
      if (dx > 6) moved = true;
      const w = Math.max(180, band.getBoundingClientRect().width * 0.55);
      const pct = Math.min(100, Math.round((dx / w) * 100));
      env.style.setProperty("--tear-pct", String(pct));
      if (pct >= 65) {
        dragging = false;
        state.wrappedEnvOpen = true;
        playWrappedChime("flip");
        renderWrapped();
      }
    });
    const endPull = () => {
      if (!dragging) return;
      dragging = false;
      if (!moved) {
        env.style.setProperty("--tear-pct", "100");
        playWrappedChime("flip");
        setTimeout(() => {
          state.wrappedEnvOpen = true;
          renderWrapped();
        }, 160);
      } else {
        env.style.setProperty("--tear-pct", "0");
      }
    };
    band.addEventListener("pointerup", endPull);
    band.addEventListener("pointercancel", endPull);
    band.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        state.wrappedEnvOpen = true;
        playWrappedChime("flip");
        renderWrapped();
      }
    });
  }

  function bindSwArcDrag(d) {
    const covers = d.calendar?.monthly_covers || [];
    updateSwArcPositions(d);
    const vp = $("#sw-arc-viewport");
    if (!vp) return;
    let dragging = false;
    let startX = 0;
    let lastX = 0;
    let moved = false;

    vp.addEventListener("pointerdown", (e) => {
      dragging = true;
      moved = false;
      startX = e.clientX;
      lastX = e.clientX;
      state.wrappedArcVel = 0;
      vp.setPointerCapture?.(e.pointerId);
    });
    vp.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      if (Math.abs(e.clientX - startX) > 7) moved = true;
      lastX = e.clientX;
      state.wrappedArcCurrent = Math.max(-0.3, Math.min(covers.length - 0.7, state.wrappedArcCurrent - dx / 180));
      state.wrappedArcIdx = Math.max(0, Math.min(covers.length - 1, Math.round(state.wrappedArcCurrent)));
      updateSwArcPositions(d);
    });
    const release = (e) => {
      if (!dragging) return;
      dragging = false;
      if (moved) {
        vp.dataset.suppressClick = String(performance.now() + 140);
        const dx = e.clientX - lastX;
        state.wrappedArcVel = Math.max(-0.4, Math.min(0.4, -dx / 120));
        startSwArcLoop(d);
      }
    };
    vp.addEventListener("pointerup", release);
    vp.addEventListener("pointercancel", release);
  }

  function initSwFireworks(d) {
    const canvas = $("#sw-fireworks");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = Math.max(320, Math.round(rect.width || 1100));
    const H = Math.max(280, Math.round(rect.height || 430));
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const srcs = [];
    (d.calendar?.monthly_covers || []).forEach((m) => m.src && srcs.push(assetUrl(m.src)));
    (d.duo?.photos || []).forEach((p) => p.src && srcs.push(assetUrl(p.src)));
    (d.glamour_vs_chaos?.glamour || []).forEach((p) => p.src && srcs.push(assetUrl(p.src)));
    state.wrappedFwImgs = srcs.slice(0, 14).map((s) => {
      const im = new Image();
      im.src = s;
      return im;
    });
    state.wrappedFwShells = [];
    state.wrappedFwParticles = [];

    const explode = (cx, cy) => {
      const palette = ["#ff8e72", "#d7f486", "#ffd166", "#7cc5f7", "#fffdf8"];
      const loadedImgs = state.wrappedFwImgs.filter((im) => im.complete && im.naturalWidth > 0);
      const count = 22;
      for (let i = 0; i < count; i++) {
        const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.22;
        const spd = 2.2 + Math.random() * 4.4;
        const isPhoto = loadedImgs.length > 0 && i % 2 === 0;
        state.wrappedFwParticles.push({
          x: cx,
          y: cy,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 1.1,
          life: 1,
          decay: 0.011 + Math.random() * 0.008,
          color: palette[i % palette.length],
          size: isPhoto ? 24 + Math.random() * 14 : 2.5 + Math.random() * 2.5,
          rot: (Math.random() - 0.5) * 0.5,
          img: isPhoto ? loadedImgs[i % loadedImgs.length] : null,
        });
      }
      if (state.wrappedFwParticles.length > 180) {
        state.wrappedFwParticles = state.wrappedFwParticles.slice(-180);
      }
    };

    const launchShell = (tx, ty) => {
      const startX = W * (0.28 + Math.random() * 0.44);
      state.wrappedFwShells.push({
        x: startX,
        y: H - 10,
        tx: tx ?? W * (0.2 + Math.random() * 0.6),
        ty: ty ?? H * (0.2 + Math.random() * 0.34),
        color: "#ffd166",
      });
    };
    canvas._launchShell = launchShell;

    const tick = () => {
      if (!$("#sw-fireworks")) {
        state.wrappedFwRaf = null;
        return;
      }
      ctx.fillStyle = "rgba(7, 8, 13, 0.28)";
      ctx.fillRect(0, 0, W, H);
      const grad = ctx.createLinearGradient(0, H - 70, 0, H);
      grad.addColorStop(0, "transparent");
      grad.addColorStop(1, "rgba(255, 142, 114, 0.10)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, H - 70, W, 70);

      for (let i = state.wrappedFwShells.length - 1; i >= 0; i--) {
        const sh = state.wrappedFwShells[i];
        sh.x += (sh.tx - sh.x) * 0.12;
        sh.y += (sh.ty - sh.y) * 0.12;
        ctx.fillStyle = sh.color;
        ctx.beginPath();
        ctx.arc(sh.x, sh.y, 3, 0, Math.PI * 2);
        ctx.fill();
        if (Math.hypot(sh.tx - sh.x, sh.ty - sh.y) < 10) {
          explode(sh.tx, sh.ty);
          state.wrappedFwShells.splice(i, 1);
        }
      }

      for (let i = state.wrappedFwParticles.length - 1; i >= 0; i--) {
        const pt = state.wrappedFwParticles[i];
        pt.x += pt.vx;
        pt.y += pt.vy;
        pt.vy += 0.045;
        pt.vx *= 0.985;
        pt.life -= pt.decay;
        if (pt.life <= 0) {
          state.wrappedFwParticles.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, pt.life * 1.25));
        if (pt.img) {
          ctx.translate(pt.x, pt.y);
          ctx.rotate(pt.rot);
          const s = pt.size;
          ctx.fillStyle = "#fffdf8";
          ctx.fillRect(-s / 2 - 2, -s / 2 - 2, s + 4, s + 4);
          ctx.drawImage(pt.img, -s / 2, -s / 2, s, s);
        } else {
          ctx.fillStyle = pt.color;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
      state.wrappedFwRaf = requestAnimationFrame(tick);
    };

    const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!reduced) {
      state.wrappedFwRaf = requestAnimationFrame(tick);
      setTimeout(() => {
        if ($("#sw-fireworks")) {
          launchShell(W * 0.36, H * 0.34);
          setTimeout(() => $("#sw-fireworks") && launchShell(W * 0.64, H * 0.28), 260);
        }
      }, 240);
    } else {
      ctx.fillStyle = "#07080d";
      ctx.fillRect(0, 0, W, H);
    }
  }

  function renderWrapped() {
    const wrapped = state.data.wrapped;
    const stage = $("#wrapped-stage");
    if (!stage || !wrapped || !wrapped.years) return;

    stopWrappedLoops();
    const yr = wrapped.years[state.wrappedYear] ? state.wrappedYear : wrapped.default_year || "2026";
    state.wrappedYear = yr;
    const d = wrapped.years[yr];
    const yrLabel = yr === "all" ? "All-Time" : yr;

    const titleYr = $("#wrapped-title-year");
    if (titleYr) titleYr.textContent = yrLabel;
    $$("#wrapped-year-tabs .pill").forEach((b) => b.classList.toggle("active", b.dataset.wyear === yr));

    if (!state.wrappedEnvOpen) {
      stage.innerHTML = `<div class="sw-stack">${renderSwEnvelope(d, yrLabel)}</div>`;
      bindSwTearBand();
      return;
    }

    stage.innerHTML = `
      <div class="sw-stack">
        ${renderSwMeadow(d, yrLabel)}
        ${renderSwArcCarousel(d)}
        ${renderSwFireworks(d, yrLabel)}
      </div>`;

    bindSwArcDrag(d);
    initSwFireworks(d);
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
        state.wrappedEnvOpen &&
        !$("#story-modal").classList.contains("open") &&
        !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName || "") &&
        (e.key === "ArrowLeft" || e.key === "ArrowRight")
      ) {
        const wRect = $("#wrapped")?.getBoundingClientRect();
        if (wRect && wRect.top < window.innerHeight * 0.85 && wRect.bottom > window.innerHeight * 0.15) {
          const d = state.data.wrapped?.years?.[state.wrappedYear];
          const maxC = (d?.calendar?.monthly_covers?.length || 1) - 1;
          if (d) {
            e.preventDefault();
            state.wrappedArcVel = 0;
            state.wrappedArcIdx = e.key === "ArrowLeft"
              ? Math.max(0, state.wrappedArcIdx - 1)
              : Math.min(maxC, state.wrappedArcIdx + 1);
            playWrappedChime("step");
            startSwArcLoop(d);
            return;
          }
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
      stopWrappedLoops();
      state.wrappedYear = btn.dataset.wyear;
      state.wrappedSelectedObj = null;
      playWrappedChime("step");
      renderWrapped();
    });

    $("#wrapped-stage")?.addEventListener("click", (e) => {
      const d = state.data.wrapped?.years?.[state.wrappedYear];
      if (!d) return;

      if (e.target.closest("#btn-sw-reseal")) {
        state.wrappedEnvOpen = false;
        state.wrappedSelectedObj = null;
        playWrappedChime("flip");
        renderWrapped();
        return;
      }

      if (e.target.closest("#sw-bubble-close")) {
        state.wrappedSelectedObj = null;
        playWrappedChime("step");
        renderWrapped();
        return;
      }

      const objBtn = e.target.closest("[data-sw-obj]");
      if (objBtn) {
        const oid = objBtn.dataset.swObj;
        state.wrappedSelectedObj = state.wrappedSelectedObj === oid ? null : oid;
        playWrappedChime("step");
        const slot = $("#sw-bubble-slot");
        if (slot) {
          $$("#wrapped-stage [data-sw-obj]").forEach((b) => b.classList.toggle("active", b.dataset.swObj === state.wrappedSelectedObj));
          const yrLabel = state.wrappedYear === "all" ? "All-Time" : state.wrappedYear;
          const activeObj = buildMeadowObjects(d, yrLabel).find((o) => o.id === state.wrappedSelectedObj) || null;
          slot.innerHTML = activeObj
            ? `
              <div class="sw-paper-bubble">
                ${
                  activeObj.thumb
                    ? `<img class="sw-bubble-thumb" src="${escapeHtml(assetUrl(activeObj.thumb))}" style="object-position:${escapeHtml(activeObj.thumbPos)};" data-lightbox="${escapeHtml(assetUrl(activeObj.thumb))}" data-caption="${escapeHtml(activeObj.title)}" alt="${escapeHtml(activeObj.title)}" />`
                    : ""
                }
                <div class="sw-bubble-body">
                  <div class="sw-bubble-kicker">${escapeHtml(activeObj.kicker)}</div>
                  <h3 class="sw-bubble-title">${escapeHtml(activeObj.title)}</h3>
                  <p class="sw-bubble-copy">${escapeHtml(activeObj.copy)}</p>
                </div>
                <button class="sw-bubble-close" id="sw-bubble-close" type="button" aria-label="Close note">×</button>
              </div>`
            : `<p class="sw-meadow-prompt">click on each object below to explore snowy's ${escapeHtml(yrLabel)} ↓</p>`;
        } else {
          renderWrapped();
        }
        return;
      }

      if (e.target.closest("#btn-sw-prev")) {
        state.wrappedArcVel = 0;
        state.wrappedArcIdx = Math.max(0, state.wrappedArcIdx - 1);
        playWrappedChime("step");
        startSwArcLoop(d);
        return;
      }

      if (e.target.closest("#btn-sw-next")) {
        const maxC = (d.calendar?.monthly_covers?.length || 1) - 1;
        state.wrappedArcVel = 0;
        state.wrappedArcIdx = Math.min(maxC, state.wrappedArcIdx + 1);
        playWrappedChime("step");
        startSwArcLoop(d);
        return;
      }

      const arcCard = e.target.closest("[data-sw-card]");
      if (arcCard) {
        const vp = $("#sw-arc-viewport");
        if (vp && Number(vp.dataset.suppressClick || 0) > performance.now()) return;
        const idx = Number(arcCard.dataset.swCard);
        const covers = d.calendar?.monthly_covers || [];
        if (idx === state.wrappedArcIdx && covers[idx]?.src) {
          const items = covers
            .filter((c) => c.src)
            .map((c) => ({
              src: assetUrl(c.src),
              caption: `${c.short_label} (${c.date}) · ${c.place} — ${c.count} snaps`,
            }));
          const itemIdx = items.findIndex((it) => it.src === assetUrl(covers[idx].src));
          openLightbox(
            assetUrl(covers[idx].src),
            `${covers[idx].short_label} (${covers[idx].date}) · ${covers[idx].place}`,
            items,
            Math.max(0, itemIdx)
          );
        } else {
          state.wrappedArcVel = 0;
          state.wrappedArcIdx = idx;
          playWrappedChime("step");
          startSwArcLoop(d);
        }
        return;
      }

      if (e.target.closest("#btn-sw-fireworks")) {
        const cv = $("#sw-fireworks");
        if (cv?._launchShell) {
          const w = cv.getBoundingClientRect().width;
          const h = cv.getBoundingClientRect().height;
          playWrappedChime("finale");
          cv._launchShell(w * 0.28, h * 0.34);
          setTimeout(() => cv._launchShell(w * 0.52, h * 0.24), 180);
          setTimeout(() => cv._launchShell(w * 0.74, h * 0.34), 360);
        }
        return;
      }

      if (e.target.id === "sw-fireworks") {
        const cv = e.target;
        if (cv._launchShell) {
          const r = cv.getBoundingClientRect();
          playWrappedChime("correct");
          cv._launchShell(e.clientX - r.left, e.clientY - r.top);
        }
        return;
      }

      if (e.target.closest("#btn-download-wrapped")) {
        downloadWrappedPoster();
        return;
      }

      if (e.target.closest("#btn-copy-wrapped")) {
        const yrLabel = state.wrappedYear === "all" ? "All-Time" : state.wrappedYear;
        const txt = `🐾 Snowy ${yrLabel} Wrapped — ${d.persona?.title}\n${d.persona?.subtitle}\n${(d.persona?.badges || []).join(" · ")}`;
        navigator.clipboard?.writeText(txt).then(
          () => showToast("Copied Snowy Wrapped summary! 📋"),
          () => showToast("Ready to share! 🐾")
        );
      }
    });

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

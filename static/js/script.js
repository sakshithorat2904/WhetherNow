/* ==================================================
   WEATHERNOW - LIVE FULL-STACK DASHBOARD JAVASCRIPT
   Communicates exclusively with Django JSON endpoints:
   - /api/search/?q=<query>
   - /api/weather/?city=<city> | ?lat=<lat>&lon=<lon>
================================================== */

(() => {
    "use strict";

    const DEFAULT_CITY = "Nashik";
    const STORAGE_KEYS = {
        unit: "weathernow_unit",
        history: "weathernow_recent_searches",
        lastLocation: "weathernow_last_location",
    };
    const MAX_HISTORY_ITEMS = 6;
    const AUTOCOMPLETE_DEBOUNCE_MS = 280;

    // Application state (populated strictly from live API responses)
    const state = {
        unit: loadStoredUnit(),
        weatherData: null,
        lastRequest: null,
        clockTimer: null,
        debounceTimer: null,
        activeSuggestionIndex: -1,
        suggestions: [],
        abortController: null,
        isLoading: false,
    };

    // Cached DOM elements
    const el = {
        body: document.body,
        dashboard: document.getElementById("dashboardContent"),
        searchForm: document.getElementById("searchForm"),
        cityInput: document.getElementById("cityInput"),
        clearInputBtn: document.getElementById("clearInputBtn"),
        suggestionsList: document.getElementById("suggestionsList"),
        searchBtn: document.getElementById("searchBtn"),
        searchBtnSpinner: document.getElementById("searchBtnSpinner"),
        searchBtnLabel: document.getElementById("searchBtnLabel"),
        locateBtn: document.getElementById("locateBtn"),
        searchMessage: document.getElementById("searchMessage"),
        recentSection: document.getElementById("recentSection"),
        recentChips: document.getElementById("recentChips"),
        clearHistoryBtn: document.getElementById("clearHistoryBtn"),
        errorBanner: document.getElementById("errorBanner"),
        errorBannerText: document.getElementById("errorBannerText"),
        retryBtn: document.getElementById("retryBtn"),
        unitC: document.getElementById("unitC"),
        unitF: document.getElementById("unitF"),
        localTime: document.getElementById("localTime"),
        cityName: document.getElementById("cityName"),
        countryRegion: document.getElementById("countryRegion"),
        currentDate: document.getElementById("currentDate"),
        coordsBadge: document.getElementById("coordsBadge"),
        mainIconWrap: document.getElementById("mainIconWrap"),
        temperature: document.getElementById("temperature"),
        condition: document.getElementById("condition"),
        feelsLike: document.getElementById("feelsLike"),
        tempMax: document.getElementById("tempMax"),
        tempMin: document.getElementById("tempMin"),
        sunrise: document.getElementById("sunrise"),
        sunset: document.getElementById("sunset"),
        humidity: document.getElementById("humidity"),
        wind: document.getElementById("wind"),
        windDirection: document.getElementById("windDirection"),
        windCompassArrow: document.getElementById("windCompassArrow"),
        pressure: document.getElementById("pressure"),
        visibility: document.getElementById("visibility"),
        rainChance: document.getElementById("rainChance"),
        hourlyContainer: document.getElementById("hourlyContainer"),
        hourlyScrollLeft: document.getElementById("hourlyScrollLeft"),
        hourlyScrollRight: document.getElementById("hourlyScrollRight"),
        forecastContainer: document.getElementById("forecastContainer"),
    };

    /* ==================================================
       WEATHER SVG ICON LIBRARY (day/night aware)
    ================================================== */

    function getWeatherIconSvg(iconKey) {
        const icons = {
            "clear-day": `
                <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <circle cx="32" cy="32" r="14" fill="#fbbf24"/>
                    <circle cx="32" cy="32" r="11" fill="#fde047"/>
                    <g stroke="#f59e0b" stroke-width="3.5" stroke-linecap="round">
                        <line x1="32" y1="6" x2="32" y2="12"/>
                        <line x1="32" y1="52" x2="32" y2="58"/>
                        <line x1="6" y1="32" x2="12" y2="32"/>
                        <line x1="52" y1="32" x2="58" y2="32"/>
                        <line x1="13.6" y1="13.6" x2="17.9" y2="17.9"/>
                        <line x1="46.1" y1="46.1" x2="50.4" y2="50.4"/>
                        <line x1="50.4" y1="13.6" x2="46.1" y2="17.9"/>
                        <line x1="17.9" y1="46.1" x2="13.6" y2="50.4"/>
                    </g>
                </svg>`,
            "clear-night": `
                <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path d="M40 12a18 18 0 1 0 12 31.3A15 15 0 0 1 40 12Z" fill="#fde68a"/>
                    <circle cx="46" cy="18" r="2" fill="#e0f2fe"/>
                    <circle cx="51" cy="27" r="1.4" fill="#e0f2fe"/>
                    <circle cx="39" cy="14" r="1.2" fill="#e0f2fe"/>
                </svg>`,
            "partly-cloudy-day": `
                <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <circle cx="24" cy="23" r="10" fill="#fbbf24"/>
                    <g stroke="#f59e0b" stroke-width="2.8" stroke-linecap="round">
                        <line x1="24" y1="7" x2="24" y2="10"/>
                        <line x1="8" y1="23" x2="11" y2="23"/>
                        <line x1="12.7" y1="11.7" x2="14.9" y2="13.9"/>
                        <line x1="35.3" y1="11.7" x2="33.1" y2="13.9"/>
                    </g>
                    <path d="M20 47h26a9 9 0 0 0 1.4-17.9A12 12 0 0 0 24 27a9.5 9.5 0 0 0-4 20Z" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1.5"/>
                </svg>`,
            "partly-cloudy-night": `
                <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path d="M26 11a11 11 0 1 0 7.5 19A9 9 0 0 1 26 11Z" fill="#fde68a"/>
                    <path d="M20 47h26a9 9 0 0 0 1.4-17.9A12 12 0 0 0 24 27a9.5 9.5 0 0 0-4 20Z" fill="#e2e8f0" stroke="#94a3b8" stroke-width="1.5"/>
                </svg>`,
            cloudy: `
                <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path d="M16 40h28a8 8 0 0 0 1.2-15.9 10.5 10.5 0 0 0-20.3-1.8A8.5 8.5 0 0 0 16 40Z" fill="#cbd5e1"/>
                    <path d="M18 47h27a9 9 0 0 0 1.2-17.9 12 12 0 0 0-23.1-2A9.5 9.5 0 0 0 18 47Z" fill="#f1f5f9" stroke="#cbd5e1" stroke-width="1.4"/>
                </svg>`,
            fog: `
                <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path d="M18 35h27a8 8 0 0 0 1.1-15.9 10.5 10.5 0 0 0-20.3-1.8A8.5 8.5 0 0 0 18 35Z" fill="#e2e8f0"/>
                    <g stroke="#94a3b8" stroke-width="3.2" stroke-linecap="round">
                        <line x1="14" y1="42" x2="50" y2="42"/>
                        <line x1="18" y1="49" x2="46" y2="49"/>
                        <line x1="22" y1="55" x2="42" y2="55"/>
                    </g>
                </svg>`,
            drizzle: `
                <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path d="M18 39h27a8.5 8.5 0 0 0 1.2-16.9A11 11 0 0 0 24.8 20a9 9 0 0 0-6.8 19Z" fill="#e2e8f0" stroke="#94a3b8" stroke-width="1.2"/>
                    <g stroke="#38bdf8" stroke-width="3" stroke-linecap="round">
                        <line x1="22" y1="46" x2="20" y2="51"/>
                        <line x1="32" y1="46" x2="30" y2="51"/>
                        <line x1="42" y1="46" x2="40" y2="51"/>
                    </g>
                </svg>`,
            rain: `
                <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path d="M18 38h27a8.5 8.5 0 0 0 1.2-16.9A11 11 0 0 0 24.8 19a9 9 0 0 0-6.8 19Z" fill="#cbd5e1" stroke="#94a3b8" stroke-width="1.2"/>
                    <g stroke="#0ea5e9" stroke-width="3.2" stroke-linecap="round">
                        <line x1="21" y1="44" x2="17" y2="53"/>
                        <line x1="32" y1="44" x2="28" y2="53"/>
                        <line x1="43" y1="44" x2="39" y2="53"/>
                    </g>
                </svg>`,
            "heavy-rain": `
                <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path d="M17 37h29a8.5 8.5 0 0 0 1.1-16.9A11 11 0 0 0 25.5 18a9 9 0 0 0-8.5 19Z" fill="#94a3b8"/>
                    <g stroke="#38bdf8" stroke-width="3.2" stroke-linecap="round">
                        <line x1="19" y1="43" x2="14" y2="54"/>
                        <line x1="28" y1="43" x2="23" y2="54"/>
                        <line x1="37" y1="43" x2="32" y2="54"/>
                        <line x1="46" y1="43" x2="41" y2="54"/>
                    </g>
                </svg>`,
            sleet: `
                <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path d="M18 37h27a8.5 8.5 0 0 0 1.2-16.9A11 11 0 0 0 24.8 18a9 9 0 0 0-6.8 19Z" fill="#cbd5e1"/>
                    <line x1="22" y1="44" x2="19" y2="52" stroke="#38bdf8" stroke-width="3" stroke-linecap="round"/>
                    <circle cx="32" cy="48" r="3" fill="#e0f2fe"/>
                    <line x1="42" y1="44" x2="39" y2="52" stroke="#38bdf8" stroke-width="3" stroke-linecap="round"/>
                </svg>`,
            snow: `
                <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path d="M18 37h27a8.5 8.5 0 0 0 1.2-16.9A11 11 0 0 0 24.8 18a9 9 0 0 0-6.8 19Z" fill="#e2e8f0"/>
                    <g fill="#bae6fd">
                        <circle cx="21" cy="46" r="3"/>
                        <circle cx="32" cy="51" r="3"/>
                        <circle cx="43" cy="46" r="3"/>
                        <circle cx="27" cy="43" r="2"/>
                        <circle cx="38" cy="43" r="2"/>
                    </g>
                </svg>`,
            storm: `
                <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path d="M17 37h29a8.5 8.5 0 0 0 1.1-16.9A11 11 0 0 0 25.5 18a9 9 0 0 0-8.5 19Z" fill="#64748b"/>
                    <polygon points="34,39 24,51 31,51 28,60 40,46 33,46" fill="#fbbf24"/>
                </svg>`,
        };
        return icons[iconKey] || icons.cloudy;
    }

    /* ==================================================
       STORAGE HELPERS
    ================================================== */

    function loadStoredUnit() {
        try {
            const saved = localStorage.getItem(STORAGE_KEYS.unit);
            return saved === "F" ? "F" : "C";
        } catch {
            return "C";
        }
    }

    function saveUnit(unit) {
        try {
            localStorage.setItem(STORAGE_KEYS.unit, unit);
        } catch {
            // Ignore storage errors (private browsing, etc.)
        }
    }

    function loadSearchHistory() {
        try {
            const raw = localStorage.getItem(STORAGE_KEYS.history);
            const parsed = JSON.parse(raw || "[]");
            return Array.isArray(parsed) ? parsed : [];
        } catch {
            return [];
        }
    }

    function saveSearchHistory(items) {
        try {
            localStorage.setItem(STORAGE_KEYS.history, JSON.stringify(items.slice(0, MAX_HISTORY_ITEMS)));
        } catch {
            // Ignore storage errors
        }
    }

    function addToSearchHistory(location) {
        if (!location || !location.name) return;
        const entry = {
            name: location.name,
            admin1: location.admin1 || "",
            country: location.country || "",
            latitude: location.latitude,
            longitude: location.longitude,
            display_name: location.display_name || location.name,
        };
        const current = loadSearchHistory().filter(
            (item) =>
                !(
                    Math.abs(Number(item.latitude) - Number(entry.latitude)) < 0.05 &&
                    Math.abs(Number(item.longitude) - Number(entry.longitude)) < 0.05
                ) &&
                item.display_name.toLowerCase() !== entry.display_name.toLowerCase()
        );
        current.unshift(entry);
        saveSearchHistory(current);
        try {
            localStorage.setItem(STORAGE_KEYS.lastLocation, JSON.stringify(entry));
        } catch {
            // Ignore storage errors
        }
        renderRecentHistory();
    }

    function loadLastLocation() {
        try {
            const raw = localStorage.getItem(STORAGE_KEYS.lastLocation);
            return raw ? JSON.parse(raw) : null;
        } catch {
            return null;
        }
    }

    function clearSearchHistory() {
        try {
            localStorage.removeItem(STORAGE_KEYS.history);
        } catch {
            // Ignore storage errors
        }
        renderRecentHistory();
        setSearchMessage("Recent search history cleared.", "success");
    }

    /* ==================================================
       FORMATTING HELPERS
    ================================================== */

    function escapeHtml(value) {
        return String(value ?? "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }

    function toFahrenheit(celsius) {
        return (celsius * 9) / 5 + 32;
    }

    function convertTemp(celsius) {
        if (celsius === null || celsius === undefined || Number.isNaN(Number(celsius))) {
            return null;
        }
        const value = state.unit === "F" ? toFahrenheit(Number(celsius)) : Number(celsius);
        return Math.round(value);
    }

    function formatTemp(celsius) {
        const value = convertTemp(celsius);
        return value === null ? "--" : `${value}°${state.unit}`;
    }

    function formatShortTemp(celsius) {
        const value = convertTemp(celsius);
        return value === null ? "--" : `${value}°`;
    }

    function formatClockTimeFromIso(isoLocal) {
        if (!isoLocal || !isoLocal.includes("T")) return "--";
        const timePart = isoLocal.split("T")[1].slice(0, 5);
        const [hourStr, minStr] = timePart.split(":");
        const hour = parseInt(hourStr, 10);
        if (Number.isNaN(hour)) return timePart;
        const suffix = hour >= 12 ? "PM" : "AM";
        const hour12 = hour % 12 === 0 ? 12 : hour % 12;
        return `${hour12}:${minStr} ${suffix}`;
    }

    function formatHourLabel(isoLocal, isNow) {
        if (isNow) return "Now";
        if (!isoLocal || !isoLocal.includes("T")) return "--";
        const hour = parseInt(isoLocal.split("T")[1].slice(0, 2), 10);
        if (Number.isNaN(hour)) return "--";
        const suffix = hour >= 12 ? "PM" : "AM";
        const hour12 = hour % 12 === 0 ? 12 : hour % 12;
        return `${hour12} ${suffix}`;
    }

    function formatDayParts(dateStr, index) {
        const dateObj = new Date(`${dateStr}T00:00:00`);
        const dayName =
            index === 0
                ? "Today"
                : dateObj.toLocaleDateString("en-IN", { weekday: "short" });
        const shortDate = dateObj.toLocaleDateString("en-IN", {
            day: "numeric",
            month: "short",
        });
        return { dayName, shortDate };
    }

    function formatCoordinates(lat, lon) {
        if (lat === null || lat === undefined || lon === null || lon === undefined) {
            return "";
        }
        const latNum = Number(lat);
        const lonNum = Number(lon);
        const latDir = latNum >= 0 ? "N" : "S";
        const lonDir = lonNum >= 0 ? "E" : "W";
        return `${Math.abs(latNum).toFixed(2)}° ${latDir}, ${Math.abs(lonNum).toFixed(2)}° ${lonDir}`;
    }

    /* ==================================================
       DYNAMIC LOCAL DATE & LIVE CLOCK
    ================================================== */

    function updateLocalClock(timezone, tzAbbrev) {
        const now = new Date();
        try {
            const dateStr = new Intl.DateTimeFormat("en-IN", {
                timeZone: timezone || "UTC",
                weekday: "long",
                day: "numeric",
                month: "long",
                year: "numeric",
            }).format(now);

            const timeStr = new Intl.DateTimeFormat("en-US", {
                timeZone: timezone || "UTC",
                hour: "numeric",
                minute: "2-digit",
                second: "2-digit",
                hour12: true,
            }).format(now);

            el.currentDate.textContent = dateStr;
            el.localTime.textContent = tzAbbrev
                ? `Local time: ${timeStr} (${tzAbbrev})`
                : `Local time: ${timeStr}`;
        } catch {
            el.currentDate.textContent = now.toLocaleDateString("en-IN", {
                weekday: "long",
                day: "numeric",
                month: "long",
                year: "numeric",
            });
            el.localTime.textContent = `Local time: ${now.toLocaleTimeString("en-US")}`;
        }
    }

    function startClock(timezone, tzAbbrev) {
        if (state.clockTimer) {
            clearInterval(state.clockTimer);
        }
        updateLocalClock(timezone, tzAbbrev);
        state.clockTimer = setInterval(() => updateLocalClock(timezone, tzAbbrev), 1000);
    }

    /* ==================================================
       UI FEEDBACK & LOADING STATES
    ================================================== */

    function setSearchMessage(text, type = "") {
        el.searchMessage.textContent = text;
        el.searchMessage.className = type ? `search-message ${type}` : "search-message";
    }

    function showErrorBanner(message) {
        el.errorBannerText.textContent = message;
        el.errorBanner.classList.remove("d-none");
    }

    function hideErrorBanner() {
        el.errorBanner.classList.add("d-none");
    }

    function renderLoadingSkeletons() {
        el.hourlyContainer.innerHTML = Array.from({ length: 10 })
            .map(() => `<div class="skeleton-card hourly-skel" aria-hidden="true"></div>`)
            .join("");
        el.forecastContainer.innerHTML = Array.from({ length: 7 })
            .map(() => `<div class="skeleton-card" aria-hidden="true"></div>`)
            .join("");
    }

    function setLoading(isLoading, message = "") {
        state.isLoading = isLoading;
        el.searchBtn.disabled = isLoading;
        el.locateBtn.disabled = isLoading;
        el.searchBtnSpinner.classList.toggle("d-none", !isLoading);
        el.searchBtnLabel.textContent = isLoading ? "Loading..." : "Search";
        el.dashboard.classList.toggle("is-loading", isLoading);

        if (isLoading) {
            if (!state.weatherData) {
                renderLoadingSkeletons();
            }
            if (message) setSearchMessage(message, "loading");
        }
    }

    /* ==================================================
       THEME & RENDERING
    ================================================== */

    function applyTheme(theme, isDay) {
        const themeClasses = [
            "theme-default",
            "theme-sunny",
            "theme-cloudy",
            "theme-rainy",
            "theme-snowy",
            "theme-storm",
            "is-night",
        ];
        el.body.classList.remove(...themeClasses);

        const validThemes = new Set(["sunny", "cloudy", "rainy", "snowy", "storm"]);
        const chosenTheme = validThemes.has(theme) ? theme : "default";
        el.body.classList.add(`theme-${chosenTheme}`);

        if (!isDay) {
            el.body.classList.add("is-night");
        }
    }

    function updateUnitButtons() {
        const isC = state.unit === "C";
        el.unitC.classList.toggle("active", isC);
        el.unitC.setAttribute("aria-pressed", String(isC));
        el.unitF.classList.toggle("active", !isC);
        el.unitF.setAttribute("aria-pressed", String(!isC));
    }

    function renderCurrent(location, current) {
        el.cityName.textContent = location.name || "--";

        const subParts = [location.admin1, location.country].filter(Boolean);
        el.countryRegion.textContent = subParts.length
            ? subParts.join(", ")
            : location.display_name || "";

        const coordsText = formatCoordinates(location.latitude, location.longitude);
        if (coordsText) {
            el.coordsBadge.textContent = coordsText;
            el.coordsBadge.classList.remove("d-none");
        } else {
            el.coordsBadge.classList.add("d-none");
        }

        el.mainIconWrap.innerHTML = getWeatherIconSvg(current.icon);
        el.temperature.textContent = formatTemp(current.temperature);
        el.condition.textContent = current.condition || "--";
        el.feelsLike.textContent = `Feels like ${formatTemp(current.feels_like)}`;
        el.tempMax.textContent = `H: ${formatTemp(current.temp_max)}`;
        el.tempMin.textContent = `L: ${formatTemp(current.temp_min)}`;

        el.sunrise.textContent = formatClockTimeFromIso(current.sunrise);
        el.sunset.textContent = formatClockTimeFromIso(current.sunset);

        el.humidity.textContent =
            current.humidity !== null && current.humidity !== undefined
                ? `${current.humidity}%`
                : "--";
        el.wind.textContent =
            current.wind_speed !== null && current.wind_speed !== undefined
                ? `${current.wind_speed} km/h`
                : "--";

        const deg = current.wind_direction_deg;
        const dirLabel = current.wind_direction_label || "N/A";
        el.windDirection.textContent =
            deg !== null && deg !== undefined ? `${dirLabel} (${deg}°)` : dirLabel;
        el.windCompassArrow.style.transform =
            deg !== null && deg !== undefined ? `rotate(${deg}deg)` : "rotate(0deg)";

        el.pressure.textContent =
            current.pressure !== null && current.pressure !== undefined
                ? `${current.pressure} hPa`
                : "--";
        el.visibility.textContent =
            current.visibility_km !== null && current.visibility_km !== undefined
                ? `${current.visibility_km} km`
                : "N/A";
        el.rainChance.textContent =
            current.precipitation_probability !== null &&
            current.precipitation_probability !== undefined
                ? `${current.precipitation_probability}%`
                : "0%";

        applyTheme(current.theme, Boolean(current.is_day));
        startClock(current.timezone || location.timezone, current.timezone_abbreviation);
    }

    function renderHourly(hours) {
        if (!Array.isArray(hours) || hours.length === 0) {
            el.hourlyContainer.innerHTML = `<p class="text-muted small mb-0">Hourly forecast is currently unavailable.</p>`;
            return;
        }

        el.hourlyContainer.innerHTML = hours
            .map((item) => {
                const rainPct =
                    item.precipitation_probability !== null &&
                    item.precipitation_probability !== undefined
                        ? item.precipitation_probability
                        : 0;
                const rainMarkup = rainPct > 0 ? `💧 ${rainPct}%` : "&nbsp;";
                return `
                    <article class="hourly-card ${item.is_now ? "is-now" : ""}" role="listitem" title="${escapeHtml(item.condition)} · Wind ${escapeHtml(item.wind_speed ?? "--")} km/h">
                        <div class="hourly-time">${escapeHtml(formatHourLabel(item.time, item.is_now))}</div>
                        <div class="hourly-icon" aria-hidden="true">${getWeatherIconSvg(item.icon)}</div>
                        <div class="hourly-temp">${escapeHtml(formatShortTemp(item.temperature))}</div>
                        <div class="hourly-rain">${rainMarkup}</div>
                    </article>
                `;
            })
            .join("");
    }

    function renderDaily(days) {
        if (!Array.isArray(days) || days.length === 0) {
            el.forecastContainer.innerHTML = `<p class="text-muted small mb-0">7-day forecast is currently unavailable.</p>`;
            return;
        }

        const mins = days
            .map((d) => Number(d.temp_min))
            .filter((v) => !Number.isNaN(v));
        const maxs = days
            .map((d) => Number(d.temp_max))
            .filter((v) => !Number.isNaN(v));
        const overallMin = mins.length ? Math.min(...mins) : 0;
        const overallMax = maxs.length ? Math.max(...maxs) : 1;
        const span = Math.max(1, overallMax - overallMin);

        el.forecastContainer.innerHTML = days
            .map((day, idx) => {
                const { dayName, shortDate } = formatDayParts(day.date, idx);
                const leftPct = Math.max(0, Math.min(100, ((Number(day.temp_min) - overallMin) / span) * 100));
                const rightPct = Math.max(0, Math.min(100, ((Number(day.temp_max) - overallMin) / span) * 100));
                const widthPct = Math.max(10, rightPct - leftPct);
                const rainPct =
                    day.precipitation_probability_max !== null &&
                    day.precipitation_probability_max !== undefined
                        ? day.precipitation_probability_max
                        : 0;

                return `
                    <article class="forecast-card ${idx === 0 ? "is-today" : ""}" title="${escapeHtml(day.condition)}">
                        <h4 class="forecast-day">${escapeHtml(dayName)}</h4>
                        <span class="forecast-date">${escapeHtml(shortDate)}</span>
                        <div class="forecast-icon" aria-hidden="true">${getWeatherIconSvg(day.icon)}</div>
                        <span class="forecast-cond">${escapeHtml(day.condition)}</span>
                        <span class="forecast-rain">${rainPct > 0 ? `💧 ${rainPct}%` : "&nbsp;"}</span>
                        <div class="forecast-temps">
                            <span class="forecast-high">${escapeHtml(formatShortTemp(day.temp_max))}</span>
                            <span class="forecast-low">${escapeHtml(formatShortTemp(day.temp_min))}</span>
                        </div>
                        <div class="temp-range-track" aria-hidden="true">
                            <span class="temp-range-fill" style="left: ${leftPct.toFixed(1)}%; width: ${widthPct.toFixed(1)}%;"></span>
                        </div>
                    </article>
                `;
            })
            .join("");
    }

    function renderAllWeather() {
        if (!state.weatherData) return;
        const { location, current, hourly, daily } = state.weatherData;
        renderCurrent(location, current);
        renderHourly(hourly);
        renderDaily(daily);
    }

    function renderRecentHistory() {
        const items = loadSearchHistory();
        if (!items.length) {
            el.recentSection.classList.add("d-none");
            el.recentChips.innerHTML = "";
            return;
        }

        el.recentSection.classList.remove("d-none");
        el.recentChips.innerHTML = items
            .map(
                (item, idx) => `
                    <button type="button" class="recent-chip" data-index="${idx}">
                        <span>${escapeHtml(item.name)}</span>
                        ${item.country ? `<span class="recent-chip-country">${escapeHtml(item.country)}</span>` : ""}
                    </button>
                `
            )
            .join("");
    }

    /* ==================================================
       API CALLS (Django Backend via fetch)
    ================================================== */

    async function fetchWeather(params, options = {}) {
        const { saveToHistory = true, statusLabel = "Fetching live weather..." } = options;

        if (state.abortController) {
            state.abortController.abort();
        }
        state.abortController = new AbortController();
        state.lastRequest = { params, options };

        hideErrorBanner();
        hideSuggestions();
        setLoading(true, statusLabel);

        const query = new URLSearchParams(params);

        try {
            const response = await fetch(`/api/weather/?${query.toString()}`, {
                method: "GET",
                headers: { Accept: "application/json" },
                signal: state.abortController.signal,
            });

            const data = await response.json().catch(() => ({}));

            if (!response.ok) {
                throw new Error(data.error || "Could not retrieve weather data for that location.");
            }

            state.weatherData = data;
            renderAllWeather();

            if (saveToHistory) {
                addToSearchHistory(data.location);
            }

            const label = data.location.display_name || data.location.name;
            setSearchMessage(`Showing live weather for ${label}.`, "success");
        } catch (error) {
            if (error.name === "AbortError") return;
            const message =
                error.message || "Network error while contacting the weather server.";
            setSearchMessage(message, "error");
            showErrorBanner(message);
            if (!state.weatherData) {
                el.cityName.textContent = "Unavailable";
                el.countryRegion.textContent = "Try searching another city or retrying.";
                el.hourlyContainer.innerHTML = "";
                el.forecastContainer.innerHTML = "";
            }
        } finally {
            setLoading(false);
        }
    }

    async function fetchSuggestions(query) {
        try {
            const response = await fetch(
                `/api/search/?q=${encodeURIComponent(query)}&count=6`,
                { headers: { Accept: "application/json" } }
            );
            if (!response.ok) {
                hideSuggestions();
                return;
            }
            const data = await response.json();
            state.suggestions = Array.isArray(data.results) ? data.results : [];
            state.activeSuggestionIndex = -1;
            renderSuggestions();
        } catch {
            hideSuggestions();
        }
    }

    /* ==================================================
       AUTOCOMPLETE SUGGESTIONS
    ================================================== */

    function renderSuggestions() {
        if (!state.suggestions.length) {
            hideSuggestions();
            return;
        }

        el.suggestionsList.innerHTML = state.suggestions
            .map((loc, idx) => {
                const sub = [loc.admin1, loc.country].filter(Boolean).join(", ");
                return `
                    <li class="suggestion-item ${idx === state.activeSuggestionIndex ? "active" : ""}" role="option" data-index="${idx}">
                        <div class="suggestion-main">
                            <span class="suggestion-name">${escapeHtml(loc.name)}</span>
                            <span class="suggestion-sub">${escapeHtml(sub || "Global location")}</span>
                        </div>
                        ${loc.country_code ? `<span class="suggestion-code">${escapeHtml(loc.country_code)}</span>` : ""}
                    </li>
                `;
            })
            .join("");

        el.suggestionsList.classList.remove("d-none");
        el.cityInput.setAttribute("aria-expanded", "true");
    }

    function hideSuggestions() {
        el.suggestionsList.classList.add("d-none");
        el.suggestionsList.innerHTML = "";
        el.cityInput.setAttribute("aria-expanded", "false");
        state.activeSuggestionIndex = -1;
    }

    function selectSuggestion(location) {
        if (!location) return;
        el.cityInput.value = location.display_name || location.name;
        el.clearInputBtn.classList.remove("d-none");
        hideSuggestions();
        fetchWeather(
            {
                lat: location.latitude,
                lon: location.longitude,
                name: location.name,
                admin1: location.admin1 || "",
                country: location.country || "",
            },
            { statusLabel: `Loading weather for ${location.name}...` }
        );
    }

    /* ==================================================
       BROWSER GEOLOCATION
    ================================================== */

    function handleUseMyLocation() {
        if (!("geolocation" in navigator)) {
            setSearchMessage("Geolocation is not supported by your browser.", "error");
            return;
        }

        setSearchMessage("Requesting your current location...", "loading");
        el.locateBtn.disabled = true;

        navigator.geolocation.getCurrentPosition(
            (position) => {
                const { latitude, longitude } = position.coords;
                fetchWeather(
                    { lat: latitude.toFixed(4), lon: longitude.toFixed(4) },
                    { statusLabel: "Fetching live weather for your location..." }
                );
            },
            (err) => {
                el.locateBtn.disabled = false;
                let msg = "Unable to detect your location. Please search manually.";
                if (err.code === err.PERMISSION_DENIED) {
                    msg = "Location permission was denied. Allow location access or search for a city.";
                } else if (err.code === err.TIMEOUT) {
                    msg = "Location request timed out. Please try again or search manually.";
                }
                setSearchMessage(msg, "error");
            },
            { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 }
        );
    }

    /* ==================================================
       EVENT LISTENERS
    ================================================== */

    function bindEvents() {
        // Form submit
        el.searchForm.addEventListener("submit", (event) => {
            event.preventDefault();
            const query = el.cityInput.value.trim();

            if (!query) {
                setSearchMessage("Please enter a city, town, or village name.", "error");
                el.cityInput.focus();
                return;
            }
            if (query.length < 2) {
                setSearchMessage("Please enter at least 2 characters to search.", "error");
                el.cityInput.focus();
                return;
            }

            if (state.activeSuggestionIndex >= 0 && state.suggestions[state.activeSuggestionIndex]) {
                selectSuggestion(state.suggestions[state.activeSuggestionIndex]);
                return;
            }

            fetchWeather({ city: query }, { statusLabel: `Searching live weather for "${query}"...` });
        });

        // Debounced autocomplete
        el.cityInput.addEventListener("input", () => {
            const query = el.cityInput.value.trim();
            el.clearInputBtn.classList.toggle("d-none", query.length === 0);

            if (state.debounceTimer) clearTimeout(state.debounceTimer);
            if (query.length < 2) {
                state.suggestions = [];
                hideSuggestions();
                return;
            }

            state.debounceTimer = setTimeout(() => fetchSuggestions(query), AUTOCOMPLETE_DEBOUNCE_MS);
        });

        // Keyboard navigation in suggestions
        el.cityInput.addEventListener("keydown", (event) => {
            if (el.suggestionsList.classList.contains("d-none") || !state.suggestions.length) {
                return;
            }
            if (event.key === "ArrowDown") {
                event.preventDefault();
                state.activeSuggestionIndex =
                    (state.activeSuggestionIndex + 1) % state.suggestions.length;
                renderSuggestions();
            } else if (event.key === "ArrowUp") {
                event.preventDefault();
                state.activeSuggestionIndex =
                    (state.activeSuggestionIndex - 1 + state.suggestions.length) %
                    state.suggestions.length;
                renderSuggestions();
            } else if (event.key === "Escape") {
                hideSuggestions();
            }
        });

        // Suggestion click
        el.suggestionsList.addEventListener("click", (event) => {
            const item = event.target.closest(".suggestion-item");
            if (!item) return;
            const index = Number(item.dataset.index);
            selectSuggestion(state.suggestions[index]);
        });

        // Dismiss suggestions when clicking outside
        document.addEventListener("click", (event) => {
            if (!el.searchForm.contains(event.target)) {
                hideSuggestions();
            }
        });

        // Clear search box
        el.clearInputBtn.addEventListener("click", () => {
            el.cityInput.value = "";
            el.clearInputBtn.classList.add("d-none");
            state.suggestions = [];
            hideSuggestions();
            el.cityInput.focus();
        });

        // Geolocation
        el.locateBtn.addEventListener("click", handleUseMyLocation);

        // Unit toggle buttons
        [el.unitC, el.unitF].forEach((btn) => {
            btn.addEventListener("click", () => {
                const chosen = btn.dataset.unit;
                if (chosen === state.unit) return;
                state.unit = chosen;
                saveUnit(chosen);
                updateUnitButtons();
                renderAllWeather();
            });
        });

        // Recent searches chips
        el.recentChips.addEventListener("click", (event) => {
            const chip = event.target.closest(".recent-chip");
            if (!chip) return;
            const index = Number(chip.dataset.index);
            const items = loadSearchHistory();
            const chosen = items[index];
            if (!chosen) return;
            el.cityInput.value = chosen.display_name || chosen.name;
            el.clearInputBtn.classList.remove("d-none");
            fetchWeather(
                {
                    lat: chosen.latitude,
                    lon: chosen.longitude,
                    name: chosen.name,
                    admin1: chosen.admin1 || "",
                    country: chosen.country || "",
                },
                { statusLabel: `Loading weather for ${chosen.name}...` }
            );
        });

        el.clearHistoryBtn.addEventListener("click", clearSearchHistory);

        // Retry button
        el.retryBtn.addEventListener("click", () => {
            if (state.lastRequest) {
                fetchWeather(state.lastRequest.params, state.lastRequest.options);
            } else {
                fetchWeather({ city: DEFAULT_CITY }, { saveToHistory: false });
            }
        });

        // Hourly scroll buttons
        if (el.hourlyScrollLeft && el.hourlyScrollRight) {
            el.hourlyScrollLeft.addEventListener("click", () => {
                el.hourlyContainer.scrollBy({ left: -320, behavior: "smooth" });
            });
            el.hourlyScrollRight.addEventListener("click", () => {
                el.hourlyContainer.scrollBy({ left: 320, behavior: "smooth" });
            });
        }
    }

    /* ==================================================
       INITIALIZE DASHBOARD
    ================================================== */

    function init() {
        updateUnitButtons();
        renderRecentHistory();
        bindEvents();

        const last = loadLastLocation();
        if (last && last.latitude !== undefined && last.longitude !== undefined) {
            fetchWeather(
                {
                    lat: last.latitude,
                    lon: last.longitude,
                    name: last.name || "",
                    admin1: last.admin1 || "",
                    country: last.country || "",
                },
                {
                    saveToHistory: false,
                    statusLabel: `Loading live weather for ${last.name || "your last location"}...`,
                }
            );
        } else {
            fetchWeather(
                { city: DEFAULT_CITY },
                {
                    saveToHistory: false,
                    statusLabel: `Loading live weather for ${DEFAULT_CITY}...`,
                }
            );
        }
    }

    init();
})();

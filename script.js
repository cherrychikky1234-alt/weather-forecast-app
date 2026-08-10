// ===================================================================
// Weather Station Readout
// Data source: Open-Meteo (no API key required)
//   Geocoding: https://geocoding-api.open-meteo.com/v1/search
//   Forecast:  https://api.open-meteo.com/v1/forecast
// ===================================================================

const GEOCODE_URL = "https://geocoding-api.open-meteo.com/v1/search";
const FORECAST_URL = "https://api.open-meteo.com/v1/forecast";

// WMO weather code -> { label, icon }
const WMO = {
  0: { label: "Clear sky", icon: "☀️" },
  1: { label: "Mainly clear", icon: "🌤️" },
  2: { label: "Partly cloudy", icon: "⛅" },
  3: { label: "Overcast", icon: "☁️" },
  45: { label: "Fog", icon: "🌫️" },
  48: { label: "Depositing rime fog", icon: "🌫️" },
  51: { label: "Light drizzle", icon: "🌦️" },
  53: { label: "Moderate drizzle", icon: "🌦️" },
  55: { label: "Dense drizzle", icon: "🌧️" },
  56: { label: "Light freezing drizzle", icon: "🌧️" },
  57: { label: "Dense freezing drizzle", icon: "🌧️" },
  61: { label: "Slight rain", icon: "🌦️" },
  63: { label: "Moderate rain", icon: "🌧️" },
  65: { label: "Heavy rain", icon: "🌧️" },
  66: { label: "Light freezing rain", icon: "🌧️" },
  67: { label: "Heavy freezing rain", icon: "🌧️" },
  71: { label: "Slight snow fall", icon: "🌨️" },
  73: { label: "Moderate snow fall", icon: "🌨️" },
  75: { label: "Heavy snow fall", icon: "❄️" },
  77: { label: "Snow grains", icon: "❄️" },
  80: { label: "Slight rain showers", icon: "🌦️" },
  81: { label: "Moderate rain showers", icon: "🌧️" },
  82: { label: "Violent rain showers", icon: "⛈️" },
  85: { label: "Slight snow showers", icon: "🌨️" },
  86: { label: "Heavy snow showers", icon: "❄️" },
  95: { label: "Thunderstorm", icon: "⛈️" },
  96: { label: "Thunderstorm, slight hail", icon: "⛈️" },
  99: { label: "Thunderstorm, heavy hail", icon: "⛈️" },
};

const $ = (id) => document.getElementById(id);

const els = {
  form: $("searchForm"),
  input: $("cityInput"),
  suggestions: $("suggestions"),
  status: $("statusLine"),
  loading: $("loading"),
  readout: $("readout"),
  errorBox: $("errorBox"),
  errorText: $("errorText"),
  clock: $("clock"),
  lastUpdated: $("lastUpdated"),
};

// ---------------- Clock ----------------
function tickClock() {
  const now = new Date();
  els.clock.textContent = now.toLocaleTimeString([], { hour12: false });
}
tickClock();
setInterval(tickClock, 1000);

// ---------------- Helpers ----------------
function degToCompass(deg) {
  const dirs = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
  return dirs[Math.round(deg / 22.5) % 16];
}

function formatHour(isoString) {
  const d = new Date(isoString);
  return d.toLocaleTimeString([], { hour: "numeric", hour12: true });
}

function formatDayLabel(isoDate, index) {
  if (index === 0) return "Today";
  const d = new Date(isoDate + "T00:00:00");
  return d.toLocaleDateString([], { weekday: "short" });
}

function formatTime(isoString) {
  const d = new Date(isoString);
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function setLoading(isLoading) {
  els.loading.classList.toggle("hidden", !isLoading);
  if (isLoading) {
    els.readout.classList.add("hidden");
    els.errorBox.classList.add("hidden");
  }
}

function showError(message) {
  els.errorText.textContent = message;
  els.errorBox.classList.remove("hidden");
  els.readout.classList.add("hidden");
  els.status.textContent = "Signal lost.";
}

// ---------------- Geocoding ----------------
async function geocodeCity(name) {
  const url = `${GEOCODE_URL}?name=${encodeURIComponent(name)}&count=5&language=en&format=json`;
  const res = await fetch(url);
  if (!res.ok) throw new Error("Geocoding request failed.");
  const data = await res.json();
  return data.results || [];
}

// ---------------- Forecast ----------------
async function fetchForecast(lat, lon) {
  const params = new URLSearchParams({
    latitude: lat,
    longitude: lon,
    current: "temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m,wind_direction_10m,surface_pressure,precipitation",
    hourly: "temperature_2m,weather_code",
    daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset,uv_index_max",
    timezone: "auto",
    forecast_days: "7",
  });
  const res = await fetch(`${FORECAST_URL}?${params.toString()}`);
  if (!res.ok) throw new Error("Forecast request failed.");
  return res.json();
}

// visibility isn't in the free tier's `current` bundle reliably, fetch separately with hourly visibility
async function fetchVisibility(lat, lon) {
  const params = new URLSearchParams({
    latitude: lat,
    longitude: lon,
    hourly: "visibility",
    timezone: "auto",
    forecast_days: "1",
  });
  try {
    const res = await fetch(`${FORECAST_URL}?${params.toString()}`);
    if (!res.ok) return null;
    const data = await res.json();
    const nowHourIdx = new Date().getHours();
    const vis = data?.hourly?.visibility?.[nowHourIdx];
    return typeof vis === "number" ? vis / 1000 : null; // metres -> km
  } catch {
    return null;
  }
}

// ---------------- Render ----------------
function renderCity(place) {
  const parts = [place.admin1, place.country].filter(Boolean);
  $("cityName").textContent = place.name;
  $("cityMeta").textContent = `${parts.join(", ")} · ${place.latitude.toFixed(2)}°, ${place.longitude.toFixed(2)}°`;
}

function renderCurrent(current, visibilityKm) {
  const code = current.weather_code;
  const info = WMO[code] || { label: "Unknown", icon: "❔" };

  $("tempValue").textContent = Math.round(current.temperature_2m);
  $("conditionText").textContent = info.label;
  $("conditionIcon").textContent = info.icon;
  $("conditionIcon").style.fontSize = "2.6rem";
  $("feelsLike").textContent = `${Math.round(current.apparent_temperature)}°`;

  $("statHumidity").textContent = `${current.relative_humidity_2m}%`;
  $("statWind").textContent = `${Math.round(current.wind_speed_10m)} km/h`;
  $("statPressure").textContent = `${Math.round(current.surface_pressure)} hPa`;
  $("statVisibility").textContent = visibilityKm != null ? `${visibilityKm.toFixed(1)} km` : "—";
  $("statPrecip").textContent = `${current.precipitation ?? 0} mm`;

  // compass
  const deg = current.wind_direction_10m;
  $("compassNeedle").style.transform = `translate(-50%, -100%) rotate(${deg}deg)`;
  $("compassReading").textContent = `${Math.round(deg)}° ${degToCompass(deg)}`;
}

function renderUv(uv) {
  $("statUv").textContent = uv != null ? uv.toFixed(1) : "—";
}

function renderSun(sunriseIso, sunsetIso) {
  $("sunrise").textContent = formatTime(sunriseIso);
  $("sunset").textContent = formatTime(sunsetIso);

  const sunrise = new Date(sunriseIso).getTime();
  const sunset = new Date(sunsetIso).getTime();
  const now = Date.now();

  let progress = (now - sunrise) / (sunset - sunrise);
  progress = Math.max(0, Math.min(1, progress));

  const track = document.querySelector(".sun-track");
  const width = track.clientWidth || 260;
  const x = progress * width;
  // simple arc: y follows a parabola peaking at the middle
  const peakHeight = 55;
  const y = 55 - peakHeight * (1 - Math.pow(2 * progress - 1, 2));

  const dot = $("sunDot");
  dot.style.left = `${x}px`;
  dot.style.top = `${y}px`;
  dot.style.opacity = progress > 0 && progress < 1 ? "1" : "0.25";
}

function renderHourly(hourly) {
  const container = $("hourlyRow");
  container.innerHTML = "";

  const nowIso = new Date().toISOString().slice(0, 13); // yyyy-mm-ddThh
  let startIdx = hourly.time.findIndex((t) => t.slice(0, 13) === nowIso);
  if (startIdx === -1) startIdx = 0;

  for (let i = startIdx; i < Math.min(startIdx + 24, hourly.time.length); i++) {
    const info = WMO[hourly.weather_code[i]] || { icon: "❔" };
    const card = document.createElement("div");
    card.className = "hour-card";
    card.innerHTML = `
      <span class="hour-time">${formatHour(hourly.time[i])}</span>
      <span class="hour-icon">${info.icon}</span>
      <span class="hour-temp">${Math.round(hourly.temperature_2m[i])}°</span>
    `;
    container.appendChild(card);
  }
}

function renderDaily(daily) {
  const container = $("dailyList");
  container.innerHTML = "";

  const globalMin = Math.min(...daily.temperature_2m_min);
  const globalMax = Math.max(...daily.temperature_2m_max);
  const span = Math.max(globalMax - globalMin, 1);

  daily.time.forEach((date, i) => {
    const info = WMO[daily.weather_code[i]] || { icon: "❔" };
    const lo = daily.temperature_2m_min[i];
    const hi = daily.temperature_2m_max[i];
    const leftPct = ((lo - globalMin) / span) * 100;
    const widthPct = ((hi - lo) / span) * 100;

    const row = document.createElement("div");
    row.className = "day-row";
    row.innerHTML = `
      <span class="day-name">${formatDayLabel(date, i)}</span>
      <div class="day-range">
        <span class="day-lo">${Math.round(lo)}°</span>
        <div class="day-bar">
          <div class="day-bar-fill" style="left:${leftPct}%; width:${widthPct}%;"></div>
        </div>
        <span class="day-hi">${Math.round(hi)}°</span>
      </div>
      <span class="day-icon">${info.icon}</span>
      <span class="day-precip">${daily.precipitation_probability_max[i] ?? 0}% rain</span>
    `;
    container.appendChild(row);
  });
}

// ---------------- Orchestration ----------------
async function loadWeatherForPlace(place) {
  setLoading(true);
  els.status.textContent = `Locking onto ${place.name}…`;

  try {
    const [forecast, visibilityKm] = await Promise.all([
      fetchForecast(place.latitude, place.longitude),
      fetchVisibility(place.latitude, place.longitude),
    ]);

    renderCity(place);
    renderCurrent(forecast.current, visibilityKm);
    renderUv(forecast.daily?.uv_index_max?.[0]);
    renderSun(forecast.daily.sunrise[0], forecast.daily.sunset[0]);
    renderHourly(forecast.hourly);
    renderDaily(forecast.daily);

    els.readout.classList.remove("hidden");
    els.errorBox.classList.add("hidden");
    els.status.textContent = `Signal locked — ${place.name}.`;
    els.lastUpdated.textContent = `Updated ${new Date().toLocaleTimeString([], { hour12: false })}`;
  } catch (err) {
    console.error(err);
    showError("Couldn't reach the weather station. Check your connection and try again.");
  } finally {
    setLoading(false);
  }
}

async function handleSearch(query) {
  if (!query.trim()) return;
  els.suggestions.classList.add("hidden");
  els.suggestions.innerHTML = "";
  setLoading(true);
  els.status.textContent = `Scanning for “${query}”…`;

  try {
    const results = await geocodeCity(query.trim());

    if (results.length === 0) {
      setLoading(false);
      showError(`No location found for “${query}”. Try a different spelling or a nearby city.`);
      return;
    }

    if (results.length === 1) {
      await loadWeatherForPlace(results[0]);
      return;
    }

    // multiple matches -> let the user disambiguate
    setLoading(false);
    els.status.textContent = `${results.length} matches found — pick one.`;
    results.forEach((place) => {
      const btn = document.createElement("button");
      const parts = [place.admin1, place.country].filter(Boolean).join(", ");
      btn.type = "button";
      btn.innerHTML = `${place.name} <span>${parts}</span>`;
      btn.addEventListener("click", () => {
        els.suggestions.classList.add("hidden");
        loadWeatherForPlace(place);
      });
      els.suggestions.appendChild(btn);
    });
    els.suggestions.classList.remove("hidden");
  } catch (err) {
    console.error(err);
    setLoading(false);
    showError("Couldn't reach the weather station. Check your connection and try again.");
  }
}

els.form.addEventListener("submit", (e) => {
  e.preventDefault();
  handleSearch(els.input.value);
});

// Reposition the sun dot on resize so the arc stays accurate
window.addEventListener("resize", () => {
  const sunriseText = $("sunrise").textContent;
  if (sunriseText && sunriseText !== "--:--") {
    // re-render only if we have live data cached on the DOM; simplest: no-op,
    // arc recalculates fully on next search. Kept lightweight intentionally.
  }
});

// Load a default city on first visit so the panel isn't empty
window.addEventListener("DOMContentLoaded", () => {
  els.input.value = "Hyderabad";
  handleSearch("Hyderabad");
});
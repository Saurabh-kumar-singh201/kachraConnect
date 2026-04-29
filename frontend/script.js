const API_BASE_URL = "http://localhost:4000/api";
const TOKEN_KEY = "kachraConnectToken";
const USER_KEY = "kachraConnectUser";
const DEFAULT_MAP_CENTER = [28.6139, 77.209];
const DEFAULT_MAP_ZOOM = 11;

const revealElements = document.querySelectorAll(".reveal");

if ("IntersectionObserver" in window) {
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.15 }
  );

  revealElements.forEach((element) => observer.observe(element));
} else {
  revealElements.forEach((element) => element.classList.add("is-visible"));
}

const getToken = () => window.localStorage.getItem(TOKEN_KEY);
const setToken = (token) => window.localStorage.setItem(TOKEN_KEY, token);
const getUser = () => {
  const raw = window.localStorage.getItem(USER_KEY);
  return raw ? JSON.parse(raw) : null;
};
const setUser = (user) => window.localStorage.setItem(USER_KEY, JSON.stringify(user));
const clearAuth = () => {
  window.localStorage.removeItem(TOKEN_KEY);
  window.localStorage.removeItem(USER_KEY);
};
const isLoggedIn = () => Boolean(getToken());

function updateAuthUI() {
  const loggedIn = isLoggedIn();

  document.querySelectorAll("[data-auth-login]").forEach((element) => {
    element.hidden = loggedIn;
  });

  document.querySelectorAll("[data-auth-dashboard]").forEach((element) => {
    element.hidden = !loggedIn;
  });

  document.querySelectorAll("[data-logout-button]").forEach((button) => {
    button.hidden = !loggedIn;
  });
}

function logout() {
  clearAuth();
  updateAuthUI();
  window.location.href = "auth.html";
}

document.querySelectorAll("[data-logout-button]").forEach((button) => {
  button.addEventListener("click", logout);
});

if (document.body.dataset.authPage === "true" && isLoggedIn()) {
  window.location.replace("dashboard.html");
}

updateAuthUI();

async function apiRequest(path, options = {}) {
  const headers = new Headers(options.headers || {});
  const token = getToken();

  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });

  const contentType = response.headers.get("content-type") || "";
  const payload = contentType.includes("application/json")
    ? await response.json()
    : await response.text();

  if (!response.ok) {
    const errorMessage =
      typeof payload === "object" && payload !== null && "message" in payload
        ? payload.message
        : "Something went wrong. Please try again.";

    throw new Error(errorMessage);
  }

  return payload;
}

const filterButtons = document.querySelectorAll(".filter-chip");

const tabButtons = document.querySelectorAll(".tab-button");
const tabPanels = document.querySelectorAll("[data-tab-panel]");

tabButtons.forEach((button) => {
  button.addEventListener("click", () => {
    const target = button.dataset.tabTarget;

    tabButtons.forEach((item) => item.classList.remove("active"));
    tabPanels.forEach((panel) => panel.classList.remove("active"));

    button.classList.add("active");
    document.querySelector(`[data-tab-panel="${target}"]`)?.classList.add("active");
  });
});

document.querySelectorAll(".auth-form").forEach((form) => {
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const note = form.querySelector(".form-note");
    const redirect = form.dataset.redirect || "dashboard.html";
    const mode = form.dataset.authMode;
    const endpoint = mode === "register" ? "/auth/register" : "/auth/login";

    try {
      const body = JSON.stringify(Object.fromEntries(new FormData(form).entries()));
      const payload = await apiRequest(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body,
      });

      setToken(payload.token);
      setUser(payload.user);

      if (note) {
        note.textContent = `${payload.message} Redirecting to your dashboard...`;
      }

      window.setTimeout(() => {
        window.location.href = redirect;
      }, 700);
    } catch (error) {
      if (note) {
        note.textContent = error.message;
      }
    }
  });
});

const signupForm = document.querySelector("[data-signup-form]");
const signupMessage = document.querySelector("[data-signup-message]");

signupForm?.addEventListener("submit", async (event) => {
  event.preventDefault();

  try {
    const payload = await apiRequest("/newsletter", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(Object.fromEntries(new FormData(signupForm).entries())),
    });

    if (signupMessage) {
      signupMessage.textContent = payload.message;
    }

    signupForm.reset();
  } catch (error) {
    if (signupMessage) {
      signupMessage.textContent = error.message;
    }
  }
});

const gpsButton = document.querySelector("[data-gps-button]");
const reportForm = document.querySelector("[data-report-form]");
const reportMessage = document.querySelector("[data-report-message]");
const addressInput = reportForm?.querySelector('input[name="address"]');
const latitudeInput = reportForm?.querySelector("[data-latitude-input]");
const longitudeInput = reportForm?.querySelector("[data-longitude-input]");
const exploreMapElement = document.querySelector("[data-explore-map]");
const exploreMapStatus = document.querySelector("[data-map-status]");
const exploreLocateButton = document.querySelector("[data-map-locate]");
const reportMapElement = document.querySelector("[data-report-map]");

function createMarkerIcon(type) {
  const typeClass = `map-marker-${type || "report"}`;

  return L.divIcon({
    className: "custom-map-marker",
    html: `<span class="map-marker-dot ${typeClass}"></span>`,
    iconSize: [18, 18],
    iconAnchor: [9, 9],
    popupAnchor: [0, -10],
  });
}

function formatLocationLabel(lat, lng, accuracy) {
  const roundedLat = Number(lat).toFixed(5);
  const roundedLng = Number(lng).toFixed(5);
  const accuracyText = accuracy ? ` (${Math.round(accuracy)}m accuracy)` : "";
  return `Lat ${roundedLat}, Lng ${roundedLng}${accuracyText}`;
}

function getCurrentPosition() {
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) {
      reject(new Error("Geolocation is not supported in this browser."));
      return;
    }

    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: true,
      timeout: 10000,
      maximumAge: 0,
    });
  });
}

async function loadMapPoints() {
  try {
    const payload = await apiRequest("/map-data");
    return payload.points || [];
  } catch (error) {
    if (exploreMapStatus) {
      exploreMapStatus.textContent = error.message;
    }
    return [];
  }
}

async function initializeExploreMap() {
  if (!exploreMapElement || typeof L === "undefined") {
    return;
  }

  const map = L.map(exploreMapElement, {
    scrollWheelZoom: false,
  }).setView(DEFAULT_MAP_CENTER, DEFAULT_MAP_ZOOM);

  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(map);

  const points = await loadMapPoints();
  const markerEntries = points.map((point) => {
    const marker = L.marker([point.lat, point.lng], {
      icon: createMarkerIcon(point.type),
    }).addTo(map);

    const metaLine = point.ticketNumber ? `Ticket ${point.ticketNumber}` : point.type;

    marker.bindPopup(
      `<strong>${point.title}</strong><br>${point.description}<br><small>${metaLine}</small>`
    );

    return { type: point.type, marker };
  });

  const bounds = markerEntries.map((entry) => entry.marker.getLatLng());
  if (bounds.length) {
    map.fitBounds(bounds, { padding: [32, 32] });
  }

  let userMarker = null;

  filterButtons.forEach((button) => {
    button.addEventListener("click", () => {
      const filter = button.dataset.filter;

      filterButtons.forEach((item) => item.classList.remove("active"));
      button.classList.add("active");

      markerEntries.forEach((entry) => {
        const matches = filter === "all" || entry.type === filter;
        if (matches) {
          entry.marker.addTo(map);
        } else {
          entry.marker.remove();
        }
      });
    });
  });

  exploreLocateButton?.addEventListener("click", async () => {
    if (exploreMapStatus) {
      exploreMapStatus.textContent = "Detecting your location...";
    }

    try {
      const position = await getCurrentPosition();
      const { latitude, longitude, accuracy } = position.coords;

      if (!userMarker) {
        userMarker = L.marker([latitude, longitude], {
          icon: createMarkerIcon("user"),
        }).addTo(map);
      } else {
        userMarker.setLatLng([latitude, longitude]).addTo(map);
      }

      userMarker.bindPopup(
        `<strong>You are here</strong><br>${formatLocationLabel(latitude, longitude, accuracy)}`
      );
      map.setView([latitude, longitude], 15);

      if (exploreMapStatus) {
        exploreMapStatus.textContent = `Location found: ${formatLocationLabel(
          latitude,
          longitude,
          accuracy
        )}`;
      }
    } catch (error) {
      if (exploreMapStatus) {
        exploreMapStatus.textContent =
          error.message || "Location access was denied or unavailable.";
      }
    }
  });
}

function initializeReportMap() {
  if (!reportMapElement || typeof L === "undefined") {
    return;
  }

  const map = L.map(reportMapElement).setView(DEFAULT_MAP_CENTER, DEFAULT_MAP_ZOOM);

  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(map);

  let reportMarker = L.marker(DEFAULT_MAP_CENTER, {
    icon: createMarkerIcon("report"),
    draggable: true,
  }).addTo(map);

  function resetReportLocation() {
    if (latitudeInput) {
      latitudeInput.value = "";
    }
    if (longitudeInput) {
      longitudeInput.value = "";
    }

    reportMarker.setLatLng(DEFAULT_MAP_CENTER);
    reportMarker.closePopup();
    map.setView(DEFAULT_MAP_CENTER, DEFAULT_MAP_ZOOM);
  }

  function setReportLocation(lat, lng, accuracy) {
    latitudeInput.value = `${lat}`;
    longitudeInput.value = `${lng}`;

    if (addressInput && !addressInput.value.trim().startsWith("Lat ")) {
      addressInput.value = formatLocationLabel(lat, lng, accuracy);
    } else if (addressInput && !addressInput.value.trim()) {
      addressInput.value = formatLocationLabel(lat, lng, accuracy);
    }

    reportMarker.setLatLng([lat, lng]);
    reportMarker.bindPopup(
      `<strong>Report pin</strong><br>${formatLocationLabel(lat, lng, accuracy)}`
    );
    map.setView([lat, lng], 16);
  }

  map.on("click", (event) => {
    setReportLocation(event.latlng.lat, event.latlng.lng);

    if (reportMessage) {
      reportMessage.textContent = "Report pin updated from map selection.";
    }
  });

  reportMarker.on("dragend", () => {
    const { lat, lng } = reportMarker.getLatLng();
    setReportLocation(lat, lng);

    if (reportMessage) {
      reportMessage.textContent = "Report pin updated from marker drag.";
    }
  });

  gpsButton?.addEventListener("click", async () => {
    if (reportMessage) {
      reportMessage.textContent = "Detecting your current GPS location...";
    }

    try {
      const position = await getCurrentPosition();
      const { latitude, longitude, accuracy } = position.coords;

      setReportLocation(latitude, longitude, accuracy);

      if (reportMessage) {
        reportMessage.textContent = `GPS detected: ${formatLocationLabel(
          latitude,
          longitude,
          accuracy
        )}`;
      }
    } catch (error) {
      if (reportMessage) {
        reportMessage.textContent =
          error.message || "Unable to detect your location right now.";
      }
    }
  });

  return {
    resetReportLocation,
  };
}

const reportMapController = initializeReportMap();

reportForm?.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (!getToken()) {
    if (reportMessage) {
      reportMessage.textContent = "Please login first so your report can be tracked.";
    }
    return;
  }

  try {
    const payload = await apiRequest("/reports", {
      method: "POST",
      body: new FormData(reportForm),
    });

    if (reportMessage) {
      reportMessage.textContent = `${payload.message} Ticket ${payload.report.ticketNumber}. Estimated response time: ${payload.report.estimatedResponseTime}.`;
    }

    reportForm.reset();
    reportMapController?.resetReportLocation();
  } catch (error) {
    if (reportMessage) {
      reportMessage.textContent = error.message;
    }
  }
});

async function loadDashboard() {
  const reportsList = document.querySelector("[data-dashboard-reports]");
  const notificationsList = document.querySelector("[data-dashboard-notifications]");
  const badgesContainer = document.querySelector("[data-dashboard-badges]");
  const leaderboardList = document.querySelector("[data-dashboard-leaderboard]");
  const eventsList = document.querySelector("[data-dashboard-events]");
  const pointsValue = document.querySelector("[data-dashboard-points]");
  const userMeta = document.querySelector("[data-dashboard-user]");

  if (!reportsList) {
    return;
  }

  if (!getToken()) {
    reportsList.innerHTML = "<li>Please login to view your dashboard.</li>";
    if (notificationsList) {
      notificationsList.innerHTML = "<li>Notifications will appear after sign in.</li>";
    }
    if (badgesContainer) {
      badgesContainer.innerHTML = "<span>Badges unlock after sign in.</span>";
    }
    if (pointsValue) {
      pointsValue.textContent = "0";
    }
    if (userMeta) {
      userMeta.textContent = "Sign in to see your badges and city rank.";
    }
    if (leaderboardList) {
      leaderboardList.innerHTML = "<li>Sign in to compare your impact.</li>";
    }
    if (eventsList) {
      eventsList.innerHTML = "<li>City events unlock after account setup.</li>";
    }
    return;
  }

  try {
    const payload = await apiRequest("/dashboard");
    const currentUser = getUser();

    reportsList.innerHTML = payload.reports
      .map(
        (report) =>
          `<li>${report.issueType} in ${report.address || "Location pending"} - ${report.status}</li>`
      )
      .join("");

    notificationsList.innerHTML = payload.notifications
      .map((item) => `<li>${item.message}</li>`)
      .join("");

    badgesContainer.innerHTML = payload.badges.map((badge) => `<span>${badge}</span>`).join("");

    leaderboardList.innerHTML = payload.leaderboard
      .map((entry) => `<li>${entry.name} (${entry.city}) - ${entry.points}</li>`)
      .join("");

    eventsList.innerHTML = payload.events
      .map((eventItem) => `<li>${eventItem.date}: ${eventItem.name}, ${eventItem.location}</li>`)
      .join("");

    pointsValue.textContent = `${payload.points}`;

    if (userMeta && currentUser) {
      userMeta.textContent = `${currentUser.name} from ${currentUser.city}`;
    }
  } catch (error) {
    reportsList.innerHTML = `<li>${error.message}</li>`;
  }
}

loadDashboard();
initializeExploreMap();

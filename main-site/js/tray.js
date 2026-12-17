// Edge tray (docs/edge-tray-spec.md): the column of global actions pinned top
// right. Its tab slides the column off the right edge, leaving only the tab.
// Remembered per browser; open unless this browser last left it collapsed.
// Plain script, published on window since the project does not use ES modules.
(function () {
  // Same key as the pre-paint script in each page's head. Change both together.
  var TRAY_STORAGE_KEY = "henrusian.trayOpen";

  var tray;
  var trayTab;
  var trayButtons;
  var bannerObserver = null;

  // Opens or collapses the tray, keeping the tab's labels, the focus rules and
  // the body class in step, and remembers the choice unless told not to.
  function setTray(open, save) {
    var label = open ? "Hide menu" : "Show menu";
    tray.classList.toggle("collapsed", !open);
    trayTab.setAttribute("aria-expanded", String(open));
    trayTab.setAttribute("aria-label", label);
    trayTab.title = label;
    // Off-screen buttons must not take focus or clicks.
    trayButtons.inert = !open;
    document.body.classList.toggle("tray-open", open);
    if (save) {
      try {
        localStorage.setItem(TRAY_STORAGE_KEY, open ? "1" : "0");
      } catch (e) {
        // Remembered for this page view only.
      }
    }
  }

  function initTray() {
    tray = document.getElementById("tray");
    trayTab = document.getElementById("trayTab");
    trayButtons = document.getElementById("trayButtons");
    if (!tray || !trayTab || !trayButtons) return;

    if (window.hydrateIcons) window.hydrateIcons(tray);

    var open = true;
    try {
      open = localStorage.getItem(TRAY_STORAGE_KEY) !== "0";
    } catch (e) {
      // Open, the default.
    }
    setTray(open, false);

    // The head script painted a stored collapse without transitions. Hand back
    // to the real state a frame later, so later toggles animate.
    requestAnimationFrame(function () {
      document.documentElement.classList.remove("tray-start-collapsed");
    });

    trayTab.addEventListener("click", function () {
      setTray(tray.classList.contains("collapsed"), true);
    });
  }

  // A sticky banner at the top (the update bar) publishes its height, so the
  // tray starts below it and glides when it comes or goes (spec 6.3).
  function trackBanner(banner) {
    if (bannerObserver) bannerObserver.disconnect();
    bannerObserver = null;
    if (!banner || !window.ResizeObserver) {
      document.documentElement.style.setProperty("--banner-h", "0px");
      return;
    }
    bannerObserver = new ResizeObserver(function (entries) {
      document.documentElement.style.setProperty("--banner-h", entries[0].target.offsetHeight + "px");
    });
    bannerObserver.observe(banner);
  }

  window.initTray = initTray;
  window.trackBanner = trackBanner;

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initTray);
  } else {
    initTray();
  }
})();

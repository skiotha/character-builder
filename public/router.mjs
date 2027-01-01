import * as views from "views";
import { getPlayerToken, isDM } from "state";

let currentView = null;
let rootElement = null;
let routing = false;

const routes = {
  "": {
    view: views.renderInitial,
    auth: false,
  },
  //prettier-ignore
  "dashboard": {
    view: views.renderDashboard,
    auth: true,
  },
  "character/new": {
    view: views.renderCreation,
    auth: false,
  },
  "character/:id": {
    view: views.renderCharacter,
    auth: false,
  },
};

/**
 * Go to a route. Routing is hash-driven: setting the hash fires
 * `hashchange`, which runs `handleRoute`; when the hash already matches
 * (initial load) the route is handled directly.
 * @param {string} path - Route path, with or without a leading `/`
 * @returns {void}
 */
export function navigate(path) {
  if (path.startsWith("/")) {
    path = path.substring(1);
  }

  console.log("navigation initialized: ", path);
  if (window.location.hash.slice(1) === path) {
    handleRoute();
  } else {
    window.location.hash = path;
  }
}

/**
 * Start routing into `root` on every hash change. The server answers any
 * unknown pathname with the app (`serveClient`'s fallback) and routes are
 * hash-only, so the address is first rewritten to the application root,
 * keeping query and hash (NB-55): `/randomstring#dashboard` → `/#dashboard`.
 * Static files, the API and the dev gallery never load the app.
 * @param {HTMLElement} root
 * @returns {void}
 */
export function init(root) {
  rootElement = root;

  const { pathname, search, hash } = window.location;
  if (pathname !== "/" && pathname !== "/index.html") {
    history.replaceState(history.state, "", `/${search}${hash}`);
  }

  window.addEventListener("hashchange", () => handleRoute());
}

/**
 * Render the route of the current hash, cleaning up the view it replaces.
 * A hash change that arrives while a view is loading is not dropped
 * (NB-52): once the load settles, the hash is compared with the one it was
 * loaded for and routing runs again, so the new view replaces (and cleans
 * up) the one that just finished.
 * @returns {Promise<void>}
 */
async function handleRoute() {
  if (routing) return;

  routing = true;
  try {
    let path;
    do {
      path = window.location.hash.slice(1);
      await renderRoute(path);
    } while (window.location.hash.slice(1) !== path);
  } finally {
    routing = false;
  }
}

async function renderRoute(path) {
  let route = matchRoute(path);

  if (!route) {
    console.warn(`No route found for path: ${path}, using default`);
    route = { ...routes[""], pattern: "" };
  } else if (route.auth && !getPlayerToken() && !isDM()) {
    console.warn(`Route ${path} requires a player; showing start page`);
    route = { ...routes[""], pattern: "" };
  }

  const params = extractParams(route.pattern, path);

  if (currentView && currentView.cleanup) {
    currentView.cleanup();
  }

  currentView = {
    cleanup: await route.view(rootElement, params),
  };
}

function matchRoute(path) {
  const normalizedPath = path.replace(/^\/|\/$/g, "");
  const pathSegments = normalizedPath.split("/").filter(Boolean);

  for (const [pattern, config] of Object.entries(routes)) {
    const patternSegments = pattern.split("/").filter(Boolean);

    if (pattern === "" && normalizedPath === "") {
      return { ...config, pattern, params: {} };
    }

    if (
      patternSegments.length !== pathSegments.length &&
      !patternSegments.includes(":")
    )
      continue;

    let matches = true;
    const params = {};

    for (let i = 0; i < patternSegments.length; i++) {
      const patternSeg = patternSegments[i];
      const pathSeg = pathSegments[i];

      if (patternSeg.startsWith(":")) {
        const paramName = patternSeg.slice(1);
        params[paramName] = pathSeg;
      } else if (patternSeg !== pathSeg) {
        matches = false;
        break;
      }
    }

    if (matches) {
      return { ...config, pattern, params };
    }
  }

  return null;
}

function extractParams(pattern, path) {
  const params = {};
  const patternParts = pattern.split("/");
  const pathParts = path.split("/");

  patternParts.forEach((part, index) => {
    if (part.startsWith(":")) {
      const paramName = part.slice(1);
      params[paramName] = pathParts[index];
    }
  });

  return params;
}

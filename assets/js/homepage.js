/* Navigation, News disclosure and optional counts; content also works without JS. */
(function () {
  "use strict";

  var script = document.currentScript;

  // Keep Shields' artwork and live counts with a consistent badge typeface.
  // Local SVG snapshots remain visible if a remote update cannot be loaded.
  function refreshBadge(image, url) {
    if (!/^https:\/\/img\.shields\.io\//.test(url || "")) return Promise.resolve(false);
    var request = (image.badgeRequest || 0) + 1;
    image.badgeRequest = request;
    return fetch(url).then(function (response) {
      if (!response.ok) throw new Error("Badge unavailable");
      return response.text();
    }).then(function (svg) {
      // Error badges contain status text rather than a numeric count.
      if (!/^\s*<svg\b[^>]*xmlns=["']http:\/\/www\.w3\.org\/2000\/svg["'][\s\S]*<\/svg>\s*$/.test(svg)
        || !/<text\b[^>]*>\s*\d[\d,.]*[kmbt]?\s*<\/text>/i.test(svg)
        || !/\bfont-family\s*=/.test(svg)) return false;
      svg = svg.replace(/\bfont-family\s*=\s*(["'])[\s\S]*?\1/gi,
        'font-family="Helvetica Neue, Helvetica, Arial, sans-serif"')
        .replace(/\s+textLength\s*=\s*(["'])[\s\S]*?\1/gi, "");
      var isSocial = /[?&]style=social(?:&|$)/.test(url);
      svg = svg.replace(/<text\b([^>]*)>([\s\S]*?)<\/text>/gi, function (text, attributes, value) {
        var weight = isSocial ? "700" : (/^\s*\d[\d,.]*[kmbt]?\s*$/i.test(value) ? "600" : "400");
        attributes = attributes.replace(/\s+font-weight\s*=\s*(["'])[\s\S]*?\1/gi, "");
        return "<text" + attributes + ' font-weight="' + weight + '">' + value + "</text>";
      });
      if (request !== image.badgeRequest) return false;
      image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
      image.setAttribute("data-badge-source", url);
      return true;
    }).catch(function () { return false; });
  }

  // The built-in snapshot works without JavaScript. Published pages refresh
  // from the scheduled public aggregate, without exposing a token to visitors.
  var starsBadge = document.querySelector(".profile-github-stars");
  var isLocalPreview = /^(localhost|127\.0\.0\.1|\[?::1\]?)$/.test(window.location.hostname)
    || window.location.protocol === "file:";
  if (starsBadge && window.fetch && !isLocalPreview) {
    fetch(starsBadge.getAttribute("data-stats-url"), { cache: "no-cache" }).then(function (response) {
      if (!response.ok) throw new Error("GitHub star data unavailable");
      return response.json();
    }).then(function (data) {
      if (!data || typeof data !== "object") return;
      var username = starsBadge.getAttribute("data-github-user");
      var updated = Date.parse(data.updated_at);
      var snapshotDate = Date.parse(starsBadge.getAttribute("data-updated-at"));
      if (data.schemaVersion !== 1 || typeof data.username !== "string"
        || data.username.toLowerCase() !== username.toLowerCase()
        || ![data.total_stars, data.owned_stars, data.contributed_stars].every(function (count) {
          return Number.isSafeInteger(count) && count >= 0;
        }) || data.total_stars !== data.owned_stars + data.contributed_stars
        || !Number.isFinite(updated) || updated < snapshotDate) return;
      var count = data.total_stars.toLocaleString("en-US");
      var badgeUrl = "https://img.shields.io/badge/Stars-" + encodeURIComponent(count)
        + "-234e70?style=flat&logo=github&logoColor=234e70&labelColor=e4edf4";
      return refreshBadge(starsBadge, badgeUrl).then(function (refreshed) {
        if (!refreshed) return;
        starsBadge.alt = "GitHub stars across owned and contributed public repositories: " + count;
        starsBadge.title = data.owned_stars.toLocaleString("en-US") + " owned + "
          + data.contributed_stars.toLocaleString("en-US")
          + " contributed · Each repository counted once · Updated " + data.updated_at;
        starsBadge.setAttribute("data-updated-at", data.updated_at);
      });
    }).catch(function () {
      // Retain the last verified total if the scheduled data is unavailable.
    });
  }

  if (window.fetch && !isLocalPreview) {
    document.querySelectorAll("img[data-badge-source]").forEach(function (image) {
      // The aggregate above owns this badge, avoiding a competing stale request.
      if (image !== starsBadge) refreshBadge(image, image.getAttribute("data-badge-source"));
    });
  }

  // Keep the original MapMyVisitors project and its lifetime total.
  // Local previews retain the verified snapshot without recording test visits.
  var visitorBadge = document.querySelector(".profile-visitors");
  if (visitorBadge) {
    var visitorCount = visitorBadge.querySelector(".profile-visitors__count");
    var visitorTotal = Number(visitorCount.textContent.replace(/,/g, "").trim());
    visitorCount.textContent = visitorTotal.toLocaleString("en-US");
    var hostname = window.location.hostname.toLowerCase();
    var visitorHostname = visitorBadge.getAttribute("data-visitor-hostname");
    if (/^https?:$/.test(window.location.protocol) && hostname === visitorHostname) {
      var visitorSource = document.createElement("div");
      visitorSource.className = "home-footer__visitor-source";
      visitorSource.setAttribute("aria-hidden", "true");
      visitorSource.setAttribute("inert", "");
      document.body.appendChild(visitorSource);

      var visitorObserver = new MutationObserver(function () {
        var label = visitorSource.querySelector(".mapmyvisitors-visitors");
        if (!label) return;
        // The detail page also has a date-filtered visits total. Accept only
        // the official widget's explicitly labelled lifetime pageview count.
        var match = label.textContent.trim().match(/^([\d,\s]+)\s+Total\s+Pageviews$/i);
        if (!match) return;
        var total = Number(match[1].replace(/[,\s]/g, ""));
        if (!Number.isSafeInteger(total) || total < visitorTotal) return;
        visitorTotal = total;
        visitorCount.textContent = total.toLocaleString("en-US");
        visitorBadge.title = "Total pageviews since Dec 15, 2024 · MapMyVisitors · Open visitor map";
        // The initial map creates many SVG nodes; subsequently watch its count only.
        visitorObserver.disconnect();
        visitorObserver.observe(label, { childList: true, characterData: true, subtree: true });
      });
      visitorObserver.observe(visitorSource, { childList: true, characterData: true, subtree: true });
      var visitorScript = document.createElement("script");
      visitorScript.id = "mapmyvisitors";
      visitorScript.src = visitorBadge.getAttribute("data-visitor-script");
      visitorScript.async = true;
      visitorScript.onerror = function () { visitorObserver.disconnect(); };
      visitorSource.appendChild(visitorScript);
    }
  }

  function setupNewsDisclosure() {
    var panel = document.querySelector(".news-panel");
    if (!panel) return;
    var toggle = panel.querySelector(".news-toggle");
    var label = panel.querySelector(".news-toggle__label");
    var empty = panel.querySelector(".news-empty");
    if (!toggle || !label || !empty) return;

    var now = new Date();
    var today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    // Subtract calendar months, clamping month-end dates (e.g. Aug 31 -> Feb 28).
    var cutoff = new Date(today.getFullYear(), today.getMonth() - 6, 1);
    var lastDay = new Date(cutoff.getFullYear(), cutoff.getMonth() + 1, 0).getDate();
    cutoff.setDate(Math.min(today.getDate(), lastDay));
    var year = today.getFullYear();
    var entries = Array.from(panel.querySelectorAll(".news-row")).map(function (row) {
      var time = row.querySelector("time[datetime]");
      var parts = time && /^(\d{4})-(\d{2})-(\d{2})$/.exec(time.getAttribute("datetime"));
      var date = parts ? new Date(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3])) : null;
      if (date && (date.getFullYear() !== Number(parts[1])
        || date.getMonth() !== Number(parts[2]) - 1 || date.getDate() !== Number(parts[3]))) date = null;
      return { row: row, date: date };
    });
    var hasEarlierNews = entries.some(function (entry) {
      return entry.date && entry.date.getFullYear() === year && entry.date < cutoff;
    });
    var expanded = false;

    function renderNews() {
      var lastVisible = null;
      entries.forEach(function (entry) {
        // Retain undated entries rather than silently discarding their content.
        var visible = !entry.date || (entry.date <= today
          && (entry.date >= cutoff || (expanded && entry.date.getFullYear() === year)));
        entry.row.hidden = !visible;
        entry.row.classList.remove("news-row--last-visible");
        if (visible) lastVisible = entry.row;
      });
      if (lastVisible) lastVisible.classList.add("news-row--last-visible");
      panel.classList.toggle("news-panel--inline-toggle", hasEarlierNews && Boolean(lastVisible));
      empty.hidden = Boolean(lastVisible);
      toggle.hidden = !hasEarlierNews;
      toggle.setAttribute("aria-expanded", String(expanded));
      label.textContent = expanded ? "Show recent 6 months" : "Show all " + year + " news";
    }

    toggle.addEventListener("click", function () {
      expanded = !expanded;
      renderNews();
      // Keep the focused control in view when the older entries disappear.
      var header = document.querySelector(".home-header");
      var headerBottom = header ? header.getBoundingClientRect().bottom : 0;
      if (!expanded && toggle.getBoundingClientRect().top < headerBottom) {
        toggle.scrollIntoView({ block: "center" });
      }
    });
    renderNews();
  }

  setupNewsDisclosure();

  var navLinks = Array.from(document.querySelectorAll(".home-wordmark, .home-nav a"));
  var sections = navLinks.map(function (link) {
    return document.getElementById(link.hash.slice(1));
  }).filter(Boolean);

  function setupOverflowNavigation() {
    var nav = document.querySelector(".home-nav");
    if (!nav) return;
    var inlineLinks = nav.querySelector(".home-nav__links");
    var more = nav.querySelector(".home-nav__more");
    var toggle = nav.querySelector(".home-nav__toggle");
    var menu = nav.querySelector(".home-nav__menu");
    if (!inlineLinks || !more || !toggle || !menu) return;
    var links = Array.from(nav.querySelectorAll("a"));
    var layoutScheduled = false;

    function layoutNavigation() {
      layoutScheduled = false;
      var focused = document.activeElement;
      var wasOpen = more.open;
      var navStyle = window.getComputedStyle(nav);
      var available = nav.getBoundingClientRect().width
        - (parseFloat(navStyle.paddingLeft) || 0) - (parseFloat(navStyle.paddingRight) || 0)
        - (parseFloat(navStyle.borderLeftWidth) || 0) - (parseFloat(navStyle.borderRightWidth) || 0);
      if (available <= 0) return;

      // Measure every link in its inline style, including links currently hidden.
      inlineLinks.hidden = false;
      more.hidden = false;
      links.forEach(function (link) { inlineLinks.appendChild(link); });
      var gap = parseFloat(window.getComputedStyle(inlineLinks).columnGap) || 0;
      var moreGap = parseFloat(navStyle.columnGap) || 0;
      var toggleWidth = more.getBoundingClientRect().width;
      var widths = links.map(function (link) { return link.getBoundingClientRect().width; });
      var allWidth = widths.reduce(function (sum, width) { return sum + width; }, 0) + Math.max(0, links.length - 1) * gap;
      var count = links.length;

      if (allWidth > available) {
        count = 0;
        var used = 0;
        widths.some(function (width, index) {
          var nextWidth = used + (index ? gap : 0) + width;
          if (nextWidth + moreGap + toggleWidth > available) return true;
          used = nextWidth;
          count += 1;
          return false;
        });
      }

      links.slice(count).forEach(function (link) { menu.appendChild(link); });
      inlineLinks.hidden = count === 0;
      more.hidden = count === links.length;
      more.open = wasOpen && !more.hidden;

      // Moving a focused node can blur it; keep keyboard focus on a visible control.
      if (links.indexOf(focused) !== -1) {
        var focusTarget = menu.contains(focused) && !more.open ? toggle : focused;
        focusTarget.focus({ preventScroll: true });
      } else if (focused === toggle && more.hidden && links.length) {
        links[links.length - 1].focus({ preventScroll: true });
      }
    }

    function scheduleLayout() {
      if (layoutScheduled) return;
      layoutScheduled = true;
      window.requestAnimationFrame(layoutNavigation);
    }

    var header = nav.closest(".home-header");
    if (header) header.addEventListener("click", function (event) {
      if (!event.target.closest("a")) return;
      if (menu.contains(document.activeElement)) toggle.focus({ preventScroll: true });
      more.open = false;
    });
    document.addEventListener("click", function (event) {
      if (!more.contains(event.target)) more.open = false;
    });
    document.addEventListener("keydown", function (event) {
      if (event.key !== "Escape" || !more.open) return;
      more.open = false;
      toggle.focus({ preventScroll: true });
      event.preventDefault();
    });
    window.addEventListener("resize", scheduleLayout);
    if (window.ResizeObserver) {
      var lastWidth = -1;
      var observer = new ResizeObserver(function (entries) {
        var width = entries[0].contentRect.width;
        if (Math.abs(width - lastWidth) < 0.1) return;
        lastWidth = width;
        scheduleLayout();
      });
      observer.observe(nav);
    }
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(scheduleLayout);
    layoutNavigation();
  }

  setupOverflowNavigation();

  function setupFooterWrapping() {
    var footer = document.querySelector(".home-footer__main");
    if (!footer) return;
    var motto = footer.querySelector(".home-footer__motto");
    var address = footer.querySelector(".home-footer__address");
    if (!motto || !address) return;
    var blocks = [motto, address];
    var layoutScheduled = false;

    function layoutFooter() {
      layoutScheduled = false;
      // Always measure the unbroken text so widening can restore both single lines.
      // Both columns retain their full width in either state, preventing oscillation.
      footer.setAttribute("data-wrap", "single-line");
      var needsWrap = blocks.some(function (block) {
        var range = document.createRange();
        range.selectNodeContents(block);
        return range.getBoundingClientRect().width > block.getBoundingClientRect().width + 0.5;
      });
      footer.setAttribute("data-wrap", needsWrap ? "two-lines" : "single-line");
    }

    function scheduleLayout() {
      if (layoutScheduled) return;
      layoutScheduled = true;
      window.requestAnimationFrame(layoutFooter);
    }

    window.addEventListener("resize", scheduleLayout);
    if (window.ResizeObserver) {
      var widths = new Map();
      var observer = new ResizeObserver(function (entries) {
        entries.forEach(function (entry) {
          var width = entry.contentRect.width;
          if (Math.abs(width - widths.get(entry.target)) < 0.1) return;
          widths.set(entry.target, width);
          scheduleLayout();
        });
      });
      blocks.forEach(function (block) { observer.observe(block); });
    }
    if (document.fonts) {
      document.fonts.ready.then(scheduleLayout);
      document.fonts.addEventListener("loadingdone", scheduleLayout);
    }
    layoutFooter();
  }

  setupFooterWrapping();

  function updateCurrentSection() {
    var current = sections[0];
    var currentTop = -Infinity;
    var header = document.querySelector(".home-header");
    var threshold = header ? header.getBoundingClientRect().height + 48 : 128;
    sections.forEach(function (section) {
      var top = section.getBoundingClientRect().top;
      // Side-by-side panels share a row; keep the explicitly selected panel active.
      var selectedOnSameRow = Math.abs(top - currentTop) <= 1 && location.hash === "#" + section.id;
      if (top <= threshold && (top > currentTop + 1 || selectedOnSameRow)) {
        current = section;
        currentTop = top;
      }
    });
    // A short final section may never reach the header before scrolling stops.
    var scroller = document.scrollingElement || document.documentElement;
    var pageHeight = scroller && scroller.scrollHeight;
    var viewportHeight = window.innerHeight;
    var scrollTop = window.scrollY;
    if (sections.length && Number.isFinite(pageHeight) && Number.isFinite(viewportHeight)
      && Number.isFinite(scrollTop) && pageHeight > viewportHeight && scrollTop > 0
      && scrollTop + viewportHeight >= pageHeight - 2) {
      current = sections[sections.length - 1];
    }
    navLinks.forEach(function (link) {
      if (current && link.hash === "#" + current.id) {
        link.setAttribute("aria-current", "location");
      } else {
        link.removeAttribute("aria-current");
      }
    });
  }

  var scheduled = false;
  window.addEventListener("scroll", function () {
    if (scheduled) return;
    scheduled = true;
    window.requestAnimationFrame(function () {
      updateCurrentSection();
      scheduled = false;
    });
  }, { passive: true });
  window.addEventListener("resize", updateCurrentSection);
  window.addEventListener("hashchange", updateCurrentSection);
  updateCurrentSection();

  // Preserve new-tab behavior for external references, while anchors stay in-page.
  document.querySelectorAll(".page__content a[href^='https://']").forEach(function (link) {
    link.target = "_blank";
    link.rel = "noopener noreferrer";
  });

  var url = script && script.getAttribute("data-scholar-url");
  if (!url || !window.fetch) return;
  fetch(url).then(function (response) {
    if (!response.ok) throw new Error("Citation data unavailable");
    return response.json();
  }).then(function (data) {
    document.querySelectorAll(".show_paper_citations").forEach(function (element) {
      var paper = data.publications && data.publications[element.getAttribute("data")];
      if (!paper || paper.num_citations == null) return;
      var count = Number(paper.num_citations);
      if (Number.isInteger(count) && count >= 0) element.textContent = "Citations: " + count;
    });
  }).catch(function () {
    // External citation data is optional; the Scholar links remain available.
  });
})();

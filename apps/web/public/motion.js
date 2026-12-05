/*
 * Motion and small behaviours for the Kupeed landing page. Plain browser JavaScript, no React, no bundle.
 *
 * Two layers:
 *   1. Basics that need no animation library and always run: the sticky header's look, the mobile menu, the FAQ (one
 *      open at a time), the marquee's pause, and "Join the waitlist" scrolling to the form and focusing the email field.
 *   2. GSAP (core + ScrollTrigger, copied to /vendor/gsap by scripts/copy-gsap.mjs), loaded only AFTER the page has
 *      painted and only when the visitor has not asked for reduced motion. Everything starts from the page's natural,
 *      readable state: nothing is hidden in CSS waiting for this file. The hero's entrance is pure CSS (see globals.css),
 *      so the headline and form are on screen at first paint.
 *
 * All GSAP work sits inside gsap.matchMedia(), so it is scoped, reverts on a breakpoint or setting change, and has two
 * branches: desktop (full) and mobile (shorter distances, fewer staggers, no pinning, no parallax).
 * Only transform and opacity are animated (plus SVG stroke for the line drawings).
 */
(function () {
  "use strict";

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var reduceQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

  // The shared motion language. Eases, durations and the stagger step are the same everywhere.
  var EASE = { out: "expo.out", bounce: "back.out(1.6)", calm: "power2.out" };
  var DUR = { s: 0.4, m: 0.7, l: 1.1 };
  var STAGGER = 0.06;

  var animated = function () { return !!window.gsap && !reduceQuery.matches; };

  /* ---- 1. Basics (no animation library needed) ---------------------------------------------------------------------- */

  function basics() {
    var nav = $("[data-nav]");

    // The header gets its blurred background and shadow once the page has moved a little.
    if (nav) {
      var ticking = false;
      var update = function () {
        ticking = false;
        nav.classList.toggle("is-scrolled", (window.scrollY || 0) > 40);
      };
      window.addEventListener("scroll", function () {
        if (!ticking) { ticking = true; requestAnimationFrame(update); }
      }, { passive: true });
      update();
    }

    // "Join the waitlist" buttons: scroll to the form and put the cursor in the email field.
    $$("[data-join]").forEach(function (a) {
      a.addEventListener("click", function (e) {
        var form = $("[data-waitlist-form]");
        var email = form && $("[name=email]", form);
        if (!form || !email) return; // no form on this page: let the link do its normal thing
        e.preventDefault();
        var target = $("#waitlist") || form;
        target.scrollIntoView({ behavior: reduceQuery.matches ? "auto" : "smooth", block: "center" });
        // Focus once the scroll has mostly settled, without making the page jump again.
        setTimeout(function () { email.focus({ preventScroll: true }); }, reduceQuery.matches ? 0 : 450);
        var menu = $("[data-menu]");
        if (menu) menu.removeAttribute("open");
      });
    });

    // Mobile menu: a native <details>. Close it on a link, on Escape and when something else is tapped.
    var menu = $("[data-menu]");
    if (menu) {
      var closeMenu = function () { menu.removeAttribute("open"); };
      $$("a", menu).forEach(function (a) { a.addEventListener("click", closeMenu); });
      document.addEventListener("keydown", function (e) { if (e.key === "Escape" && menu.open) { closeMenu(); $("summary", menu).focus(); } });
      document.addEventListener("click", function (e) { if (menu.open && !menu.contains(e.target)) closeMenu(); });
      menu.addEventListener("toggle", function () {
        if (!menu.open || !animated()) return;
        var items = $$("[data-menu-item]", menu);
        window.gsap.fromTo(items, { y: 10, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: DUR.s, ease: EASE.out, stagger: STAGGER, clearProps: "opacity,visibility,transform" });
      });
    }

    // FAQ: one open at a time. With GSAP the height eases; without it (or with reduced motion) it simply opens.
    var items = $$("details[data-faq]");
    items.forEach(function (d) {
      var summary = $("summary", d);
      var panel = $("[data-faq-panel]", d);
      if (!summary || !panel) return;
      summary.addEventListener("click", function (e) {
        if (!animated()) {
          // Native behaviour, plus the "only one open" rule.
          if (!d.open) items.forEach(function (o) { if (o !== d) o.open = false; });
          return;
        }
        e.preventDefault();
        var g = window.gsap;
        var closing = d.open;
        if (!closing) items.forEach(function (o) { if (o !== d && o.open) collapse(o); });
        if (closing) return collapse(d);
        d.open = true;
        g.fromTo(panel, { height: 0 }, { height: "auto", duration: DUR.m, ease: EASE.out, onComplete: function () { g.set(panel, { clearProps: "height" }); } });
        summary.setAttribute("aria-expanded", "true");
      });
      summary.setAttribute("aria-expanded", d.open ? "true" : "false");
    });
    function collapse(d) {
      var panel = $("[data-faq-panel]", d);
      var g = window.gsap;
      $("summary", d).setAttribute("aria-expanded", "false");
      if (!g || !panel) { d.open = false; return; }
      g.to(panel, { height: 0, duration: DUR.s, ease: EASE.out, onComplete: function () { d.open = false; g.set(panel, { clearProps: "height" }); } });
    }

    // The marquee only runs while it's on screen and the tab is showing.
    var marquee = $("[data-marquee]");
    if (marquee && "IntersectionObserver" in window) {
      var inView = true;
      var apply = function () { marquee.toggleAttribute("data-paused", !inView || document.hidden); };
      new IntersectionObserver(function (entries) { inView = entries[0].isIntersecting; apply(); }).observe(marquee);
      document.addEventListener("visibilitychange", apply);
    }
  }

  /* ---- 2. GSAP, loaded lazily --------------------------------------------------------------------------------------- */

  function load(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = src;
      s.async = false; // keep the order: core first, then the plugin
      s.onload = resolve;
      s.onerror = reject;
      document.head.appendChild(s);
    });
  }

  function whenIdle(fn) {
    var run = function () { (window.requestIdleCallback || function (f) { setTimeout(f, 200); })(fn, { timeout: 1500 }); };
    if (document.readyState === "complete") run();
    else window.addEventListener("load", run, { once: true });
  }

  function init() {
    var gsap = window.gsap;
    var ScrollTrigger = window.ScrollTrigger;
    gsap.registerPlugin(ScrollTrigger);
    gsap.config({ nullTargetWarn: false });
    var rand = gsap.utils.random;

    var mm = gsap.matchMedia();
    mm.add(
      {
        desktop: "(min-width: 768px) and (pointer: fine) and (prefers-reduced-motion: no-preference)",
        mobile: "((max-width: 767px), (pointer: coarse)) and (prefers-reduced-motion: no-preference)",
      },
      function (ctx) {
        var desktop = !!ctx.conditions.desktop;
        var cleanups = [];
        var onEvent = function (target, type, fn, opts) {
          target.addEventListener(type, fn, opts);
          cleanups.push(function () { target.removeEventListener(type, fn, opts); });
        };
        // Elements already on screen when this runs are left alone: they've been read already, so they don't jump.
        // All the measuring happens here, in one go, BEFORE any animation changes the page (so the browser lays it
        // out once, not once per element).
        var belowSet = new Set();
        var viewH = window.innerHeight * 0.92;
        $$("[data-reveal],[data-mask-group],[data-how-card],[data-calm-item],[data-cta],[data-footer-reveal]").forEach(function (el) {
          if (el.getBoundingClientRect().top > viewH) belowSet.add(el);
        });
        var below = function (el) { return belowSet.has(el); };

        hero(desktop, onEvent);
        reveals(desktop);
        howItWorks(desktop);
        why(desktop, onEvent);
        safety();
        more(desktop);
        cta(desktop, onEvent);
        // Last, so the section positions it follows already include the pinned How it works spacing.
        header(desktop, onEvent);

        /* ---- header: hides on scroll down, returns on scroll up; the active section's underline slides ------------- */
        function header(isDesktop, on) {
          var nav = $("[data-nav]");
          if (!nav) return;
          var open = function () { return !!($("[data-menu]") && $("[data-menu]").open); };
          var shown = true;
          var show = function () { if (shown) return; shown = true; gsap.to(nav, { yPercent: 0, duration: DUR.s, ease: EASE.out, overwrite: true }); };
          var hide = function () { if (!shown) return; shown = false; gsap.to(nav, { yPercent: -100, duration: DUR.s, ease: EASE.out, overwrite: true }); };
          ScrollTrigger.create({
            start: 0,
            end: "max",
            onUpdate: function (self) {
              if (open()) return;
              if (self.scroll() < 120 || self.direction === -1) show();
              else hide();
            },
          });
          on(nav, "focusin", show);

          if (!isDesktop) return;
          var links = $$("[data-nav-link]", nav);
          var line = $("[data-nav-underline]", nav);
          if (!links.length || !line) return;
          var setActive = function (link) {
            links.forEach(function (l) { if (l === link) l.setAttribute("aria-current", "location"); else l.removeAttribute("aria-current"); });
            if (!link) return gsap.to(line, { autoAlpha: 0, duration: DUR.s });
            gsap.to(line, { autoAlpha: 1, x: link.offsetLeft, width: link.offsetWidth, duration: DUR.s, ease: EASE.out, overwrite: "auto" });
          };
          links.forEach(function (link) {
            var href = link.getAttribute("href") || "";
            var section = href.charAt(0) === "#" ? $(href) : null;
            if (!section) return;
            ScrollTrigger.create({
              trigger: section,
              start: "top 45%",
              end: "bottom 45%",
              onToggle: function (self) { if (self.isActive) setActive(link); else if (line._active === link) setActive(null); },
              onEnter: function () { line._active = link; },
              onEnterBack: function () { line._active = link; },
            });
          });
        }

        /* ---- hero: drifting shapes, mouse parallax, the phone tilting toward the cursor -------------------------- */
        function hero(isDesktop, on) {
          var section = $("[data-hero]");
          if (!section) return;
          var drift = [];
          $$("[data-float]", section).forEach(function (el) {
            var t = gsap.to(el, {
              y: rand(-14, 14) * (isDesktop ? 1 : 0.6),
              x: rand(-8, 8) * (isDesktop ? 1 : 0.6),
              rotation: rand(-8, 8),
              duration: rand(3.2, 5.6),
              ease: "sine.inOut",
              yoyo: true,
              repeat: -1,
            });
            drift.push(t);
          });
          // Nothing idles while the hero is off screen.
          ScrollTrigger.create({
            trigger: section,
            start: "top bottom",
            end: "bottom top",
            onToggle: function (self) { drift.forEach(function (t) { if (self.isActive) t.resume(); else t.pause(); }); },
          });

          if (!isDesktop) return;
          var wraps = $$("[data-depth]", section).map(function (el) {
            return { depth: parseFloat(el.getAttribute("data-depth")) || 10, x: gsap.quickTo(el, "x", { duration: 0.9, ease: "power3.out" }), y: gsap.quickTo(el, "y", { duration: 0.9, ease: "power3.out" }) };
          });
          var phone = $("[data-tilt-phone]", section);
          var rx = phone && gsap.quickTo(phone, "rotationX", { duration: 0.7, ease: "power3.out" });
          var ry = phone && gsap.quickTo(phone, "rotationY", { duration: 0.7, ease: "power3.out" });
          if (phone) gsap.set(phone, { transformPerspective: 900 });
          on(section, "pointermove", function (e) {
            var r = section.getBoundingClientRect();
            var nx = (e.clientX - r.left) / r.width - 0.5;
            var ny = (e.clientY - r.top) / r.height - 0.5;
            wraps.forEach(function (w) { w.x(nx * w.depth); w.y(ny * w.depth); });
            if (phone) { ry(nx * 12); rx(-ny * 9); }
          });
          on(section, "pointerleave", function () {
            wraps.forEach(function (w) { w.x(0); w.y(0); });
            if (phone) { ry(0); rx(0); }
          });
        }

        /* ---- the simple reveals: a small rise and fade as a block scrolls in --------------------------------------- */
        function reveals(isDesktop) {
          $$("[data-reveal]").forEach(function (el) {
            if (!below(el)) return;
            gsap.from(el, { y: isDesktop ? 32 : 18, autoAlpha: 0, duration: DUR.m, ease: EASE.out, scrollTrigger: { trigger: el, start: "top 88%", once: true } });
          });
          // Masked slide-ups: a heading's words rise out of overflow-hidden slots, one after another.
          $$("[data-mask-group]").forEach(function (g) {
            if (!below(g)) return;
            var inners = $$("[data-mask-inner]", g);
            gsap.from(inners, { yPercent: 110, duration: DUR.l, ease: EASE.out, stagger: STAGGER, scrollTrigger: { trigger: g, start: "top 90%", once: true } });
          });
        }

        /* ---- how it works: the line draws as you scroll, the steps pop as it reaches them -------------------------- */
        function howItWorks(isDesktop) {
          var section = $("[data-how]");
          if (!section) return;
          var path = $("[data-how-path]", section);
          var cards = $$("[data-how-card]", section);
          var dots = $$("[data-how-dot]", section);
          var badges = $$("[data-how-badge]", section);
          if (!cards.length) return;

          if (!isDesktop || !path) {
            // Phones: a plain stagger as the cards arrive. No pinning.
            if (!below(cards[0])) return;
            gsap.from(cards, { y: 22, autoAlpha: 0, duration: DUR.m, ease: EASE.out, stagger: STAGGER * 2, scrollTrigger: { trigger: cards[0], start: "top 88%", once: true } });
            return;
          }
          var pin = $("[data-how-pin]", section) || section;
          gsap.set(path, { strokeDasharray: 1, strokeDashoffset: 1 });
          gsap.set(cards, { y: 36, scale: 0.97 }); // they slide and settle into place; never faded, so the text always has full contrast
          gsap.set(dots, { scale: 0 });
          var tl = gsap.timeline({
            defaults: { ease: "none" },
            scrollTrigger: { trigger: pin, start: "top 12%", end: "+=" + Math.round(window.innerHeight * 0.85), scrub: 0.6, pin: pin, anticipatePin: 1, invalidateOnRefresh: true },
          });
          tl.to(path, { strokeDashoffset: 0, duration: 3 }, 0);
          [0, 1, 2].forEach(function (i) {
            var at = i * 1.1;
            if (dots[i]) tl.to(dots[i], { scale: 1, duration: 0.35, ease: EASE.bounce }, at);
            if (badges[i]) tl.fromTo(badges[i], { scale: 0.6 }, { scale: 1, duration: 0.4, ease: EASE.bounce }, at + 0.05);
            if (cards[i]) tl.to(cards[i], { y: 0, scale: 1, duration: 0.6, ease: EASE.calm }, at);
          });
        }

        /* ---- why: cards lean toward the cursor (desktop), and a lift on focus is CSS ------------------------------- */
        function why(isDesktop, on) {
          if (!isDesktop) return;
          tiltAll("[data-tilt]", 5, on);
        }

        /* ---- safety: calm. Slow fades and small rises, line icons drawn in. No bounce. ------------------------------- */
        function safety() {
          var section = $("[data-calm]");
          if (!section) return;
          var items = $$("[data-calm-item]", section);
          if (!items.length || !below(items[0])) return;
          var tl = gsap.timeline({ scrollTrigger: { trigger: section, start: "top 70%", once: true } });
          tl.from(items, { y: 14, autoAlpha: 0, duration: 0.9, ease: "power2.out", stagger: 0.14 }, 0);
          items.forEach(function (item, i) {
            $$("[data-draw] path, [data-draw] circle", item).forEach(function (shape) {
              var len = shape.getTotalLength ? shape.getTotalLength() : 0;
              if (!len) return;
              gsap.set(shape, { strokeDasharray: len, strokeDashoffset: len });
              tl.to(shape, { strokeDashoffset: 0, duration: 1.2, ease: "power1.inOut" }, 0.2 + i * 0.14);
            });
          });
        }

        /* ---- more than matches: a light parallax on desktop; phones use a native swipeable row ------------------- */
        function more(isDesktop) {
          var section = $("[data-more]");
          if (!section) return;
          if (isDesktop) {
            $$("[data-drift]", section).forEach(function (el) {
              var speed = parseFloat(el.getAttribute("data-drift")) || 20;
              gsap.fromTo(el, { y: speed }, { y: -speed, ease: "none", scrollTrigger: { trigger: section, start: "top bottom", end: "bottom top", scrub: 0.8 } });
            });
          }
        }

        /* ---- the closing call to action: the headline lifts in, the button leans toward the cursor ---------------- */
        function cta(isDesktop, on) {
          var band = $("[data-cta]");
          if (!band) return;
          var words = $$("[data-cta-words] [data-mask-inner]", band);
          if (words.length && below(band)) {
            gsap.from(words, { yPercent: 110, duration: DUR.l, ease: EASE.out, stagger: STAGGER, scrollTrigger: { trigger: band, start: "top 80%", once: true } });
          }
          var button = $("[data-magnetic]", band);
          if (button && isDesktop) {
            var xTo = gsap.quickTo(button, "x", { duration: 0.5, ease: "power3.out" });
            var yTo = gsap.quickTo(button, "y", { duration: 0.5, ease: "power3.out" });
            on(band, "pointermove", function (e) {
              var r = button.getBoundingClientRect();
              var dx = e.clientX - (r.left + r.width / 2);
              var dy = e.clientY - (r.top + r.height / 2);
              var near = Math.hypot(dx, dy) < Math.max(r.width, r.height);
              xTo(near ? Math.max(-8, Math.min(8, dx * 0.12)) : 0);
              yTo(near ? Math.max(-8, Math.min(8, dy * 0.12)) : 0);
            });
            on(band, "pointerleave", function () { xTo(0); yTo(0); });
          }
          if (button) {
            on(button, "pointerdown", function () { gsap.to(button, { scale: 0.96, duration: 0.12, ease: "power2.out" }); });
            var release = function () { gsap.to(button, { scale: 1, duration: 0.4, ease: EASE.bounce }); };
            on(button, "pointerup", release);
            on(button, "pointerleave", release);
          }
          var foot = $("[data-footer-reveal]");
          if (foot && below(foot)) gsap.from(foot, { y: 16, autoAlpha: 0, duration: DUR.m, ease: EASE.out, scrollTrigger: { trigger: foot, start: "top 98%", once: true } });
        }

        /* ---- a little 3D lean toward the pointer -------------------------------------------------------------------- */
        function tiltAll(selector, degrees, on) {
          $$(selector).forEach(function (el) {
            var rx = gsap.quickTo(el, "rotationX", { duration: 0.5, ease: "power3.out" });
            var ry = gsap.quickTo(el, "rotationY", { duration: 0.5, ease: "power3.out" });
            var lift = gsap.quickTo(el, "y", { duration: 0.5, ease: "power3.out" });
            gsap.set(el, { transformPerspective: 800 });
            on(el, "pointermove", function (e) {
              var r = el.getBoundingClientRect();
              var nx = (e.clientX - r.left) / r.width - 0.5;
              var ny = (e.clientY - r.top) / r.height - 0.5;
              ry(nx * degrees * 2);
              rx(-ny * degrees * 2);
              lift(-4);
            });
            on(el, "pointerleave", function () { ry(0); rx(0); lift(0); });
          });
        }

        // After fonts load the text reflows: tell ScrollTrigger to measure again.
        if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { ScrollTrigger.refresh(); });

        return function () { cleanups.forEach(function (c) { c(); }); };
      },
    );
  }

  function start() {
    basics();
    if (reduceQuery.matches) return; // reduced motion: no animation library is even downloaded
    whenIdle(function () {
      if (reduceQuery.matches) return;
      load("/vendor/gsap/gsap.min.js")
        .then(function () { return load("/vendor/gsap/ScrollTrigger.min.js"); })
        .then(init)
        .catch(function () { /* the page works without any of this */ });
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
  else start();
})();

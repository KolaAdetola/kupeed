/*
 * The waitlist form and the confirm / unsubscribe pages. Plain browser JavaScript, no framework.
 *   - the form: checks on blur, an error summary, the year picker's sliding pill, the bot check, sending, and the answer
 *     (including a small success moment: the card morphs into a thank-you with a heart pop and a few hearts and sparkles)
 *   - the confirm / unsubscribe pages (the link in a waitlist email)
 * All wording comes from <script type="application/json" id="waitlist-copy">, which the page is built with, so the
 * words live in one place (packages/shared/src/landing-copy.ts). Without JavaScript the page still reads fine; only
 * the form needs it. The success moment loads GSAP + Flip only when it plays, and never with reduced motion.
 */
(function () {
  "use strict";

  var copyEl = document.getElementById("waitlist-copy");
  var COPY = copyEl ? JSON.parse(copyEl.textContent || "{}") : {};
  var T = COPY.form || {};
  var EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

  // Counts a finished sign-up in Vercel Web Analytics (a plain event name, nothing about the person). Does nothing elsewhere.
  function track(name) {
    try {
      window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };
      window.va("event", { name: name });
    } catch { /* analytics must never get in the way */ }
  }

  var reduceQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

  function post(endpoint, body) {
    return fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then(function (r) {
      return r.json();
    });
  }

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = src;
      s.async = false;
      s.onload = resolve;
      s.onerror = reject;
      document.head.appendChild(s);
    });
  }

  // ---- the waitlist form -----------------------------------------------------------------------------------------
  var form = document.querySelector("[data-waitlist-form]");
  if (form) {
    var card = document.querySelector("[data-wl-card]");
    var endpoint = form.getAttribute("data-endpoint") || "";
    var siteKey = form.getAttribute("data-sitekey") || "";
    var email = form.querySelector("[name=email]");
    var school = form.querySelector("[name=school]");
    var schoolOther = form.querySelector("[name=schoolOther]");
    var otherWrap = form.querySelector("[data-school-other]");
    var tick = form.querySelector("[name=is18]");
    var trap = form.querySelector("[name=website]");
    var years = Array.prototype.slice.call(form.querySelectorAll("[name=year]"));
    var seg = form.querySelector("[data-seg]");
    var pill = form.querySelector("[data-seg-pill]");
    var button = form.querySelector("[data-submit]");
    var buttonLabel = form.querySelector("[data-label]");
    var spinner = form.querySelector("[data-spinner]");
    var summary = form.querySelector("[data-summary]");
    var widgetEl = form.querySelector("[data-turnstile]");
    var success = document.querySelector("[data-waitlist-success]");
    var token = "";
    var widgetId;
    var busy = false;
    var sent = false;
    var idleLabel = buttonLabel.textContent;
    var touched = {};

    var chosenYear = function () {
      for (var i = 0; i < years.length; i++) if (years[i].checked) return years[i].value;
      return "";
    };

    // ---- messages next to the fields, and one summary on submit ----
    var errorEl = function (name) { return form.querySelector('[data-field-error="' + name + '"]'); };
    var control = function (name) {
      if (name === "year") return years[0];
      return form.querySelector("[name=" + name + "]");
    };
    var setFieldError = function (name, message) {
      var el = errorEl(name);
      var c = control(name);
      if (el) { el.textContent = message || ""; el.hidden = !message; }
      if (name === "year") years.forEach(function (r) { if (message) r.setAttribute("aria-invalid", "true"); else r.removeAttribute("aria-invalid"); });
      else if (c) { if (message) c.setAttribute("aria-invalid", "true"); else c.removeAttribute("aria-invalid"); }
    };
    var problems = function () {
      var list = [];
      var address = email.value.trim();
      if (!address) list.push(["email", T.emailNeeded]);
      else if (!EMAIL.test(address) || address.length > 254) list.push(["email", COPY.errors.invalid_email]);
      if (!chosenYear()) list.push(["year", T.yearNeeded]);
      if (!school.value || (school.value === "other" && !schoolOther.value.trim())) {
        list.push([school.value === "other" ? "schoolOther" : "school", T.schoolNeeded]);
      }
      if (!tick.checked) list.push(["is18", T.consentNeeded]);
      return list;
    };
    var validateOne = function (name) {
      var found = problems().filter(function (p) { return p[0] === name; })[0];
      setFieldError(name, found ? found[1] : "");
    };
    var showSummary = function (message, list) {
      if (!message && !(list && list.length)) { summary.hidden = true; summary.textContent = ""; return; }
      summary.textContent = "";
      var head = document.createElement("p");
      head.textContent = message || T.fixTitle;
      summary.appendChild(head);
      if (list && list.length) {
        var ul = document.createElement("ul");
        ul.className = "mt-1 list-disc pl-5";
        list.forEach(function (p) {
          var li = document.createElement("li");
          var a = document.createElement("a");
          a.href = "#";
          a.className = "underline underline-offset-2";
          a.textContent = p[1];
          a.addEventListener("click", function (e) { e.preventDefault(); var c = control(p[0]); if (c) c.focus(); });
          li.appendChild(a);
          ul.appendChild(li);
        });
        summary.appendChild(ul);
      }
      summary.hidden = false;
    };
    var shake = function () {
      if (reduceQuery.matches) return;
      card.classList.remove("shake");
      void card.offsetWidth; // restart the animation
      card.classList.add("shake");
    };

    // Checks happen when you leave a field (not on every key).
    email.addEventListener("blur", function () { touched.email = true; validateOne("email"); });
    email.addEventListener("input", function () { if (touched.email) validateOne("email"); });
    school.addEventListener("blur", function () { touched.school = true; validateOne(school.value === "other" ? "schoolOther" : "school"); });
    schoolOther.addEventListener("blur", function () { validateOne("schoolOther"); });
    years.forEach(function (r) { r.addEventListener("change", function () { setFieldError("year", ""); movePill(); }); });
    tick.addEventListener("change", function () { setFieldError("is18", ""); syncButton(); });

    var syncButton = function () {
      button.disabled = busy || sent || !tick.checked; // no 18+ tick, no button
    };
    syncButton();

    // ---- the school list: asked for from the same function (cached for a few minutes), with a built-in fallback ----
    var addSchools = function (list) {
      list.forEach(function (s) {
        var o = document.createElement("option");
        o.value = s.slug;
        o.textContent = s.short_name + (s.status === "live" ? "" : " (" + (T.schoolSoon || "opening soon") + ")");
        school.insertBefore(o, school.querySelector("[value=other]"));
      });
    };
    if (endpoint) {
      fetch(endpoint + "?action=schools")
        .then(function (r) { return r.json(); })
        .then(function (d) { addSchools(d && d.ok && d.schools && d.schools.length ? d.schools : COPY.fallbackSchools || []); })
        .catch(function () { addSchools(COPY.fallbackSchools || []); });
    } else {
      addSchools(COPY.fallbackSchools || []);
    }
    school.addEventListener("change", function () {
      var other = school.value === "other";
      otherWrap.hidden = !other;
      setFieldError("school", "");
      if (other) schoolOther.focus();
    });

    // ---- the year picker's sliding pill (a CSS transition; the radios underneath are real) ----
    function movePill() {
      if (!seg || !pill) return;
      var checked = form.querySelector("[name=year]:checked");
      if (!checked) { seg.classList.remove("has-pill"); return; }
      var target = checked.nextElementSibling;
      seg.classList.add("has-pill");
      pill.style.width = target.offsetWidth + "px";
      pill.style.height = target.offsetHeight + "px";
      pill.style.transform = "translate(" + (checked.parentElement.offsetLeft + target.offsetLeft) + "px," + (checked.parentElement.offsetTop + target.offsetTop) + "px)";
    }
    window.addEventListener("resize", movePill);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(movePill);

    // ---- Cloudflare's bot check is a third-party script: load it only when the form is about to be seen or used ----
    var started = false;
    var startTurnstile = function () {
      if (started || !siteKey || !widgetEl) return;
      started = true;
      var mount = function () {
        if (!window.turnstile || widgetId) return;
        widgetId = window.turnstile.render(widgetEl, {
          sitekey: siteKey,
          theme: "light",
          appearance: "interaction-only", // invisible unless Cloudflare needs the visitor to do something
          callback: function (t) { token = t; },
          "expired-callback": function () { token = ""; },
          "error-callback": function () { token = ""; }
        });
      };
      if (window.turnstile) return mount();
      var s = document.createElement("script");
      s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      s.async = true;
      s.onload = mount;
      document.head.appendChild(s);
    };
    if ("IntersectionObserver" in window) {
      var io = new IntersectionObserver(function (entries) {
        if (entries.some(function (e) { return e.isIntersecting; })) { startTurnstile(); io.disconnect(); }
      }, { rootMargin: "400px" });
      io.observe(form);
    } else {
      startTurnstile();
    }
    form.addEventListener("focusin", startTurnstile, { once: true });

    var resetBotCheck = function () {
      token = "";
      if (window.turnstile && widgetId !== undefined) window.turnstile.reset(widgetId);
    };
    // The bot check can take a moment if the visitor was quick: wait a few seconds for it.
    var waitForToken = function () {
      return new Promise(function (resolve) {
        var tries = 0;
        (function check() {
          if (token || tries++ > 40) return resolve(token);
          setTimeout(check, 150);
        })();
      });
    };

    // ---- the button's states: idle, sending (spinner, same size), done ----
    var setBusy = function (on) {
      busy = on;
      spinner.hidden = !on;
      buttonLabel.textContent = on ? COPY.submitting : idleLabel;
      button.setAttribute("aria-busy", on ? "true" : "false");
      syncButton();
    };

    // ---- offline: say so, keep what was typed ----
    window.addEventListener("online", function () { if (summary.textContent === COPY.errors.offline) showSummary(""); });

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (busy || sent || !tick.checked) return;
      showSummary("");
      Object.keys(touched).forEach(function (k) { delete touched[k]; });

      var list = problems();
      ["email", "year", "school", "schoolOther", "is18"].forEach(function (n) { setFieldError(n, ""); });
      if (list.length) {
        list.forEach(function (p) { setFieldError(p[0], p[1]); });
        showSummary(T.fixTitle, list);
        shake();
        var first = control(list[0][0]);
        if (first) first.focus();
        return;
      }
      // A filled trap field means a bot. Pretend it worked, send nothing.
      if (trap && trap.value) { succeed(false); return; }
      if (navigator.onLine === false) { showSummary(COPY.errors.offline); shake(); return; }
      if (!endpoint) return showSummary(COPY.errors.unavailable);

      setBusy(true);
      waitForToken().then(function (t) {
        if (!t) { setBusy(false); showSummary(COPY.errors.bot_check); shake(); return; }
        var params = new URLSearchParams(window.location.search);
        var source = params.get("utm_source") || params.get("ref") || "";
        return post(endpoint, {
          action: "join", email: email.value.trim(), year: chosenYear(), school: school.value, schoolOther: schoolOther.value,
          is18: true, source: source, turnstile: t, hp: trap ? trap.value : ""
        }).then(function (result) {
          if (result && result.ok) { succeed(result.emails === false); return; }
          setBusy(false);
          var code = result && result.error;
          var message = (COPY.errors && COPY.errors[code]) || COPY.errors.unavailable;
          // Problems with one field go next to that field, the rest in the summary.
          var field = { invalid_email: "email", invalid_year: "year", invalid_school: "school", not_18: "is18" }[code];
          if (field) { setFieldError(field, message); var c2 = control(field); if (c2) c2.focus(); }
          showSummary(message);
          shake();
          resetBotCheck(); // a bot check works once
        });
      }).catch(function () {
        setBusy(false);
        showSummary(navigator.onLine === false ? COPY.errors.offline : COPY.errors.network);
        shake();
        resetBotCheck();
      });
    });

    // ---- the answer. Every sign-up (new, waiting or already confirmed) gets this same message, so the form can't be
    //      used to find out who is on the list. ----
    function reveal(emailsOff) {
      sent = true;
      form.hidden = true;
      var t1 = success.querySelector("[data-success-title]");
      var t2 = success.querySelector("[data-success-hint]");
      if (emailsOff && T.successSaved) { t1.textContent = T.successSaved; t2.textContent = T.successSavedHint; }
      success.hidden = false;
      success.focus();
    }

    function succeed(emailsOff) {
      track("waitlist_joined");
      if (reduceQuery.matches) return reveal(emailsOff);
      var needed = (window.gsap ? Promise.resolve() : loadScript("/vendor/gsap/gsap.min.js")).then(function () {
        return window.Flip ? null : loadScript("/vendor/gsap/Flip.min.js");
      });
      needed
        .then(function () {
          var gsap = window.gsap;
          gsap.registerPlugin(window.Flip);
          var state = window.Flip.getState(card);
          reveal(emailsOff);
          // The card eases from the form's size to the thank-you's size.
          window.Flip.from(state, { duration: 0.6, ease: "expo.out", scale: false });
          var mark = success.querySelector("[data-success-mark]");
          gsap.fromTo(mark, { scale: 0, rotation: -14 }, { scale: 1, rotation: 0, duration: 0.7, delay: 0.15, ease: "back.out(1.8)" });
          burst(gsap);
        })
        .catch(function () { if (!sent) reveal(emailsOff); });
    }

    // A few hearts and sparkles, made of plain elements and animated with GSAP (no confetti library).
    function burst(gsap) {
      var layer = success.querySelector("[data-confetti]");
      var colors = ["#FF6B57", "#FFC94D", "#2EC4A6", "#C9C6F0"];
      var heart = '<svg viewBox="0 0 24 24" width="100%" height="100%"><path d="M12 21C4 15 2 10 5 7c2.5-2.5 5.5-1.5 7 1 1.5-2.5 4.5-3.5 7-1 3 3 1 8-7 14z" fill="currentColor"/></svg>';
      var spark = '<svg viewBox="0 0 24 24" width="100%" height="100%"><path d="M12 2l2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5z" fill="currentColor"/></svg>';
      var pieces = [];
      for (var i = 0; i < 18; i++) {
        var el = document.createElement("span");
        el.style.cssText = "position:absolute;left:0;top:0;display:block;width:" + (10 + Math.round(Math.random() * 10)) + "px;height:" + (10 + Math.round(Math.random() * 10)) + "px;color:" + colors[i % colors.length];
        el.innerHTML = i % 3 === 0 ? spark : heart;
        layer.appendChild(el);
        pieces.push(el);
      }
      var angle = function (i) { return (i / pieces.length) * Math.PI * 2 + Math.random() * 0.5; };
      gsap.fromTo(pieces,
        { x: 0, y: 0, scale: 0.3, rotation: 0, autoAlpha: 1 },
        {
          x: function (i) { return Math.cos(angle(i)) * (70 + Math.random() * 110); },
          y: function (i) { return Math.sin(angle(i)) * (60 + Math.random() * 90) - 20; },
          rotation: function () { return (Math.random() - 0.5) * 220; },
          scale: function () { return 0.8 + Math.random() * 0.8; },
          duration: 1.1,
          delay: 0.25,
          ease: "expo.out",
          stagger: 0.012,
          onComplete: function () {
            gsap.to(pieces, { autoAlpha: 0, duration: 0.4, onComplete: function () { pieces.forEach(function (p) { p.remove(); }); } });
          }
        }
      );
    }
  }

  // ---- the confirm and unsubscribe pages ---------------------------------------------------------------------------
  var page = document.querySelector("[data-token-action]");
  if (page) {
    var action = page.getAttribute("data-token-action");
    var c = COPY[action] || {};
    var titleEl = page.querySelector("[data-title]");
    var bodyEl = page.querySelector("[data-body]");
    var homeEl = page.querySelector("[data-home]");
    var show = function (title, body) {
      titleEl.textContent = title;
      bodyEl.textContent = body || "";
      bodyEl.hidden = !body;
      homeEl.hidden = false;
    };
    var token2 = new URLSearchParams(window.location.search).get("token") || "";
    if (!token2) {
      show(c.bad, c.noToken);
    } else {
      // Doing this here (not when the page loads on a server) means an email program that only previews the link
      // doesn't confirm or unsubscribe anyone.
      post(page.getAttribute("data-endpoint"), { action: action, token: token2 })
        .then(function (r) {
          if (r && r.ok) show(c.done, c.doneBody);
          else show(c.bad, c.badBody);
        })
        .catch(function () { show(c.title, c.failed); });
    }
  }
})();

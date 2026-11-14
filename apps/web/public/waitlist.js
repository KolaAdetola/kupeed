/*
 * The only JavaScript on the Kupeed landing page. Plain browser JavaScript, no framework, a few KB.
 *   - the waitlist form (bot check, validation, sending, the answer)
 *   - the confirm / unsubscribe pages (the link in a waitlist email)
 * All wording comes from <script type="application/json" id="waitlist-copy">, which the page is built with, so the
 * words live in one place (packages/shared/src/landing-copy.ts). Without JavaScript the page still reads fine; only
 * the form needs it.
 */
(function () {
  "use strict";

  var copyEl = document.getElementById("waitlist-copy");
  var COPY = copyEl ? JSON.parse(copyEl.textContent || "{}") : {};
  var EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

  function post(endpoint, body) {
    return fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then(function (r) {
      return r.json();
    });
  }

  // ---- the waitlist form -----------------------------------------------------------------------------------------
  var form = document.querySelector("[data-waitlist-form]");
  if (form) {
    var endpoint = form.getAttribute("data-endpoint") || "";
    var siteKey = form.getAttribute("data-sitekey") || "";
    var email = form.querySelector("[name=email]");
    var year = form.querySelector("[name=year]");
    var school = form.querySelector("[name=school]");
    var schoolOther = form.querySelector("[name=schoolOther]");
    var otherWrap = form.querySelector("[data-school-other]");
    var tick = form.querySelector("[name=is18]");
    var button = form.querySelector("[type=submit]");
    var errorEl = form.querySelector("[data-error]");
    var widgetEl = form.querySelector("[data-turnstile]");
    var success = document.querySelector("[data-waitlist-success]");
    var token = "";
    var widgetId;
    var busy = false;

    var setError = function (message) {
      if (!errorEl) return;
      errorEl.textContent = message || "";
      errorEl.hidden = !message;
    };
    var syncButton = function () {
      button.disabled = busy || !tick.checked; // no 18+ tick, no button
    };
    tick.addEventListener("change", syncButton);
    syncButton();

    // The schools: asked for from the same function (cached for a few minutes), with a built-in fallback so the form
    // never ends up with an empty list.
    var addSchools = function (list) {
      list.forEach(function (s) {
        var o = document.createElement("option");
        o.value = s.slug;
        o.textContent = s.short_name + (s.status === "live" ? "" : " (" + (COPY.form.schoolSoon || "opening soon") + ")");
        school.insertBefore(o, school.querySelector("[value=other]"));
      });
    };
    if (endpoint && school) {
      fetch(endpoint + "?action=schools")
        .then(function (r) { return r.json(); })
        .then(function (d) { addSchools(d && d.ok && d.schools && d.schools.length ? d.schools : COPY.fallbackSchools || []); })
        .catch(function () { addSchools(COPY.fallbackSchools || []); });
    } else if (school) {
      addSchools(COPY.fallbackSchools || []);
    }
    if (school) {
      school.addEventListener("change", function () {
        var other = school.value === "other";
        otherWrap.hidden = !other;
        if (other) schoolOther.focus();
      });
    }

    // Cloudflare's bot check is a third-party script: load it only when the form is about to be seen or used.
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

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (busy || !tick.checked) return;
      setError("");
      var address = email.value.trim();
      if (!EMAIL.test(address) || address.length > 254) return setError(COPY.errors.invalid_email);
      if (!year.value) return setError(COPY.errors.invalid_year);
      if (!school.value || (school.value === "other" && !schoolOther.value.trim())) return setError(COPY.errors.invalid_school);
      if (!endpoint) return setError(COPY.errors.unavailable);

      busy = true;
      var label = button.textContent;
      button.textContent = COPY.submitting;
      syncButton();
      var finish = function () { busy = false; button.textContent = label; syncButton(); };

      waitForToken().then(function (t) {
        if (!t) { finish(); return setError(COPY.errors.bot_check); }
        var params = new URLSearchParams(window.location.search);
        var source = params.get("utm_source") || params.get("ref") || "";
        return post(endpoint, { action: "join", email: address, year: year.value, school: school.value, schoolOther: schoolOther.value, is18: true, source: source, turnstile: t })
          .then(function (result) {
            if (result && result.ok) {
              form.hidden = true;
              if (success) {
                // emails: false means confirmation emails are paused: the sign-up was saved and nothing was sent.
                var saved = result.emails === false && COPY.form;
                var t1 = success.querySelector("[data-success-title]");
                var t2 = success.querySelector("[data-success-hint]");
                if (saved && t1 && t2) { t1.textContent = COPY.form.successSaved; t2.textContent = COPY.form.successSavedHint; }
                success.hidden = false;
                success.focus();
              }
              return;
            }
            finish();
            setError((COPY.errors && COPY.errors[result && result.error]) || COPY.errors.unavailable);
            resetBotCheck(); // a bot check works once
          });
      }).catch(function () {
        finish();
        setError(COPY.errors.network);
        resetBotCheck();
      });
    });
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

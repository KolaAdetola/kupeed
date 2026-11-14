/*
 * The campus ambassador form (/ambassadors). Plain browser JavaScript, no framework, like waitlist.js.
 * It checks the bot test, sends the answers to the waitlist function ("apply"), and shows the result.
 * The wording comes from <script type="application/json" id="ambassador-copy">.
 */
(function () {
  "use strict";
  var form = document.querySelector("[data-ambassador-form]");
  if (!form) return;
  var copyEl = document.getElementById("ambassador-copy");
  var COPY = copyEl ? JSON.parse(copyEl.textContent || "{}") : {};
  var endpoint = form.getAttribute("data-endpoint") || "";
  var siteKey = form.getAttribute("data-sitekey") || "";
  var errorEl = form.querySelector("[data-error]");
  var widgetEl = form.querySelector("[data-turnstile]");
  var button = form.querySelector("[type=submit]");
  var success = document.querySelector("[data-ambassador-success]");
  var EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
  var token = "";
  var widgetId;
  var busy = false;

  var setError = function (m) { errorEl.textContent = m || ""; errorEl.hidden = !m; };
  var val = function (name) { var el = form.querySelector("[name=" + name + "]"); return el ? el.value.trim() : ""; };
  var lines = function (name) { return val(name).split(/\r?\n/).map(function (x) { return x.trim(); }).filter(Boolean); };

  // Cloudflare's bot check is a third-party script: load it only when the form is about to be used.
  var started = false;
  var startTurnstile = function () {
    if (started || !siteKey || !widgetEl) return;
    started = true;
    var mount = function () {
      if (!window.turnstile || widgetId) return;
      widgetId = window.turnstile.render(widgetEl, {
        sitekey: siteKey, theme: "light", appearance: "interaction-only",
        callback: function (t) { token = t; }, "expired-callback": function () { token = ""; }, "error-callback": function () { token = ""; }
      });
    };
    if (window.turnstile) return mount();
    var s = document.createElement("script");
    s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    s.async = true; s.onload = mount; document.head.appendChild(s);
  };
  form.addEventListener("focusin", startTurnstile, { once: true });
  var waitForToken = function () {
    return new Promise(function (resolve) {
      var tries = 0;
      (function check() { if (token || tries++ > 40) return resolve(token); setTimeout(check, 150); })();
    });
  };

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    if (busy) return;
    setError("");
    var consent = form.querySelector("[name=consent]");
    if (!val("contact_name") || !EMAIL.test(val("contact_email")) || !val("school_name") || !val("short_name")) return setError(COPY.errors.required);
    if (!consent.checked) return setError(COPY.errors.consent);
    if (!endpoint) return setError(COPY.errors.unavailable);

    busy = true;
    button.disabled = true;
    button.textContent = COPY.submitting;
    var finish = function () { busy = false; button.disabled = false; button.textContent = COPY.submit; };
    var application = {
      contact_name: val("contact_name"), contact_email: val("contact_email"), contact_phone: val("contact_phone"),
      school_name: val("school_name"), short_name: val("short_name"), city: val("city"),
      email_domains: lines("email_domains"), halls: lines("halls"), courses: lines("courses"),
      security_phone: val("security_phone"), primary_color: val("primary_color"), accent_color: val("accent_color"),
      logo_url: val("logo_url"), spot_ideas: val("spot_ideas"), notes: val("notes")
    };
    waitForToken().then(function (t) {
      if (!t) { finish(); return setError(COPY.errors.bot_check); }
      return fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "apply", application: application, turnstile: t }) })
        .then(function (r) { return r.json(); })
        .then(function (result) {
          if (result && result.ok) {
            try { window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); }; window.va("event", { name: "ambassador_applied" }); } catch { /* analytics must never get in the way */ }
            form.hidden = true;
            success.hidden = false;
            success.focus();
            return;
          }
          finish();
          setError((result && result.message) || (COPY.errors && COPY.errors[result && result.error]) || COPY.errors.unavailable);
          token = "";
          if (window.turnstile && widgetId !== undefined) window.turnstile.reset(widgetId);
        });
    }).catch(function () { finish(); setError(COPY.errors.network); token = ""; });
  });
})();

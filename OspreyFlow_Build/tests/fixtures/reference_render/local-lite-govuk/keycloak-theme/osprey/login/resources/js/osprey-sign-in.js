window.OSPREY_RESET_BY_EMAIL = false;
window.OSPREY_SIGN_IN = {"serviceName": "Example Service", "accountHelp": null, "helpHref": "https://reference.ospreyflow.localhost:8443/sign-in-help"};
/* The sign-in card's behaviour on Keycloak's own pages (ADR-115, Phase E stage E2).
 *
 * The Glass never takes a password (ADR-115 decision 4), so the handoff's email-or-username form is
 * Keycloak's, and this script gives it the handoff's behaviour: validation on submit, never on
 * keystroke, in the handoff's own words, each field in error marked for assistive technology; the
 * reset page's button saying what it sends; "Check your email" after a reset is sent; and, where the
 * deployment has no mail server, the way back named where the reset link would be (decision 6).
 *
 * Written against Keycloak 26.0.8's `keycloak.v2` markup, measured: `#kc-form-login` with
 * `#username`, `#password`; `#kc-reset-password-form` with `#username`; `#kc-page-title`.
 * `window.OSPREY_RESET_BY_EMAIL` and `window.OSPREY_SIGN_IN` (the service's name, the deployment's account-help page and the Glass's
 * ask-your-administrator page) are written before this file by `harness/keycloak_theme.py`.
 *
 * N9 (the owner's rulings R242 and R246, "as recommended"; the prototype's `#errors` screen), on both brands: the title says "Sign in to
 * <service>"; a refused form shows the GOV.UK error summary at the top of the card, linked to the fields, with focus moved to it and
 * "Error: " on the page title; the identity provider's own refusal is lifted into the same summary; the old reset link, the "no reset"
 * paragraph and the card's foot give way to one link under Continue, "I can't sign in" (decision 2: the deployment's account-help page,
 * else the password reset when mail is on, else the short ask-your-administrator page); and the identity provider's own error page says
 * to try later and whom to tell.
 */
(function () {
  "use strict";

  /* The page is the service's (ADR-132 Amendment 2; FC17 part 3, R102: under either brand): the words
     name no product, as the theme's messages do. */

  /* GOV.UK's pattern for an error: no full stop, says what to do. */
  var SAY = {
    emptyIdentifier: "Enter your sign-in name",
    // The reset form takes either, so its own empty-field message names both (the conductor's ruling R263, 11 December 2026).
    emptyResetIdentifier: "Enter your sign-in name or email address.",
    badAddress: "Enter your sign-in name in the correct format, like name@organisation.gov.uk",
    badUsername: "Your sign-in name can only use letters, numbers, dots, hyphens and underscores, with no spaces",
    emptyPassword: "Enter your password",
    problem: "There is a problem",
    errorPrefix: "Error: ",
    cantSignIn: "I can't sign in",
    askAdministrator: "Ask your administrator if you can't sign in.",
    tryLater: "Try again later.",
    tellAdministrator: "If it keeps happening, tell an administrator.",
    sendReset: "Send reset link",
    checkEmail: "Check your email",
    signIn: "Sign in",
    signInTo: "Sign in to ",
    back: "Back to sign in",
    sentStarts: "If an account matches",
  };

  var SETTINGS = window.OSPREY_SIGN_IN || {};

  /* The service's name: the deployment's, else the realm's display name, which Keycloak prints in the header (the wordmark's hidden
     text under the OspreyFlow brand, the plain name under GOV.UK's). Never a name of ours (R102). */
  function serviceName() {
    if (typeof SETTINGS.serviceName === "string" && SETTINGS.serviceName.trim()) return SETTINGS.serviceName.trim();
    var hidden = document.querySelector("#kc-header-wrapper .osprey-visually-hidden");
    var header = hidden || document.getElementById("kc-header-wrapper");
    return header ? header.textContent.trim() : "";
  }

  function signInTitle() {
    var name = serviceName();
    return name ? SAY.signInTo + name : SAY.signIn;
  }

  function identifierProblem(value) {
    var v = value.trim();
    if (!v) return SAY.emptyIdentifier;
    if (v.indexOf("@") !== -1) return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v) ? null : SAY.badAddress;
    return /^[A-Za-z0-9._-]{2,64}$/.test(v) ? null : SAY.badUsername;
  }

  function resetIdentifierProblem(value) {
    return value.trim() ? identifierProblem(value) : SAY.emptyResetIdentifier;
  }

  /* The page's title with "Error: " in front while an error summary is shown (GOV.UK's pattern), never twice. */
  function markTitle(on) {
    var has = document.title.indexOf(SAY.errorPrefix) === 0;
    if (on && !has) document.title = SAY.errorPrefix + document.title;
    if (!on && has) document.title = document.title.slice(SAY.errorPrefix.length);
  }

  function clearSummary() {
    var old = document.querySelectorAll(".osprey-error-summary");
    for (var i = 0; i < old.length; i++) old[i].parentNode.removeChild(old[i]);
    markTitle(false);
  }

  /* The GOV.UK error summary, at the top of the card, above the title; each item links to the field it names. Focus moves to it. */
  function showSummary(items) {
    clearSummary();
    var box = document.createElement("div");
    box.className = "osprey-error-summary";
    box.setAttribute("role", "alert");
    box.setAttribute("tabindex", "-1");
    var heading = document.createElement("h2");
    heading.textContent = SAY.problem;
    box.appendChild(heading);
    var list = document.createElement("ul");
    for (var i = 0; i < items.length; i++) {
      var item = document.createElement("li");
      var link = document.createElement("a");
      link.setAttribute("href", items[i].href);
      link.textContent = items[i].text;
      item.appendChild(link);
      list.appendChild(item);
    }
    box.appendChild(list);
    // A summary link puts the cursor in the field it names, by script as well as by the address, so it does in every browser.
    list.addEventListener("click", function (event) {
      var link = event.target.closest ? event.target.closest("a[href^='#']") : null;
      var field = link ? document.querySelector(link.getAttribute("href")) : null;
      if (field && field.focus) {
        event.preventDefault();
        field.focus();
      }
    });
    var heading1 = document.getElementById("kc-page-title");
    var anchor = (heading1 && (heading1.closest(".pf-v5-c-login__main-header") || heading1)) || document.body.firstChild;
    anchor.parentNode.insertBefore(box, anchor);
    markTitle(true);
    box.focus();
    return box;
  }

  function clearErrors(form) {
    clearSummary();
    var shown = form.querySelectorAll(".osprey-field-error");
    for (var i = 0; i < shown.length; i++) shown[i].parentNode.removeChild(shown[i]);
    var marked = form.querySelectorAll("[aria-invalid]");
    for (var j = 0; j < marked.length; j++) {
      marked[j].removeAttribute("aria-invalid");
      marked[j].removeAttribute("aria-describedby");
    }
  }

  function showError(field, message) {
    var id = field.id + "-osprey-error";
    var said = document.createElement("span");
    said.id = id;
    said.className = "osprey-field-error";
    said.textContent = message;
    // Directly under the field's own box (the password's box and its show button are one group),
    // before any help that follows it.
    var box = field.closest(".pf-v5-c-input-group") || field.closest(".pf-v5-c-form-control") || field;
    box.parentNode.insertBefore(said, box.nextSibling);
    field.setAttribute("aria-invalid", "true");
    field.setAttribute("aria-describedby", id);
  }

  function guard(form, checks) {
    form.noValidate = true;
    form.addEventListener("submit", function (event) {
      clearErrors(form);
      var first = null;
      var items = [];
      for (var i = 0; i < checks.length; i++) {
        var field = form.querySelector("#" + checks[i].id);
        if (!field) continue;
        var problem = checks[i].problem(field.value);
        if (problem) {
          showError(field, problem);
          items.push({ text: problem, href: "#" + field.id });
          first = first || field;
        }
      }
      if (first) {
        event.preventDefault();
        // Keycloak's own `onsubmit` has already disabled its button (measured on 26.0.8); a refused
        // submit gives it back, or the corrected form could not be sent.
        var buttons = form.querySelectorAll("[type=submit]");
        for (var b = 0; b < buttons.length; b++) buttons[b].disabled = false;
        // Focus goes to the summary, which names each field and links to it (GOV.UK's pattern), not to the first field.
        showSummary(items);
      }
    });
  }

  /* The identity provider's own "forgot password" link: its reset address is what "I can't sign in" leads to when there is mail. */
  function forgotLink() {
    return document.querySelector('a[href*="reset-credentials"]');
  }

  function removeWithEmptyParents(node, stop) {
    var parent = node.parentNode;
    parent.removeChild(node);
    while (parent && parent !== stop && !parent.children.length && !parent.textContent.trim()) {
      var up = parent.parentNode;
      if (!up) break;
      up.removeChild(parent);
      parent = up;
    }
  }

  /* N9 decision 2: one link under Continue. The deployment's account-help page when it names one; otherwise the password reset when
     there is mail (the identity provider's own address, found on its own link); otherwise the Glass's short ask-your-administrator
     page. With no address for even that, a sentence and no link: never a dead one. */
  function cantSignIn(form) {
    var old = forgotLink();
    var reset = old ? old.getAttribute("href") : null;
    var href = null;
    var outside = false;
    if (typeof SETTINGS.accountHelp === "string" && SETTINGS.accountHelp) {
      href = SETTINGS.accountHelp;
      outside = /^https?:/i.test(href);
    } else if (window.OSPREY_RESET_BY_EMAIL && reset) {
      href = reset;
    } else if (typeof SETTINGS.helpHref === "string" && SETTINGS.helpHref) {
      href = SETTINGS.helpHref;
    }
    if (old) removeWithEmptyParents(old, form);
    var line = document.createElement("p");
    line.className = "osprey-cant-sign-in";
    if (href) {
      var link = document.createElement("a");
      link.setAttribute("href", href);
      if (outside) link.setAttribute("rel", "noopener noreferrer");
      link.textContent = SAY.cantSignIn;
      line.appendChild(link);
    } else {
      line.textContent = SAY.askAdministrator;
    }
    var buttons = form.querySelector("#kc-form-buttons");
    if (buttons && buttons.parentNode) buttons.parentNode.insertBefore(line, buttons.nextSibling);
    else form.appendChild(line);
  }

  /* Keycloak numbers its controls (`tabindex` 2, 3, 6, 7), and a positive tabindex puts them all before every link on the page, the skip
     link and the header's included: Tab from Continue would then land on the skip link, not on "I can't sign in" under it. Taken off, the
     order is the page's own, top to bottom. Found by the keyboard proof (`keyboard_sign_in.test.mjs`, rule 13). */
  function readingOrder() {
    var numbered = document.querySelectorAll("[tabindex]");
    for (var i = 0; i < numbered.length; i++) {
      if (parseInt(numbered[i].getAttribute("tabindex"), 10) > 0) numbered[i].removeAttribute("tabindex");
    }
  }

  /* The browser's help with the two fields, and no spellcheck on a name. The password's type is the identity provider's own. */
  function describeFields(form) {
    var name = form.querySelector("#username");
    if (name) {
      name.setAttribute("autocomplete", "username");
      name.setAttribute("spellcheck", "false");
    }
    var password = form.querySelector("#password");
    if (password) password.setAttribute("autocomplete", "current-password");
  }

  /* The identity provider's own refusal ("that name and password do not match") moves into the same summary, linked to the name field,
     and both fields are marked as in error. A success or a warning is not lifted. */
  function liftRefusal(form) {
    var alerts = document.querySelectorAll(".pf-v5-c-alert.pf-m-danger, .alert-error");
    var note = document.getElementById("input-error");
    var text = "";
    for (var i = 0; i < alerts.length; i++) {
      var copy = alerts[i].cloneNode(true);
      var quiet = copy.querySelectorAll(".pf-v5-screen-reader, .pf-v5-u-screen-reader, .sr-only");
      for (var q = 0; q < quiet.length; q++) quiet[q].parentNode.removeChild(quiet[q]);
      var said = (copy.querySelector(".pf-v5-c-alert__title") || copy).textContent.replace(/\s+/g, " ").trim();
      if (said && !text) text = said;
      alerts[i].hidden = true;
    }
    if (!text && note) text = note.textContent.replace(/\s+/g, " ").trim();
    if (note) note.hidden = true;
    // Keycloak 26.0 draws a refused sign-in as the password field's own helper text (`#input-error-password`, found on a real server by
    // N9's live proof), not as an alert: lifted the same way, and its helper block hidden so the words are said once.
    var helper = form.querySelector("#input-error-password");
    if (helper) {
      if (!text) text = helper.textContent.replace(/\s+/g, " ").trim();
      var block = helper.closest(".pf-v5-c-form__helper-text") || helper;
      block.hidden = true;
    }
    if (!text) return;
    var fields = form.querySelectorAll("#username, #password");
    for (var f = 0; f < fields.length; f++) fields[f].setAttribute("aria-invalid", "true");
    showSummary([{ text: text, href: form.querySelector("#username") ? "#username" : "#" + (fields[0] ? fields[0].id : "kc-page-title") }]);
  }

  function sentAlert() {
    var alerts = document.querySelectorAll(".pf-v5-c-alert.pf-m-success, .alert-success");
    for (var i = 0; i < alerts.length; i++) {
      if (alerts[i].textContent.trim().indexOf(SAY.sentStarts) === 0) return alerts[i];
    }
    return null;
  }

  function start() {
    var login = document.getElementById("kc-form-login");
    var reset = document.getElementById("kc-reset-password-form");
    var title = document.getElementById("kc-page-title");
    errorPage();
    readingOrder();

    if (title && login) title.textContent = signInTitle();

    if (login) {
      guard(login, [
        { id: "username", problem: identifierProblem },
        { id: "password", problem: function (v) { return v ? null : SAY.emptyPassword; } },
      ]);
      describeFields(login);
      cantSignIn(login);
      liftRefusal(login);

      if (sentAlert() && title) {
        login.hidden = true;
        title.textContent = SAY.checkEmail;
        var back = document.createElement("button");
        back.type = "button";
        back.className = "pf-v5-c-button pf-m-secondary osprey-back";
        back.textContent = SAY.back;
        back.addEventListener("click", function () {
          login.hidden = false;
          title.textContent = signInTitle();
          var alert = sentAlert();
          if (alert) alert.hidden = true;
          back.parentNode.removeChild(back);
        });
        login.parentNode.insertBefore(back, login);
      }
    }

    if (reset) {
      // Keycloak puts the instruction after the form; the handoff's card has it under the title.
      var info = document.getElementById("kc-info");
      if (info) {
        info.classList.add("osprey-lead");
        reset.parentNode.insertBefore(info, reset);
      }
      guard(reset, [{ id: "username", problem: resetIdentifierProblem }]);
      describeFields(reset);
      liftRefusal(reset);
      var submit = reset.querySelector("[type=submit]");
      if (submit) {
        if (submit.tagName === "INPUT") submit.value = SAY.sendReset;
        else submit.textContent = SAY.sendReset;
      }
    }
  }

  /* The identity provider's own error page (an expired link, a request it cannot use): the title is the message's; these say what to do. */
  function errorPage() {
    var shown = document.getElementById("kc-error-message");
    if (!shown) return;
    var lines = [SAY.tryLater, SAY.tellAdministrator];
    for (var i = 0; i < lines.length; i++) {
      var line = document.createElement("p");
      line.className = "instruction";
      line.textContent = lines[i];
      shown.appendChild(line);
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();

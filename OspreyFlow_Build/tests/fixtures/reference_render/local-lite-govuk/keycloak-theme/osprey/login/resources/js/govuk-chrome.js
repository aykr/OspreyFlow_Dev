window.OSPREY_GOVUK = {"serviceName": "Example Service", "organisation": "Example Organisation", "phase": "beta", "glassOrigin": "https://reference.ospreyflow.localhost:8443", "marking": "OFFICIAL", "govukIdentity": false};
/* The GOV.UK header, phase banner, skip link and footer on the identity provider's sign-in page,
   under the GOV.UK brand (ADR-132 Amendment 2). Keycloak's own templates are not replaced: this
   script adds the chrome around its page, so the form, password reset and error pages stay
   Keycloak's. Without JavaScript the page still takes the GOV.UK colours, font and corners from its
   stylesheet; only the header and footer are missing.

   The service-name band is back (N9, the owner's rulings R242 and R246, "as recommended"; it reverses ADR-132 Amendment 5, the
   ruling of 4 November 2026, for this page): a grey band under the black organisation bar, as the pages' own frame has it, in
   a class of its own so that GOV.UK Frontend's service-navigation component brings no background of its own. The service is also
   named in the page title, "<service> – GOV.UK", as on the Glass (`brandTitle` in `packages/glass-shared/src/brand/brand.ts`,
   whose fallbacks this follows). Above the black bar is the protective-marking strip, the deployment's own marking (`marking`
   in the settings, which the harness writes from the Glass's own floor): its words are never written here.

   HEADER and FOOTER are the GOV.UK header and footer as the React workspace's components rendered them to static markup
   (kept as they were when 0.7.5 slice D3 deleted the workspace and the test that held them to it). The
   service name, organisation and the Glass's address arrive in `window.OSPREY_GOVUK`, written by
   the harness, and go into the page as text, never as markup. Plain ES5, put in the page as it is. */
(function () {
  var HEADER = "<div class=\"govuk-header\"><div class=\"govuk-header__container govuk-width-container\"><div class=\"govuk-header__logo\"><a href=\"https://www.gov.uk/\" class=\"govuk-header__homepage-link\"><svg focusable=\"false\" role=\"img\" xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 324 60\" height=\"30\" width=\"162\" fill=\"currentcolor\" class=\"govuk-header__logotype\" aria-label=\"GOV.UK\"><title>GOV.UK</title><g><circle cx=\"20\" cy=\"17.6\" r=\"3.7\"></circle><circle cx=\"10.2\" cy=\"23.5\" r=\"3.7\"></circle><circle cx=\"3.7\" cy=\"33.2\" r=\"3.7\"></circle><circle cx=\"31.7\" cy=\"30.6\" r=\"3.7\"></circle><circle cx=\"43.3\" cy=\"17.6\" r=\"3.7\"></circle><circle cx=\"53.2\" cy=\"23.5\" r=\"3.7\"></circle><circle cx=\"59.7\" cy=\"33.2\" r=\"3.7\"></circle><circle cx=\"31.7\" cy=\"30.6\" r=\"3.7\"></circle><path d=\"M33.1,9.8c.2-.1.3-.3.5-.5l4.6,2.4v-6.8l-4.6,1.5c-.1-.2-.3-.3-.5-.5l1.9-5.9h-6.7l1.9,5.9c-.2.1-.3.3-.5.5l-4.6-1.5v6.8l4.6-2.4c.1.2.3.3.5.5l-2.6,8c-.9,2.8,1.2,5.7,4.1,5.7h0c3,0,5.1-2.9,4.1-5.7l-2.6-8ZM37,37.9s-3.4,3.8-4.1,6.1c2.2,0,4.2-.5,6.4-2.8l-.7,8.5c-2-2.8-4.4-4.1-5.7-3.8.1,3.1.5,6.7,5.8,7.2,3.7.3,6.7-1.5,7-3.8.4-2.6-2-4.3-3.7-1.6-1.4-4.5,2.4-6.1,4.9-3.2-1.9-4.5-1.8-7.7,2.4-10.9,3,4,2.6,7.3-1.2,11.1,2.4-1.3,6.2,0,4,4.6-1.2-2.8-3.7-2.2-4.2.2-.3,1.7.7,3.7,3,4.2,1.9.3,4.7-.9,7-5.9-1.3,0-2.4.7-3.9,1.7l2.4-8c.6,2.3,1.4,3.7,2.2,4.5.6-1.6.5-2.8,0-5.3l5,1.8c-2.6,3.6-5.2,8.7-7.3,17.5-7.4-1.1-15.7-1.7-24.5-1.7h0c-8.8,0-17.1.6-24.5,1.7-2.1-8.9-4.7-13.9-7.3-17.5l5-1.8c-.5,2.5-.6,3.7,0,5.3.8-.8,1.6-2.3,2.2-4.5l2.4,8c-1.5-1-2.6-1.7-3.9-1.7,2.3,5,5.2,6.2,7,5.9,2.3-.4,3.3-2.4,3-4.2-.5-2.4-3-3.1-4.2-.2-2.2-4.6,1.6-6,4-4.6-3.7-3.7-4.2-7.1-1.2-11.1,4.2,3.2,4.3,6.4,2.4,10.9,2.5-2.8,6.3-1.3,4.9,3.2-1.8-2.7-4.1-1-3.7,1.6.3,2.3,3.3,4.1,7,3.8,5.4-.5,5.7-4.2,5.8-7.2-1.3-.2-3.7,1-5.7,3.8l-.7-8.5c2.2,2.3,4.2,2.7,6.4,2.8-.7-2.3-4.1-6.1-4.1-6.1h10.6,0Z\"></path></g><circle class=\"govuk-logo-dot\" cx=\"226\" cy=\"36\" r=\"7.3\"></circle><path d=\"M93.94 41.25c.4 1.81 1.2 3.21 2.21 4.62 1 1.4 2.21 2.41 3.61 3.21s3.21 1.2 5.22 1.2 3.61-.4 4.82-1c1.4-.6 2.41-1.4 3.21-2.41.8-1 1.4-2.01 1.61-3.01s.4-2.01.4-3.01v.14h-10.86v-7.02h20.07v24.08h-8.03v-5.56c-.6.8-1.38 1.61-2.19 2.41-.8.8-1.81 1.2-2.81 1.81-1 .4-2.21.8-3.41 1.2s-2.41.4-3.81.4a18.56 18.56 0 0 1-14.65-6.63c-1.6-2.01-3.01-4.41-3.81-7.02s-1.4-5.62-1.4-8.83.4-6.02 1.4-8.83a20.45 20.45 0 0 1 19.46-13.65c3.21 0 4.01.2 5.82.8 1.81.4 3.61 1.2 5.02 2.01 1.61.8 2.81 2.01 4.01 3.21s2.21 2.61 2.81 4.21l-7.63 4.41c-.4-1-1-1.81-1.61-2.61-.6-.8-1.4-1.4-2.21-2.01-.8-.6-1.81-1-2.81-1.4-1-.4-2.21-.4-3.61-.4-2.01 0-3.81.4-5.22 1.2-1.4.8-2.61 1.81-3.61 3.21s-1.61 2.81-2.21 4.62c-.4 1.81-.6 3.71-.6 5.42s.8 5.22.8 5.22Zm57.8-27.9c3.21 0 6.22.6 8.63 1.81 2.41 1.2 4.82 2.81 6.62 4.82S170.2 24.39 171 27s1.4 5.62 1.4 8.83-.4 6.02-1.4 8.83-2.41 5.02-4.01 7.02-4.01 3.61-6.62 4.82-5.42 1.81-8.63 1.81-6.22-.6-8.63-1.81-4.82-2.81-6.42-4.82-3.21-4.41-4.01-7.02-1.4-5.62-1.4-8.83.4-6.02 1.4-8.83 2.41-5.02 4.01-7.02 4.01-3.61 6.42-4.82 5.42-1.81 8.63-1.81Zm0 36.73c1.81 0 3.61-.4 5.02-1s2.61-1.81 3.61-3.01 1.81-2.81 2.21-4.41c.4-1.81.8-3.61.8-5.62 0-2.21-.2-4.21-.8-6.02s-1.2-3.21-2.21-4.62c-1-1.2-2.21-2.21-3.61-3.01s-3.21-1-5.02-1-3.61.4-5.02 1c-1.4.8-2.61 1.81-3.61 3.01s-1.81 2.81-2.21 4.62c-.4 1.81-.8 3.61-.8 5.62 0 2.41.2 4.21.8 6.02.4 1.81 1.2 3.21 2.21 4.41s2.21 2.21 3.61 3.01c1.4.8 3.21 1 5.02 1Zm36.32 7.96-12.24-44.15h9.83l8.43 32.77h.4l8.23-32.77h9.83L200.3 58.04h-12.24Zm74.14-7.96c2.18 0 3.51-.6 3.51-.6 1.2-.6 2.01-1 2.81-1.81s1.4-1.81 1.81-2.81a13 13 0 0 0 .8-4.01V13.9h8.63v28.15c0 2.41-.4 4.62-1.4 6.62-.8 2.01-2.21 3.61-3.61 5.02s-3.41 2.41-5.62 3.21-4.62 1.2-7.02 1.2-5.02-.4-7.02-1.2c-2.21-.8-4.01-1.81-5.62-3.21s-2.81-3.01-3.61-5.02-1.4-4.21-1.4-6.62V13.9h8.63v26.95c0 1.61.2 3.01.8 4.01.4 1.2 1.2 2.21 2.01 2.81.8.8 1.81 1.4 2.81 1.81 0 0 1.34.6 3.51.6Zm34.22-36.18v18.92l15.65-18.92h10.82l-15.03 17.32 16.03 26.83h-10.21l-11.44-20.21-5.62 6.22v13.99h-8.83V13.9\"></path></svg></a></div></div></div>";
  var FOOTER = "<div class=\"govuk-footer\"><div class=\"govuk-width-container\"><svg focusable=\"false\" role=\"presentation\" xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 64 60\" height=\"30\" width=\"32\" fill=\"currentcolor\" class=\"govuk-footer__crown\"><g><circle cx=\"20\" cy=\"17.6\" r=\"3.7\"></circle><circle cx=\"10.2\" cy=\"23.5\" r=\"3.7\"></circle><circle cx=\"3.7\" cy=\"33.2\" r=\"3.7\"></circle><circle cx=\"31.7\" cy=\"30.6\" r=\"3.7\"></circle><circle cx=\"43.3\" cy=\"17.6\" r=\"3.7\"></circle><circle cx=\"53.2\" cy=\"23.5\" r=\"3.7\"></circle><circle cx=\"59.7\" cy=\"33.2\" r=\"3.7\"></circle><circle cx=\"31.7\" cy=\"30.6\" r=\"3.7\"></circle><path d=\"M33.1,9.8c.2-.1.3-.3.5-.5l4.6,2.4v-6.8l-4.6,1.5c-.1-.2-.3-.3-.5-.5l1.9-5.9h-6.7l1.9,5.9c-.2.1-.3.3-.5.5l-4.6-1.5v6.8l4.6-2.4c.1.2.3.3.5.5l-2.6,8c-.9,2.8,1.2,5.7,4.1,5.7h0c3,0,5.1-2.9,4.1-5.7l-2.6-8ZM37,37.9s-3.4,3.8-4.1,6.1c2.2,0,4.2-.5,6.4-2.8l-.7,8.5c-2-2.8-4.4-4.1-5.7-3.8.1,3.1.5,6.7,5.8,7.2,3.7.3,6.7-1.5,7-3.8.4-2.6-2-4.3-3.7-1.6-1.4-4.5,2.4-6.1,4.9-3.2-1.9-4.5-1.8-7.7,2.4-10.9,3,4,2.6,7.3-1.2,11.1,2.4-1.3,6.2,0,4,4.6-1.2-2.8-3.7-2.2-4.2.2-.3,1.7.7,3.7,3,4.2,1.9.3,4.7-.9,7-5.9-1.3,0-2.4.7-3.9,1.7l2.4-8c.6,2.3,1.4,3.7,2.2,4.5.6-1.6.5-2.8,0-5.3l5,1.8c-2.6,3.6-5.2,8.7-7.3,17.5-7.4-1.1-15.7-1.7-24.5-1.7h0c-8.8,0-17.1.6-24.5,1.7-2.1-8.9-4.7-13.9-7.3-17.5l5-1.8c-.5,2.5-.6,3.7,0,5.3.8-.8,1.6-2.3,2.2-4.5l2.4,8c-1.5-1-2.6-1.7-3.9-1.7,2.3,5,5.2,6.2,7,5.9,2.3-.4,3.3-2.4,3-4.2-.5-2.4-3-3.1-4.2-.2-2.2-4.6,1.6-6,4-4.6-3.7-3.7-4.2-7.1-1.2-11.1,4.2,3.2,4.3,6.4,2.4,10.9,2.5-2.8,6.3-1.3,4.9,3.2-1.8-2.7-4.1-1-3.7,1.6.3,2.3,3.3,4.1,7,3.8,5.4-.5,5.7-4.2,5.8-7.2-1.3-.2-3.7,1-5.7,3.8l-.7-8.5c2.2,2.3,4.2,2.7,6.4,2.8-.7-2.3-4.1-6.1-4.1-6.1h10.6,0Z\"></path></g></svg><div class=\"govuk-footer__meta\"><div class=\"govuk-footer__meta-item govuk-footer__meta-item--grow\"><h2 class=\"govuk-visually-hidden\">Support links</h2><ul class=\"govuk-footer__inline-list\"><li class=\"govuk-footer__inline-list-item\"><a class=\"govuk-footer__link\" href=\"/accessibility-statement.html\">Accessibility statement</a></li><li class=\"govuk-footer__inline-list-item\"><a class=\"govuk-footer__link\" href=\"/cookies.html\">Cookies</a></li></ul><p class=\"govuk-body-s\">Built with OspreyFlow, open source.</p><svg aria-hidden=\"true\" focusable=\"false\" class=\"govuk-footer__licence-logo\" xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 483.2 195.7\" height=\"17\" width=\"41\"><path fill=\"currentColor\" d=\"M421.5 142.8V.1l-50.7 32.3v161.1h112.4v-50.7zm-122.3-9.6A47.12 47.12 0 0 1 221 97.8c0-26 21.1-47.1 47.1-47.1 16.7 0 31.4 8.7 39.7 21.8l42.7-27.2A97.63 97.63 0 0 0 268.1 0c-36.5 0-68.3 20.1-85.1 49.7A98 98 0 0 0 97.8 0C43.9 0 0 43.9 0 97.8s43.9 97.8 97.8 97.8c36.5 0 68.3-20.1 85.1-49.7a97.76 97.76 0 0 0 149.6 25.4l19.4 22.2h3v-87.8h-80l24.3 27.5zM97.8 145c-26 0-47.1-21.1-47.1-47.1s21.1-47.1 47.1-47.1 47.2 21 47.2 47S123.8 145 97.8 145\"></path></svg><span class=\"govuk-footer__licence-description\">All content is available under the <a class=\"govuk-footer__link\" href=\"https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/\" rel=\"license\">Open Government Licence v3.0</a>, except where otherwise stated</span></div><div class=\"govuk-footer__meta-item\"><a class=\"govuk-footer__link govuk-footer__copyright-logo\" href=\"https://www.nationalarchives.gov.uk/information-management/re-using-public-sector-information/uk-government-licensing-framework/crown-copyright/\">© Crown copyright</a></div></div></div></div>";

  var settings = window.OSPREY_GOVUK;
  var root = document.documentElement;
  if (!settings || root.getAttribute("data-brand") !== "govuk") return;

  function fragment(html) {
    var holder = document.createElement("div");
    holder.innerHTML = html;
    return holder;
  }

  /* A link to one of the Glass's own pages, which live at its address, not the sign-in page's. */
  function onGlass(link) {
    var href = link.getAttribute("href");
    if (href && href.charAt(0) === "/") link.setAttribute("href", settings.glassOrigin + href);
  }

  /* The page title names the service, as text (ADR-132 Amendment 5). */
  document.title = (settings.serviceName || settings.organisation || "OspreyFlow") + " \u2013 GOV.UK";

  function mount() {
    var body = document.body;
    var main = document.querySelector("main") || document.getElementById("kc-form-login");
    if (main && !main.id) main.id = "main-content";
    if (main) main.setAttribute("tabindex", "-1");

    var top = document.createElement("div");
    top.className = "osprey-govuk-top";
    var skip = document.createElement("a");
    skip.className = "govuk-skip-link";
    skip.setAttribute("data-module", "govuk-skip-link");
    skip.setAttribute("href", "#" + (main ? main.id : "main-content"));
    skip.textContent = "Skip to main content";
    top.appendChild(skip);

    // N9: the protective marking strip, the first layer of the frame after the skip link; text, never markup. None told, none drawn.
    if (typeof settings.marking === "string" && settings.marking.trim()) {
      var strip = document.createElement("div");
      strip.className = "osprey-marking";
      strip.setAttribute("role", "region");
      strip.setAttribute("aria-label", "Protective marking");
      strip.textContent = settings.marking;
      top.appendChild(strip);
    }

    var header = fragment(HEADER);
    while (header.firstChild) top.appendChild(header.firstChild);

    // N9: the grey service band, under the black bar: the service's name as text, in the window's width container. Without a service
    // name there is no band (the black bar already says the organisation's).
    if (typeof settings.serviceName === "string" && settings.serviceName.trim()) {
      var band = document.createElement("div");
      band.className = "osprey-service-band";
      var bandWidth = document.createElement("div");
      bandWidth.className = "govuk-width-container";
      var bandName = document.createElement("span");
      bandName.className = "osprey-service-band__name";
      bandName.textContent = settings.serviceName;
      bandWidth.appendChild(bandName);
      band.appendChild(bandWidth);
      top.appendChild(band);
    }

    // The phase banner: ADR-132 Amendment 7 and, since N9, the pages' frame's composition: under a phase, the tag, "This is a new
    // service." and then the deployment's own words; with no phase, those words alone. Set as text, never as markup.
    var phased = settings.phase === "alpha" || settings.phase === "beta";
    var own = typeof settings.bannerText === "string" && settings.bannerText.trim() ? settings.bannerText : null;
    if (phased || own) {
      var banner = document.createElement("div");
      banner.className = "govuk-phase-banner govuk-width-container";
      banner.setAttribute("role", "region");
      banner.setAttribute("aria-label", "Service phase");
      var content = document.createElement("p");
      content.className = "govuk-phase-banner__content";
      if (phased) {
        var tag = document.createElement("strong");
        tag.className = "govuk-tag govuk-phase-banner__content__tag";
        tag.textContent = settings.phase === "alpha" ? "Alpha" : "Beta";
        content.appendChild(tag);
      }
      var words = document.createElement("span");
      words.className = "govuk-phase-banner__text";
      // As the pages' frame says it: under a phase, "This is a new service." and then the deployment's own words (N9).
      words.textContent = phased ? "This is a new service." + (own ? " " + own : "") : own;
      content.appendChild(words);
      banner.appendChild(content);
      top.appendChild(banner);
    }
    var host = window.location.hostname.toLowerCase();
    // ADR-152 decision 14, invariant I9: the crown and the GOV.UK logotype need the identity switch
    // (`appearance.govuk_identity`, off by default) as well as, for the crown, a gov.uk address.
    // The harness writes the switch into the settings every time (true or false). Fail closed (the owner's ruling of
    // 23 November 2026): a settings object with no key, or any value but a real true, is off. A deployment made before the
    // switch existed draws no GOV.UK identity until its theme is next written (a refresh or an apply writes it).
    var identity = settings.govukIdentity === true;
    var onGovUk = identity && (host === "gov.uk" || host.slice(-7) === ".gov.uk");
    if (!identity) {
      // Off: no logotype and no crown; the organisation's (or the service's) name, as text, and the service's after it, in the logo's
      // place, as `GovukHeader.tsx` draws it with `identity` false.
      var logoLink = top.querySelector(".govuk-header__homepage-link");
      if (logoLink) {
        var nameplate = document.createElement("span");
        nameplate.className = "govuk-header__homepage-link govuk-header__organisation-name";
        var organisationName = settings.organisation || settings.serviceName || "OspreyFlow";
        nameplate.textContent = organisationName;
        // N9: the organisation's initials in a box beside its name, as the pages' frame draws them, hidden from a screen reader (the name is the
        // text beside them). The first letters of the first two words that are not small joining words, as `initialsOf` in the pages' frame.
        if (settings.organisation) {
          var minor = { of: 1, the: 1, and: 1, for: 1, "&": 1 };
          var letters = organisationName
            .split(/\s+/)
            .filter(function (word) { return word !== "" && !minor[word.toLowerCase()]; })
            .slice(0, 2)
            .map(function (word) { return word.charAt(0).toLocaleUpperCase("en-GB"); })
            .join("");
          if (letters) {
            var initials = document.createElement("span");
            initials.className = "osprey-header-initials";
            initials.setAttribute("aria-hidden", "true");
            initials.textContent = letters;
            nameplate.insertBefore(initials, nameplate.firstChild);
          }
        }
        logoLink.parentNode.replaceChild(nameplate, logoLink);
        // ADR-152 decision 14: the department's name "with the service name"; one name is drawn once.
        if (settings.organisation && settings.serviceName && settings.serviceName !== settings.organisation) {
          var service = document.createElement("span");
          service.className = "govuk-header__service-name";
          service.textContent = settings.serviceName;
          nameplate.parentNode.insertBefore(service, nameplate.nextSibling);
        }
      }
    }
    // ADR-132 Amendment 8 (the owner's ruling of 13 November 2026): off gov.uk the header draws no crown,
    // as the footer draws none (Amendment 7); the GOV.UK word mark stays, cropped to it. On gov.uk, as it was.
    if (identity && !onGovUk) {
      var logotype = top.querySelector(".govuk-header__logotype");
      var crown = logotype && logotype.querySelector("g");
      if (crown) {
        crown.parentNode.removeChild(crown);
        logotype.setAttribute("viewBox", "70 0 254 60");
        logotype.setAttribute("width", "127");
      }
    }
    body.insertBefore(top, body.firstChild);

    var footer = fragment(FOOTER);
    // ADR-132 Amendment 7 (the owner's ruling of 13 November 2026): off gov.uk, nothing of the Crown:
    // no crown, no Open Government Licence line and no Crown copyright. On gov.uk, as it was.
    if (!onGovUk) {
      var crownly = footer.querySelectorAll(
        ".govuk-footer__crown, .govuk-footer__licence-logo, .govuk-footer__licence-description"
      );
      for (var c = 0; c < crownly.length; c++) crownly[c].parentNode.removeChild(crownly[c]);
      var copyright = footer.querySelector(".govuk-footer__copyright-logo");
      if (copyright) {
        var item = copyright.closest(".govuk-footer__meta-item") || copyright;
        item.parentNode.removeChild(item);
      }
    }
    var links = footer.querySelectorAll("a[href]");
    for (var i = 0; i < links.length; i++) onGlass(links[i]);
    if (settings.organisation) {
      var list = footer.querySelector(".govuk-footer__inline-list");
      var run = document.createElement("p");
      run.className = "govuk-body-s";
      run.textContent = "Run by " + settings.organisation;
      if (list && list.parentNode) list.parentNode.insertBefore(run, list.nextSibling);
    }
    while (footer.firstChild) body.appendChild(footer.firstChild);
  }

  if (document.body) mount();
  else document.addEventListener("DOMContentLoaded", mount);
})();

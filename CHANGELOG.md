# Changelog

## 0.3.0 — 2026-12-17

**The pen in the host's own control.** `redpen_rail` takes `pill: false`, `stay_on: true`, `list: true` and `ignore:`. Any element with `data-redpen-toggle` turns the pen on and off, `data-redpen-finish` puts it down, and `data-redpen-compose` opens the composer on an element. With none of them, the pen looks and behaves as it did.

**Notes in a list.** With `list: true`, open notes are a panel beside the page, and one sheet at the bottom of a phone, so nothing covers the thing being judged or the box being typed in. Clicking a note points at its element.

**A half-typed note is never lost.** Picking another element used to empty the composer, and so did turning the pen on again, a repaint of the notes, and a reload. The text now stays until it is saved or cancelled. Found in a review of Curated Connections' landing pages, where the page reloads itself when a rewrite lands.

**Upgrading:** nothing to migrate from 0.2.0. A host that copied the views with `redpen:views` keeps working, and gets the new options by copying `_rail.html.erb` and `_standalone.html.erb` again.

## 0.2.0 — 2026-11-23

**Notes on pages that route in the fragment.** A slide deck at `/deck/#/tcp/4` is many pages on one path, and the server never sees which: every note on it was stored against `/deck/`, and every slide showed every pin. The pen now sends the fragment with the note (`redpen_notes.fragment`, null for ordinary pages) and pins a note only while the page is at it. A fragment that names an element (`#footnotes`) is a scroll position and is not recorded. Pins are re-measured when the fragment changes, including by `history.replaceState`, and again when an entrance animation ends. `Note#location` is the path with its fragment, for hosts that link back to a note. Found on nityesh.com's explorables.

**Pins on pages that draw themselves late.** A note whose element was not on the page yet when the notes loaded sat in "Element gone" until the window was resized, and the next `pin()` then dropped it from the page altogether. Orphans are now sorted afresh on every `pin()`, and while a note is waiting for its element the page's own redraws pin again.

**Upgrading:** `bin/rails redpen:install:migrations && bin/rails db:migrate`. A host that copied the views with `redpen:views` should add the hidden `fragment` field to `_form.html.erb` and `data-note-fragment` to `_note.html.erb`; without them the pen behaves as it did in 0.1.

## 0.1.2 — 2026-09-18

**Security.** `NotesController` asked `Redpen.annotatable` about `params[:path]` whenever the query named one, while `create` wrote the note to `note[path]` and `destroy` removed whatever note the id named. A signed-in author allowed on any one page could therefore add a note to, or delete a note from, a page they may not pen, by naming their own page in the query. The gate now asks about the page the request actually touches: the query's path for the index, the note's own path for create and destroy. Resolving and reopening were never affected. Found reviewing Curated Connections' landing pages.

## 0.1.1 — 2026-09-16

Helpers register in `to_prepare` instead of an engine initializer. A host that loads `ActionController::Base` during boot (Curated Connections requires a lib from `application.rb` that does) fired the `on_load` hook before the autoloader existed, and `Redpen::RailHelper` failed to resolve. Found on the first day of the second host.

## 0.1.0 — 2026-09-16

First extraction, from nityesh.com. Notes pinned to elements by path + CSS selector, a pen UI as one Stimulus controller, resolve/reopen as a resolution resource, `redpen_rail` and `redpen_inject` helpers, `redpen:install` and `redpen:views` generators. Sprockets and Propshaft, import maps only.

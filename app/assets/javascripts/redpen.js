// The red pen, in one module. Pulled in by the rail alone, so a page without the rail never
// asks for it. Imports Turbo because on a verbatim document the host's own entry never runs;
// on a page that already has Turbo the import map hands back the same module.
//
// The controller knows nothing about notes: it pins whatever carries a data-note-selector,
// captures a clicked element into two hidden fields, and submits a form. Everything the
// server needs travels in the form; everything the page needs to show comes back as HTML.
// Pin coordinates are never stored. They're measured from the element on every pin().
//
// A page that routes in its fragment (a slide deck at #/tcp/4) is many pages on one path.
// A note taken there carries the fragment, and is pinned only while the page is at it.
//
// A host can hold the pen itself. Any element with data-redpen-toggle turns it on and off,
// any element with data-redpen-compose="#selector" opens the composer on that element, and
// any element with data-redpen-finish puts the pen down on its way to doing its own work.
// They work wherever they are on the page and however often the host re-renders them.
import "@hotwired/turbo-rails"
import { Application, Controller } from "@hotwired/stimulus"

class RedpenController extends Controller {
  static targets = [ "toggle", "toggleLabel", "highlight", "layer", "notes", "note", "orphans",
                     "composer", "composerTarget", "selector", "snippet", "fragment", "body" ]

  // stayOn: the pen survives a click, until it's turned off. list: notes are a panel beside
  // the page (a sheet at the bottom of a phone) instead of pins. ignore: a selector for the
  // host's own chrome, which the pen never picks.
  static values = { stayOn: Boolean, list: Boolean, ignore: String }

  connect() {
    this.hover = this.hover.bind(this)
    this.capture = this.capture.bind(this)
    this.control = this.control.bind(this)
    this.measure = this.measure.bind(this)
    // history.replaceState moves the fragment without an event, but a router that calls it
    // has just redrawn the page, so the redraw is the event. A redraw is also when an
    // element that wasn't there yet arrives: a page that draws itself after the notes load.
    this.pinnedAt = this.fragment
    this.redraws = new MutationObserver(records => {
      this.reflect()
      if (this.stale && this.redrawn(records)) this.pin()
    })
    this.redraws.observe(document.body, { childList: true, subtree: true })
    this.reflows = new ResizeObserver(this.measure)
    this.reflows.observe(document.body)
    document.addEventListener("click", this.control, true)
    window.addEventListener("scroll", this.measure, { passive: true })
    window.addEventListener("resize", this.measure)
    window.visualViewport?.addEventListener("resize", this.measure)
    this.element.addEventListener("turbo:frame-load", () => this.loaded())
    this.element.addEventListener("input", event => { if (event.target === this.bodyTarget) this.remember() })
    this.element.addEventListener("turbo:submit-start", event => { if (event.target === this.composerTarget) this.save() })
    this.element.addEventListener("turbo:submit-end", event => this.saved(event))
  }

  disconnect() {
    this.redraws.disconnect()
    this.reflows.disconnect()
    document.removeEventListener("click", this.control, true)
    window.removeEventListener("scroll", this.measure)
    window.removeEventListener("resize", this.measure)
    window.visualViewport?.removeEventListener("resize", this.measure)
    this.deactivate()
  }

  loaded() {
    this.reflect()
    this.restore()
    this.waiting?.()
    this.waiting = null
  }

  // ---- pins -------------------------------------------------------------------------

  pin() {
    if (!this.hasLayerTarget) return
    if (this.listValue) return
    this.layerTarget.querySelectorAll(".redpen-pin").forEach(pin => pin.remove())
    const orphanList = this.orphansTarget.querySelector("ol")

    // Every note is sorted afresh, the orphans of the last pin() included: an element
    // that was gone may be back. In the order they were written, which their ids keep.
    this.pinnedAt = this.fragment
    let number = 0
    for (const note of this.noteTargets.sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }))) {
      if (!this.here(note)) { this.notesTarget.appendChild(note); note.removeAttribute("data-open"); continue }
      const element = this.resolve(note.dataset.noteSelector, note.dataset.noteSnippet)
      note.querySelector(".redpen-note__number").textContent = ++number
      if (element) {
        this.notesTarget.appendChild(note)
        this.layerTarget.appendChild(this.pinFor(note, element, number))
      } else {
        orphanList.appendChild(note)
      }
    }
    this.orphansTarget.toggleAttribute("data-populated", orphanList.children.length > 0)
  }

  pinFor(note, element, number) {
    const pin = document.createElement("button")
    pin.type = "button"
    pin.className = "redpen-pin"
    pin.textContent = number
    pin.title = note.querySelector(".redpen-note__body").textContent
    if (note.classList.contains("redpen-note--resolved")) pin.classList.add("redpen-pin--resolved")
    const { x, y } = this.documentPoint(element.getBoundingClientRect())
    pin.style.left = `${x - 12}px`
    pin.style.top = `${y - 12}px`
    pin.addEventListener("click", event => { event.stopPropagation(); this.open(note, pin) })
    return pin
  }

  // The pins are out of date when the page has moved to another fragment, or when a note
  // is waiting for its element.
  get stale() {
    return this.fragment !== this.pinnedAt || this.orphansTarget.hasAttribute("data-populated")
  }

  // The page's own redraws, not ours: pin() moves notes and pins about inside the frame.
  redrawn(records) {
    return records.some(record => !this.element.contains(record.target))
  }

  // A note with no fragment belongs to the whole path; one with a fragment, to that view of it.
  here(note) {
    return !note.dataset.noteFragment || note.dataset.noteFragment === this.fragment
  }

  // The selector first. When the page has been rewritten under the note, the snippet:
  // the same kind of element whose text still starts the way it did.
  resolve(selector, snippet) {
    try { const element = document.querySelector(selector); if (element) return element } catch {}
    if (!snippet || snippet.length < 12) return null
    const tag = selector.split(">").pop().trim().split(":")[0]
    const candidates = document.querySelectorAll(tag.startsWith("#") ? "*" : tag)
    let match = null
    for (const element of candidates) {
      if (element.closest(".redpen") || !this.textOf(element).startsWith(snippet)) continue
      if (!match || element.textContent.length < match.textContent.length) match = element
    }
    return match
  }

  open(note, anchor) {
    this.close()
    const rect = anchor.getBoundingClientRect()
    this.place(note, rect.right + 8, rect.top)
  }

  // A note in the list, pointing at its element.
  show(event) {
    if (!this.listValue) return
    const { noteSelector, noteSnippet } = event.currentTarget.dataset
    const element = this.resolve(noteSelector, noteSnippet)
    if (!element || this.composing) return
    this.mark(element)
    element.scrollIntoView({ block: "center", behavior: "smooth" })
  }

  // ---- pen mode ---------------------------------------------------------------------

  toggle() {
    this.active ? this.finish() : this.activate()
  }

  get active() {
    return this.element.hasAttribute("data-redpen-active")
  }

  activate() {
    if (!this.unsaved) this.close()
    this.element.setAttribute("data-redpen-active", "")
    this.reflect()
    document.addEventListener("pointermove", this.hover, true)
    document.addEventListener("click", this.capture, true)
  }

  deactivate() {
    this.element.removeAttribute("data-redpen-active")
    if (!this.composing || !this.listValue) this.unmark()
    this.reflect()
    document.removeEventListener("pointermove", this.hover, true)
    document.removeEventListener("click", this.capture, true)
  }

  // Turned off by hand. A half-typed note stays open.
  finish() {
    this.deactivate()
    if (!this.unsaved) this.close()
  }

  // The host's controls, wherever they are. Heard on the way down, before the pen and
  // before anything the host has on them.
  control(event) {
    if (event.target.closest?.("[data-redpen-finish]")) { this.finish(); return }
    const control = event.target.closest?.("[data-redpen-toggle], [data-redpen-compose]")
    if (!control) return
    event.preventDefault()
    control.hasAttribute("data-redpen-toggle") ? this.toggle() : this.composeFrom(control)
  }

  // Whether the pen is on, written where a host's stylesheet and a screen reader find it.
  // The controls may have been re-rendered since, so this runs on every redraw.
  reflect() {
    document.documentElement.toggleAttribute("data-redpen-active", this.active)
    if (this.hasToggleLabelTarget) {
      const label = this.active ? "Click an element" : "Red pen"
      if (this.toggleLabelTarget.textContent !== label) this.toggleLabelTarget.textContent = label
    }
    for (const toggle of document.querySelectorAll("[data-redpen-toggle]")) toggle.setAttribute("aria-pressed", this.active)
  }

  hover(event) {
    if (this.listValue && this.composing) return
    const element = this.targetOf(event)
    element ? this.mark(element) : this.unmark()
  }

  mark(element) {
    if (!this.hasHighlightTarget) return
    this.marked = element
    this.highlightTarget.setAttribute("data-visible", "")
    this.measure()
  }

  unmark() {
    this.marked = null
    if (this.hasHighlightTarget) this.highlightTarget.removeAttribute("data-visible")
  }

  // The highlight follows its element, and the sheet stays above the phone's keyboard.
  measure() {
    if (this.marked && this.hasHighlightTarget) {
      const rect = this.marked.getBoundingClientRect()
      Object.assign(this.highlightTarget.style, {
        left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px`
      })
    }
    const viewport = window.visualViewport
    if (this.listValue && viewport && viewport.scale === 1) {
      const keyboard = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)
      this.element.style.setProperty("--rp-keyboard", `${Math.round(keyboard)}px`)
    }
  }

  capture(event) {
    const element = this.targetOf(event)
    if (!element) return
    event.preventDefault()
    event.stopPropagation()
    if (!this.stayOnValue) this.deactivate()

    const snippet = this.textOf(element).slice(0, 120)
    this.whenLoaded(() => {
      this.compose({ selector: this.cssPath(element), snippet, fragment: this.fragment, element },
                   { x: event.clientX + 12, y: event.clientY + 12 })
      this.bodyTarget.focus()
    })
  }

  // Opens the composer on an element. What was typed and not saved is still in it: a
  // second click corrects where the note points, and never empties it.
  compose({ selector, snippet = "", fragment = "", element }, { x, y }) {
    this.close()
    this.selectorTarget.value = selector
    this.snippetTarget.value = snippet
    if (this.hasFragmentTarget) this.fragmentTarget.value = fragment
    this.composerTargetTarget.textContent = snippet || (element ? `<${element.tagName.toLowerCase()}>` : selector)
    this.place(this.composerTarget, x, y)
    if (this.listValue && element) { this.mark(element); this.uncover(element) }
    this.remember()
  }

  composeFrom({ dataset }) {
    this.whenLoaded(() => {
      const element = this.resolve(dataset.redpenCompose, dataset.redpenSnippet)
      if (!this.unsaved) this.bodyTarget.value = dataset.redpenBody || ""
      this.compose({ selector: dataset.redpenCompose, snippet: dataset.redpenSnippet, element }, this.beside(element))
      this.bodyTarget.focus()
      this.bodyTarget.setSelectionRange(this.bodyTarget.value.length, this.bodyTarget.value.length)
    })
  }

  // The host's controls are on the page before the notes and the composer have arrived.
  whenLoaded(compose) {
    this.hasComposerTarget ? compose() : this.waiting = compose
  }

  beside(element) {
    const rect = element?.getBoundingClientRect()
    return { x: rect ? rect.left + 12 : 8, y: rect ? rect.top + 12 : 8 }
  }

  // On a phone the sheet covers the bottom of the page, and what's being talked about
  // must not be under it.
  uncover(element) {
    const sheet = this.layerTarget.getBoundingClientRect()
    if (sheet.left > 0) return
    const { top, bottom } = element.getBoundingClientRect()
    const overlap = bottom + 16 - sheet.top
    if (overlap > 0) window.scrollBy({ top: Math.min(overlap, Math.max(0, top - 80)) })
  }

  // The page's own elements only, never our UI. The body counts: a note on the body is
  // a note on the whole page ("add a testimonials section").
  targetOf(event) {
    const element = event.target
    if (!(element instanceof Element)) return null
    if (element.closest(".redpen, [data-redpen-toggle], [data-redpen-finish], [data-redpen-compose]")) return null
    if (this.ignoreValue && element.closest(this.ignoreValue)) return null
    if (element === document.documentElement) return null
    return element
  }

  submit(event) {
    event.preventDefault()
    this.composerTarget.requestSubmit()
  }

  // Called as an action it is Cancel, which throws the text away. Called from here it
  // only puts things out of sight.
  close(event) {
    if (event && this.hasBodyTarget) { this.bodyTarget.value = ""; this.forget() }
    for (const open of this.element.querySelectorAll("[data-open]")) open.removeAttribute("data-open")
    this.unmark()
  }

  stop(event) {
    event.stopPropagation()
  }

  keydown(event) {
    if (event.key === "Escape") { this.deactivate(); this.close() }
  }

  // ---- a half-typed note ------------------------------------------------------------

  // Kept in the tab until it's saved or cancelled, so it survives the frame repainting
  // under it, a reload, and a page rewritten by someone else.

  get composing() {
    return this.hasComposerTarget && this.composerTarget.hasAttribute("data-open")
  }

  get unsaved() {
    return this.hasBodyTarget && this.bodyTarget.value.trim() !== ""
  }

  remember() {
    if (this.saving) return
    if (!this.unsaved) { this.forget(); return }
    const draft = {
      selector: this.selectorTarget.value, snippet: this.snippetTarget.value,
      fragment: this.hasFragmentTarget ? this.fragmentTarget.value : "", body: this.bodyTarget.value
    }
    try { sessionStorage.setItem(this.draftKey, JSON.stringify(draft)) } catch {}
  }

  forget() {
    try { sessionStorage.removeItem(this.draftKey) } catch {}
  }

  restore() {
    this.saving = false
    if (!this.hasComposerTarget || this.composing) return
    let draft = null
    try { draft = JSON.parse(sessionStorage.getItem(this.draftKey)) } catch {}
    if (!draft) return
    const element = this.resolve(draft.selector, draft.snippet)
    this.bodyTarget.value = draft.body
    this.compose({ ...draft, element }, this.beside(element))
  }

  save() {
    this.saving = true
    this.forget()
  }

  saved(event) {
    if (event.target !== this.composerTarget || event.detail.success) return
    this.saving = false
    this.remember()
  }

  get draftKey() {
    return `redpen:draft:${location.pathname}`
  }

  // ---- geometry ---------------------------------------------------------------------

  // Viewport point → coordinates inside the layer, whatever positions the layer.
  documentPoint({ left, top }) {
    const origin = this.layerTarget.getBoundingClientRect()
    return { x: left - origin.left, y: top - origin.top }
  }

  place(box, clientX, clientY) {
    box.setAttribute("data-open", "")
    if (this.listValue) return
    const width = box.offsetWidth, height = box.offsetHeight
    const clientLeft = Math.max(8, Math.min(clientX, window.innerWidth - width - 8))
    const clientTop = Math.max(8, Math.min(clientY, window.innerHeight - height - 8))
    const { x, y } = this.documentPoint({ left: clientLeft, top: clientTop })
    box.style.left = `${x}px`
    box.style.top = `${y}px`
  }

  // ---- fragment ---------------------------------------------------------------------

  // A fragment that names an element is a scroll position on the one page: no part of
  // where a note is. A fragment that names nothing is the page's own router: #/tcp/4.
  get fragment() {
    const hash = location.hash
    if (hash.length < 2) return ""
    try { if (document.getElementById(decodeURIComponent(hash.slice(1)))) return "" } catch {}
    return hash
  }

  // ---- text and selector ------------------------------------------------------------

  textOf(element) {
    return (element.textContent || "").replace(/\s+/g, " ").trim()
  }

  // Up from the element to the nearest id, or to the body. An id short-circuits the
  // chain, which is what lets a pin survive a rewrite of everything around it.
  cssPath(element) {
    const parts = []
    let node = element
    while (node && node.nodeType === 1 && node !== document.body && node !== document.documentElement) {
      if (node.id) { parts.unshift(`#${CSS.escape(node.id)}`); break }
      const siblings = Array.from(node.parentNode?.children || []).filter(sibling => sibling.tagName === node.tagName)
      const index = siblings.indexOf(node) + 1
      parts.unshift(`${node.tagName.toLowerCase()}:nth-of-type(${index})`)
      node = node.parentNode
    }
    if (!parts.length || !parts[0].startsWith("#")) parts.unshift("body")
    return parts.join(" > ")
  }
}

// The pen's own Stimulus application. A host's application, if any, ignores the
// "redpen" identifier the way this one ignores the host's.
Application.start().register("redpen", RedpenController)

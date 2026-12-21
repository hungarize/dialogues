/* assets/exercise-render-fetch.js - Hungarize dialogue-engine renderer (v4)
 *
 * Loaded only by the shared engine page (comprehension.html at the repo
 * root). Reads the ?dialogue=<slug> query parameter, fetches
 * data/<slug>.json (same origin, relative to the engine page), and builds
 * the whole exercise DOM in the browser.
 *
 * This file owns the DOM contract that assets/exercise-style.css and
 * assets/exercise-script.js both depend on: the classes answer-input,
 * answer-select, answer-wrapper, info-btn, dialogue-line, word-item and
 * word-term, the form id exerciseForm, the mount point #exercise-root, and a
 * global `answers` object keyed by the data-id values assigned here in
 * document order. Renaming any of those means updating the stylesheet and the
 * runtime script in the same change.
 *
 * exercise-script.js is deliberately never included as a static <script> tag
 * on the engine page: this file injects it only AFTER the fetched exercise has
 * finished rendering, so its answer-checking and self-check logic always finds
 * a populated DOM.
 *
 * Answer fields are intentionally NOT length-capped. An earlier version set
 * maxLength on them, which silently made any answer longer than the cap
 * impossible to type - a real hazard in Hungarian, where kajszibarack (12
 * characters) and szovegertes (11) are ordinary words.
 */
(function () {
	var root = document.getElementById("exercise-root")
	if (!root) return

	var slug = new URLSearchParams(location.search).get("dialogue")
	if (!slug) {
		root.textContent = "No dialogue specified - use ?dialogue=<name> in the URL."
		return
	}

	// The Hungarize apps keep track of finished exercises themselves and call this
	// (also before the exercise has been drawn): the gap-fill then simply stays open.
	var appSaysDone = false
	window.__hzMarkDone = function () {
		appSaysDone = true
		var wrap = document.querySelector(".gapfill-hidden")
		if (!wrap) return
		var body = wrap.querySelector(".gapfill-body")
		var btn = wrap.querySelector(".gapfill-btn")
		body.removeAttribute("inert")
		body.removeAttribute("aria-hidden")
		wrap.classList.remove("gapfill-hidden")
		if (btn) btn.remove()
	}

	fetch("data/" + slug + ".json")
		.then(function (res) {
			if (!res.ok) throw new Error("HTTP " + res.status)
			return res.json()
		})
		.then(function (data) {
			render(data)
			loadRuntime()
		})
		.catch(function (err) {
			root.textContent = "Couldn't load this exercise (" + slug + "): No exercise found at this URL. Recently uploaded exercises can take a few minutes to become available. - " + err.message
			console.error("[engine] ERROR: " + err.message)
		})

	function loadRuntime() {
		var s = document.createElement("script")
		s.src = "assets/exercise-script.js?v=20261221"
		document.body.appendChild(s)
	}

	var ACCENTS = {
		"\u00e1": "a", "\u00e9": "e", "\u00ed": "i", "\u00f3": "o",
		"\u00f6": "o", "\u0151": "o", "\u00fa": "u", "\u00fc": "u", "\u0171": "u"
	}
	function stripAccents(s) {
		return s.replace(/[\u00e1\u00e9\u00ed\u00f3\u00f6\u0151\u00fa\u00fc\u0171]/g, function (c) {
			return ACCENTS[c]
		})
	}
	function variants(word) {
		var lower = String(word).toLowerCase()
		var bare = stripAccents(lower)
		return bare === lower ? [lower] : [lower, bare]
	}

	function h(tag, cls, text) {
		var n = document.createElement(tag)
		if (cls) n.className = cls
		if (text != null) n.textContent = text
		return n
	}
	function text(s) {
		return document.createTextNode(s)
	}

	function render(data) {
		var answers = {}
		var nextId = 1

		function field(kind, answerList, display) {
			var id = String(nextId++)
			answers[id] = answerList
			var wrap = h("div", "answer-wrapper")
			var input
			if (kind === "select") {
				input = h("select", "answer-select")
				;[["", "?"], ["igaz", "Igaz"], ["hamis", "Hamis"]].forEach(function (o) {
					var opt = document.createElement("option")
					opt.value = o[0]
					opt.textContent = o[1]
					input.appendChild(opt)
				})
			} else {
				input = h("input", "answer-input")
				input.type = "text"
				input.placeholder = "..."
			}
			input.setAttribute("data-id", id)
			var btn = h("button", "info-btn", "?")
			btn.type = "button"
			btn.setAttribute("data-answer", display)
			wrap.appendChild(input)
			wrap.appendChild(btn)
			return wrap
		}

		function appendMarked(row, str, plainClass) {
			String(str).split(/\[\[(.+?)\]\]/).forEach(function (part, i) {
				if (i % 2 === 1) {
					row.appendChild(field("input", variants(part), part))
				} else if (part) {
					row.appendChild(plainClass ? h("span", plainClass, part) : text(part))
				}
			})
		}

		// An exercise counts as done when the app says so (?done=1 on the
		// address) or when this browser saw it finished before.
		function isDone() {
			if (appSaysDone) return true
			try {
				if (new URLSearchParams(location.search).get("done") === "1") return true
				return localStorage.getItem("hz-exercise-done:" + slug) === "1"
			} catch (e) { return false }
		}

		// Opens the gap-fill gradually: the blur melts away while the area
		// grows to its full height, then the button fades out.
		function revealGapfill(wrap, body, btn) {
			btn.disabled = true
			body.removeAttribute("inert")
			body.removeAttribute("aria-hidden")
			var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches
			if (reduce) {
				wrap.classList.remove("gapfill-hidden")
				btn.remove()
				return
			}
			var from = body.getBoundingClientRect().height
			var to = body.scrollHeight
			body.style.maxHeight = from + "px"
			body.getBoundingClientRect() // lock in the starting height
			wrap.classList.add("gapfill-opening")
			wrap.classList.remove("gapfill-hidden")
			body.style.maxHeight = to + "px"
			var finished = false
			function finish() {
				if (finished) return
				finished = true
				body.style.maxHeight = ""
				wrap.classList.remove("gapfill-opening")
				btn.remove()
			}
			body.addEventListener("transitionend", function (ev) {
				if (ev.target === body && ev.propertyName === "max-height") finish()
			})
			setTimeout(finish, 1300)
		}

		function section(title) {
			var s = h("div", "section")
			s.appendChild(h("div", "section-title", title))
			return s
		}

		var container = h("div", "container")

		var logo = h("div", "logo")
		var img = document.createElement("img")
		img.src = "assets/hungarize-logo-small.png"
		img.alt = "Hungarize Logo"
		logo.appendChild(img)
		container.appendChild(logo)

		container.appendChild(h("div", "title", data.title))

		var form = document.createElement("form")
		form.id = "exerciseForm"

		var tfSection = section("Igaz vagy hamis? \u2756 True or false?")
		;(data.trueFalse || []).forEach(function (st, i) {
			var row = h("div", "statement")
			row.appendChild(h("span", "statement-num", i + 1 + "."))
			row.appendChild(text(" " + st.text + " "))
			var ans = String(st.answer).toLowerCase()
			row.appendChild(field("select", [ans], ans === "igaz" ? "Igaz" : "Hamis"))
			tfSection.appendChild(row)
		})
		form.appendChild(tfSection)

		var dlgSection = section("Dial\u00f3gus \u2756 Dialogue")
		;(data.dialogue || []).forEach(function (line) {
			var row = h("div", "dialogue-line")
			row.appendChild(h("span", "dialogue-dash", "-"))
			row.appendChild(text(" "))
			appendMarked(row, line, null)
			dlgSection.appendChild(row)
		})

		var wlSection = section("Szavak \u00e9s kifejez\u00e9sek \u2756 Words and expressions")
		// One soft card, two aligned columns: the Hungarian (bold, with its gap when blanked)
		// and the meaning (soft). The class names hz-wordcard / hz-row / hz-t / hz-g are the
		// ones the Hungarize apps' own look already styles, so the apps keep their look.
		var wordCard = h("div", "hz-wordcard")
		;(data.words || []).forEach(function (w) {
			var row = h("div", "word-item hz-row")
			var term = String(w.term)
			var t = h("span", "hz-t")
			if (w.blank) {
				var marked = /\[\[.+?\]\]/.test(term) ? term : "[[" + term + "]]"
				appendMarked(t, marked, "word-term")
			} else {
				t.appendChild(h("span", "word-term", term.replace(/\[\[|\]\]/g, "")))
			}
			row.appendChild(t)
			row.appendChild(h("span", "hz-g", w.gloss))
			wordCard.appendChild(row)
		})
		wlSection.appendChild(wordCard)

		var group = h("div", "button-group")
		var checkBtn = h("button", "check-btn", "Check Answers")
		checkBtn.type = "button"
		checkBtn.setAttribute("onclick", "checkAnswers()")
		group.appendChild(checkBtn)
		// The gap-fill part (dialogue + word list) stays tucked away, blurred,
		// until the student asks for it - unless this exercise is already done.
		var gapBody = h("div", "gapfill-body")
		var gapInner = h("div", "gapfill-inner")
		gapInner.appendChild(dlgSection)
		gapInner.appendChild(wlSection)
		gapInner.appendChild(group)
		gapBody.appendChild(gapInner)
		var gapfill = h("div", "gapfill")
		gapfill.appendChild(gapBody)
		if (!isDone()) {
			gapfill.classList.add("gapfill-hidden")
			gapBody.setAttribute("inert", "")
			gapBody.setAttribute("aria-hidden", "true")
			var reveal = h("button", "gapfill-btn", "Check and show gap-fill exercise")
			reveal.type = "button"
			reveal.addEventListener("click", function () {
				// Same check as the real button, then the gap-fill opens whatever the result.
				if (typeof window.checkAnswers === "function") window.checkAnswers()
				revealGapfill(gapfill, gapBody, reveal)
			})
			gapfill.appendChild(reveal)
		}
		form.appendChild(gapfill)

		container.appendChild(form)

		var credit = h("div", "credit")
		credit.appendChild(text("Created by "))
		credit.appendChild(h("span", "credit-bold", "Hungarize"))
		credit.appendChild(document.createElement("br"))
		credit.appendChild(text("hungarize.com"))
		container.appendChild(credit)

		root.replaceWith(container)
		window.answers = answers
	}
})()

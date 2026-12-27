// Replays the answers recorded in answers.js (DEMO, written by scripts/record_demo.py).
// Nothing is sent anywhere. Text only ever goes on the page as text, never as HTML.
"use strict";

const STEP_MS = 350;
const $ = (id) => document.getElementById(id);
const money = (n) => n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const reduced = matchMedia("(prefers-reduced-motion: reduce)");

let invoice = DEMO.invoices[0];
let shown = 0; // how many lines have their answer on the page
let picks = new Map(); // line number -> the code a visitor picked, or null for "none of these"
let timer;

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  if (tag === "button") node.type = "button";
  node.append(...children);
  return node;
}

// Long codes may wrap after a hyphen.
function codeText(code) {
  const node = el("span", { className: "code" });
  code.split("-").forEach((part, i) => {
    if (i) node.append("-", el("wbr"));
    node.append(part);
  });
  return node;
}

const NOT_A_DOOR = "This line isn't for a door. The catalogue only covers internal doors so far.";

// Built only from what the service returned: it gives flags and a confidence, not a written reason.
function reasons({ answer: a, miss, expect_titles: right }) {
  const out = [];
  if (a.decision === "ASSIGN") {
    out.push(`The line fits one product, and the model's confidence was ${a.judge_confidence}.`);
  } else if (a.decision === "REVIEW") {
    if (a.missing_range) out.push("The line names a range the catalogue doesn't have, so a person should check it.");
    else if (a.judge_confidence === "NONE")
      out.push("The model wouldn't settle on one product, but the search found close ones. A person decides.");
    else out.push(`The model's confidence was only ${a.judge_confidence}, so a person decides.`);
  } else if (a.is_door === false) out.push(NOT_A_DOOR);
  else if (a.external) out.push("This is an external door. The catalogue only covers internal doors so far.");
  else if (!miss)
    out.push("The model found no product that fits, and the search found nothing close enough to offer. " +
      "Usually the line is too vague, or the product isn't in the catalogue.");
  if (a.altered)
    out.push("The door is being altered, so this is the code of the standard door it's made from.");
  if (a.code?.startsWith("DEA-"))
    out.push("This supplier publishes no codes, so the project builds one from the door's details.");
  if (miss)
    out.push(`This answer is wrong. The catalogue has doors that fit, such as "${right[0]}", so the line ` +
      "should have gone to REVIEW.");
  return out;
}

function options(line, n) {
  const pick = (code) => {
    picks.set(n, code);
    draw(n);
    $(`change-${n}`).focus();
  };
  return el("div", { className: "options" },
    ...line.answer.candidates.map((c) =>
      el("button", { onclick: () => pick(c.code) }, c.title, codeText(c.code))),
    el("button", { onclick: () => pick(null), textContent: "None of these" }));
}

function picked(line, n) {
  const code = picks.get(n);
  const title = line.answer.candidates.find((c) => c.code === code)?.title;
  const change = el("button", {
    className: "link", id: `change-${n}`, textContent: "Change",
    onclick: () => {
      picks.delete(n);
      draw(n);
      $(`item-${n}`).querySelector(".options button").focus();
    },
  });
  return el("div", {},
    code ? codeText(code) : "No code",
    el("span", { className: "small", textContent: code ? title : "You said none of the options fit." }),
    change);
}

function draw(n) {
  const line = invoice.lines[n];
  const cell = $(`item-${n}`);
  if (n >= shown) {
    cell.replaceChildren(el("span", { className: "empty", textContent: "No code yet" }));
    return;
  }
  const a = line.answer;
  const why = el("div", { className: "why", id: `why-${n}`, hidden: true },
    ...reasons(line).map((textContent) => el("p", { textContent })));
  const info = el("button", { className: "i", textContent: "i" });
  info.setAttribute("aria-label", `Why this answer for: ${line.text}`);
  info.setAttribute("aria-expanded", "false");
  info.setAttribute("aria-controls", why.id);
  info.addEventListener("click", () => {
    why.hidden = !why.hidden;
    info.setAttribute("aria-expanded", String(!why.hidden));
  });
  const head = el("div", { className: "head" },
    el("span", { className: `badge ${a.decision}`, textContent: a.decision.replace("_", " ") }));
  if (a.altered) head.append(el("span", { className: "badge NO_MATCH", textContent: "Altered" }));
  if (line.miss) head.append(el("span", { className: "badge miss", textContent: "Wrong answer" }));
  head.append(info);
  cell.replaceChildren(head);
  if (a.decision === "ASSIGN") cell.append(codeText(a.code), el("span", { className: "small", textContent: a.title }));
  if (a.decision === "REVIEW") cell.append(picks.has(n) ? picked(line, n) : options(line, n));
  cell.append(why);
  status();
}

function status() {
  if (shown < invoice.lines.length) {
    $("status").textContent = shown ? `Line ${shown} of ${invoice.lines.length}` : "";
    return;
  }
  const count = (d) => invoice.lines.filter((l) => l.answer.decision === d).length;
  const left = count("REVIEW") - picks.size;
  const parts = [`${count("ASSIGN")} coded`, `${count("NO_MATCH")} with no match`];
  if (count("REVIEW")) parts.splice(1, 0, left ? `${left} for you to review` : "all reviews done");
  $("status").textContent = parts.join(", ");
}

function next() {
  shown += 1;
  draw(shown - 1);
  if (shown < invoice.lines.length) timer = setTimeout(next, STEP_MS);
  else $("reset").hidden = false;
}

function run() {
  $("run").disabled = true;
  if (!reduced.matches) return next();
  while (shown < invoice.lines.length) next();
  clearTimeout(timer);
}

function open(chosen) {
  clearTimeout(timer);
  invoice = chosen;
  shown = 0;
  picks = new Map();
  $("run").disabled = false;
  $("reset").hidden = true;
  for (const key of ["customer", "number", "date"]) $(key).textContent = invoice[key];
  $("lines").replaceChildren(...invoice.lines.map((line, n) => {
    const cells = [["Qty", line.qty], ["Price", money(line.price)], ["Amount", money(line.qty * line.price)]];
    return el("tr", {},
      el("td", { id: `item-${n}` }),
      el("td", { textContent: line.text }),
      ...cells.map(([label, value]) => {
        const td = el("td", { className: "n", textContent: value });
        td.dataset.label = label;
        return td;
      }));
  }));
  invoice.lines.forEach((_, n) => draw(n));
  status();
  const sub = invoice.lines.reduce((sum, l) => sum + l.qty * l.price, 0);
  $("subtotal").textContent = `£${money(sub)}`;
  $("vat").textContent = `£${money(sub * 0.2)}`;
  $("total").textContent = `£${money(sub * 1.2)}`;
  for (const button of $("picker").children) button.setAttribute("aria-pressed", String(button.value === invoice.id));
}

$("picker").append(...DEMO.invoices.map((i) => el("button", { value: i.id, textContent: i.customer, onclick: () => open(i) })));
$("run").addEventListener("click", run);
$("reset").addEventListener("click", () => {
  open(invoice);
  $("run").focus();
});
open(invoice);

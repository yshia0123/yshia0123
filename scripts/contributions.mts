// Draws the contributions graph in the portfolio's style. GitHub runs this every day.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

interface ContributionDay {
  date: string;
  weekday: number;
  contributionCount: number;
}
interface Calendar {
  totalContributions: number;
  weeks: { contributionDays: ContributionDay[] }[];
}
/** One square of the graph: n contributions, in week w, drawn at x, y. */
interface Cell extends ContributionDay {
  n: number;
  w: number;
  x: number;
  y: number;
}

const user = process.env.GITHUB_REPOSITORY_OWNER;
const [out = "contributions.svg", dataFile] = process.argv.slice(2);

async function fromGitHub(): Promise<Calendar> {
  const query = `query($user:String!){user(login:$user){contributionsCollection{contributionCalendar{totalContributions weeks{contributionDays{date weekday contributionCount}}}}}}`;
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.GITHUB_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables: { user } }),
  });
  const json = await res.json();
  if (!res.ok || json.errors || !json.data?.user) throw new Error("GitHub said: " + JSON.stringify(json).slice(0, 400));
  return json.data.user.contributionsCollection.contributionCalendar;
}

const calendar: Calendar = dataFile ? JSON.parse(readFileSync(dataFile, "utf8")) : await fromGitHub();
const font = (name: string): string => readFileSync(new URL(`./fonts/${name}.woff2`, import.meta.url)).toString("base64");

const PITCH = 15.7, SIZE = 12.4, LEFT = 26, TOP = 58;
const days: Cell[] = calendar.weeks.flatMap((week, w) =>
  week.contributionDays.map((d) => ({ ...d, n: d.contributionCount, w, x: LEFT + w * PITCH, y: TOP + d.weekday * PITCH })));
const best = Math.max(0, ...days.map((d) => d.n));
const total = calendar.totalContributions;

// quiet days are dark, busier days go from deep teal to white
const shades = ["#0f5456", "#2f8a87", "#8fd3ce", "#ffffff"];
// shade by rank, so one very busy day does not make all the others look the same
const levels = [...new Set(days.map((d) => d.n).filter(Boolean))].sort((a, b) => a - b);
const color = (n: number): string => (!n ? "#1a1f25" : n === best ? shades[3] : shades[Math.floor((levels.indexOf(n) / levels.length) * 4)]);
const cells = days.map((d) => `<rect x="${d.x.toFixed(1)}" y="${d.y.toFixed(1)}" width="${SIZE}" height="${SIZE}" fill="${color(d.n)}"${d.n ? ` class="on" style="animation-delay:-${((d.w * 0.31 + d.weekday * 0.7) % 6).toFixed(1)}s"` : ""}/>`).join("");

// a red frame visits the busiest days, joined by a thin line
const top = days.filter((d) => d.n).sort((a, b) => b.n - a.n).slice(0, 5).sort((a, b) => a.w - b.w);
const FRAME = SIZE + 2 * PITCH + 4;
const at = (d: Cell): [number, number] => [Math.min(Math.max(d.x - PITCH - 2, 18), 862 - FRAME), Math.min(Math.max(d.y - PITCH - 2, TOP - 4), TOP + 7 * PITCH - FRAME)];
const step = 100 / Math.max(1, top.length);
const move = top.map((d, i) => { const [x, y] = at(d); return `${(i * step).toFixed(1)}%,${(i * step + step * 0.72).toFixed(1)}%{transform:translate(${x.toFixed(1)}px,${y.toFixed(1)}px)}`; }).join("")
  + (top.length ? `100%{transform:translate(${at(top[0]).map((v) => v.toFixed(1)).join("px,")}px)}` : "");
const line = top.length > 1 ? `<polyline points="${top.map((d) => `${(d.x + SIZE / 2).toFixed(1)},${(d.y + SIZE / 2).toFixed(1)}`).join(" ")}" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="1.2"/>` : "";
const frame = top.length ? `<g class="frame" style="transform:translate(${at(top[top.length - 1]).map((v) => v.toFixed(1)).join("px,")}px)"><rect width="${FRAME}" height="${FRAME}" fill="#e0182f" fill-opacity=".18" stroke="#e0182f" stroke-width="2"/><polygon class="open" points="${FRAME / 2},${FRAME / 2 - 9} ${FRAME / 2 + 9},${FRAME / 2} ${FRAME / 2},${FRAME / 2 + 9} ${FRAME / 2 - 9},${FRAME / 2}" fill="none" stroke="#fff" stroke-width="1.5"/><polygon class="orbit" points="${FRAME},-5 ${FRAME + 5},4 ${FRAME - 5},4" fill="#8fd3ce"/></g>` : "";
// small label with the date and count of one day
const say = (d: Cell): string =>
  `${new Date(d.date + "T00:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })}: ${d.n || "no"} contribution${d.n === 1 ? "" : "s"}`;
const tip = (d: Cell, x: number, y: number, attrs = ""): string => {
  const text = say(d), w = text.length * 6.9 + 16;
  const left = Math.min(Math.max(x, 14), 866 - w);
  return `<g ${attrs}><rect x="${left.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="25" fill="#fff"/><text x="${(left + w / 2).toFixed(1)}" y="${(y + 17).toFixed(1)}" text-anchor="middle" class="t">${text}</text></g>`;
};
// on the profile: the label travels with the red frame
const stops = top.map((d, i) => {
  const [x, y] = at(d), w = say(d).length * 6.9 + 16;
  return tip(d, x > 440 ? x - w - 8 : x + FRAME + 8, y + FRAME / 2 - 12.5, `class="stop s${i}"`);
}).join("");
const stopCss = top.map((_, i) => {
  const a = i * step, b = a + step * 0.72, pc = (v: number): string => v.toFixed(1) + "%";
  return `.s${i}{animation-name:s${i}}@keyframes s${i}{${i ? `0%,${pc(a - 0.1)}{opacity:0}` : ""}${pc(a)},${pc(b)}{opacity:1}${pc(b + 1)},100%{opacity:0}}`;
}).join("");
// opened on its own: every square shows its label on hover
const hovers = days.map((d) =>
  `<g class="h"><rect x="${(d.x - 1.6).toFixed(1)}" y="${(d.y - 1.6).toFixed(1)}" width="${PITCH}" height="${PITCH}" fill="#000" fill-opacity="0"/>${tip(d, d.x + SIZE / 2 - (say(d).length * 6.9 + 16) / 2, d.weekday < 2 ? d.y + PITCH + 3 : d.y - 31, 'class="tip"')}</g>`).join("");
const label = `${total.toLocaleString("en-US")} contribution${total === 1 ? "" : "s"} in the last year`;

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 880 190" role="img" aria-label="${label}">
<style>
@font-face{font-family:Bodoni;font-weight:400 900;src:url(data:font/woff2;base64,${font("bodoni")})}
@font-face{font-family:Instrument;font-weight:400 700;src:url(data:font/woff2;base64,${font("instrument")})}
.frame{animation:move ${Math.max(1, top.length) * 2.2}s cubic-bezier(.6,0,.2,1) infinite}
@keyframes move{${move}}
.on,.open,.orbit{transform-box:fill-box;transform-origin:center}
.on{animation:tile 6s ease-in-out infinite}@keyframes tile{0%,70%{transform:rotate(0)}85%{transform:rotate(45deg) scale(.72)}100%{transform:rotate(90deg)}}
.open{animation:open 2.2s ease-out infinite}@keyframes open{0%{transform:scale(.4) rotate(0);opacity:1}72%{transform:scale(2.6) rotate(90deg);opacity:0}100%{opacity:0}}
.orbit{animation:spin 3s linear infinite}@keyframes spin{to{transform:rotate(360deg)}}
.t{font:600 13px Instrument,Arial,sans-serif;fill:#0b0d10}
.stop{opacity:0;animation:${Math.max(1, top.length) * 2.2}s linear infinite}${stopCss}
.tip{visibility:hidden;pointer-events:none}.h:hover .tip{visibility:visible}.h:hover>rect{stroke:#e0182f;stroke-width:2}
svg:hover .auto{opacity:0}
@media(prefers-reduced-motion:reduce){.stop{animation:none}.s${top.length - 1}{opacity:1}.frame,.on,.open,.orbit{animation:none}}
</style>
<rect width="880" height="190" fill="#0b0d10"/><path d="M12 13h856M12 177h856" stroke="#30363d" stroke-width="2"/>
<text x="26" y="43" font-family="Bodoni,Didot,Georgia,serif" font-weight="600" font-size="22"><tspan fill="#e0182f">Contributions</tspan></text>
<text x="854" y="42" text-anchor="end" font-family="Instrument,Arial,sans-serif" font-weight="600" font-size="15" fill="#fff">${total.toLocaleString("en-US")} in the last year</text>
${cells}${line}<g class="auto">${frame}${stops}</g>${hovers}
</svg>`;

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, svg);
console.log(label);

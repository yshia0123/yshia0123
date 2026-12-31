// Draws the contributions graph in the portfolio's style. GitHub runs this every day.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

const user = process.env.GITHUB_REPOSITORY_OWNER;
const [out = "contributions.svg", dataFile] = process.argv.slice(2);

async function fromGitHub() {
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

const calendar = dataFile ? JSON.parse(readFileSync(dataFile, "utf8")) : await fromGitHub();
const font = (name) => readFileSync(new URL(`./fonts/${name}.woff2`, import.meta.url)).toString("base64");

const PITCH = 18.6, SIZE = 14.6, LEFT = 8, TOP = 112;
const days = calendar.weeks.flatMap((week, w) =>
  week.contributionDays.map((d) => ({ ...d, n: d.contributionCount, w, x: LEFT + w * PITCH, y: TOP + d.weekday * PITCH })));
const best = Math.max(0, ...days.map((d) => d.n));
// quiet days are near black, busy days go from deep teal to white, the busiest day is red
const color = (n) => (!n ? "#13201f" : n === best ? "#d3142a" : n > best * 0.6 ? "#ffffff" : n > best * 0.3 ? "#8fd3ce" : "#1f7376");

const cells = days.map((d) =>
  `<rect x="${d.x.toFixed(1)}" y="${d.y.toFixed(1)}" width="${SIZE}" height="${SIZE}" fill="${color(d.n)}"${d.n ? ` class="on" style="animation-delay:${(d.w * 0.02).toFixed(2)}s"` : ""}/>`).join("");

// thin measuring lines join the busiest days, like the lines on the portrait
const top = days.filter((d) => d.n).sort((a, b) => b.n - a.n).slice(0, 7).sort((a, b) => a.w - b.w);
const mid = (d) => [d.x + SIZE / 2, d.y + SIZE / 2];
const line = top.length > 1 ? `<polyline class="line" pathLength="1" points="${top.map((d) => mid(d).map((v) => v.toFixed(1)).join(",")).join(" ")}"/>` : "";
const boxes = top.map((d, i) => { const [x, y] = mid(d), s = 26 + (i % 3) * 8; return `<rect class="box" style="animation-delay:${-i * 0.6}s" x="${x - s / 2}" y="${y - s / 2}" width="${s}" height="${s}"/>`; }).join("");

const say = (date) => new Date(date + "T00:00:00Z").toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });
const plural = (n) => `${n.toLocaleString("en-US")} contribution${n === 1 ? "" : "s"}`;
const busiest = days.find((d) => best && d.n === best);
const active = days.filter((d) => d.n).length;
const total = calendar.totalContributions;
const label = `${plural(total)} in the last year${busiest ? `, busiest day ${say(busiest.date)} with ${best}` : ""}`;

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 312" role="img" aria-label="${label}">
<style>
@font-face{font-family:Bodoni;font-weight:400 900;src:url(data:font/woff2;base64,${font("bodoni")})}
@font-face{font-family:Instrument;font-weight:400 700;src:url(data:font/woff2;base64,${font("instrument")})}
text{fill:#fff}.big{font:600 62px Bodoni,Didot,Georgia,serif}.say{font:600 26px Instrument,Arial,sans-serif}
.on{animation:show 7s infinite}.line,.box{fill:none;stroke:#fff;stroke-opacity:.75}
.line{stroke-dasharray:1;animation:draw 7s infinite}.box{animation:sway 4s ease-in-out infinite}
@keyframes show{0%{opacity:0}8%,96%{opacity:1}100%{opacity:0}}
@keyframes draw{0%,12%{stroke-dashoffset:1}40%,96%{stroke-dashoffset:0;stroke-opacity:.75}100%{stroke-dashoffset:0;stroke-opacity:0}}
@keyframes sway{50%{transform:translateX(3px)}}
@media(prefers-reduced-motion:reduce){.on,.line,.box{animation:none}}
</style>
<rect width="1000" height="312" fill="#050708"/>
<text x="24" y="76" class="big">${plural(total)}</text><text x="976" y="74" text-anchor="end" class="say">in the last year</text>
${cells}${line}${boxes}
<text x="24" y="282" class="say">${busiest ? `Busiest day: ${say(busiest.date)} with ${best}` : "First one coming soon"}</text><text x="976" y="282" text-anchor="end" class="say">${active} active day${active === 1 ? "" : "s"}</text>
</svg>`;

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, svg);
console.log(label);

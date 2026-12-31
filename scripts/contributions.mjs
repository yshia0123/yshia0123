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

const PITCH = 15.7, SIZE = 12.4, LEFT = 26, TOP = 74;
const days = calendar.weeks.flatMap((week, w) =>
  week.contributionDays.map((d) => ({ ...d, n: d.contributionCount, w, x: LEFT + w * PITCH, y: TOP + d.weekday * PITCH })));
const best = Math.max(0, ...days.map((d) => d.n));
const total = calendar.totalContributions;

// quiet days are dark, busier days go from deep teal to white
const shades = ["#0f5456", "#2f8a87", "#8fd3ce", "#ffffff"];
const color = (n) => (n ? shades[Math.min(3, Math.floor(((n - 1) / best) * 4))] : "#1a1f25");
const cells = days.map((d) => `<rect x="${d.x.toFixed(1)}" y="${d.y.toFixed(1)}" width="${SIZE}" height="${SIZE}" fill="${color(d.n)}"/>`).join("");

// a red frame visits the busiest days, joined by a thin line
const top = days.filter((d) => d.n).sort((a, b) => b.n - a.n).slice(0, 5).sort((a, b) => a.w - b.w);
const FRAME = SIZE + 2 * PITCH + 4;
const at = (d) => [Math.min(Math.max(d.x - PITCH - 2, 18), 862 - FRAME), Math.min(Math.max(d.y - PITCH - 2, TOP - 4), TOP + 7 * PITCH - FRAME)];
const step = 100 / Math.max(1, top.length);
const move = top.map((d, i) => { const [x, y] = at(d); return `${(i * step).toFixed(1)}%,${(i * step + step * 0.72).toFixed(1)}%{transform:translate(${x.toFixed(1)}px,${y.toFixed(1)}px)}`; }).join("")
  + (top.length ? `100%{transform:translate(${at(top[0]).map((v) => v.toFixed(1)).join("px,")}px)}` : "");
const line = top.length > 1 ? `<polyline points="${top.map((d) => `${(d.x + SIZE / 2).toFixed(1)},${(d.y + SIZE / 2).toFixed(1)}`).join(" ")}" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="1.2"/>` : "";
const frame = top.length ? `<g class="frame" style="transform:translate(${at(top.at(-1)).map((v) => v.toFixed(1)).join("px,")}px)"><rect width="${FRAME}" height="${FRAME}" fill="#e0182f" fill-opacity=".18" stroke="#e0182f" stroke-width="2"/></g>` : "";
const label = `${total.toLocaleString("en-US")} contribution${total === 1 ? "" : "s"} in the last year`;

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 880 206" role="img" aria-label="${label}">
<style>
@font-face{font-family:Bodoni;font-weight:400 900;src:url(data:font/woff2;base64,${font("bodoni")})}
@font-face{font-family:Instrument;font-weight:400 700;src:url(data:font/woff2;base64,${font("instrument")})}
.frame{animation:move ${Math.max(1, top.length) * 2.2}s cubic-bezier(.6,0,.2,1) infinite}
@keyframes move{${move}}
@media(prefers-reduced-motion:reduce){.frame{animation:none}}
</style>
<rect width="880" height="206" fill="#0b0d10"/><path d="M12 13h856M12 193h856" stroke="#30363d" stroke-width="2"/>
<text x="26" y="52" font-family="Bodoni,Didot,Georgia,serif" font-weight="600" font-size="32"><tspan fill="#e0182f">Contributions</tspan></text>
<text x="854" y="50" text-anchor="end" font-family="Instrument,Arial,sans-serif" font-weight="600" font-size="24" fill="#fff">${total.toLocaleString("en-US")} in the last year</text>
${cells}${line}${frame}
</svg>`;

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, svg);
console.log(label);

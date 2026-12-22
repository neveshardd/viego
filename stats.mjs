// Busca os números no OP.GG e grava stats.json. Roda pelo GitHub Actions.
import { readFileSync, writeFileSync } from "node:fs";
const who = { game_name: "neveshardd", tag_line: "BR01", region: "BR" };
const VIEGO = 234;

async function call(name, args) {
  const r = await fetch("https://mcp-api.op.gg/mcp", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: { ...who, ...args } } }),
    signal: AbortSignal.timeout(30000),
  });
  if (!r.ok) throw new Error(`${name}: HTTP ${r.status}`);
  const text = (await r.json()).result?.content?.[0]?.text;
  if (!text) throw new Error(`${name}: resposta vazia`);
  return text;
}

const [profile, history] = await Promise.all([
  call("lol_get_summoner_profile", { desired_output_fields: [
    "data.summoner.league_stats[].{game_type,lose,win}",
    "data.summoner.league_stats[].tier_info.{division,lp,tier}",
    "data.summoner.most_champions.{game_type,lose,play,win}",
    "data.summoner.most_champions.champion_stats[].{id,play,win,lose}"] }),
  call("lol_list_summoner_matches", { limit: 20, desired_output_fields: ["data.game_history"] }),
]);

const solo = profile.match(/LeagueStat\("SOLORANKED",TierInfo\("(\w+)",(\d+),(\d+)\),(\d+),(\d+)/);
const flex = profile.match(/LeagueStat\("FLEXRANKED",TierInfo\([^)]*\),(\d+),(\d+)/);
const most = profile.match(/MostChampions\("RANKED",(\d+),(\d+),(\d+)/);
const champ = profile.match(new RegExp(`ChampionStat\\(${VIEGO},(\\d+),(\\d+),(\\d+)`));
if (!solo || !most || !champ) throw new Error("O formato do OP.GG mudou");

const win = +solo[4], lose = +solo[5];
const flexGames = flex ? +flex[1] + +flex[2] : 0;
let vPlay = +champ[1], vWin = +champ[2];

// A lista de campeões do OP.GG atrasa: completa com as partidas mais novas do histórico.
const missing = win + lose + flexGames - +most[1];
const games = history.split("GameHistory(").slice(1).flatMap(g => {
  const type = g.match(/"(SOLORANKED|FLEXRANKED)"/);
  const id = g.match(/\),(\d+),"[^"]+","(?:RED|BLUE)"/);
  const res = g.match(/Stats\([^"[]*"(WIN|LOSE)"/); // refeitas não têm WIN/LOSE
  return type && id && res ? [{ id: +id[1], win: res[1] === "WIN" }] : [];
});
if (missing > games.length) throw new Error(`Faltam ${missing} partidas, histórico só tem ${games.length}`);
for (const g of games.slice(0, Math.max(0, missing))) if (g.id === VIEGO) { vPlay++; if (g.win) vWin++; }

const out = JSON.stringify({ tier: solo[1], div: +solo[2], lp: +solo[3], play: win + lose, win, viegoPlay: vPlay, viegoWin: vWin }) + "\n";
let old = ""; try { old = readFileSync("stats.json", "utf8"); } catch {}
if (old !== out) writeFileSync("stats.json", out);
console.log(out, { missing });

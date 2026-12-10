#!/usr/bin/env node
/**
 * Extract full World of Warships ship catalog with official Asia zh_sg names from global.mo
 * joined with the Wargaming Asia Encyclopedia API.
 *
 * Security note: NEVER hardcode WG application_id in source code. Pass it via WG_APP_ID env var
 * or --app-id=<id> CLI flag.
 *
 * Usage:
 *   $env:WG_APP_ID="your_app_id"
 *   node scripts/extract_ship_catalog.mjs --mo="path/to/global.mo"
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const OUT_PATH = path.join(ROOT, 'src', 'data', 'ship-catalog.zh-sg.json');
const DEFAULT_MO =
  'G:\\SteamLibrary\\steamapps\\common\\World of Warships\\bin\\13699633\\res\\texts\\zh_sg\\LC_MESSAGES\\global.mo';

const VALID_NATIONS = new Set([
  'usa',
  'japan',
  'ussr',
  'germany',
  'uk',
  'france',
  'italy',
  'pan_asia',
  'europe',
  'pan_america',
  'netherlands',
  'commonwealth',
  'spain',
]);

const VALID_TYPES = new Set([
  'Battleship',
  'Cruiser',
  'Destroyer',
  'AirCarrier',
  'Submarine',
]);

const CLASS_ORDER = ['Battleship', 'Cruiser', 'Destroyer', 'AirCarrier', 'Submarine'];

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token.startsWith('--app-id=')) {
      args.appId = token.slice('--app-id='.length);
    } else if (token === '--app-id' && argv[i + 1]) {
      args.appId = argv[++i];
    } else if (token.startsWith('--mo=')) {
      args.mo = token.slice('--mo='.length);
    } else if (token === '--mo' && argv[i + 1]) {
      args.mo = argv[++i];
    } else if (token.startsWith('--out=')) {
      args.out = token.slice('--out='.length);
    } else if (token === '--out' && argv[i + 1]) {
      args.out = argv[++i];
    }
  }
  return args;
}

function parseMo(filePath) {
  const data = fs.readFileSync(filePath);
  if (data.length < 20) {
    throw new Error(`Invalid .mo file (too small): ${filePath}`);
  }
  const magicLe = data.readUInt32LE(0);
  const magicBe = data.readUInt32BE(0);
  let littleEndian;
  if (magicLe === 0x950412de) {
    littleEndian = true;
  } else if (magicBe === 0x950412de) {
    littleEndian = false;
  } else {
    throw new Error(`Invalid .mo magic header in ${filePath}`);
  }
  const readU32 = (off) => (littleEndian ? data.readUInt32LE(off) : data.readUInt32BE(off));
  const count = readU32(8);
  const origOff = readU32(12);
  const transOff = readU32(16);

  const map = new Map();
  for (let i = 0; i < count; i += 1) {
    const ol = readU32(origOff + i * 8);
    const oo = readU32(origOff + i * 8 + 4);
    const tl = readU32(transOff + i * 8);
    const to = readU32(transOff + i * 8 + 4);
    const key = data.subarray(oo, oo + ol).toString('utf8');
    const val = data.subarray(to, to + tl).toString('utf8');
    map.set(key, val);
  }
  return map;
}

function normalizeText(value) {
  return String(value ?? '')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function resolveCategory(rawShip) {
  if (rawShip.is_premium) return 'premium';
  if (rawShip.is_special) return 'special';
  return 'silver';
}

async function fetchPageWithRetry(url, page, maxAttempts = 5) {
  let lastError;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const res = await fetch(url);
      if (!res.ok) {
        throw new Error(`WG Encyclopedia API HTTP ${res.status} on page ${page}`);
      }
      const json = await res.json();
      if (json.status !== 'ok') {
        const msg = json.error?.message ?? 'Unknown WG API error';
        const transient =
          msg.includes('SOURCE_NOT_AVAILABLE') || msg.includes('REQUEST_LIMIT_EXCEEDED');
        if (transient && attempt < maxAttempts) {
          const delayMs = 800 * attempt;
          console.warn(
            `Page ${page} transient error (${msg}), retrying in ${delayMs}ms (attempt ${attempt}/${maxAttempts})...`,
          );
          await new Promise((r) => setTimeout(r, delayMs));
          continue;
        }
        throw new Error(`WG Encyclopedia API error on page ${page}: ${msg}`);
      }
      return json;
    } catch (err) {
      lastError = err;
      if (attempt < maxAttempts) {
        const delayMs = 800 * attempt;
        console.warn(
          `Page ${page} fetch error (${err instanceof Error ? err.message : String(err)}), retrying in ${delayMs}ms...`,
        );
        await new Promise((r) => setTimeout(r, delayMs));
        continue;
      }
    }
  }
  throw lastError;
}

async function fetchAllWgShips(appId) {
  const fields = 'ship_id,ship_id_str,name,nation,tier,type,is_premium,is_special';
  const collected = [];
  let page = 1;
  let pageTotal = 1;

  while (page <= pageTotal) {
    const params = new URLSearchParams({
      application_id: appId,
      fields,
      language: 'zh-cn',
      limit: '100',
      page_no: String(page),
    });
    const url = `https://api.worldofwarships.asia/wows/encyclopedia/ships/?${params.toString()}`;
    const json = await fetchPageWithRetry(url, page);
    pageTotal = Number(json.meta?.page_total ?? 1);
    const rows = Object.values(json.data ?? {});
    collected.push(...rows);
    console.log(`Fetched page ${page}/${pageTotal} (+${rows.length}, total=${collected.length})`);
    page += 1;
  }

  return collected;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const appId = (args.appId ?? process.env.WG_APP_ID ?? '').trim();
  if (!appId) {
    console.error(
      'Missing WG application_id. Pass via WG_APP_ID env var or --app-id=<id> CLI flag.',
    );
    process.exit(1);
  }

  const moPath = path.resolve(args.mo ?? process.env.WOWS_GLOBAL_MO ?? DEFAULT_MO);
  if (!fs.existsSync(moPath)) {
    throw new Error(`global.mo not found at ${moPath}`);
  }
  const outPath = path.resolve(args.out ?? OUT_PATH);

  console.log(`Reading global.mo from ${moPath} ...`);
  const mo = parseMo(moPath);
  console.log(`Loaded ${mo.size} translation keys from global.mo`);

  const wgShips = await fetchAllWgShips(appId);

  const ships = [];
  let moMatched = 0;
  let apiFallback = 0;
  let skippedInvalid = 0;

  for (const raw of wgShips) {
    const wgShipId = Number(raw.ship_id);
    const nation = String(raw.nation ?? '');
    const type = String(raw.type ?? '');
    const tier = Number(raw.tier);
    const shipIdStr = typeof raw.ship_id_str === 'string' ? raw.ship_id_str.trim() : '';

    if (
      !Number.isFinite(wgShipId) ||
      !VALID_NATIONS.has(nation) ||
      !VALID_TYPES.has(type) ||
      !Number.isInteger(tier) ||
      tier < 1 ||
      tier > 11
    ) {
      skippedInvalid += 1;
      continue;
    }

    const moKey = shipIdStr ? `IDS_${shipIdStr}` : '';
    const moName = moKey ? normalizeText(mo.get(moKey) ?? '') : '';
    const apiName = normalizeText(raw.name ?? '');
    const nameZhSg = moName || apiName;
    if (!nameZhSg) {
      skippedInvalid += 1;
      continue;
    }
    if (moName) {
      moMatched += 1;
    } else {
      apiFallback += 1;
    }

    ships.push({
      wgShipId,
      ...(shipIdStr ? { shipIdStr } : {}),
      nameZhSg,
      nation,
      tier,
      type,
      category: resolveCategory(raw),
    });
  }

  ships.sort(
    (a, b) =>
      a.nation.localeCompare(b.nation) ||
      b.tier - a.tier ||
      CLASS_ORDER.indexOf(a.type) - CLASS_ORDER.indexOf(b.type) ||
      a.nameZhSg.localeCompare(b.nameZhSg, 'zh-Hans-CN') ||
      a.wgShipId - b.wgShipId,
  );

  const payload = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    moSource: path.basename(moPath),
    source: 'api.worldofwarships.asia/wows/encyclopedia/ships + global.mo (zh_sg)',
    count: ships.length,
    ships,
  };

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');

  console.log(
    `Wrote ${outPath}: ${ships.length} ships (zh_sg global.mo matched: ${moMatched}, API fallback: ${apiFallback}, skipped non-13-nation/invalid: ${skippedInvalid})`,
  );
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});

/**
 * Builds src/nutrition/food-catalogue.data.ts from USDA FoodData Central CSV downloads.
 *
 *   npm run catalogue:build --workspace @fito/shared -- <usda-dir>
 *
 * <usda-dir> holds two unzipped "Full Download" CSV sets from https://fdc.nal.usda.gov/download-datasets:
 *   <usda-dir>/sr      SR Legacy, April 2018
 *   <usda-dir>/survey  FNDDS 2021-2023, October 2024
 * Each needs food.csv, food_nutrient.csv, food_portion.csv and measure_unit.csv.
 *
 * Every nutrient value and serving weight in the output comes from those files; the spec only
 * says which record and which portion to use. The build fails if a record, a nutrient or a
 * portion is missing, so a typo can never turn into an invented number.
 */
import { createReadStream, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

import { FOODS } from './food-catalogue.spec.mjs';

const DATASETS = {
  sr: { label: 'USDA SR Legacy (2018)' },
  survey: { label: 'USDA FNDDS 2021-2023 (2024)' },
};

// SR Legacy uses nutrient ids, FNDDS the older nutrient numbers.
const NUTRIENTS = {
  1008: 'kcal',
  208: 'kcal',
  1003: 'proteinG',
  203: 'proteinG',
  1005: 'carbsG',
  205: 'carbsG',
  1004: 'fatG',
  204: 'fatG',
  1079: 'fiberG',
  291: 'fiberG',
};

const CATEGORIES = new Set([
  'indian_meals',
  'rice_grains',
  'breads',
  'dal_legumes',
  'fruits',
  'vegetables',
  'dairy',
  'eggs_nonveg',
  'snacks',
  'nuts_seeds',
  'sweets',
  'beverages',
  'fats_oils',
  'protein',
]);

function splitCsvLine(line) {
  const out = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out;
}

async function readCsv(file, onRow) {
  const lines = createInterface({ input: createReadStream(file, 'utf8'), crlfDelay: Infinity });
  let header;
  for await (const line of lines) {
    if (!line) continue;
    const cells = splitCsvLine(line);
    if (!header) {
      header = cells;
      continue;
    }
    const row = {};
    header.forEach((h, i) => (row[h] = cells[i] ?? ''));
    onRow(row);
  }
}

async function loadDataset(dir, ids) {
  const foods = new Map();
  await readCsv(join(dir, 'food.csv'), (r) => {
    if (ids.has(r.fdc_id))
      foods.set(r.fdc_id, { description: r.description, nutrients: {}, portions: [] });
  });
  await readCsv(join(dir, 'food_nutrient.csv'), (r) => {
    const food = foods.get(r.fdc_id);
    const key = NUTRIENTS[r.nutrient_id];
    if (food && key && r.amount !== '') food.nutrients[key] = Number(r.amount);
  });
  const units = new Map();
  await readCsv(join(dir, 'measure_unit.csv'), (r) => units.set(r.id, r.name));
  await readCsv(join(dir, 'food_portion.csv'), (r) => {
    const food = foods.get(r.fdc_id);
    if (!food) return;
    const unit = units.get(r.measure_unit_id);
    const label =
      r.portion_description.trim() ||
      [r.amount, unit && unit !== 'undetermined' ? unit : '', r.modifier]
        .filter(Boolean)
        .join(' ')
        .trim();
    food.portions.push({ label, grams: Number(r.gram_weight) });
  });
  return foods;
}

function round(n, places) {
  const f = 10 ** places;
  return Math.round(n * f) / f;
}

async function main() {
  const base = process.argv[2];
  if (!base) throw new Error('Usage: build-food-catalogue.mjs <usda-dir>');

  const errors = [];
  const seen = new Set();
  const byDataset = { sr: new Set(), survey: new Set() };
  for (const [id, , category, dataset, fdcId] of FOODS) {
    if (seen.has(id)) errors.push(`${id}: duplicate id`);
    seen.add(id);
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) errors.push(`${id}: id must be a lowercase slug`);
    if (!CATEGORIES.has(category)) errors.push(`${id}: unknown category ${category}`);
    if (!byDataset[dataset]) errors.push(`${id}: unknown dataset ${dataset}`);
    else byDataset[dataset].add(String(fdcId));
  }

  const loaded = {};
  for (const ds of Object.keys(DATASETS))
    loaded[ds] = await loadDataset(join(base, ds), byDataset[ds]);

  const out = [];
  for (const [id, name, category, dataset, fdcId, options = {}] of FOODS) {
    const record = loaded[dataset]?.get(String(fdcId));
    if (!record) {
      errors.push(`${id}: fdcId ${fdcId} not found in ${dataset}`);
      continue;
    }
    const n = record.nutrients;
    for (const key of ['kcal', 'proteinG', 'carbsG', 'fatG']) {
      if (typeof n[key] !== 'number' || Number.isNaN(n[key]))
        errors.push(`${id}: USDA has no ${key}`);
    }
    const servings = [];
    for (const [servingId, match, label, divisor = 1] of options.servings ?? []) {
      const portion = record.portions.find(
        (p) =>
          p.label.toLowerCase().includes(match.toLowerCase()) &&
          !/quantity not specified/i.test(p.label) &&
          p.grams > 0,
      );
      if (!portion) {
        errors.push(
          `${id}: no portion matching "${match}". USDA has: ${record.portions.map((p) => `${p.label}=${p.grams}g`).join('; ')}`,
        );
        continue;
      }
      servings.push({
        id: servingId,
        label,
        grams: round(portion.grams / divisor, 1),
        usdaPortion: portion.label,
      });
    }
    if (servings.length === 0) errors.push(`${id}: needs at least one serving`);
    const food = {
      id,
      name,
      category,
      aliases: options.aliases ?? [],
      per100g: {
        kcal: round(n.kcal ?? 0, 0),
        proteinG: round(n.proteinG ?? 0, 2),
        carbsG: round(n.carbsG ?? 0, 2),
        fatG: round(n.fatG ?? 0, 2),
        fiberG: round(n.fiberG ?? 0, 2),
      },
      fiberReported: typeof n.fiberG === 'number',
      servings,
      source: { dataset: DATASETS[dataset].label, fdcId, description: record.description },
    };
    if (options.approx) {
      food.approximate =
        options.approx === true ? 'Typical recipe. Versions vary.' : options.approx;
    }
    out.push(food);
  }

  if (errors.length > 0) {
    console.error(errors.join('\n'));
    process.exit(1);
  }

  const target = resolve(
    dirname(fileURLToPath(import.meta.url)),
    '../src/nutrition/food-catalogue.data.ts',
  );
  const body = [
    '// GENERATED by scripts/build-food-catalogue.mjs from USDA FoodData Central. Do not edit by hand:',
    '// change scripts/food-catalogue.spec.mjs and run `npm run catalogue:build --workspace @fito/shared`.',
    '// Source data is public domain (U.S. Department of Agriculture, Agricultural Research Service).',
    "import type { CatalogueFood } from './food-catalogue';",
    '',
    `export const CATALOGUE_FOODS: readonly CatalogueFood[] = ${JSON.stringify(out, null, 2)};`,
    '',
  ].join('\n');
  // Format with the repo's Prettier config so `npm run check` stays clean.
  const prettier = await import('prettier');
  const config = (await prettier.resolveConfig(target)) ?? {};
  writeFileSync(target, await prettier.format(body, { ...config, filepath: target }));
  console.log(`Wrote ${out.length} foods to ${target}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

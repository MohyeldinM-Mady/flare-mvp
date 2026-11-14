import { readFile } from "node:fs/promises";
import { fields } from "./fields.js";

export class InputError extends Error {}

export function parseScenario(input = {}) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new InputError("Scenario must be an object.");
  }

  const scenario = {};
  for (const [key, field] of Object.entries(fields)) {
    const value = input[key];
    if (value == null || (typeof value === "string" && !value.trim())) continue;
    if (field.tolerance === undefined) {
      if (typeof value !== "string" || value.trim().length > 100) {
        throw new InputError(
          `${field.label} must be text up to 100 characters.`,
        );
      }
      scenario[key] = value.trim().toLowerCase();
      continue;
    }

    if (
      typeof value !== "number" ||
      !Number.isFinite(value) ||
      value < field.min ||
      value > (field.max ?? Infinity)
    ) {
      throw new InputError(`${field.label} is outside its accepted range.`);
    }
    scenario[key] = value;
  }
  return scenario;
}

export async function loadCatalog(mode) {
  if (!["demo", "research"].includes(mode)) {
    throw new Error("FLARE_MODE must be demo or research.");
  }

  const filename = mode === "demo" ? "demo.json" : "catalog.json";
  const items = JSON.parse(
    await readFile(new URL(`../data/${filename}`, import.meta.url), "utf8"),
  );
  if (!Array.isArray(items))
    throw new Error("The catalog must contain an array of records.");

  const seen = new Set();
  const hasText = (value) => typeof value === "string" && Boolean(value.trim());
  for (const item of items) {
    if (!hasText(item.id) || seen.has(item.id))
      throw new Error("Catalog IDs must be unique strings.");
    seen.add(item.id);
    if (!hasText(item.title) || !hasText(item.campaign)) {
      throw new Error(`Record ${item.id} needs a title and campaign.`);
    }
    item.conditions = parseScenario(item.conditions);
    if (!Array.isArray(item.evidence) || item.evidence.length === 0) {
      throw new Error(`Record ${item.id} needs at least one evidence entry.`);
    }
    for (const entry of item.evidence) {
      if (!hasText(entry.text) || !hasText(entry.locator)) {
        throw new Error(
          `Record ${item.id} needs evidence text and a source locator.`,
        );
      }
      if (mode === "research") {
        const source =
          typeof entry.url === "string" ? URL.parse(entry.url) : null;
        if (
          source?.protocol !== "https:" ||
          source.username ||
          source.password
        ) {
          throw new Error(`Record ${item.id} needs an HTTPS source URL.`);
        }
        entry.url = source.href;
      } else {
        delete entry.url;
      }
    }
  }
  return items;
}

export function searchCatalog(catalog, input) {
  const scenario = parseScenario(input);
  const requested = Object.entries(scenario);
  const matches = catalog
    .map((experiment) => {
      const comparisons = requested.map(([key, target]) => {
        const actual = experiment.conditions[key] ?? null;
        const tolerance = fields[key].tolerance;
        let status = "unknown";
        if (actual !== null) {
          const matched =
            tolerance === undefined
              ? actual === target
              : Math.abs(actual - target) <= tolerance;
          status = matched ? "match" : "outside";
        }
        return { key, target, actual, status, tolerance };
      });
      const matched = comparisons.filter(
        ({ status }) => status === "match",
      ).length;
      const unknown = comparisons.filter(
        ({ status }) => status === "unknown",
      ).length;
      return { experiment, matched, unknown, comparisons };
    })
    .sort(
      (a, b) =>
        b.matched - a.matched ||
        a.unknown - b.unknown ||
        a.experiment.id.localeCompare(b.experiment.id),
    );

  const fieldsWithoutMatches = requested
    .map(([key]) => key)
    .filter(
      (key) =>
        !matches.some(({ comparisons }) =>
          comparisons.some(
            (item) => item.key === key && item.status === "match",
          ),
        ),
    );

  return {
    scenario,
    matches,
    coverage: {
      indexedRecords: catalog.length,
      requestedFields: requested.length,
      fullMatches: requested.length
        ? matches.filter(({ matched }) => matched === requested.length).length
        : null,
      fieldsWithoutMatches,
    },
  };
}

const stopWords = new Set(
  "a an and are can did do does for from had has how in is it of on or show the this to was were what when where which with would".split(
    " ",
  ),
);
const tokens = (text) =>
  new Set(
    (text.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter(
      (word) => !stopWords.has(word),
    ),
  );

export function retrieveEvidence(catalog, question) {
  if (
    typeof question !== "string" ||
    !question.trim() ||
    question.length > 500
  ) {
    throw new InputError("Enter a question of up to 500 characters.");
  }
  const query = tokens(question);
  const citations = catalog
    .flatMap((record) =>
      record.evidence.map((evidence) => {
        const document = tokens(
          `${record.title} ${record.campaign} ${evidence.text}`,
        );
        const score = [...query].filter((word) => document.has(word)).length;
        return {
          ...evidence,
          experimentId: record.id,
          title: record.title,
          score,
        };
      }),
    )
    .filter(({ score }) => score > 0)
    .sort(
      (a, b) =>
        b.score - a.score || a.experimentId.localeCompare(b.experimentId),
    )
    .slice(0, 3)
    .map(({ score, ...entry }) => entry);

  // A generation provider can synthesize these excerpts while preserving their source IDs.
  return { mode: "extractive", citations };
}

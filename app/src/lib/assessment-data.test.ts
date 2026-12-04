import { describe, expect, it } from "vitest";
import {
  DOCUMENT_NAMES_KEY,
  STEP_CONFIGS,
  STEP_KEY,
  clearProgress,
  emptyAnswers,
  hasStarted,
  loadDocumentNames,
  loadSavedStep,
  parseAnswers,
  saveDocumentName,
  saveStep,
  ventureShape,
} from "./assessment-data";

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
    map,
  };
}

describe("parseAnswers", () => {
  it("returns empty answers for nothing, bad JSON or the wrong shape", () => {
    for (const raw of [null, "", "{", "42", "[]", "null"]) {
      expect(parseAnswers(raw)).toEqual(emptyAnswers());
    }
  });

  it("keeps good fields and drops bad ones", () => {
    const raw = JSON.stringify({
      venture: { name: "Harbor Desk", stage: "selling", teamSize: "lots", builtWithAgents: "yes", competitors: 7 },
      dimensions: {
        data: { reads: { D1: "yes", D2: "maybe", D3: "not_sure" }, runsToday: "A shared wiki.", documentText: 3 },
        nonsense: { reads: { X1: "yes" } },
      },
    });
    const answers = parseAnswers(raw);
    expect(answers.venture).toMatchObject({ name: "Harbor Desk", stage: "selling", teamSize: "", builtWithAgents: "yes", competitors: "" });
    expect(answers.dimensions.data).toEqual({ reads: { D1: "yes", D3: "not_sure" }, runsToday: "A shared wiki.", documentText: "" });
    expect(answers.dimensions.value).toEqual({ reads: {}, runsToday: "", documentText: "" });
    expect(answers.dimensions).not.toHaveProperty("nonsense");
  });

  it("round-trips a full set of answers", () => {
    const answers = emptyAnswers();
    answers.venture = { name: "N", oneLine: "O", serves: "S", stage: "idea", teamSize: "1", builtWithAgents: "no", competitors: "C" };
    answers.dimensions.people = { reads: { P1: "no" }, runsToday: "R", documentText: "T" };
    expect(parseAnswers(JSON.stringify(answers))).toEqual(answers);
  });
});

describe("the venture's shape", () => {
  it("reads built with agents and a team of one from the profile", () => {
    expect(ventureShape({ builtWithAgents: "yes", teamSize: "1" })).toEqual({ builtWithAgents: true, teamOfOne: true });
    expect(ventureShape({ builtWithAgents: "", teamSize: "2-5" })).toEqual({ builtWithAgents: false, teamOfOne: false });
  });

  it("counts as started once the venture has a name", () => {
    const answers = emptyAnswers();
    expect(hasStarted(answers)).toBe(false);
    answers.venture.name = "  ";
    expect(hasStarted(answers)).toBe(false);
    answers.venture.name = "Harbor Desk";
    expect(hasStarted(answers)).toBe(true);
  });
});

describe("the form's steps", () => {
  it("runs venture, the six dimensions, then review", () => {
    expect(STEP_CONFIGS.map((s) => s.type)).toEqual(["venture", ...Array(6).fill("dimension"), "review"]);
  });
});

describe("progress kept in the browser", () => {
  it("saves and loads the step, ignoring out-of-range values", () => {
    const storage = memoryStorage();
    expect(loadSavedStep(storage, 8)).toBeNull();
    saveStep(storage, 3);
    expect(loadSavedStep(storage, 8)).toBe(3);
    for (const bad of ["0", "9", "2.5", "x"]) {
      storage.setItem(STEP_KEY, bad);
      expect(loadSavedStep(storage, 8), bad).toBeNull();
    }
  });

  it("saves and forgets file names by dimension", () => {
    const storage = memoryStorage();
    expect(saveDocumentName(storage, "data", "plan.pdf")).toEqual({ data: "plan.pdf" });
    expect(saveDocumentName(storage, "value", "x".repeat(300)).value).toHaveLength(200);
    saveDocumentName(storage, "data", "");
    saveDocumentName(storage, "value", "");
    expect(storage.map.has(DOCUMENT_NAMES_KEY)).toBe(false);
    storage.setItem(DOCUMENT_NAMES_KEY, "not json");
    expect(loadDocumentNames(storage)).toEqual({});
  });

  it("clears the step and file names together", () => {
    const storage = memoryStorage();
    saveStep(storage, 4);
    saveDocumentName(storage, "data", "plan.pdf");
    clearProgress(storage);
    expect(storage.map.size).toBe(0);
  });
});

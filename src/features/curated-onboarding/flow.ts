/**
 * The one-question-per-screen flow (version 6), as pure data and pure functions.
 *
 * Every screen in the flow is a FlowQuestion. A FlowQuestion does not own an answer: it reads and writes the REAL
 * questionnaire answers (`questionnaire.ts` ids such as `trainingDaysPerWeek`), so the saved draft, the server compile
 * step and the engine see exactly what they saw before. The only answer that lives outside the questionnaire is the
 * weight unit (`flow.weightUnit`): the questionnaire has no unit question and its ids are pinned by tests.
 *
 * Two phases: `core` is the short path (it covers every id in `CURATED_CORE_QUESTION_IDS`, including the safety
 * questions), `optional` is "Answer more questions". This file never imports React.
 */
import {
  CURATED_GOAL_CHOICE_LABELS,
  CURATED_INTAKE_SECTIONS,
  getCuratedQuestion,
  hasCuratedQuestionResponse,
  isCuratedQuestionVisible,
  removeHiddenCuratedResponses,
} from "./questionnaire.ts";
import type { CuratedIntakeResponse, CuratedIntakeResponses, CuratedStepId } from "./types.ts";

export type FlowPhase = "core" | "optional";
export type FlowWeightUnit = "lb" | "kg";
export type FlowSection = "Goals" | "You" | "Schedule" | "Equipment" | "Your body" | "Style" | "Coaching" | "Food";
export type FlowKind =
  | "single"
  | "multi"
  | "days"
  | "wdays"
  | "nums"
  | "areas"
  | "joints"
  | "symptoms";
export type FlowAnswer = string | string[] | Record<string, string> | null;

export interface FlowOption {
  value: string;
  label: string;
  hint?: string;
}

export interface FlowField {
  key: string;
  label: string;
  unit: string;
}

export interface FlowContext {
  responses: CuratedIntakeResponses;
  weightUnit: FlowWeightUnit | null;
}

export interface FlowWrite {
  responses: CuratedIntakeResponses;
  weightUnit: FlowWeightUnit | null;
}

export interface FlowQuestion {
  id: string;
  phase: FlowPhase;
  section: FlowSection;
  kind: FlowKind;
  prompt: string;
  sub?: string;
  optional: boolean;
  /** Questionnaire ids this screen writes; the first one names the step (section) the screen belongs to. */
  repoIds: readonly string[];
  options?: (ctx: FlowContext) => FlowOption[];
  fields?: (ctx: FlowContext) => FlowField[];
  /** A value that clears every other pick when chosen (and is cleared when another is picked). */
  exclusive?: string;
  /** Multi-picks allowed at most (goal2 allows two). */
  max?: number;
  visible?: (ctx: FlowContext) => boolean;
  read: (ctx: FlowContext) => FlowAnswer;
  write: (ctx: FlowContext, answer: FlowAnswer) => FlowWrite;
}

// ---------------------------------------------------------------------------------------------------------------------
// small helpers

const opt = (value: string, label: string, hint?: string): FlowOption => (hint ? { value, label, hint } : { value, label });

function cloneWith(ctx: FlowContext, id: string, value: CuratedIntakeResponse | undefined): CuratedIntakeResponses {
  const next: CuratedIntakeResponses = { ...ctx.responses };
  if (value === undefined || (Array.isArray(value) && value.length === 0) || value === "") delete next[id];
  else next[id] = value;
  return next;
}

function str(ctx: FlowContext, id: string) {
  const value = ctx.responses[id];
  return typeof value === "string" ? value : "";
}

function arr(ctx: FlowContext, id: string) {
  const value = ctx.responses[id];
  return Array.isArray(value) ? value : [];
}

function finish(ctx: FlowContext, responses: CuratedIntakeResponses, weightUnit: FlowWeightUnit | null = ctx.weightUnit): FlowWrite {
  // Hidden follow-ups (guardian permission when no longer under 18, joints when pain is "no") must not linger.
  return { responses: removeHiddenCuratedResponses(responses), weightUnit };
}

export function flowWeightUnitLabel(unit: FlowWeightUnit | null) {
  return unit === "kg" ? "kg" : "lb";
}

function lengthUnit(ctx: FlowContext) {
  return ctx.weightUnit === "kg" ? "cm" : "in";
}

function leadingNumber(text: string) {
  const match = /-?\d+(?:\.\d+)?/.exec(text);
  return match ? match[0] : "";
}

function cleanNumber(value: string | undefined) {
  const trimmed = (value ?? "").trim();
  return /^\d+(?:\.\d+)?$/.test(trimmed) ? trimmed : "";
}

// ---------------------------------------------------------------------------------------------------------------------
// option tables (preview wording, questionnaire values)

const GOAL_OPTIONS: FlowOption[] = Object.entries(CURATED_GOAL_CHOICE_LABELS).map(([value, label]) => opt(value, label));

/** Where you train -> the equipment that is usually there. Values are questionnaire `availableEquipment` values. */
export const FLOW_LOCATION_EQUIPMENT: Readonly<Record<string, readonly string[]>> = {
  "commercial-gym": [
    "dumbbells", "barbells", "bench", "incline-bench", "squat-rack", "smith-machine", "cables", "machines",
    "pull-up-bar", "kettlebells", "treadmill", "bike",
  ],
  "planet-fitness": ["dumbbells", "bench", "incline-bench", "smith-machine", "cables", "machines", "treadmill", "bike"],
  "home-gym": ["dumbbells", "bench", "pull-up-bar", "resistance-bands"],
  "apartment-gym": ["dumbbells", "bench", "machines", "treadmill", "bike"],
  "school-gym": [
    "dumbbells", "barbells", "bench", "incline-bench", "squat-rack", "machines", "pull-up-bar", "treadmill", "bike",
  ],
  outside: ["bodyweight"],
};

export function flowEquipmentForLocations(locations: readonly string[]) {
  const picked = new Set<string>();
  for (const location of locations) for (const value of FLOW_LOCATION_EQUIPMENT[location] ?? []) picked.add(value);
  return [...picked].sort();
}

const DAY_HINTS: Readonly<Record<string, string>> = {
  "1": "One day keeps the habit alive. Add more when you can.",
  "2": "Two solid full-body days. Great when life is busy.",
  "3": "The sweet spot for most people.",
  "4": "Room to train each muscle twice a week.",
  "5": "For people who love being in the gym.",
  "6": "High commitment. Make sure you can recover.",
  "7": "Every day. Plan your rest on purpose.",
};

export function flowDayHint(days: string) {
  return DAY_HINTS[days] ?? "";
}

export const FLOW_WEEK_DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
export const FLOW_WEEK_DAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
const SPREAD_DAYS: Readonly<Record<number, readonly number[]>> = {
  1: [0],
  2: [0, 3],
  3: [0, 2, 4],
  4: [0, 1, 3, 4],
  5: [0, 1, 2, 4, 5],
  6: [0, 1, 2, 3, 4, 5],
  7: [0, 1, 2, 3, 4, 5, 6],
};

/** "Spread them out for me": the day indexes (0 = Monday) for `count` training days. */
export function flowSpreadDays(count: number) {
  return [...(SPREAD_DAYS[Math.min(Math.max(Math.trunc(count) || 0, 1), 7)] ?? [0, 2, 4])];
}

export const FLOW_JOINTS: readonly FlowOption[] = [
  opt("shoulder", "Shoulder"),
  opt("elbow", "Elbow"),
  opt("wrist", "Wrist"),
  opt("neck", "Neck"),
  opt("lowerback", "Lower back"),
  opt("hip", "Hip"),
  opt("knee", "Knee"),
];

/** The muscles a joint picks on the body map (keys from `src/lib/body-map-muscles.ts`). */
export const FLOW_JOINT_MUSCLES: Readonly<Record<string, readonly string[]>> = {
  shoulder: ["shoulders"],
  elbow: ["biceps", "triceps"],
  wrist: ["forearms"],
  neck: ["traps"],
  lowerback: ["lowerback"],
  hip: ["glutes"],
  knee: ["quads", "hamstrings"],
};

/** Area groups the "areas" question toggles, and the muscles each one lights on the body map. */
export const FLOW_AREA_MUSCLES: Readonly<Record<string, readonly string[]>> = {
  chest: ["chest"],
  back: ["back", "traps"],
  shoulders: ["shoulders"],
  arms: ["biceps", "triceps"],
  legs: ["quads", "hamstrings", "calves"],
  glutes: ["glutes"],
  core: ["abs", "obliques"],
};

const LIKE_OPTIONS: FlowOption[] = [
  opt("bench-press", "Bench press"),
  opt("squats", "Squats"),
  opt("deadlifts", "Deadlifts"),
  opt("pull-ups", "Pull-ups"),
  opt("overhead-press", "Overhead press"),
  opt("lunges", "Lunges"),
  opt("rows", "Rows"),
  opt("curls", "Curls"),
  opt("hip-thrusts", "Hip thrusts"),
  opt("leg-press", "Leg press"),
  opt("push-ups", "Push-ups"),
  opt("cardio-machines", "Cardio machines"),
];

const AVOID_EXERCISE_OPTIONS: FlowOption[] = [
  opt("deadlifts", "Deadlifts"),
  opt("back-squats", "Back squats"),
  opt("bench-press", "Bench press"),
  opt("overhead-press", "Overhead press"),
  opt("pull-ups", "Pull-ups"),
  opt("lunges", "Lunges"),
  opt("dips", "Dips"),
  opt("running-jumping", "Running or jumping"),
];

const AVOID_EQUIPMENT_OPTIONS: FlowOption[] = [
  opt("barbells", "Barbells"),
  opt("machines", "Machines"),
  opt("cables", "Cables"),
  opt("dumbbells", "Dumbbells"),
  opt("bands", "Resistance bands"),
];

const EQUIPMENT_OPTIONS: FlowOption[] = [
  opt("dumbbells", "Dumbbells"),
  opt("barbells", "Barbells"),
  opt("bench", "Flat bench"),
  opt("incline-bench", "Incline bench"),
  opt("squat-rack", "Squat rack"),
  opt("smith-machine", "Smith machine"),
  opt("cables", "Cables"),
  opt("machines", "Machines"),
  opt("pull-up-bar", "Pull-up bar"),
  opt("resistance-bands", "Resistance bands"),
  opt("kettlebells", "Kettlebells"),
  opt("treadmill", "Treadmill"),
  opt("bike", "Bike"),
  opt("bodyweight", "None, just my body"),
];

// ---------------------------------------------------------------------------------------------------------------------
// builders

type Base = {
  id: string;
  phase: FlowPhase;
  section: FlowSection;
  prompt: string;
  sub?: string;
  optional?: boolean;
  visible?: (ctx: FlowContext) => boolean;
};

function repoSingle(base: Base, repoId: string, options: FlowOption[], extra: Partial<FlowQuestion> = {}): FlowQuestion {
  return {
    ...base,
    kind: "single",
    optional: base.optional ?? false,
    repoIds: [repoId],
    options: () => options,
    read: (ctx) => str(ctx, repoId) || null,
    write: (ctx, answer) => finish(ctx, cloneWith(ctx, repoId, typeof answer === "string" ? answer : undefined)),
    ...extra,
  };
}

function repoMulti(base: Base, repoId: string, options: FlowOption[], extra: Partial<FlowQuestion> = {}): FlowQuestion {
  return {
    ...base,
    kind: "multi",
    optional: base.optional ?? false,
    repoIds: [repoId],
    options: () => options,
    read: (ctx) => arr(ctx, repoId),
    write: (ctx, answer) => finish(ctx, cloneWith(ctx, repoId, Array.isArray(answer) ? answer : undefined)),
    ...extra,
  };
}

/** A list of labelled picks stored as the questionnaire's free-text answer ("Barbells, Machines"). */
function labelList(base: Base, repoId: string, options: FlowOption[], exclude?: (ctx: FlowContext) => string[]): FlowQuestion {
  return {
    ...base,
    kind: "multi",
    optional: base.optional ?? true,
    repoIds: [repoId],
    options: (ctx) => {
      const hidden = new Set(exclude?.(ctx) ?? []);
      return options.filter((entry) => !hidden.has(entry.value));
    },
    read: (ctx) => readLabelList(str(ctx, repoId), options),
    write: (ctx, answer) => {
      const values = Array.isArray(answer) ? answer : [];
      const labels = options.filter((entry) => values.includes(entry.value)).map((entry) => entry.label);
      return finish(ctx, cloneWith(ctx, repoId, labels.length ? labels.join(", ") : undefined));
    },
  };
}

export function readLabelList(text: string, options: readonly FlowOption[]) {
  const parts = text.split(/[,\n]/).map((part) => part.trim().toLowerCase()).filter(Boolean);
  return options.filter((entry) => parts.includes(entry.label.toLowerCase())).map((entry) => entry.value);
}

function numsQuestion(
  base: Base,
  repoIds: readonly string[],
  fields: (ctx: FlowContext) => FlowField[],
  read: (ctx: FlowContext) => Record<string, string>,
  write: (ctx: FlowContext, values: Record<string, string>) => CuratedIntakeResponses,
): FlowQuestion {
  return {
    ...base,
    kind: "nums",
    optional: base.optional ?? true,
    repoIds,
    fields,
    read,
    write: (ctx, answer) => {
      const values: Record<string, string> = {};
      if (answer && typeof answer === "object" && !Array.isArray(answer)) {
        for (const field of fields(ctx)) values[field.key] = cleanNumber(answer[field.key]);
      }
      return finish(ctx, write(ctx, values));
    },
  };
}

const LIFT_LABELS = [
  ["bench", "Bench press"],
  ["squat", "Squat"],
  ["dead", "Deadlift"],
] as const;

// ---------------------------------------------------------------------------------------------------------------------
// the questions

function goalRead(ctx: FlowContext) {
  const primary = str(ctx, "primaryGoal").trim().toLowerCase();
  const byLabel = Object.entries(CURATED_GOAL_CHOICE_LABELS).find(([, label]) => label.toLowerCase() === primary);
  if (byLabel) return byLabel[0];
  const first = arr(ctx, "mainGoals")[0];
  return first && first in CURATED_GOAL_CHOICE_LABELS ? first : null;
}

const Q_GOAL: FlowQuestion = {
  id: "goal",
  phase: "core",
  section: "Goals",
  kind: "single",
  prompt: "What do you want most right now?",
  sub: "This picks how heavy, how many reps and how much cardio.",
  optional: false,
  repoIds: ["mainGoals", "primaryGoal"],
  options: () => GOAL_OPTIONS,
  read: goalRead,
  write: (ctx, answer) => {
    const pick = typeof answer === "string" && answer in CURATED_GOAL_CHOICE_LABELS ? answer : null;
    if (!pick) return finish(ctx, ctx.responses);
    // The goal being replaced is dropped; the "anything else" picks stay.
    const previous = goalRead(ctx);
    const extras = arr(ctx, "mainGoals").filter((value) => value !== pick && value !== previous).slice(0, 2);
    const responses = cloneWith(ctx, "mainGoals", [pick, ...extras]);
    responses.primaryGoal = CURATED_GOAL_CHOICE_LABELS[pick];
    return finish(ctx, responses);
  },
};

const Q_GOAL2: FlowQuestion = {
  id: "goal2",
  phase: "optional",
  section: "Goals",
  kind: "multi",
  prompt: "Anything else you want from it?",
  sub: "Pick up to two.",
  optional: true,
  max: 2,
  repoIds: ["mainGoals"],
  options: (ctx) => GOAL_OPTIONS.filter((entry) => entry.value !== goalRead(ctx)),
  read: (ctx) => {
    const main = goalRead(ctx);
    return arr(ctx, "mainGoals").filter((value) => value !== main);
  },
  write: (ctx, answer) => {
    const main = goalRead(ctx);
    const extras = (Array.isArray(answer) ? answer : []).filter((value) => value !== main).slice(0, 2);
    return finish(ctx, cloneWith(ctx, "mainGoals", main ? [main, ...extras] : extras));
  },
};

const Q_UNITS: FlowQuestion = {
  id: "units",
  phase: "core",
  section: "You",
  kind: "single",
  prompt: "Pounds or kilos?",
  optional: false,
  repoIds: [],
  options: () => [opt("lb", "Pounds (lb)"), opt("kg", "Kilos (kg)")],
  read: (ctx) => ctx.weightUnit,
  write: (ctx, answer) => finish(ctx, ctx.responses, answer === "kg" ? "kg" : answer === "lb" ? "lb" : ctx.weightUnit),
};

const YES_NO = [opt("yes", "Yes"), opt("no", "No")];

const Q_UNDER18 = repoSingle(
  { id: "under18", phase: "core", section: "You", prompt: "Are you under 18?" },
  "under18",
  YES_NO,
);

const Q_GUARDIAN = repoSingle(
  {
    id: "guardian",
    phase: "core",
    section: "You",
    prompt: "Do you have a parent or guardian's OK to follow a general workout plan?",
    visible: (ctx) => str(ctx, "under18") === "yes",
  },
  "guardianPermission",
  YES_NO,
);

const Q_EXPERIENCE = repoSingle(
  { id: "exp", phase: "core", section: "You", prompt: "How long have you been training?" },
  "trainingExperience",
  [
    opt("brand-new", "Brand new"),
    opt("under-3-months", "Under 3 months"),
    opt("3-6-months", "3 to 6 months"),
    opt("6-12-months", "6 to 12 months"),
    opt("1-2-years", "1 to 2 years"),
    opt("2-plus-years", "More than 2 years"),
    opt("on-and-off", "On and off for a while"),
  ],
);

const Q_DAYS: FlowQuestion = {
  id: "days",
  phase: "core",
  section: "Schedule",
  kind: "days",
  prompt: "How many days a week can you really train?",
  optional: false,
  repoIds: ["trainingDaysPerWeek"],
  options: () => [1, 2, 3, 4, 5, 6, 7].map((n) => opt(String(n), String(n), DAY_HINTS[String(n)])),
  read: (ctx) => str(ctx, "trainingDaysPerWeek") || null,
  write: (ctx, answer) => {
    const days = typeof answer === "string" && /^[1-7]$/.test(answer) ? answer : undefined;
    let responses = cloneWith(ctx, "trainingDaysPerWeek", days);
    // A different day count makes earlier weekday picks stale; the optional "which days" question asks again.
    const picked = arr(ctx, "preferredTrainingDays").filter((value) => (FLOW_WEEK_DAYS as readonly string[]).includes(value));
    if (days && picked.length > Number(days)) responses = { ...responses, preferredTrainingDays: picked.slice(0, Number(days)) };
    return finish(ctx, responses);
  },
};

const Q_LENGTH = repoSingle(
  { id: "len", phase: "core", section: "Schedule", prompt: "How long can each workout be?" },
  "workoutLength",
  [
    opt("20-30", "20 to 30 min"),
    opt("30-45", "30 to 45 min"),
    opt("45-60", "45 to 60 min"),
    opt("60-90", "60 to 90 min"),
    opt("90-plus", "More than 90 min"),
  ],
);

const Q_WHERE: FlowQuestion = repoMulti(
  { id: "where", phase: "core", section: "Equipment", prompt: "Where do you train?" },
  "trainingLocations",
  [
    opt("commercial-gym", "Commercial gym"),
    opt("planet-fitness", "Planet Fitness"),
    opt("home-gym", "Home gym"),
    opt("apartment-gym", "Apartment gym"),
    opt("school-gym", "School gym"),
    opt("outside", "Outside or anywhere"),
  ],
  {
    write: (ctx, answer) => {
      const locations = Array.isArray(answer) ? answer : [];
      const responses = cloneWith(ctx, "trainingLocations", locations);
      // Fill equipment in from the places only when the member has not edited it (empty, or still what the
      // previous places gave). Their own edits are never overwritten.
      const current = [...arr(ctx, "availableEquipment")].sort();
      const previousFill = flowEquipmentForLocations(arr(ctx, "trainingLocations"));
      const untouched = current.length === 0 || current.join("|") === previousFill.join("|");
      if (untouched) {
        const fill = flowEquipmentForLocations(locations);
        if (fill.length) responses.availableEquipment = fill;
        else delete responses.availableEquipment;
      }
      return finish(ctx, responses);
    },
  },
);

const Q_EQUIP: FlowQuestion = repoMulti(
  {
    id: "equip",
    phase: "core",
    section: "Equipment",
    prompt: "What do you have there?",
    sub: "I filled this in from where you train. Fix anything that's off.",
  },
  "availableEquipment",
  EQUIPMENT_OPTIONS,
  { exclusive: "bodyweight" },
);

const Q_PAIN = repoSingle(
  { id: "pain", phase: "core", section: "Your body", prompt: "Any pain, injuries or limits right now?" },
  "hasPainOrLimitations",
  YES_NO,
);

const Q_JOINTS: FlowQuestion = {
  id: "joints",
  phase: "core",
  section: "Your body",
  kind: "joints",
  prompt: "Where does it hurt?",
  sub: "I'll skip moves that load these.",
  optional: false,
  repoIds: ["painDetails"],
  visible: (ctx) => str(ctx, "hasPainOrLimitations") === "yes",
  options: () => [...FLOW_JOINTS],
  read: (ctx) => readLabelList(str(ctx, "painDetails"), FLOW_JOINTS),
  write: (ctx, answer) => {
    const values = Array.isArray(answer) ? answer : [];
    const labels = FLOW_JOINTS.filter((entry) => values.includes(entry.value)).map((entry) => entry.label);
    return finish(ctx, cloneWith(ctx, "painDetails", labels.length ? labels.join(", ") : undefined));
  },
};

export const FLOW_SAFETY_ACK_LABEL =
  "I understand this is general fitness guidance, not medical advice. I'll stop if I feel sharp pain, dizziness, chest pain or anything unsafe.";

export const FLOW_SYMPTOM_NOTICE = {
  title: "Some of what you picked needs a doctor's OK",
  body: "Chest pain, dizziness, fainting, palpitations or unusual breathlessness during exercise should be checked before you start a new plan. If any of these is happening right now, call your local emergency number.",
} as const;

const Q_SYMPTOMS: FlowQuestion = repoMulti(
  { id: "symptoms", phase: "core", section: "Your body", prompt: "During exercise, do you ever get any of these?" },
  "warningSymptoms",
  [
    opt("chest-pain", "Chest pain or discomfort"),
    opt("dizziness", "Dizziness or fainting"),
    opt("shortness-of-breath", "Unusual shortness of breath"),
    opt("palpitations", "Heart palpitations"),
    opt("fatigue", "Unusual tiredness"),
    opt("swelling", "Swelling in ankles or legs"),
    opt("lower-leg-burning", "Burning or cramping in your lower legs"),
    opt("none", "None of these"),
  ],
  { kind: "symptoms", exclusive: "none", repoIds: ["warningSymptoms", "safetyAcknowledgment"] },
);

const Q_AREAS: FlowQuestion = repoMulti(
  {
    id: "areas",
    phase: "optional",
    section: "Goals",
    prompt: "Which areas do you want to bring up?",
    sub: "They get extra work each week.",
    optional: true,
  },
  "areasToImprove",
  [
    opt("chest", "Chest"),
    opt("back", "Back"),
    opt("shoulders", "Shoulders"),
    opt("arms", "Arms"),
    opt("legs", "Legs"),
    opt("glutes", "Glutes"),
    opt("core", "Core"),
    opt("conditioning", "Conditioning"),
    opt("mobility", "Mobility"),
  ],
  { kind: "areas" },
);

const Q_SKILLS = repoMulti(
  { id: "skills", phase: "optional", section: "Goals", prompt: "Any moves you want to get better at?", optional: true },
  "movementsToImprove",
  [
    opt("push-ups", "Push-ups"),
    opt("pull-ups", "Pull-ups"),
    opt("bench-press", "Bench press"),
    opt("squat", "Squat"),
    opt("deadlift-rdl", "Deadlift"),
    opt("shoulder-press", "Overhead press"),
    opt("cardio", "Running"),
  ],
);

const Q_STRUGGLES = repoMulti(
  {
    id: "struggles",
    phase: "optional",
    section: "Goals",
    prompt: "What usually gets in the way?",
    sub: "I set the app up around these.",
    optional: true,
  },
  "biggestStruggles",
  [
    opt("exercise-selection", "I don't know what exercises to do"),
    opt("routine-hopping", "I change routines too often"),
    opt("progression", "I don't know how to progress"),
    opt("consistency", "I struggle to stay consistent"),
    opt("gym-confidence", "I feel awkward in the gym"),
    opt("time", "I don't have much time"),
    opt("equipment", "I don't have much equipment"),
    opt("pain", "Training around pain"),
  ],
);

const Q_DIRECTION = repoSingle(
  {
    id: "dir",
    phase: "optional",
    section: "You",
    prompt: "Do you want to gain, lose or keep your weight?",
    optional: true,
  },
  "weightDirection",
  [opt("gain", "Gain"), opt("lose", "Lose"), opt("maintain", "Keep it the same"), opt("not-sure", "Not sure yet")],
);

const Q_BODY = numsQuestion(
  {
    id: "bodyw",
    phase: "optional",
    section: "You",
    prompt: "Your height and weight",
    sub: "Optional. Only used for food guidance and calorie estimates.",
  },
  ["height", "currentWeight"],
  (ctx) => [
    { key: "height", label: "Height", unit: lengthUnit(ctx) },
    { key: "weight", label: "Weight", unit: flowWeightUnitLabel(ctx.weightUnit) },
  ],
  (ctx) => ({ height: leadingNumber(str(ctx, "height")), weight: leadingNumber(str(ctx, "currentWeight")) }),
  (ctx, values) => {
    let responses = cloneWith(ctx, "height", values.height ? `${values.height} ${lengthUnit(ctx)}` : undefined);
    responses = cloneWith({ ...ctx, responses }, "currentWeight", values.weight ? `${values.weight} ${flowWeightUnitLabel(ctx.weightUnit)}` : undefined);
    return responses;
  },
);

const Q_LIFTS = numsQuestion(
  {
    id: "lifts",
    phase: "optional",
    section: "You",
    prompt: "Roughly how much can you lift for 5 reps?",
    sub: "Skip any you don't know.",
  },
  ["mainLiftNumbers"],
  (ctx) => LIFT_LABELS.map(([key, label]) => ({ key, label, unit: flowWeightUnitLabel(ctx.weightUnit) })),
  (ctx) => {
    const text = str(ctx, "mainLiftNumbers");
    const out: Record<string, string> = {};
    for (const [key, label] of LIFT_LABELS) {
      const match = new RegExp(`${label}\\s+(\\d+(?:\\.\\d+)?)`, "i").exec(text);
      out[key] = match ? match[1] : "";
    }
    return out;
  },
  (ctx, values) => {
    const unit = flowWeightUnitLabel(ctx.weightUnit);
    const parts = LIFT_LABELS.filter(([key]) => values[key]).map(([key, label]) => `${label} ${values[key]} ${unit}`);
    return cloneWith(ctx, "mainLiftNumbers", parts.length ? parts.join(", ") : undefined);
  },
);

const Q_WDAYS: FlowQuestion = {
  id: "wdays",
  phase: "optional",
  section: "Schedule",
  kind: "wdays",
  prompt: "Which days work best?",
  optional: true,
  repoIds: ["preferredTrainingDays"],
  read: (ctx) => arr(ctx, "preferredTrainingDays").filter((value) => (FLOW_WEEK_DAYS as readonly string[]).includes(value)),
  write: (ctx, answer) => {
    const picked = Array.isArray(answer) ? answer.filter((value) => (FLOW_WEEK_DAYS as readonly string[]).includes(value)) : [];
    const ordered = FLOW_WEEK_DAYS.filter((day) => picked.includes(day));
    return finish(ctx, cloneWith(ctx, "preferredTrainingDays", ordered));
  },
};

const Q_WHEN = repoSingle(
  { id: "when", phase: "optional", section: "Schedule", prompt: "When do you usually train?", sub: "For your workout reminder.", optional: true },
  "trainingTime",
  [opt("morning", "Morning"), opt("afternoon", "Afternoon"), opt("evening", "Evening"), opt("night", "Late at night")],
);

const Q_SLEEP = repoSingle(
  { id: "sleep", phase: "optional", section: "Schedule", prompt: "How much do you usually sleep?", optional: true },
  "sleepHours",
  [
    opt("under-5", "Under 5 hours"),
    opt("5-6", "5 to 6 hours"),
    opt("6-7", "6 to 7 hours"),
    opt("7-8", "7 to 8 hours"),
    opt("8-plus", "8 hours or more"),
  ],
);

const Q_DBMAX = numsQuestion(
  {
    id: "dbmax",
    phase: "optional",
    section: "Equipment",
    prompt: "Heaviest dumbbells you have?",
    visible: (ctx) =>
      arr(ctx, "availableEquipment").includes("dumbbells")
      && !arr(ctx, "trainingLocations").some((value) => value === "commercial-gym" || value === "school-gym"),
  },
  ["heaviestDumbbells"],
  (ctx) => [{ key: "dbmax", label: "Each hand", unit: flowWeightUnitLabel(ctx.weightUnit) }],
  (ctx) => ({ dbmax: leadingNumber(str(ctx, "heaviestDumbbells")) }),
  (ctx, values) =>
    cloneWith(ctx, "heaviestDumbbells", values.dbmax ? `${values.dbmax} ${flowWeightUnitLabel(ctx.weightUnit)}` : undefined),
);

const Q_AVOID_EQ = labelList(
  { id: "avoideq", phase: "optional", section: "Equipment", prompt: "Any equipment you don't want to use?" },
  "equipmentAvoid",
  AVOID_EQUIPMENT_OPTIONS,
);

const Q_AVOID_EX = labelList(
  { id: "avoidex", phase: "optional", section: "Your body", prompt: "Any moves you can't do or were told to avoid?" },
  "exercisesCannotDo",
  AVOID_EXERCISE_OPTIONS,
);

const Q_STYLE = repoSingle(
  { id: "style", phase: "optional", section: "Style", prompt: "What kind of plan do you like?", optional: true },
  "planStyle",
  [
    opt("simple-repeatable", "Simple and repeatable", "Same workouts each week."),
    opt("more-variety", "More variety", "Different exercises on repeat days."),
    opt("strength-focused", "Strength first", "Heavier, fewer reps."),
    opt("muscle-focused", "Muscle first", "Moderate weight, more reps."),
    opt("athletic-focused", "Athletic", "Power and conditioning finishers."),
    opt("pick-for-me", "Pick for me"),
  ],
);

const Q_PREF = repoSingle(
  {
    id: "pref",
    phase: "optional",
    section: "Style",
    prompt: "Do you prefer machines, free weights or bodyweight?",
    optional: true,
  },
  "equipmentPreference",
  [
    opt("machines", "Mostly machines"),
    opt("free-weights", "Mostly free weights"),
    opt("bodyweight", "Mostly bodyweight"),
    opt("mix", "A mix"),
  ],
);

const Q_LIKES = labelList(
  {
    id: "likes",
    phase: "optional",
    section: "Style",
    prompt: "Any exercises you enjoy?",
    sub: "I'll use them when they fit.",
  },
  "exerciseEnjoy",
  LIKE_OPTIONS,
);

const Q_HATES = labelList(
  { id: "hates", phase: "optional", section: "Style", prompt: "Any exercises you'd rather skip?" },
  "exerciseHate",
  LIKE_OPTIONS,
  (ctx) => readLabelList(str(ctx, "exerciseEnjoy"), LIKE_OPTIONS),
);

const Q_DETAIL = repoSingle(
  { id: "detail", phase: "optional", section: "Coaching", prompt: "How much guidance during workouts?", optional: true },
  "planDetail",
  [
    opt("simple", "Just tell me what to do"),
    opt("medium", "Add a short form cue to each exercise"),
    opt("detailed", "Explain everything"),
  ],
);

const FOOD_OPTIONS = [
  opt("bulk", "Yes, help me gain"),
  opt("cut", "Yes, help me lose fat"),
  opt("recomp", "Yes, build muscle and lose fat slowly"),
  opt("habits", "Just better habits"),
  opt("skip", "No thanks"),
];

const Q_FOOD: FlowQuestion = {
  id: "food",
  phase: "optional",
  section: "Food",
  kind: "single",
  prompt: "Want food guidance too?",
  sub: "Optional. A full Diet mode is planned.",
  optional: true,
  repoIds: ["nutritionDirection", "nutritionHelp"],
  options: () => FOOD_OPTIONS,
  read: (ctx) => {
    const direction = str(ctx, "nutritionDirection");
    if (direction) return direction;
    const help = arr(ctx, "nutritionHelp");
    return help.length === 1 && help[0] === "none" ? "skip" : null;
  },
  write: (ctx, answer) => {
    if (answer === "skip") {
      const responses = cloneWith(ctx, "nutritionDirection", undefined);
      responses.nutritionHelp = ["none"];
      return finish(ctx, responses);
    }
    const responses = cloneWith(ctx, "nutritionDirection", typeof answer === "string" ? answer : undefined);
    // Leaving "No thanks" for a real choice clears the "none" marker so the help question starts empty.
    if (arr(ctx, "nutritionHelp").join("|") === "none") delete responses.nutritionHelp;
    return finish(ctx, responses);
  },
};

const Q_FOODHELP = repoMulti(
  {
    id: "foodhelp",
    phase: "optional",
    section: "Food",
    prompt: "What would help?",
    optional: true,
    visible: (ctx) => Boolean(str(ctx, "nutritionDirection")),
  },
  "nutritionHelp",
  [
    opt("protein", "A protein target"),
    opt("meals", "Simple meal ideas"),
    opt("grocery", "A grocery list"),
    opt("habits", "Habit nudges"),
  ],
);

/** Every screen, in the order it is asked. Core first (the short path), then the optional ones. */
export const FLOW_QUESTIONS: readonly FlowQuestion[] = [
  Q_GOAL,
  Q_UNITS,
  Q_UNDER18,
  Q_GUARDIAN,
  Q_EXPERIENCE,
  Q_DAYS,
  Q_LENGTH,
  Q_WHERE,
  Q_EQUIP,
  Q_PAIN,
  Q_JOINTS,
  Q_SYMPTOMS,
  Q_GOAL2,
  Q_AREAS,
  Q_SKILLS,
  Q_STRUGGLES,
  Q_DIRECTION,
  Q_BODY,
  Q_LIFTS,
  Q_WDAYS,
  Q_WHEN,
  Q_SLEEP,
  Q_DBMAX,
  Q_AVOID_EQ,
  Q_AVOID_EX,
  Q_STYLE,
  Q_PREF,
  Q_LIKES,
  Q_HATES,
  Q_DETAIL,
  Q_FOOD,
  Q_FOODHELP,
];

const byId = new Map(FLOW_QUESTIONS.map((question) => [question.id, question]));

export function getFlowQuestion(id: string | null | undefined) {
  return id ? byId.get(id) ?? null : null;
}

/** The questionnaire step (section) a screen belongs to: where `draft.stepId` sits while the screen is open. */
export function getFlowQuestionStepId(question: FlowQuestion): Exclude<CuratedStepId, "review" | "generation-handoff"> {
  const repoId = question.repoIds[0];
  const section = repoId ? CURATED_INTAKE_SECTIONS.find((entry) => entry.questions.some((item) => item.id === repoId)) : null;
  return section?.stepId ?? "intro";
}

// ---------------------------------------------------------------------------------------------------------------------
// answering and navigation

export function isFlowQuestionVisible(question: FlowQuestion, ctx: FlowContext) {
  return question.visible ? question.visible(ctx) : true;
}

export function getVisibleFlowQuestions(ctx: FlowContext, phase: FlowPhase) {
  return FLOW_QUESTIONS.filter((question) => question.phase === phase && isFlowQuestionVisible(question, ctx));
}

function isFilled(answer: FlowAnswer) {
  if (answer === null) return false;
  if (typeof answer === "string") return answer.trim().length > 0;
  if (Array.isArray(answer)) return answer.length > 0;
  return Object.values(answer).some((value) => value.trim().length > 0);
}

export function isFlowQuestionAnswered(question: FlowQuestion, ctx: FlowContext) {
  if (!isFlowQuestionVisible(question, ctx)) return true;
  if (!isFilled(question.read(ctx))) return false;
  if (question.id === "symptoms") return ctx.responses.safetyAcknowledgment === true;
  // A repo-backed core screen is only answered when the questionnaire itself agrees (for example "other" needs text).
  for (const repoId of question.repoIds) {
    const definition = getCuratedQuestion(repoId);
    if (!definition || !isCuratedQuestionVisible(definition, ctx.responses)) continue;
    if (!question.optional && !hasCuratedQuestionResponse(definition, ctx.responses)) return false;
  }
  return true;
}

export function applyFlowAnswer(question: FlowQuestion, ctx: FlowContext, answer: FlowAnswer): FlowWrite {
  return question.write(ctx, answer);
}

/** The "I understand" row on the warning-signs screen. */
export function applyFlowSafetyAcknowledgment(ctx: FlowContext, acknowledged: boolean): FlowWrite {
  return finish(ctx, cloneWith(ctx, "safetyAcknowledgment", acknowledged ? true : undefined));
}

/** Tap on a multi-select option: honours `exclusive` ("None of these") and `max`. */
export function toggleFlowMulti(question: FlowQuestion, current: readonly string[], value: string) {
  if (current.includes(value)) return current.filter((entry) => entry !== value);
  if (question.exclusive && value === question.exclusive) return [value];
  let next = question.exclusive ? current.filter((entry) => entry !== question.exclusive) : [...current];
  next = [...next, value];
  if (question.max && next.length > question.max) next = next.slice(next.length - question.max);
  return next;
}

export function getFirstUnansweredFlowQuestion(ctx: FlowContext, phase: FlowPhase) {
  return getVisibleFlowQuestions(ctx, phase).find((question) => !question.optional && !isFlowQuestionAnswered(question, ctx)) ?? null;
}

export function getNextFlowQuestion(ctx: FlowContext, phase: FlowPhase, currentId: string) {
  const visible = getVisibleFlowQuestions(ctx, phase);
  const index = visible.findIndex((question) => question.id === currentId);
  return index >= 0 ? visible[index + 1] ?? null : null;
}

export function getPreviousFlowQuestion(ctx: FlowContext, phase: FlowPhase, currentId: string) {
  const visible = getVisibleFlowQuestions(ctx, phase);
  const index = visible.findIndex((question) => question.id === currentId);
  return index > 0 ? visible[index - 1] : null;
}

export interface FlowProgress {
  sections: { name: FlowSection; fill: number }[];
  sectionIndex: number;
  label: string;
}

/** The segmented bar: one segment per section, full before the current one, filling inside it. */
export function getFlowProgress(ctx: FlowContext, phase: FlowPhase, currentId: string): FlowProgress {
  const visible = getVisibleFlowQuestions(ctx, phase);
  const current = visible.find((question) => question.id === currentId) ?? visible[0];
  const names = [...new Set(visible.map((question) => question.section))];
  const sectionIndex = Math.max(names.indexOf(current?.section ?? names[0]), 0);
  const inSection = visible.filter((question) => question.section === current?.section);
  const position = Math.max(inSection.findIndex((question) => question.id === current?.id), 0);
  return {
    sections: names.map((name, index) => ({
      name,
      fill: index < sectionIndex ? 1 : index === sectionIndex ? (position + 1) / Math.max(inSection.length, 1) : 0,
    })),
    sectionIndex,
    label: `${current?.section ?? ""} · ${position + 1} of ${inSection.length}`,
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// the "Check your answers" list

export function formatFlowAnswer(question: FlowQuestion, ctx: FlowContext) {
  const answer = question.read(ctx);
  if (!isFilled(answer)) return "Skipped";
  if (question.kind === "days") return `${answer} day${answer === "1" ? "" : "s"} a week`;
  if (question.kind === "wdays") {
    return (answer as string[]).map((day) => FLOW_WEEK_DAY_LABELS[(FLOW_WEEK_DAYS as readonly string[]).indexOf(day)]).join(", ");
  }
  if (question.kind === "nums") {
    const values = answer as Record<string, string>;
    return (question.fields?.(ctx) ?? [])
      .filter((field) => values[field.key])
      .map((field) => `${field.label} ${values[field.key]} ${field.unit}`)
      .join(", ") || "Skipped";
  }
  const options = question.options?.(ctx) ?? [];
  const label = (value: string) => options.find((entry) => entry.value === value)?.label ?? value;
  return Array.isArray(answer) ? answer.map(label).join(", ") : label(answer as string);
}

export interface FlowReviewRow {
  id: string;
  section: FlowSection;
  prompt: string;
  answer: string;
}

/** Every visible core screen, then every visible optional one that has an answer, for the checkpoint list. */
export function getFlowReviewRows(ctx: FlowContext): FlowReviewRow[] {
  const rows: FlowReviewRow[] = [];
  for (const question of getVisibleFlowQuestions(ctx, "core")) {
    rows.push({ id: question.id, section: question.section, prompt: question.prompt, answer: formatFlowAnswer(question, ctx) });
  }
  for (const question of getVisibleFlowQuestions(ctx, "optional")) {
    if (!isFilled(question.read(ctx))) continue;
    rows.push({ id: question.id, section: question.section, prompt: question.prompt, answer: formatFlowAnswer(question, ctx) });
  }
  return rows;
}

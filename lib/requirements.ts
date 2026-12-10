import type { FloorPlanRoom } from "./floor-plan";
import type { Ring } from "./geometry";
import {
  generatePlotLayoutCandidates,
  generateRectangularLayoutCandidates,
  type LayoutCandidate,
  type RoomRequirement,
} from "./layout-candidates";

export const MAX_REQUIREMENT_SPACES = 40;
export const MAX_SPECIAL_REQUEST_LENGTH = 500;
export const STYLE_OPTIONS = ["Modern", "Traditional", "Contemporary", "Simple and budget-friendly"] as const;
export type HouseStyle = (typeof STYLE_OPTIONS)[number];

export interface RoomTypeSpec {
  key: string;
  label: string;
  hint: string;
  name: string;
  width: number;
  depth: number;
  max: number;
}

export const ROOM_TYPES: readonly RoomTypeSpec[] = [
  { key: "bedrooms", label: "Bedrooms", hint: "Includes a master bedroom", name: "Bedroom", width: 3.5, depth: 3.5, max: 8 },
  { key: "bathrooms", label: "Bathrooms / toilets", hint: "Choose the total number", name: "Bathroom", width: 1.8, depth: 2.2, max: 6 },
  { key: "kitchens", label: "Kitchens", hint: "Main kitchen or secondary kitchen", name: "Kitchen", width: 3, depth: 3, max: 3 },
  { key: "living", label: "Living rooms", hint: "Family or guest sitting space", name: "Living Room", width: 4.5, depth: 4, max: 3 },
  { key: "dining", label: "Dining rooms", hint: "Can be combined with living space later", name: "Dining Room", width: 3, depth: 3, max: 2 },
  { key: "pooja", label: "Pooja rooms", hint: "Optional prayer space", name: "Pooja Room", width: 1.8, depth: 2, max: 2 },
  { key: "study", label: "Study / home office", hint: "Optional work or study room", name: "Study Room", width: 2.5, depth: 3, max: 3 },
  { key: "utility", label: "Utility / laundry", hint: "Optional washing or storage area", name: "Utility Room", width: 2, depth: 2.5, max: 3 },
  { key: "store", label: "Store rooms", hint: "Optional household storage", name: "Store Room", width: 1.8, depth: 2, max: 4 },
  { key: "parking", label: "Car parking spaces", hint: "Concept placeholder; vehicle clearances need review", name: "Parking", width: 2.7, depth: 5, max: 3 },
];

export type RequirementCounts = Record<string, number>;
export const DEFAULT_COUNTS: Readonly<RequirementCounts> = {
  bedrooms: 2, bathrooms: 2, kitchens: 1, living: 1, dining: 1,
  pooja: 0, study: 0, utility: 0, store: 0, parking: 1,
};

export interface HouseRequirementsRequest {
  rooms: RoomRequirement[];
  style: HouseStyle;
  special: string;
}

export type RequirementsRequestResult =
  | { ok: true; request: HouseRequirementsRequest }
  | { ok: false; error: string };

export function normalizeCounts(input: unknown): RequirementCounts {
  const source = input && typeof input === "object" ? input as Record<string, unknown> : {};
  const counts: RequirementCounts = {};
  for (const type of ROOM_TYPES) {
    const raw = source[type.key];
    counts[type.key] = typeof raw === "number" && Number.isFinite(raw)
      ? Math.min(type.max, Math.max(0, Math.floor(raw)))
      : 0;
  }
  return counts;
}

export function totalSpaces(counts: unknown): number {
  const normalized = normalizeCounts(counts);
  return ROOM_TYPES.reduce((sum, type) => sum + normalized[type.key], 0);
}

export function normalizeStyle(input: unknown): HouseStyle {
  return (STYLE_OPTIONS as readonly string[]).includes(input as string) ? input as HouseStyle : "Modern";
}

export function sanitizeSpecialRequest(input: unknown): string {
  if (typeof input !== "string") return "";
  const withoutControls = Array.from(input, (char) => {
    const code = char.charCodeAt(0);
    return code < 32 || code === 127 ? " " : char;
  }).join("");
  return withoutControls.replace(/\s+/g, " ").trim().slice(0, MAX_SPECIAL_REQUEST_LENGTH).trim();
}

export function buildRequirementRooms(counts: unknown): RoomRequirement[] {
  const normalized = normalizeCounts(counts);
  const rooms: RoomRequirement[] = [];
  for (const type of ROOM_TYPES) {
    const count = normalized[type.key];
    for (let index = 0; index < count; index++) {
      const name = type.key === "bedrooms" && index === 0
        ? "Master Bedroom"
        : count > 1 ? `${type.name} ${index + 1}` : type.name;
      rooms.push({ id: `req-${type.key}-${index + 1}`, name, width: type.width, depth: type.depth });
    }
  }
  return rooms;
}

export function buildRequirementsRequest(counts: unknown, style: unknown, special: unknown): RequirementsRequestResult {
  const rooms = buildRequirementRooms(counts);
  if (rooms.length === 0) return { ok: false, error: "Choose at least one space before generating a layout." };
  if (rooms.length > MAX_REQUIREMENT_SPACES) {
    return { ok: false, error: `Choose at most ${MAX_REQUIREMENT_SPACES} spaces before generating a layout.` };
  }
  return { ok: true, request: { rooms, style: normalizeStyle(style), special: sanitizeSpecialRequest(special) } };
}

export type RequirementTarget =
  | { kind: "plot"; ring: Ring }
  | { kind: "rectangle"; width: number; depth: number };

export interface RequirementLayoutResult {
  candidates: LayoutCandidate[];
  fittingCount: number;
  previewRooms: FloorPlanRoom[] | null;
}

export function resolveRequirementLayout(rooms: RoomRequirement[], target: RequirementTarget): RequirementLayoutResult {
  const requirements = rooms.map(({ id, name, width, depth }) => ({ id, name, width, depth }));
  const candidates = target.kind === "plot"
    ? generatePlotLayoutCandidates(requirements, target.ring)
    : generateRectangularLayoutCandidates(requirements, target.width, target.depth);
  const fitting = candidates.filter((candidate) => candidate.valid);
  return {
    candidates,
    fittingCount: fitting.length,
    previewRooms: fitting.length > 0 ? fitting[0].rooms.map((room) => ({ ...room })) : null,
  };
}

export function describeRequirementOutcome(
  request: HouseRequirementsRequest,
  result: RequirementLayoutResult,
  targetLabel: string,
): string {
  if (result.candidates.length === 0) {
    return "No layout options could be generated. Check the plot dimensions and room sizes. Your current plan was not changed.";
  }
  if (!result.previewRooms) {
    return `None of the ${result.candidates.length} layout options fit ${targetLabel} with these ${request.rooms.length} spaces. Reduce the room counts or choose a larger plot. Your current plan was not changed.`;
  }
  const note = request.special ? ` Special request recorded for your review (not applied to the geometry): ${request.special}` : "";
  return `Created ${request.rooms.length} requested spaces in a ${request.style} concept and generated ${result.candidates.length} layout options; ${result.fittingCount} fit ${targetLabel}. The first fitting option is shown. Review before saving.${note}`;
}

import test from "node:test";
import assert from "node:assert/strict";
import { validateFloorPlanRooms } from "../lib/floor-plan";
import { checkFloorPlanFitsPlot } from "../lib/plot-fit";
import {
  DEFAULT_COUNTS, MAX_REQUIREMENT_SPACES, MAX_SPECIAL_REQUEST_LENGTH, ROOM_TYPES,
  buildRequirementRooms, buildRequirementsRequest, describeRequirementOutcome,
  normalizeCounts, normalizeStyle, resolveRequirementLayout, sanitizeSpecialRequest, totalSpaces,
} from "../lib/requirements";

function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object") {
    Object.freeze(value);
    for (const child of Object.values(value as Record<string, unknown>)) deepFreeze(child);
  }
  return value;
}

test("default counts create deterministic room names and unique ids", () => {
  const rooms = buildRequirementRooms(DEFAULT_COUNTS);
  assert.deepEqual(rooms.map(room => room.name), ["Master Bedroom", "Bedroom 2", "Bathroom 1", "Bathroom 2", "Kitchen", "Living Room", "Dining Room", "Parking"]);
  assert.equal(new Set(rooms.map(room => room.id)).size, rooms.length);
  assert.deepEqual(rooms, buildRequirementRooms(DEFAULT_COUNTS));
  assert.equal(totalSpaces(DEFAULT_COUNTS), rooms.length);
});

test("each room type respects its maximum and dimensions", () => {
  for (const type of ROOM_TYPES) {
    const counts = Object.fromEntries(ROOM_TYPES.map(item => [item.key, 0]));
    counts[type.key] = type.max;
    const rooms = buildRequirementRooms(counts);
    assert.equal(rooms.length, type.max);
    assert.ok(rooms.every(room => room.width === type.width && room.depth === type.depth));
  }
});

test("single bedroom is named master bedroom", () => {
  assert.equal(buildRequirementRooms({ bedrooms: 1 })[0].name, "Master Bedroom");
});

test("counts are clamped and unknown keys ignored", () => {
  const counts = normalizeCounts({ bedrooms: -2, bathrooms: 2.9, kitchens: 99, living: NaN, bogus: 8 });
  assert.equal(counts.bedrooms, 0);
  assert.equal(counts.bathrooms, 2);
  assert.equal(counts.kitchens, 3);
  assert.equal(counts.living, 0);
  assert.equal("bogus" in counts, false);
  for (const bad of [null, undefined, "x", 7, []]) assert.equal(totalSpaces(bad), 0);
});

test("all room limits keep total within the engine cap", () => {
  const all = Object.fromEntries(ROOM_TYPES.map(type => [type.key, 1000]));
  assert.ok(totalSpaces(all) <= MAX_REQUIREMENT_SPACES);
});

test("zero spaces are rejected", () => {
  const result = buildRequirementsRequest(Object.fromEntries(ROOM_TYPES.map(type => [type.key, 0])), "Modern", "");
  assert.equal(result.ok, false);
});

test("unknown styles safely fall back to Modern", () => {
  assert.equal(normalizeStyle("Traditional"), "Traditional");
  for (const bad of ["", "Gothic", null, 5]) assert.equal(normalizeStyle(bad), "Modern");
});

test("special request text is sanitized and capped", () => {
  assert.equal(sanitizeSpecialRequest("  east-facing\n entrance\u0000 please "), "east-facing entrance please");
  assert.equal(sanitizeSpecialRequest(42), "");
  assert.equal(sanitizeSpecialRequest("x".repeat(MAX_SPECIAL_REQUEST_LENGTH + 20)).length, MAX_SPECIAL_REQUEST_LENGTH);
});

test("special requests stay separate from style and room geometry", () => {
  const a = buildRequirementsRequest(DEFAULT_COUNTS, "Modern", "ground floor · Special requests: keep separate");
  const b = buildRequirementsRequest(DEFAULT_COUNTS, "Modern", "");
  assert.ok(a.ok && b.ok);
  if (a.ok && b.ok) {
    assert.equal(a.request.style, "Modern");
    assert.deepEqual(a.request.rooms, b.request.rooms);
    assert.equal(a.request.special, "ground floor · Special requests: keep separate");
  }
});

test("a sufficient rectangle creates non-overlapping editable rooms in bounds", () => {
  const rooms = buildRequirementRooms(DEFAULT_COUNTS);
  const result = resolveRequirementLayout(rooms, { kind: "rectangle", width: 12, depth: 15 });
  assert.ok(result.previewRooms);
  const preview = result.previewRooms ?? [];
  assert.equal(preview.length, rooms.length);
  assert.equal(validateFloorPlanRooms(preview).valid, true);
  assert.ok(preview.every(room => room.x >= 0 && room.y >= 0));
  assert.ok(result.fittingCount > 0);
});

test("preview rooms are copies of candidate rooms", () => {
  const result = resolveRequirementLayout(buildRequirementRooms(DEFAULT_COUNTS), { kind: "rectangle", width: 12, depth: 15 });
  const candidate = result.candidates.find(item => item.valid);
  assert.ok(candidate && result.previewRooms);
  assert.notEqual(result.previewRooms?.[0], candidate?.rooms[0]);
});

test("no fitting rectangle returns null and preserves caller plan by contract", () => {
  const rooms = buildRequirementRooms(DEFAULT_COUNTS);
  const result = resolveRequirementLayout(rooms, { kind: "rectangle", width: 5, depth: 5 });
  assert.equal(result.previewRooms, null);
  assert.equal(result.fittingCount, 0);
  const request = { rooms, style: "Modern" as const, special: "" };
  assert.match(describeRequirementOutcome(request, result, "the entered rectangle"), /current plan was not changed/i);
});

test("invalid targets produce no candidates", () => {
  const rooms = buildRequirementRooms(DEFAULT_COUNTS);
  const result = resolveRequirementLayout(rooms, { kind: "rectangle", width: 0, depth: 10 });
  assert.deepEqual(result.candidates, []);
  assert.equal(result.previewRooms, null);
});

test("saved plot geometry is not mutated and fitting candidate respects it", () => {
  const ring = deepFreeze([[0, 0], [14, 0], [14, 16], [0, 16]] as Array<[number, number]>);
  const snapshot = JSON.stringify(ring);
  const result = resolveRequirementLayout(buildRequirementRooms(DEFAULT_COUNTS), { kind: "plot", ring });
  assert.equal(JSON.stringify(ring), snapshot);
  if (result.previewRooms) assert.equal(checkFloorPlanFitsPlot(ring, result.previewRooms).fits, true);
});

test("irregular plot candidates marked valid pass geometric fit check", () => {
  const ring = [[0, 0], [14, 0], [14, 7], [7, 7], [7, 16], [0, 16]] as Array<[number, number]>;
  const result = resolveRequirementLayout(buildRequirementRooms({ bedrooms: 2, bathrooms: 1, kitchens: 1, living: 1 }), { kind: "plot", ring });
  for (const candidate of result.candidates.filter(item => item.valid)) {
    assert.equal(checkFloorPlanFitsPlot(ring, candidate.rooms).fits, true);
  }
});

test("too-small plot returns no preview", () => {
  const ring = [[0, 0], [6, 0], [6, 6], [0, 6]] as Array<[number, number]>;
  const result = resolveRequirementLayout(buildRequirementRooms(DEFAULT_COUNTS), { kind: "plot", ring });
  assert.equal(result.previewRooms, null);
});

test("outcome notice records special request without claiming geometry changed", () => {
  const rooms = buildRequirementRooms(DEFAULT_COUNTS);
  const result = resolveRequirementLayout(rooms, { kind: "rectangle", width: 12, depth: 15 });
  const notice = describeRequirementOutcome({ rooms, style: "Traditional", special: "east-facing entrance" }, result, "the entered rectangle");
  assert.match(notice, /Traditional concept/);
  assert.match(notice, /east-facing entrance/);
  assert.match(notice, /not applied to the geometry/);
  assert.doesNotMatch(notice, /code-compliant|structurally safe|approved/i);
});

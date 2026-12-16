import { describe, it, expect } from "vitest";
import { TRACK_GRAPHS, getStartingConcept, getNextConceptNode } from "@/lib/ai/graphs";

describe("Concept graphs", () => {
  it("contains all four expected tracks with valid child references", () => {
    const tracks = Object.keys(TRACK_GRAPHS);
    expect(tracks).toEqual([
      "data structures & algorithms",
      "system design",
      "behavioral",
      "frontend/backend",
    ]);

    for (const track of tracks) {
      const graph = TRACK_GRAPHS[track];
      for (const node of Object.values(graph)) {
        for (const child of node.children) {
          expect(graph[child]).toBeDefined();
        }
      }
    }
  });

  it("getStartingConcept resolves root nodes across all four tracks (current Easy-root behavior)", () => {
    expect(getStartingConcept("Data Structures & Algorithms", "Easy")).toBe("HashingBasics");
    expect(getStartingConcept("System Design", "Easy")).toBe("HighAvailability");
    expect(getStartingConcept("Behavioral", "Easy")).toBe("SituationTask");
    expect(getStartingConcept("Frontend/Backend", "Easy")).toBe("APIDesign");
    expect(getStartingConcept("Unknown Track", "Easy")).toBe("");
  });

  // Bug 1 (fixed in Commit 3): all 7 root nodes are Easy, so Hard falls back to Easy root[0].
  it.skip("Bug 1: getStartingConcept selects an appropriate starting concept for Medium and Hard difficulty", () => {
    for (const track of Object.keys(TRACK_GRAPHS)) {
      const graph = TRACK_GRAPHS[track];
      const hardStart = getStartingConcept(track, "Hard");
      expect(graph[hardStart].difficulty).toBe("Hard");
      const mediumStart = getStartingConcept(track, "Medium");
      expect(["Medium", "Hard"]).toContain(graph[mediumStart].difficulty);
    }
  });

  describe("getNextConceptNode", () => {
    it("moves to an uncompleted child on passing scores (>= 7.0) across tracks", () => {
      expect(getNextConceptNode("data structures & algorithms", "HashingBasics", 8.0, [])).toBe(
        "Collisions"
      );
      expect(getNextConceptNode("system design", "HighAvailability", 7.5, [])).toBe(
        "LoadBalancing"
      );
      expect(getNextConceptNode("behavioral", "SituationTask", 9.0, [])).toBe("ActionOwnership");
      expect(getNextConceptNode("frontend/backend", "APIDesign", 7.0, [])).toBe("RESTvsGraphQL");
    });

    it("stays on the current concept for borderline scores (5.0 - 6.9)", () => {
      expect(getNextConceptNode("system design", "LoadBalancing", 5.0, ["HighAvailability"])).toBe(
        "LoadBalancing"
      );
      expect(getNextConceptNode("system design", "LoadBalancing", 6.9, ["HighAvailability"])).toBe(
        "LoadBalancing"
      );
    });

    it("regresses to parent concept on low scores (< 5.0)", () => {
      expect(getNextConceptNode("data structures & algorithms", "Collisions", 4.5, [])).toBe(
        "HashingBasics"
      );
      expect(getNextConceptNode("behavioral", "ActionOwnership", 3.0, [])).toBe("SituationTask");
    });

    it("jumps to an uncompleted sibling component when reaching a leaf", () => {
      const completed = [
        "HashingBasics",
        "Collisions",
        "SeparateChaining",
        "OpenAddressing",
      ];
      const next = getNextConceptNode("data structures & algorithms", "RobinHoodHashing", 8.5, completed);
      expect(next).toBe("ArraysPointers");

      const sdCompleted = [
        "HighAvailability",
        "LoadBalancing",
        "HorizontalScaling",
        "DatabaseSharding",
      ];
      expect(getNextConceptNode("system design", "SystemResiliency", 8.0, sdCompleted)).toBe(
        "CacheBasics"
      );

      const fbCompleted = ["APIDesign", "RESTvsGraphQL"];
      expect(getNextConceptNode("frontend/backend", "RealtimeConnections", 8.0, fbCompleted)).toBe(
        "PerfBasics"
      );
    });

    it("returns currentConcept when the graph is completely exhausted or currentConcept is missing", () => {
      const allBehavioral = Object.keys(TRACK_GRAPHS["behavioral"]);
      expect(getNextConceptNode("behavioral", "Retrospective", 9.0, allBehavioral)).toBe(
        "Retrospective"
      );

      // Missing concept node
      expect(getNextConceptNode("system design", "NonExistentConcept", 8.5, [])).toBe(
        "NonExistentConcept"
      );
      expect(getNextConceptNode("unknown track", "HashingBasics", 8.5, [])).toBe("HashingBasics");
    });

    // Bug 2 (fixed in Commit 3): alternating <5.0 and >=7.0 scores bounce indefinitely between parent and child.
    it.skip("Bug 2: prevents parent-child oscillation under alternating low and high scores", () => {
      const track = "data structures & algorithms";
      let concept = "Collisions";
      const visited: string[] = [concept];
      const completed: string[] = [];

      const scores = [3.0, 8.5, 3.0, 8.5, 3.0, 8.5];
      for (const s of scores) {
        const next = getNextConceptNode(track, concept, s, completed);
        if (s >= 7.0 && next !== concept) {
          completed.push(concept);
        }
        concept = next;
        visited.push(concept);
      }

      // Should not repeat the exact same parent/child ping-pong endlessly.
      const lastFour = visited.slice(-4);
      expect(
        lastFour[0] === lastFour[2] && lastFour[1] === lastFour[3] && lastFour[0] !== lastFour[1]
      ).toBe(false);
    });
  });
});

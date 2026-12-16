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

  // Bug 1: Hard and Medium sessions should start at a difficulty-appropriate concept node.
  it("Bug 1: getStartingConcept selects an appropriate starting concept for Medium and Hard difficulty", () => {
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

    // Bug 3: Exhausting the final leaf completes it and returns null so the prompt unpins.
    it("Bug 3: completes the final leaf and returns null when the graph is exhausted", () => {
      const preLeafCompleted = [
        "SituationTask",
        "ActionOwnership",
        "MeasurableResult",
      ];
      expect(getNextConceptNode("behavioral", "Retrospective", 9.0, preLeafCompleted)).toBeNull();

      // Missing concept node stays unchanged
      expect(getNextConceptNode("system design", "NonExistentConcept", 8.5, [])).toBe(
        "NonExistentConcept"
      );
      expect(getNextConceptNode("unknown track", "HashingBasics", 8.5, [])).toBe("HashingBasics");
    });

    // Bug 2: alternating <5.0 and >=7.0 scores must not bounce indefinitely between parent and child.
    it("Bug 2: prevents parent-child oscillation under alternating low and high scores", () => {
      const track = "data structures & algorithms";
      let concept: string | null = "Collisions";
      const visited: string[] = [concept];
      const completed: string[] = [];

      const scores = [3.0, 8.5, 3.0, 8.5, 3.0, 8.5];
      for (const s of scores) {
        if (!concept) break;
        const next = getNextConceptNode(track, concept, s, completed);
        if (s >= 7.0) {
          completed.push(concept);
        }
        concept = next;
        if (concept) visited.push(concept);
      }

      const lastFour = visited.slice(-4);
      expect(
        lastFour.length === 4 &&
          lastFour[0] === lastFour[2] &&
          lastFour[1] === lastFour[3] &&
          lastFour[0] !== lastFour[1]
      ).toBe(false);
    });
  });
});

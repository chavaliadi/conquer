import { describe, it, expect, vi, beforeEach } from "vitest";

const VALID_SESSION_ID = "11111111-1111-4111-8111-111111111111";
const VALID_MSG_ID = "22222222-2222-4222-8222-222222222222";

const mockState = vi.hoisted(() => ({
  selectQueue: [] as any[],
  updatedValues: [] as Array<{ table: string; set: any }>,
  deletedCalls: [] as any[],
  batchCalled: false,
  mockChatCompletion: vi.fn(),
}));

vi.mock("@clerk/nextjs/server", () => ({
  auth: async () => ({ userId: "user_1" }),
  currentUser: async () => ({
    emailAddresses: [{ emailAddress: "user@example.com" }],
    firstName: "Test",
    lastName: "User",
  }),
}));

vi.mock("@/lib/ai/provider", () => {
  class ProviderGatewayError extends Error {
    category: string;
    constructor(opts: { message: string; category: string }) {
      super(opts.message);
      this.category = opts.category;
    }
  }
  return {
    ProviderGatewayError,
    getChatCompletion: (...args: any[]) => mockState.mockChatCompletion(...args),
  };
});

vi.mock("@/lib/db", () => {
  const makeQuery = (data: any, tableName: string) => {
    const promise: any = Promise.resolve(data);
    promise.where = () => makeQuery(data, tableName);
    promise.orderBy = () => makeQuery(data, tableName);
    promise.returning = () => Promise.resolve(data);
    return promise;
  };

  const mockDb = {
    select: () => ({
      from: (tbl: any) => {
        const next = mockState.selectQueue.length > 0 ? mockState.selectQueue.shift() : [];
        return makeQuery(next, tbl?.[Symbol.for("drizzle:Name")] || "unknown");
      },
    }),
    update: (tbl: any) => ({
      set: (values: any) => {
        const tableName =
          tbl?.overallScore !== undefined
            ? "sessions"
            : tbl?.avgScore !== undefined
              ? "progress"
              : tbl?.answerScore !== undefined
                ? "messages"
                : "unknown";
        mockState.updatedValues.push({ table: tableName, set: values });
        return makeQuery([{ id: VALID_SESSION_ID, ...values }], tableName);
      },
    }),
    insert: (tbl: any) => ({
      values: (values: any) => {
        const tableName = tbl?.avgScore !== undefined ? "progress" : "other";
        mockState.updatedValues.push({ table: tableName, set: values });
        return {
          returning: () => Promise.resolve([{ id: VALID_SESSION_ID, ...values }]),
          onConflictDoUpdate: () => Promise.resolve([]),
        };
      },
    }),
    delete: (tbl: any) => ({
      where: (clause: any) => {
        mockState.deletedCalls.push({ tbl, clause });
        return makeQuery([], "delete");
      },
    }),
    batch: async (queries: any[]) => {
      mockState.batchCalled = true;
      return Promise.all(queries);
    },
  };

  return { db: mockDb };
});

import { DELETE as deleteSession } from "@/app/api/sessions/route";
import { POST as endInterview } from "@/app/api/interview/end/route";
import { POST as scoreAnswer } from "@/app/api/interview/score/route";
import { mergeProfileStateDelta } from "@/lib/ai/graphs";

describe("Commit 3 correctness fixes", () => {
  beforeEach(() => {
    mockState.selectQueue = [];
    mockState.updatedValues = [];
    mockState.deletedCalls = [];
    mockState.batchCalled = false;
    mockState.mockChatCompletion.mockReset();
  });

  it("Bug 4: DELETE /api/sessions recomputes progress in the same transaction via db.batch", async () => {
    mockState.selectQueue = [
      [{ id: VALID_SESSION_ID, userId: "user_1", topic: "System Design", status: "COMPLETED" }],
    ];

    const res = await deleteSession(
      new Request(`http://localhost/api/sessions?sessionId=${VALID_SESSION_ID}`, {
        method: "DELETE",
      })
    );

    expect(res.status).toBe(200);
    expect(mockState.batchCalled).toBe(true);
    // Must both delete the session and issue progress recomputation/cleanup queries in the batch.
    const progressUpdates = mockState.updatedValues.filter((u) => u.table === "progress");
    expect(progressUpdates.length).toBeGreaterThanOrEqual(1);
    expect(mockState.deletedCalls.length).toBeGreaterThanOrEqual(2);
  });

  it("Bug 5: end/route keeps the 10 most recent weakAreas/strengths and clears resolved gaps", async () => {
    const existingWeak = [
      "OldestGap",
      "LoadBalancing",
      "Gap3",
      "Gap4",
      "Gap5",
      "Gap6",
      "Gap7",
      "Gap8",
      "Gap9",
      "Gap10",
    ];
    mockState.selectQueue = [
      [
        {
          id: VALID_SESSION_ID,
          userId: "user_1",
          topic: "System Design",
          difficulty: "Medium",
          status: "ACTIVE",
          completedConcepts: ["LoadBalancing"],
          profileState: {
            LoadBalancing: { status: "Strong", reason: "Explained L4 vs L7 cleanly" },
          },
        },
      ],
      [{ role: "user", content: "Explained load balancing and caching in depth." }],
      [
        {
          id: "prog_1",
          userId: "user_1",
          topic: "System Design",
          sessionsCount: 1,
          avgScore: 6.0,
          strengths: ["OldStrength", "S2", "S3", "S4", "S5", "S6", "S7", "S8", "S9", "S10"],
          weakAreas: existingWeak,
        },
      ],
    ];

    mockState.mockChatCompletion.mockResolvedValueOnce({
      content: JSON.stringify({
        overallScore: 8.5,
        dimensionScores: {
          technicalDepth: 8.5,
          specificity: 8.5,
          problemSolving: 8.5,
          communication: 8.5,
          starFormat: 8.0,
          followUpHandling: 8.5,
        },
        strengths: ["NewStrength", "Load balancing architecture"],
        gaps: ["NewestGap"],
        suggestions: ["Explore consistent hashing virtual nodes."],
        topicsNotCovered: [],
      }),
    });

    const res = await endInterview(
      new Request("http://localhost/api/interview/end", {
        method: "POST",
        body: JSON.stringify({ sessionId: VALID_SESSION_ID, durationSeconds: 180 }),
      })
    );
    expect(res.status).toBe(200);

    const progressWrite = mockState.updatedValues.find((u) => u.table === "progress");
    expect(progressWrite).toBeDefined();
    expect(progressWrite!.set.weakAreas).not.toContain("LoadBalancing");
    expect(progressWrite!.set.weakAreas).toContain("NewestGap");
    expect(progressWrite!.set.strengths).toContain("NewStrength");
    expect(progressWrite!.set.strengths).not.toContain("OldStrength");
    expect(progressWrite!.set.weakAreas.length).toBeLessThanOrEqual(10);
    expect(progressWrite!.set.strengths.length).toBeLessThanOrEqual(10);
  });

  it("Bug 6 (end/route): retries once on malformed judge JSON and records null overallScore without polluting progress", async () => {
    mockState.selectQueue = [
      [{ id: VALID_SESSION_ID, userId: "user_1", topic: "System Design", difficulty: "Medium", status: "ACTIVE" }],
      [{ role: "user", content: "Cache aside stores keys on demand." }],
    ];

    mockState.mockChatCompletion
      .mockResolvedValueOnce({ content: "not valid json {" })
      .mockResolvedValueOnce({ content: "still not valid json" });

    const res = await endInterview(
      new Request("http://localhost/api/interview/end", {
        method: "POST",
        body: JSON.stringify({ sessionId: VALID_SESSION_ID, durationSeconds: 90 }),
      })
    );

    expect(res.status).toBe(200);
    expect(mockState.mockChatCompletion).toHaveBeenCalledTimes(2);

    const sessionUpdate = mockState.updatedValues.find((u) => u.table === "sessions");
    expect(sessionUpdate!.set.overallScore).toBeNull();
    expect(sessionUpdate!.set.report).toMatchObject({ evaluationFailed: true });

    const progressWrite = mockState.updatedValues.find((u) => u.table === "progress");
    expect(progressWrite).toBeUndefined();
  });

  it("Bug 6 (score/route): retries once on malformed judge JSON and stores null score instead of fake 5.0", async () => {
    mockState.selectQueue = [
      [
        {
          id: VALID_SESSION_ID,
          userId: "user_1",
          topic: "System Design",
          difficulty: "Medium",
          activeDifficulty: "Medium",
          currentConcept: "CacheBasics",
          completedConcepts: [],
          profileState: {},
        },
      ],
      [{ id: VALID_MSG_ID, role: "user", content: "Cache stores hot reads in memory to lower latency." }],
      [{ role: "assistant", content: "Explain caching basics." }],
    ];

    mockState.mockChatCompletion
      .mockResolvedValueOnce({ content: "{broken json" })
      .mockResolvedValueOnce({ content: "definitely broken" });

    const res = await scoreAnswer(
      new Request("http://localhost/api/interview/score", {
        method: "POST",
        body: JSON.stringify({ sessionId: VALID_SESSION_ID, turnNumber: 2 }),
      })
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(mockState.mockChatCompletion).toHaveBeenCalledTimes(2);
    expect(body.score).toBeNull();
    expect(body.evaluationFailed).toBe(true);
  });

  it("Bug 7: constrains profileState keys to canonical TRACK_GRAPHS concepts instead of free-form LLM strings", async () => {
    mockState.selectQueue = [
      [
        {
          id: VALID_SESSION_ID,
          userId: "user_1",
          topic: "System Design",
          difficulty: "Medium",
          activeDifficulty: "Medium",
          currentConcept: "DistributedCache",
          completedConcepts: [],
          profileState: {},
        },
      ],
      [
        {
          id: VALID_MSG_ID,
          role: "user",
          content: "Redis Cluster shards keys across 16384 hash slots with replicas per primary.",
        },
      ],
      [{ role: "assistant", content: "How does distributed caching partition data?" }],
      [{ answerScore: 8.2 }],
      [], // optional progress lookup if score >= 7 clears weakAreas
    ];

    mockState.mockChatCompletion.mockResolvedValueOnce({
      content: JSON.stringify({
        score: 8.5,
        feedback: "Solid explanation of hash slots and replication.",
        profileDelta: {
          skill: "Redis Cluster Partitioning & Failover",
          status: "Strong",
          reason: "Understands slots and replica failover.",
        },
      }),
    });

    const res = await scoreAnswer(
      new Request("http://localhost/api/interview/score", {
        method: "POST",
        body: JSON.stringify({ sessionId: VALID_SESSION_ID, turnNumber: 2 }),
      })
    );

    expect(res.status).toBe(200);
    const sessionUpdate = mockState.updatedValues.find((u) => u.table === "sessions");
    expect(sessionUpdate).toBeDefined();
    expect(sessionUpdate!.set.profileState["Redis Cluster Partitioning & Failover"]).toBeUndefined();
    expect(sessionUpdate!.set.profileState["DistributedCache"]).toBeDefined();
  });

  it("Bug 8: repeated fast-path refusals update activeDifficulty downward instead of leaving candidate stuck on Hard", async () => {
    mockState.selectQueue = [
      [
        {
          id: VALID_SESSION_ID,
          userId: "user_1",
          topic: "System Design",
          difficulty: "Hard",
          activeDifficulty: "Hard",
          currentConcept: "DatabaseSharding",
          completedConcepts: [],
          profileState: {},
        },
      ],
      [{ id: VALID_MSG_ID, role: "user", content: "idk" }],
      [{ answerScore: 0.0 }], // prior turn was also a 0.0 refusal
    ];

    const res = await scoreAnswer(
      new Request("http://localhost/api/interview/score", {
        method: "POST",
        body: JSON.stringify({ sessionId: VALID_SESSION_ID, turnNumber: 4 }),
      })
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.score).toBe(0.0);

    const sessionUpdate = mockState.updatedValues.find((u) => u.table === "sessions");
    expect(sessionUpdate).toBeDefined();
    expect(sessionUpdate!.set.activeDifficulty).toBe("Medium");
  });

  it("Bug 6 (retry): end/route re-evaluates COMPLETED sessions whose evaluationFailed / overallScore is null", async () => {
    mockState.selectQueue = [
      [
        {
          id: VALID_SESSION_ID,
          userId: "user_1",
          topic: "System Design",
          difficulty: "Medium",
          status: "COMPLETED",
          overallScore: null,
          durationSeconds: 120,
          report: { evaluationFailed: true },
        },
      ],
      [{ role: "user", content: "Cache-aside checks Redis first before Postgres." }],
      [],
    ];

    mockState.mockChatCompletion.mockResolvedValueOnce({
      content: JSON.stringify({
        overallScore: 8.2,
        dimensionScores: { technicalDepth: 8.2 },
        strengths: ["Cache-aside"],
        gaps: [],
        suggestions: [],
        topicsNotCovered: [],
      }),
    });

    const res = await endInterview(
      new Request("http://localhost/api/interview/end", {
        method: "POST",
        body: JSON.stringify({ sessionId: VALID_SESSION_ID, durationSeconds: 120 }),
      })
    );

    expect(res.status).toBe(200);
    expect(mockState.mockChatCompletion).toHaveBeenCalledTimes(1);
    const sessionUpdate = mockState.updatedValues.find((u) => u.table === "sessions");
    expect(sessionUpdate!.set.overallScore).toBe(8.2);
  });

  it("Bug 7 (cap): mergeProfileStateDelta drops non-canonical keys and caps object size", () => {
    const merged = mergeProfileStateDelta({
      currentProfile: {
        "FreeForm Garbage": { status: "Weak", reason: "old", updatedAt: "2026-01-01T00:00:00Z" },
        "HighAvailability": { status: "Strong", reason: "ok", updatedAt: "2026-01-01T00:00:01Z" },
        "LoadBalancing": { status: "Average", reason: "ok", updatedAt: "2026-01-01T00:00:02Z" },
      },
      topic: "System Design",
      currentConcept: "CacheBasics",
      delta: { skill: "Caching Strategy", status: "Strong", reason: "Solid" },
      maxKeys: 2,
    });

    expect(merged["FreeForm Garbage"]).toBeUndefined();
    expect(Object.keys(merged)).toEqual(["CacheBasics", "LoadBalancing"]);
  });
});

export interface ConceptNode {
  name: string;
  questionPrompt: string;
  difficulty: "Easy" | "Medium" | "Hard";
  children: string[];
}

export type TopicGraph = Record<string, ConceptNode>;

export const TRACK_GRAPHS: Record<string, TopicGraph> = {
  "data structures & algorithms": {
    "HashingBasics": {
      name: "HashingBasics",
      difficulty: "Easy",
      questionPrompt: "Test the candidate on hashing fundamentals. Ask them how hash tables work, how hash functions convert keys to indices, and average case time complexity for search, insertion, and deletion.",
      children: ["Collisions"]
    },
    "Collisions": {
      name: "Collisions",
      difficulty: "Medium",
      questionPrompt: "Test the candidate on hash collisions. Probing how collisions happen (pigeonhole principle) and have them contrast the two primary collision resolution techniques: Chaining vs Open Addressing.",
      children: ["SeparateChaining", "OpenAddressing"]
    },
    "SeparateChaining": {
      name: "SeparateChaining",
      difficulty: "Medium",
      questionPrompt: "Drill on Separate Chaining implementation. Ask about list node structure, worst-case time complexities if all elements hash to the same bucket, and how modern structures optimize this (e.g. converting lists to self-balancing BSTs/Red-Black trees at high loads).",
      children: ["RobinHoodHashing"]
    },
    "OpenAddressing": {
      name: "OpenAddressing",
      difficulty: "Hard",
      questionPrompt: "Drill on Open Addressing. Probing Linear Probing vs Quadratic Probing vs Double Hashing. Ask how they handle search/insert, the problem of primary clustering, and how they handle deletions (tombstones).",
      children: ["RobinHoodHashing"]
    },
    "RobinHoodHashing": {
      name: "RobinHoodHashing",
      difficulty: "Hard",
      questionPrompt: "Probe advanced hashing optimization: Robin Hood Hashing. Explain the core concept (stealing from the rich to give to the poor), how it minimizes the variance of probe sequence lengths (PSLs), and why this makes searches much faster and more cache-friendly.",
      children: []
    },
    "ArraysPointers": {
      name: "ArraysPointers",
      difficulty: "Easy",
      questionPrompt: "Test basic array manipulation, memory layouts, and simple pointer updates. E.g., finding the duplicate element in a sorted array, reversing elements in-place, and space/time Big O complexities.",
      children: ["TwoPointers"]
    },
    "TwoPointers": {
      name: "TwoPointers",
      difficulty: "Medium",
      questionPrompt: "Test the Two Pointers pattern. Examples: finding two elements in a sorted array that sum to a target, removing duplicates in-place, or partitioning elements (like in quicksort). Ask for time and space complexities.",
      children: ["SlidingWindow", "BinarySearch"]
    },
    "SlidingWindow": {
      name: "SlidingWindow",
      difficulty: "Medium",
      questionPrompt: "Test the Sliding Window pattern. Probing fixed-size vs dynamic-size window strategies. Ask how to find maximum sum subarray of size K, or the longest substring with unique characters, explaining how pointers adjust.",
      children: ["SegmentTree"]
    },
    "BinarySearch": {
      name: "BinarySearch",
      difficulty: "Medium",
      questionPrompt: "Test Binary Search logic. Ask how to search in a sorted array, how to search in a rotated sorted array, or how to search over a monotonic answer range (binary search on answer). Focus on boundary condition edge cases.",
      children: ["SegmentTree"]
    },
    "SegmentTree": {
      name: "SegmentTree",
      difficulty: "Hard",
      questionPrompt: "Drill on advanced range queries: Segment Tree. Ask how they would support range sum or range min queries with point updates. Probe dynamic segment trees or coordinate compression for sparse/infinite range bounds.",
      children: []
    }
  },
  "system design": {
    "HighAvailability": {
      name: "HighAvailability",
      difficulty: "Easy",
      questionPrompt: "Ask basic high availability concepts. How to design a system with no single point of failure (SPOF), horizontal scaling basics, active-active vs active-passive configurations, and setting SLA/SLOs.",
      children: ["LoadBalancing"]
    },
    "LoadBalancing": {
      name: "LoadBalancing",
      difficulty: "Medium",
      questionPrompt: "Test Load Balancing. Compare DNS load balancing, Layer 4 (transport) vs Layer 7 (application) load balancing, algorithms (round-robin, least-connections, IP-hash), and how consistent hashing works.",
      children: ["HorizontalScaling"]
    },
    "HorizontalScaling": {
      name: "HorizontalScaling",
      difficulty: "Medium",
      questionPrompt: "Probing stateless horizontal scaling. Ask how servers share session state (JWTs, external session stores like Redis), how connection routing is maintained, and bottlenecks that arise at the database tier.",
      children: ["DatabaseSharding"]
    },
    "DatabaseSharding": {
      name: "DatabaseSharding",
      difficulty: "Hard",
      questionPrompt: "Drill database partitioning: Sharding. Compare range-based, hash-based, and directory-based sharding. Ask about selecting sharding keys, hotspots, join operations across shards, and transaction management.",
      children: ["SystemResiliency"]
    },
    "SystemResiliency": {
      name: "SystemResiliency",
      difficulty: "Hard",
      questionPrompt: "Drill advanced resiliency and consensus. Ask about database replication lag, read-replicas, split-brain scenario in clusters, and consensus algorithms (e.g. Raft or Paxos) in distributed configuration nodes.",
      children: []
    },
    "CacheBasics": {
      name: "CacheBasics",
      difficulty: "Easy",
      questionPrompt: "Test fundamental caching concepts. Why cache, memory vs disk speeds, Cache Hits vs Misses, and identifying appropriate cache layers (CDN, API gateway, application memory).",
      children: ["CachePolicies"]
    },
    "CachePolicies": {
      name: "CachePolicies",
      difficulty: "Medium",
      questionPrompt: "Test cache eviction policies. Have candidate explain and contrast LRU (Least Recently Used), LFU (Least Frequently Used), and FIFO eviction strategies, detailing memory/computation costs.",
      children: ["DistributedCache"]
    },
    "DistributedCache": {
      name: "DistributedCache",
      difficulty: "Hard",
      questionPrompt: "Test distributed caching systems (e.g. Redis Cluster, Memcached). Ask about consistent hashing, data distribution across slots, replication, node failovers, and caching high-traffic hotspots.",
      children: ["CacheConsistency"]
    },
    "CacheConsistency": {
      name: "CacheConsistency",
      difficulty: "Hard",
      questionPrompt: "Drill cache synchronization strategies: Write-Through, Write-Behind (Write-Back), and Cache-Aside. Ask how they handle race conditions, cache stampedes (thundering herd), and cache invalidation consistency guarantees.",
      children: []
    }
  },
  "behavioral": {
    "SituationTask": {
      name: "SituationTask",
      difficulty: "Easy",
      questionPrompt: "Establish behavioral situation and task context. Ask a question regarding a challenging project or conflict (e.g., 'Tell me about a time you had a tight deadline'). Drill for precise context: company, team size, goals, and constraints.",
      children: ["ActionOwnership"]
    },
    "ActionOwnership": {
      name: "ActionOwnership",
      difficulty: "Medium",
      questionPrompt: "Probe individual contributions (the 'Action' phase). Ask candidate exactly what *they* did, the engineering trade-offs they personally evaluated, conflicts they resolved, or technical directions they initiated. Refuse vague 'we' statements.",
      children: ["MeasurableResult"]
    },
    "MeasurableResult": {
      name: "MeasurableResult",
      difficulty: "Hard",
      questionPrompt: "Drill for quantitative impact (the 'Result' phase). Ask for numbers: e.g. percent latency reduction, cost savings, user metrics, scale support. Probe how they verified these metrics, and what happens if results fell short.",
      children: ["Retrospective"]
    },
    "Retrospective": {
      name: "Retrospective",
      difficulty: "Hard",
      questionPrompt: "Evaluate high-level retrospective and lessons learned. Ask the candidate to reflect on what they would do differently today, technical failures they had to debug, and how this experience shaped their future design/leadership styles.",
      children: []
    }
  },
  "frontend/backend": {
    "APIDesign": {
      name: "APIDesign",
      difficulty: "Easy",
      questionPrompt: "Test API design fundamentals. Ask candidate to design endpoints for a basic feature (e.g., shopping cart), explaining REST resource paths, HTTP methods, request payloads, and status codes.",
      children: ["RESTvsGraphQL"]
    },
    "RESTvsGraphQL": {
      name: "RESTvsGraphQL",
      difficulty: "Medium",
      questionPrompt: "Contrast REST APIs vs GraphQL vs gRPC. Ask about over-fetching, under-fetching, query schema versioning, network payloads, overhead cost comparisons, and suitable scenarios for each.",
      children: ["RealtimeConnections"]
    },
    "RealtimeConnections": {
      name: "RealtimeConnections",
      difficulty: "Hard",
      questionPrompt: "Drill real-time connection architectures. Probe Polling vs Long Polling vs Server-Sent Events (SSE) vs WebSockets. Ask about connection state, scale limits, load balancer configurations, and handling reconnection strategies.",
      children: []
    },
    "PerfBasics": {
      name: "PerfBasics",
      difficulty: "Easy",
      questionPrompt: "Test simple optimization principles. Ask about network latency, minification, image compression, CDN assets, and identifying client load performance bottlenecks.",
      children: ["Optimizations"]
    },
    "Optimizations": {
      name: "Optimizations",
      difficulty: "Medium",
      questionPrompt: "Test React rendering cycles and bundle optimization. Probing code splitting (dynamic imports), virtualization of large lists, reconciliation performance, memoization (useMemo, useCallback), and hydration bottlenecks.",
      children: ["ClientCaching"]
    },
    "ClientCaching": {
      name: "ClientCaching",
      difficulty: "Hard",
      questionPrompt: "Drill client-side data stores and service workers. Ask about service worker caching policies (Cache First, Network First, Stale-While-Revalidate), local state synchronization, and offline capabilities.",
      children: []
    }
  }
};

export interface ProfileSkillEntry {
  status: "Strong" | "Average" | "Weak";
  reason: string;
  updatedAt: string;
}

const VALID_PROFILE_STATUSES = new Set(["Strong", "Average", "Weak"]);
const MAX_PROFILE_STATE_KEYS = 10;

function getTrackGraph(topic: string): TopicGraph | undefined {
  return TRACK_GRAPHS[topic.toLowerCase().trim()];
}

function getGraphRoots(graph: TopicGraph): ConceptNode[] {
  const nodes = Object.values(graph);
  const allChildren = new Set(nodes.flatMap((n) => n.children));
  return nodes.filter((n) => !allChildren.has(n.name));
}

function getBfsOrder(graph: TopicGraph, roots: ConceptNode[]): ConceptNode[] {
  const visited = new Set<string>();
  const queue: ConceptNode[] = [...roots];
  const order: ConceptNode[] = [];

  for (const r of roots) {
    visited.add(r.name);
  }

  while (queue.length > 0) {
    const current = queue.shift()!;
    order.push(current);
    for (const childName of current.children) {
      if (!visited.has(childName) && graph[childName]) {
        visited.add(childName);
        queue.push(graph[childName]);
      }
    }
  }

  // Include any remaining isolated nodes if present
  for (const node of Object.values(graph)) {
    if (!visited.has(node.name)) {
      order.push(node);
    }
  }

  return order;
}

/**
 * Returns the starting concept node for a given track based on topic and difficulty selection.
 * Walks breadth-first from track roots so Medium and Hard interviews begin at an appropriately
 * leveled concept instead of falling back to Easy roots.
 */
export function getStartingConcept(topic: string, difficulty: "Easy" | "Medium" | "Hard"): string {
  const graph = getTrackGraph(topic);
  if (!graph) return "";

  const nodes = Object.values(graph);
  const roots = getGraphRoots(graph);
  const bfsOrder = getBfsOrder(graph, roots);

  if (difficulty === "Hard") {
    const matched =
      bfsOrder.find((n) => n.difficulty === "Hard") ||
      bfsOrder.find((n) => n.difficulty === "Medium") ||
      roots[0] ||
      nodes[0];
    return matched ? matched.name : "";
  }

  if (difficulty === "Medium") {
    const matched =
      bfsOrder.find((n) => n.difficulty === "Medium") ||
      bfsOrder.find((n) => n.difficulty === "Hard") ||
      roots[0] ||
      nodes[0];
    return matched ? matched.name : "";
  }

  const matched =
    roots.find((r) => r.difficulty === "Easy") ||
    roots[0] ||
    bfsOrder.find((n) => n.difficulty === "Easy") ||
    nodes[0];
  return matched ? matched.name : "";
}

/**
 * Transition algorithm along the graph.
 * Returns null once a track graph has been fully exhausted on a passing score (>= 7.0).
 * Only regresses to an uncompleted parent on low scores (< 5.0), preventing parent/child cycles.
 */
export function getNextConceptNode(
  topic: string,
  currentConcept: string,
  score: number,
  completedConcepts: string[]
): string | null {
  const graph = getTrackGraph(topic);
  if (!graph || !currentConcept) return currentConcept || null;

  const node = graph[currentConcept];
  if (!node) return currentConcept;

  const completedSet = new Set(completedConcepts);

  // If score is high (Pass/Competent), move forward and treat currentConcept as completed.
  if (score >= 7.0) {
    const completedAfterCurrent = new Set(completedSet);
    completedAfterCurrent.add(currentConcept);

    // 1. Move to uncompleted child nodes if any
    const nextChild = node.children.find((childName) => !completedAfterCurrent.has(childName));
    if (nextChild) return nextChild;

    // 2. If no uncompleted children, look for other uncompleted nodes in the graph
    const siblingNode = Object.keys(graph).find(
      (nodeName) => !completedAfterCurrent.has(nodeName)
    );
    if (siblingNode) return siblingNode;

    // Graph fully traversed
    return null;
  }

  // If score is low (Struggled, < 5.0), regress only to an uncompleted parent so we cannot
  // oscillate between an already-completed parent and a failing child.
  if (score < 5.0) {
    const parentNode = Object.values(graph).find(
      (n) => n.children.includes(currentConcept) && !completedSet.has(n.name)
    );
    if (parentNode) {
      return parentNode.name;
    }
  }

  // Borderline (5.0 - 6.9) or no uncompleted parent to regress to: probe current node further.
  return currentConcept;
}

export function advanceConceptGraph(
  topic: string,
  currentConcept: string | null,
  score: number,
  completedConcepts: string[]
): { nextConcept: string | null; completedConcepts: string[] } {
  if (!currentConcept) {
    return { nextConcept: null, completedConcepts };
  }

  const nextConcept = getNextConceptNode(topic, currentConcept, score, completedConcepts);
  const updatedCompleted =
    score >= 7.0
      ? Array.from(new Set([...completedConcepts, currentConcept]))
      : completedConcepts;

  return {
    nextConcept,
    completedConcepts: updatedCompleted,
  };
}

function normalizeSkillIdentifier(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function resolveCanonicalConceptKey(
  topic: string,
  rawSkill?: string | null,
  fallbackConcept?: string | null
): string | null {
  const graph = getTrackGraph(topic);
  if (!graph) return null;

  const validKeys = Object.keys(graph);
  if (rawSkill && typeof rawSkill === "string") {
    const trimmed = rawSkill.trim();
    if (graph[trimmed]) return trimmed;

    const normSkill = normalizeSkillIdentifier(trimmed);
    if (normSkill) {
      const matched = validKeys.find((k) => normalizeSkillIdentifier(k) === normSkill);
      if (matched) return matched;
    }
  }

  if (fallbackConcept && graph[fallbackConcept]) {
    return fallbackConcept;
  }

  return null;
}

export function mergeProfileStateDelta(params: {
  currentProfile: unknown;
  topic: string;
  currentConcept: string | null;
  delta?: { skill?: unknown; status?: unknown; reason?: unknown } | null;
  maxKeys?: number;
}): Record<string, ProfileSkillEntry> {
  const { currentProfile, topic, currentConcept, delta, maxKeys = MAX_PROFILE_STATE_KEYS } = params;
  const graph = getTrackGraph(topic);
  if (!graph) return {};

  const sanitized: Record<string, ProfileSkillEntry> = {};
  if (typeof currentProfile === "object" && currentProfile !== null && !Array.isArray(currentProfile)) {
    for (const [key, entry] of Object.entries(currentProfile as Record<string, any>)) {
      if (!graph[key] || typeof entry !== "object" || entry === null) continue;
      const status = VALID_PROFILE_STATUSES.has(entry.status) ? entry.status : "Average";
      sanitized[key] = {
        status,
        reason: typeof entry.reason === "string" ? entry.reason.slice(0, 240) : "",
        updatedAt: typeof entry.updatedAt === "string" ? entry.updatedAt : new Date(0).toISOString(),
      };
    }
  }

  if (delta && typeof delta === "object") {
    const canonicalKey = resolveCanonicalConceptKey(
      topic,
      typeof delta.skill === "string" ? delta.skill : null,
      currentConcept
    );
    if (canonicalKey) {
      const status =
        typeof delta.status === "string" && VALID_PROFILE_STATUSES.has(delta.status)
          ? (delta.status as ProfileSkillEntry["status"])
          : "Average";
      sanitized[canonicalKey] = {
        status,
        reason: typeof delta.reason === "string" ? delta.reason.slice(0, 240) : "",
        updatedAt: new Date().toISOString(),
      };
    }
  }

  const entries = Object.entries(sanitized);
  if (entries.length <= maxKeys) {
    return sanitized;
  }

  entries.sort((a, b) => Date.parse(b[1].updatedAt) - Date.parse(a[1].updatedAt));
  return Object.fromEntries(entries.slice(0, maxKeys));
}

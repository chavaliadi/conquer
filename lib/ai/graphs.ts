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

/**
 * Returns the starting concept node for a given track based on topic and difficulty selection.
 */
export function getStartingConcept(topic: string, difficulty: "Easy" | "Medium" | "Hard"): string {
  const normTopic = topic.toLowerCase().trim();
  const graph = TRACK_GRAPHS[normTopic];
  if (!graph) return "";

  // Find a node matching starting difficulty, or default to a root node
  const nodes = Object.values(graph);
  
  // Group roots (nodes that are not listed as children of any other node)
  const allChildren = new Set(nodes.flatMap((n) => n.children));
  const roots = nodes.filter((n) => !allChildren.has(n.name));

  // Match starting difficulty if possible, otherwise default to first root
  const matched = roots.find((r) => r.difficulty === difficulty) || roots[0] || nodes[0];
  return matched ? matched.name : "";
}

/**
 * Transition algorithm along the graph.
 */
export function getNextConceptNode(
  topic: string,
  currentConcept: string,
  score: number,
  completedConcepts: string[]
): string {
  const normTopic = topic.toLowerCase().trim();
  const graph = TRACK_GRAPHS[normTopic];
  if (!graph || !currentConcept) return currentConcept;

  const node = graph[currentConcept];
  if (!node) return currentConcept;

  const completedSet = new Set(completedConcepts);

  // If score is high (Pass/Competent), move forward
  if (score >= 7.0) {
    // 1. Move to uncompleted child nodes if any
    const nextChild = node.children.find((childName) => !completedSet.has(childName));
    if (nextChild) return nextChild;

    // 2. If no uncompleted children, look for other roots or uncompleted siblings in the graph
    const siblingNode = Object.keys(graph).find(
      (nodeName) => nodeName !== currentConcept && !completedSet.has(nodeName)
    );
    if (siblingNode) return siblingNode;
    
    // Graph fully traversed, stay on current (or loop back to first)
    return currentConcept;
  }
  
  // If score is low (Struggled, < 5.0), drop back to parent/foundation node if available
  if (score < 5.0) {
    // Find parent node that has currentConcept in children
    const parentNode = Object.values(graph).find((n) => n.children.includes(currentConcept));
    if (parentNode) {
      // Regress to parent concept to test fundamentals again
      return parentNode.name;
    }
  }

  // If score is medium (Borderline, 5.0 - 6.9), stay on the same node to probe with follow-ups
  return currentConcept;
}

import { getEmbedding } from "./provider";

// Global cache for resume chunks and their embeddings
// Key: userId, Value: { resumeTextHash, chunks, embeddings }
interface CacheEntry {
  resumeText: string;
  chunks: string[];
  embeddings: number[][];
}

const resumeEmbeddingCache = new Map<string, CacheEntry>();

/**
 * Splits text into logical chunks of roughly chunkSize characters with chunkOverlap overlap.
 */
export function chunkText(text: string, chunkSize = 500, chunkOverlap = 100): string[] {
  if (!text) return [];
  
  // Clean text a bit
  const cleanText = text.replace(/\s+/g, " ").trim();
  const chunks: string[] = [];
  
  let start = 0;
  while (start < cleanText.length) {
    const end = Math.min(start + chunkSize, cleanText.length);
    let chunk = cleanText.substring(start, end);
    
    // Try to break at a space boundary if we're not at the very end
    if (end < cleanText.length) {
      const lastSpace = chunk.lastIndexOf(" ");
      if (lastSpace > chunkSize * 0.7) {
        chunk = chunk.substring(0, lastSpace);
      }
    }
    
    chunks.push(chunk);
    start += chunk.length - chunkOverlap;
    
    // Guarantee forward progress
    if (chunk.length <= chunkOverlap) {
      start = end;
    }
  }
  
  return chunks;
}

/**
 * Calculates dot product between two vectors.
 */
function dotProduct(a: number[], b: number[]): number {
  let sum = 0;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    sum += a[i] * b[i];
  }
  return sum;
}

/**
 * Calculates the magnitude of a vector.
 */
function magnitude(a: number[]): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    sum += a[i] * a[i];
  }
  return Math.sqrt(sum);
}

/**
 * Calculates cosine similarity between two vectors.
 */
export function cosineSimilarity(a: number[], b: number[]): number {
  const magA = magnitude(a);
  const magB = magnitude(b);
  if (magA === 0 || magB === 0) return 0;
  return dotProduct(a, b) / (magA * magB);
}

/**
 * In-memory RAG retrieval: checks cache for pre-computed chunks and embeddings for the user,
 * computes query embedding, and returns top k matching chunks.
 */
export async function retrieveRelevantResumeContext(
  userId: string,
  resumeText: string,
  query: string,
  topK = 2
): Promise<string> {
  if (!resumeText || !query) return "";

  let cached = resumeEmbeddingCache.get(userId);

  // If cache is invalid or missing, build it
  if (!cached || cached.resumeText !== resumeText) {
    console.log(`[RAG] Embedding cache miss for user ${userId}. Generating embeddings...`);
    const chunks = chunkText(resumeText, 600, 100);
    const embeddings: number[][] = [];
    
    // Generate embeddings for chunks sequentially (to respect rate limits)
    for (const chunk of chunks) {
      try {
        const emb = await getEmbedding(chunk);
        embeddings.push(emb);
      } catch (err) {
        console.error(`[RAG] Error embedding chunk: "${chunk.substring(0, 30)}..."`, err);
        // Add zero array as fallback to avoid crashing but keep indices aligned
        embeddings.push(new Array(1536).fill(0));
      }
    }

    cached = {
      resumeText,
      chunks,
      embeddings,
    };
    resumeEmbeddingCache.set(userId, cached);
    console.log(`[RAG] Successfully embedded and cached ${chunks.length} resume chunks.`);
  }

  // Compute embedding for the query
  try {
    const queryEmbedding = await getEmbedding(query);
    
    // Score all chunks
    const scoredChunks = cached.chunks.map((chunk, idx) => {
      const chunkEmb = cached!.embeddings[idx];
      const score = cosineSimilarity(queryEmbedding, chunkEmb);
      return { chunk, score };
    });

    // Sort by score and take top k
    scoredChunks.sort((a, b) => b.score - a.score);
    const topChunks = scoredChunks.slice(0, topK).map((sc) => sc.chunk);

    console.log(`[RAG] Retrieved top ${topK} resume chunks for query: "${query.substring(0, 40)}..."`);
    return topChunks.join("\n\n");
  } catch (err) {
    console.error("[RAG] Failed to retrieve context, returning slice fallback:", err);
    // If embedding fails, fall back to a slice of the resume
    return resumeText.slice(0, 1500);
  }
}

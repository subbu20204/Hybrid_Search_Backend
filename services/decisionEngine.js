const Groq = require("groq-sdk");

const groq = new Groq({
  apiKey: process.env.GROQ_API_KEY,
});

/**
 * Uses LLM to analyze refund requests with hybrid intelligence.
 *
 * HYBRID APPROACH:
 *   1. Structured data (PostgreSQL) → Provides policy rules and constraints
 *   2. Semantic search (Milvus) → Surfaces relevant policy clauses
 *   3. LLM (Groq) → Fuses both to make intelligent, context-aware decisions
 *
 * @param {object} policy           - Row from refund_policies.
 * @param {object} rules            - Key-value object from policy_structured_rules.
 * @param {string} condition        - Item condition reported by the customer.
 * @param {string} reason           - Return reason provided by the customer.
 * @param {number} daysSincePurchase
 * @param {Array<{text: string, type: string, score: number}>} matchingClauses - Semantic search results from Milvus.
 * @returns {{ decision: string, confidence: number, reasons: string[] }}
 */
async function evaluateRefund(policy, rules, condition, reason, daysSincePurchase, matchingClauses = []) {
  
  const semanticContext = matchingClauses.length > 0
    ? matchingClauses.slice(0, 3).map((c, i) => 
        `${i + 1}. "${c.text}" (relevance: ${(c.score * 100).toFixed(1)}%)`
      ).join('\n')
    : "No highly relevant clauses found.";

  const prompt = `You are a refund policy analyst. Evaluate this return request and make a decision.

CUSTOMER REQUEST:
- Reason: "${reason}"
- Item condition: ${condition}
- Days since purchase: ${daysSincePurchase}

COMPANY POLICY (Structured Data):
- Return window: ${policy.return_window_days} days
- Restocking fee: ${policy.restocking_fee_percent}%
- Free return shipping: ${policy.free_return_shipping ? 'Yes' : 'No'}
- Policy rules: ${JSON.stringify(rules, null, 2)}

RELEVANT POLICY CLAUSES (From Semantic Search):
${semanticContext}

INSTRUCTIONS:
1. Analyze the request against the structured policy and semantic matches
2. Make a decision: APPROVED, DENIED, or PARTIAL
3. Provide confidence score (0.0 to 1.0)
4. List 2-4 clear, specific reasons explaining your decision
5. Consider semantic matches to provide context-aware reasoning

RETURN FORMAT (JSON only, no markdown):
{
  "decision": "APPROVED" | "DENIED" | "PARTIAL",
  "confidence": 0.85,
  "reasons": ["reason 1", "reason 2", "reason 3"]
}`;

  try {
    const response = await groq.chat.completions.create({
      model: "llama-3.3-70b-versatile",
      messages: [
        {
          role: "system",
          content: "You are a precise refund policy analyst. Always return valid JSON without markdown formatting."
        },
        {
          role: "user",
          content: prompt
        }
      ],
      response_format: { type: "json_object" },
      temperature: 0.3,
    });

    const result = JSON.parse(response.choices[0].message.content);

    const validDecisions = ['APPROVED', 'DENIED', 'PARTIAL'];
    if (!validDecisions.includes(result.decision)) {
      throw new Error(`Invalid decision: ${result.decision}`);
    }

    return {
      decision: result.decision,
      confidence: Math.min(Math.max(result.confidence, 0), 1),
      reasons: Array.isArray(result.reasons) ? result.reasons : [result.reasons || "Decision based on policy analysis"]
    };

  } catch (error) {
    console.error('[LLM Decision Error]', error.message);

    const err = new Error(`Failed to evaluate refund request: ${error.message}`);
    err.status = 500;
    throw err;
  }
}

module.exports = {
  evaluateRefund,
};

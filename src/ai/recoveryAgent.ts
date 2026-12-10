import { FunctionDeclaration, Type, type Content } from "@google/genai";
import { getServerEnv } from "@/config/env";
import { MATCHING_CONFIG } from "@/config/matching";
import { ForbiddenError } from "@/domain/errors";
import { getGeminiClient, runWithTimeoutAndRetry } from "./client";
import { PROMPT_INJECTION_SYSTEM_GUARD, wrapUntrustedText } from "./promptSafety";

export const ALLOWED_AGENT_TOOLS = [
  "searchCandidates",
  "compareItems",
  "askClarifyingQuestion",
  "createChallenge",
  "notifyUser",
  "proposeHandover",
] as const;

export type AllowedAgentTool = (typeof ALLOWED_AGENT_TOOLS)[number];

const AGENT_TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: "searchCandidates",
    description: "Record a candidate search step when scanning potential matches.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        reason: { type: Type.STRING, description: "Why candidate search is being run." },
      },
      required: ["reason"],
    },
  },
  {
    name: "compareItems",
    description: "Summarize an attribute/visual comparison check between lost and found items.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        summary: { type: Type.STRING, description: "Brief comparison finding." },
      },
      required: ["summary"],
    },
  },
  {
    name: "askClarifyingQuestion",
    description: "Ask a clarifying question to narrow down ambiguous details.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        question: { type: Type.STRING, description: "Non-sensitive clarifying question." },
      },
      required: ["question"],
    },
  },
  {
    name: "createChallenge",
    description: "Prepare server-side hidden-attribute challenge questions for the claimant.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        strategy: {
          type: Type.STRING,
          description: "Brief explanation of which hidden attributes are being verified.",
        },
      },
      required: ["strategy"],
    },
  },
  {
    name: "notifyUser",
    description: "Send an in-app and push notification update to a participant.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        recipientRole: { type: Type.STRING, description: "LOSER or FINDER" },
        title: { type: Type.STRING },
        body: { type: Type.STRING },
      },
      required: ["recipientRole", "title", "body"],
    },
  },
  {
    name: "proposeHandover",
    description: "Propose a safe public meeting place after ownership is VERIFIED.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        venueName: { type: Type.STRING },
        reason: { type: Type.STRING },
      },
      required: ["venueName", "reason"],
    },
  },
];

export type AgentToolHandler = (
  toolName: AllowedAgentTool,
  args: Record<string, unknown>
) => Promise<Record<string, unknown>>;

export interface AgentRunResult {
  stepsExecuted: number;
  finalNote: string;
  toolsUsed: AllowedAgentTool[];
}

/**
 * Runs a bounded Gemini function-calling turn strictly within ALLOWED_AGENT_TOOLS
 * and MATCHING_CONFIG.agent.maxSteps. State transitions and thresholds stay in TypeScript code.
 */
export async function runRecoveryAgentTurn(params: {
  objective: string;
  contextSummary: string;
  executeTool: AgentToolHandler;
}): Promise<AgentRunResult> {
  const env = getServerEnv();
  const ai = getGeminiClient();

  const systemPrompt = [
    PROMPT_INJECTION_SYSTEM_GUARD,
    "You are the Lost & Found Detective Recovery Agent.",
    "You may ONLY call tools from the provided allow-listed declarations.",
    "NEVER reveal hidden verification answers, serial numbers, or personal emails/phones.",
    "Call the necessary tools concisely, then summarize your action in 1 sentence.",
  ].join(" ");

  const contents: Content[] = [
    {
      role: "user",
      parts: [
        {
          text: [
            systemPrompt,
            `Objective: ${params.objective}`,
            wrapUntrustedText("case_context", params.contextSummary),
          ].join("\n\n"),
        },
      ],
    },
  ];

  const toolsUsed: AllowedAgentTool[] = [];
  let stepsExecuted = 0;

  while (stepsExecuted < MATCHING_CONFIG.agent.maxSteps) {
    stepsExecuted += 1;
    const response = await runWithTimeoutAndRetry("recoveryAgentStep", () =>
      ai.models.generateContent({
        model: env.GEMINI_FLASH_MODEL,
        contents,
        config: {
          tools: [{ functionDeclarations: AGENT_TOOL_DECLARATIONS }],
        },
      })
    );

    const calls = response.functionCalls;
    if (!calls || calls.length === 0) {
      return {
        stepsExecuted,
        finalNote: response.text?.trim() || "Agent workflow step completed.",
        toolsUsed,
      };
    }

    const modelParts = calls.map((call) => ({
      functionCall: {
        name: call.name,
        args: call.args ?? {},
      },
    }));
    contents.push({ role: "model", parts: modelParts });

    const responseParts: Array<{
      functionResponse: { name: string; response: Record<string, unknown> };
    }> = [];

    for (const call of calls) {
      const toolName = call.name ?? "";
      if (!ALLOWED_AGENT_TOOLS.includes(toolName as AllowedAgentTool)) {
        throw new ForbiddenError(`Agent attempted disallowed tool: ${toolName}`);
      }
      const allowedTool = toolName as AllowedAgentTool;
      toolsUsed.push(allowedTool);

      const args = (call.args ?? {}) as Record<string, unknown>;
      const toolOutput = await params.executeTool(allowedTool, args);

      responseParts.push({
        functionResponse: {
          name: allowedTool,
          response: toolOutput,
        },
      });
    }

    contents.push({ role: "user", parts: responseParts });
  }

  return {
    stepsExecuted,
    finalNote: "Agent reached maximum step cap and yielded control to deterministic workflow.",
    toolsUsed,
  };
}

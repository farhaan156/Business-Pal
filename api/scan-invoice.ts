// This runs on Vercel's server, NOT in the browser — the API key below
// is read from an environment variable and never sent to the client.
import type { VercelRequest, VercelResponse } from "@vercel/node"

type ScanKind = "image" | "pdf" | "csv"

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" })
    return
  }

  const { kind, data, mediaType } = req.body as {
    kind?: ScanKind
    data?: string
    mediaType?: string
  }

  if (!kind || !data) {
    res.status(400).json({ error: "Missing kind or data" })
    return
  }
  if ((kind === "image" || kind === "pdf") && !mediaType) {
    res.status(400).json({ error: "Missing mediaType for image/pdf upload" })
    return
  }

  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) {
    res.status(500).json({ error: "Server is missing ANTHROPIC_API_KEY. Set it in Vercel → Project → Settings → Environment Variables." })
    return
  }

  const instruction =
    "Read every line item on this invoice/receipt/stock file and respond with " +
    "ONLY a JSON array — no markdown fences, no explanation, nothing else. Each entry must look " +
    'like {"name": string, "qty": number, "unitPrice": number}. "unitPrice" must be the plain ' +
    "numeric price per unit with no currency symbol. If quantity isn't explicitly stated, use 1. " +
    "If you can't find any items at all, return []."

  let content: Record<string, unknown>[]
  if (kind === "image") {
    content = [
      { type: "image", source: { type: "base64", media_type: mediaType, data } },
      { type: "text", text: instruction },
    ]
  } else if (kind === "pdf") {
    content = [
      { type: "document", source: { type: "base64", media_type: "application/pdf", data } },
      { type: "text", text: instruction },
    ]
  } else {
    // csv — plain text, no base64 needed
    content = [
      { type: "text", text: `Here is the content of a CSV invoice/stock file:\n\n${data}\n\n${instruction}` },
    ]
  }

  try {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: "claude-sonnet-5",
        max_tokens: 1024,
        messages: [{ role: "user", content }],
      }),
    })

    if (!response.ok) {
      const errText = await response.text()
      res.status(response.status).json({ error: `Claude API error: ${errText}` })
      return
    }

    const responseData = await response.json()
    const textBlock = (responseData.content || []).find((b: { type: string }) => b.type === "text")
    const raw = (textBlock?.text || "[]").trim()
    const cleaned = raw.replace(/```json|```/g, "").trim()

    let items
    try {
      items = JSON.parse(cleaned)
    } catch {
      res.status(502).json({ error: "AI response wasn't valid JSON — try a clearer file." })
      return
    }

    res.status(200).json({ items })
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Unknown server error" })
  }
}

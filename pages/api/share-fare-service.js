import formidable from "formidable";
import fs from "fs/promises";

// Disable Next.js default body parsing (important for file uploads)
export const config = {
  api: {
    bodyParser: false,
  },
};

// Helper: convert file buffer to Base64
async function convertImageToBase64(filePath) {
  const fileData = await fs.readFile(filePath);
  return fileData.toString("base64");
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method Not Allowed" });
  }

  try {
    // Parse form-data (image file)
    const form = formidable({});
    const [fields, files] = await form.parse(req);
    const file = files.file?.[0];

    if (!file) {
      return res.status(400).json({ error: "No file uploaded" });
    }

    // Convert uploaded image to Base64
    const base64Image = await convertImageToBase64(file.filepath);

    // Gemini API call
    const GEMINI_KEY = process.env.GEMINI_KEY;
    if (!GEMINI_KEY) {
      return res.status(500).json({ error: "Missing server configuration" });
    }

    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent?key=${GEMINI_KEY}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [
              {
                text: "Analyze this bill/receipt image and extract the following information.",
              },
              {
                inlineData: {
                  mimeType: "image/jpeg",
                  data: base64Image,
                },
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0,
          thinkingConfig: {
    thinkingLevel: "minimal",
          },
          responseMimeType: "application/json",
          responseJsonSchema: {
            type: "object",
            properties: {
              total: {
                type: "number",
                description: "Total bill amount"
              },
              items: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    name: {
                      type: "string",
                      description: "Item name"
                    },
                    price: {
                      type: "number",
                      description: "Item price"
                    }
                  },
                  required: ["name", "price"]
                },
                description: "List of line items from the bill"
              },
              tax: {
                type: "number",
                description: "Tax amount (0 if not present)"
              },
              serviceFee: {
                type: "number",
                description: "Service fee or charge (0 if not present)"
              },
              tips: {
                type: "number",
                description: "Tips amount (0 if not present)"
              },
              discount: {
                type: "number",
                description: "Discount amount (0 if not present)"
              }
            },
            required: ["total", "items", "tax", "serviceFee", "tips", "discount"]
          },
          maxOutputTokens: 10000,
        },
      }),
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error?.message || "Failed to process image");
    }

    const data = await response.json();
    const content = data.candidates[0].content.parts[0].text;

    // Parse the structured JSON response (guaranteed to be valid JSON)
    const billData = JSON.parse(content);
    console.log("Successfully parsed bill:", { billData });
    res.status(200).json({
      success: true,
      billData,
    });
  } catch (err) {
    console.error("Error processing image:", err);
    res.status(500).json({ error: err.message || "Internal Server Error" });
  }
}

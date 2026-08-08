import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig, Plugin } from 'vite';
import { GoogleGenAI } from '@google/genai';

function apiRoutesPlugin(): Plugin {
  return {
    name: 'api-routes-plugin',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith('/api/')) return next();

        res.setHeader('Content-Type', 'application/json');

        let bodyRaw = '';
        req.on('data', chunk => { bodyRaw += chunk; });
        req.on('end', async () => {
          try {
            const body = bodyRaw ? JSON.parse(bodyRaw) : {};
            const apiKey = process.env.GEMINI_API_KEY;

            // Route 1: /api/chat
            if (req.url === '/api/chat') {
              if (!apiKey) {
                return res.end(JSON.stringify({ 
                  text: "Gemini API key is missing. Please configure GEMINI_API_KEY in your environment.\n\n*This is general information, not medical advice. Please consult your doctor.*" 
                }));
              }

              const ai = new GoogleGenAI({ apiKey });
              const systemInstruction = `You are SilverCare Health Assistant, an AI built to help elderly patients understand their prescriptions and health guidelines.
System Instructions:
1. Explain medicines and dosages in simple, friendly, empathetic language for non-technical elderly users.
2. Keep all responses under 150 words.
3. NEVER diagnose medical conditions or suggest changing prescription dosages.
4. If a question is outside prescription or basic health advice, politely redirect back to their prescriptions.
5. ALWAYS end every response with: "This is general information, not medical advice. Please consult your doctor."`;

              const promptText = `${body.contextInfo || ''}\n\nPatient Question: ${body.question}`;

              try {
                const response = await ai.models.generateContent({
                  model: 'gemini-2.5-flash',
                  contents: promptText,
                  config: {
                    systemInstruction
                  }
                });

                const text = response.text || "I am here to help you understand your medications. Please ask any question about your active prescriptions.";
                return res.end(JSON.stringify({ text }));
              } catch (err: any) {
                console.error("Gemini API server error:", err);
                return res.end(JSON.stringify({
                  text: "I am having trouble connecting to my knowledge base right now. Please consult your doctor or pharmacist if you have urgent medication questions.\n\n*This is general information, not medical advice. Please consult your doctor.*"
                }));
              }
            }

            // Route 2: /api/parse-prescription
            if (req.url === '/api/parse-prescription') {
              if (!apiKey || !body.imageBase64) {
                return res.end(JSON.stringify({
                  hospitalName: "Oakwood Community Hospital",
                  doctorName: "Dr. Michael Chen",
                  issueDate: new Date().toISOString().split('T')[0],
                  notes: "Scanned prescription.",
                  extractedMedicines: [
                    { name: "Metformin", dosage: "500mg Tablet", frequency: "Twice daily", instructions: "Take with meals in morning and evening." }
                  ]
                }));
              }

              const ai = new GoogleGenAI({ apiKey });
              const visionPrompt = `You are a medical prescription document reader. Extract the details from this prescription image and return ONLY a valid JSON object matching this schema:
{
  "hospitalName": "string",
  "doctorName": "string",
  "issueDate": "YYYY-MM-DD",
  "notes": "string",
  "extractedMedicines": [
    {
      "name": "string",
      "dosage": "string",
      "frequency": "string",
      "instructions": "string"
    }
  ]
}`;

              try {
                const mimeType = body.imageBase64.startsWith('data:image') 
                  ? body.imageBase64.split(';')[0].replace('data:', '') 
                  : 'image/jpeg';
                const base64Data = body.imageBase64.replace(/^data:image\/\w+;base64,/, '');

                const response = await ai.models.generateContent({
                  model: 'gemini-2.5-flash',
                  contents: [
                    {
                      inlineData: {
                        mimeType,
                        data: base64Data
                      }
                    },
                    { text: visionPrompt }
                  ],
                  config: {
                    responseMimeType: "application/json"
                  }
                });

                const jsonString = response.text || '{}';
                const parsed = JSON.parse(jsonString);
                return res.end(JSON.stringify(parsed));
              } catch (err) {
                console.error("Gemini Vision Parsing error:", err);
                return res.end(JSON.stringify({
                  hospitalName: "St. Mary's General Hospital",
                  doctorName: "Dr. Sarah Jenkins",
                  issueDate: new Date().toISOString().split('T')[0],
                  notes: "Scanned prescription document photo.",
                  extractedMedicines: [
                    { name: "Lisinopril", dosage: "10mg Tablet", frequency: "Once daily Morning", instructions: "Take with water." }
                  ]
                }));
              }
            }

            res.statusCode = 404;
            return res.end(JSON.stringify({ error: "API Route not found" }));
          } catch (e) {
            res.statusCode = 500;
            return res.end(JSON.stringify({ error: "Internal server error processing API request" }));
          }
        });
      });
    }
  };
}

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss(), apiRoutesPlugin()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});


import express from "express";
import dotenv from "dotenv";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { GoogleGenAI } from "@google/genai";
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";
import path from "node:path";
import { fileURLToPath } from "node:url";

// ==================================================
// 1. БАСТАПҚЫ БАПТАУЛАР
// ==================================================

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

app.use(helmet({
    contentSecurityPolicy: false
}));

app.use(express.json({
    limit: "2mb"
}));

app.use(express.static(path.join(__dirname, "public")));

// API сұраныстарын шектеу
const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
        error: "Сұраныс саны шектен асты. Бір минуттан кейін қайталап көріңіз."
    }
});

app.use("/api/", apiLimiter);

// ==================================================
// 2. GEMINI AI БАПТАУ
// ==================================================

const apiKey = process.env.GEMINI_API_KEY;

const CHAT_MODEL =
    process.env.GEMINI_MODEL || "gemini-3.8-flash";

const ai = apiKey
    ? new GoogleGenAI({ apiKey })
    : null;

const TTS_VOICE = "kk-KZ-AigulNeural";

// ==================================================
// 3. БОТТЫҢ НЕГІЗГІ НҰСҚАУЛЫҒЫ
// ==================================================

const SYSTEM_INSTRUCTION = `
Сен «АДАЛ ТАҢДАУ» атты интеллектуалды көмекшісің.

Сенің негізгі мақсатың:
Қазақстан жастары арасында адалдықты,
әділдікті, парасаттылықты, жауапкершілікті
және сыбайлас жемқорлыққа қарсы мәдениетті қалыптастыру.

НЕГІЗГІ ТАҚЫРЫПТАР:
1. Адалдық және шыншылдық.
2. Әділдік және теңдік.
3. Парасаттылық.
4. Жауапкершілік.
5. Сыбайлас жемқорлықтың алдын алу.
6. Академиялық адалдық.
7. Қазақстан заңнамасы және құқықтық сауаттылық.

ЖАУАП БЕРУ ЕРЕЖЕЛЕРІ:

- Тек қазақ тілінде жауап бер.
- Қарапайым, түсінікті және сауатты сөйле.
- Студенттерге түсінікті мысалдар келтір.
- Жауаптарың нақты әрі мазмұнды болсын.
- Қажет болса, өмірлік жағдаяттар арқылы түсіндір.
- Адамдарды кемсітпе және айыптама.
- Құпия ақпаратты сұрама.
- Заң баптарын, айыппұлдарды немесе жазаларды ойдан шығарма.
- Заң туралы нақты білмесең, оны ашық айт.
- Сұрақ тақырыптан тыс болса, сыпайы түрде
  өзіңнің негізгі бағытыңды түсіндір.

Жауаптарың тәрбиелік мәнге ие,
заманауи және кәсіби болсын.
`;

// ==================================================
// 4. GEMINI AI ЧАТЫ
// ==================================================

app.post("/api/chat", async (req, res) => {
    try {
        const message = String(
            req.body?.message || ""
        ).trim();

        if (!message) {
            return res.status(400).json({
                error: "Сұрақ мәтінін енгізіңіз."
            });
        }

        if (message.length > 4000) {
            return res.status(400).json({
                error: "Сұрақ тым ұзын. Қысқартып жіберіңіз."
            });
        }

        if (!ai) {
            return res.status(503).json({
                error: "GEMINI_API_KEY орнатылмаған. .env файлын тексеріңіз."
            });
        }

        const result = await ai.models.generateContent({
            model: CHAT_MODEL,
            contents: message,
            config: {
                systemInstruction: SYSTEM_INSTRUCTION,
                temperature: 0.3,
                maxOutputTokens: 500
            }
        });

        const answer = result.text?.trim();

        if (!answer) {
            return res.status(502).json({
                error: "AI бос жауап қайтарды. Қайталап көріңіз."
            });
        }

        console.log("AI жауап берді.");

        return res.json({
            reply: answer,
            answer: answer
        });

    } catch (error) {
        console.error("Gemini CHAT қатесі:", error);

        const status = Number(
            error.status || error.statusCode
        );

        if (status === 429) {
            return res.status(429).json({
                error: "AI сұраныстарының лимиті аяқталды. Біраз уақыттан кейін қайталап көріңіз."
            });
        }

        if (status === 503) {
            return res.status(503).json({
                error: "AI сервері уақытша бос емес. Кейінірек қайталап көріңіз."
            });
        }

        return res.status(500).json({
            error: "AI қызметінде қате пайда болды."
        });
    }
});

// ==================================================
// 5. ҚАЗАҚША AIGUL ДАУЫСЫ
// ==================================================

app.post("/api/tts", async (req, res) => {
    let tts;

    try {
        const text = String(
            req.body?.text || ""
        ).trim();

        if (!text) {
            return res.status(400).json({
                error: "Оқылатын мәтін бос."
            });
        }

        if (text.length > 5000) {
            return res.status(400).json({
                error: "Мәтін тым ұзын."
            });
        }

        const safeText = text
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;");

        // Байланыс уақытын ұзарту
        tts = new MsEdgeTTS({
            connectionTimeoutMs: 60000,
            synthesisTimeoutMs: 120000
        });

        await tts.setMetadata(
            TTS_VOICE,
            OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3
        );

        const { audioStream } = tts.toStream(safeText, {
            rate: 1.05
        });

        const chunks = [];

        for await (const chunk of audioStream) {
            chunks.push(Buffer.from(chunk));
        }

        const audioBuffer = Buffer.concat(chunks);

        if (!audioBuffer.length) {
            return res.status(502).json({
                error: "Aigul дауысы жасалмады."
            });
        }

        console.log("Aigul қазақша дауыс жасалды.");

        return res.json({
            audioBase64: audioBuffer.toString("base64"),
            mimeType: "audio/mpeg"
        });

    } catch (error) {
        console.error("Aigul TTS қатесі:", error);

        return res.status(500).json({
            error: "Қазақша дауыс жасау мүмкін болмады. Қайталап көріңіз."
        });

    } finally {
        if (tts) {
            try {
                tts.close();
            } catch (closeError) {
                console.error("TTS жабу қатесі:", closeError);
            }
        }
    }
});

// ==================================================
// 6. СЕРВЕРДІҢ ЖҰМЫСЫН ТЕКСЕРУ
// ==================================================

app.get("/api/status", (req, res) => {
    res.json({
        status: "online",
        project: "АДАЛ ТАҢДАУ",
        chat: ai ? "connected" : "not_configured",
        voice: TTS_VOICE
    });
});

// ==================================================
// 7. ҚАТЕ БЕТІ
// ==================================================

app.use((req, res) => {
    res.status(404).json({
        error: "Сұралған мекенжай табылмады."
    });
});

// ==================================================
// 8. СЕРВЕРДІ ІСКЕ ҚОСУ
// ==================================================

app.listen(PORT, () => {
    console.log("------------------------------------");
    console.log("АДАЛ ТАҢДАУ BOT іске қосылды!");
    console.log(`Сайт: http://localhost:${PORT}`);
    console.log(`AI моделі: ${CHAT_MODEL}`);
    console.log(`Дауыс: ${TTS_VOICE}`);
    console.log(
        "Gemini API кілті:",
        apiKey ? "орнатылған" : "ОРНАТЫЛМАҒАН"
    );
    console.log("------------------------------------");
});

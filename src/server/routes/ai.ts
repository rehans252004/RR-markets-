import type { Content, GenerateContentResponse } from '@google/genai';
import { Router } from 'express';
import {
  createGeminiClient,
  formatGeminiError,
  GEMINI_CHAT_MODELS,
  GEMINI_ROLE_PRESETS,
  GEMINI_VOICES,
  isGeminiConfigured,
  isTransientGeminiError,
  withGeminiRetry,
  type GeminiChatModelId,
  type GeminiRoleId,
} from '../ai/geminiClient';
import { sanitizeText } from '../security/sanitize';

const VALID_MODELS = new Set<GeminiChatModelId>([
  'gemini-3.1-flash-lite',
  'gemini-4-hydrogen',
  'gemini-4-neon',
  'gemini-4-carbon',
]);

const VALID_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);

export function createAiRouter(): Router {
  const router = Router();

  router.get('/catalog', (_req, res) => {
    res.json({
      configured: isGeminiConfigured(),
      models: GEMINI_CHAT_MODELS,
      roles: Object.values(GEMINI_ROLE_PRESETS).map((r) => ({
        id: r.id,
        label: r.label,
        systemInstruction: r.systemInstruction,
      })),
      voices: GEMINI_VOICES,
      liveModel: 'gemini-3.8-live',
      videoModel: 'gemini-omni-1.2-flash',
    });
  });

  // Multi-turn streaming Gemini chatbot maintaining conversation history and system role
  router.post('/chat', async (req, res) => {
    const modelRaw = String(req.body?.model || 'gemini-4-hydrogen') as GeminiChatModelId;
    const requestedModel: GeminiChatModelId = VALID_MODELS.has(modelRaw)
      ? modelRaw
      : 'gemini-4-hydrogen';

    const roleId = String(req.body?.roleId || 'market_analyst') as GeminiRoleId;
    const preset = GEMINI_ROLE_PRESETS[roleId] || GEMINI_ROLE_PRESETS.market_analyst;
    const customSys =
      typeof req.body?.customSystemInstruction === 'string'
        ? sanitizeText(req.body.customSystemInstruction, 600)
        : '';

    const systemInstruction = customSys
      ? `${preset.systemInstruction}\n\nAdditional user role guidance: ${customSys}`
      : preset.systemInstruction;

    const rawMessages = Array.isArray(req.body?.messages) ? req.body.messages : [];
    const cleaned: { role: 'user' | 'model'; text: string }[] = rawMessages
      .filter(
        (m: any) =>
          m &&
          (m.role === 'user' || m.role === 'model') &&
          typeof m.text === 'string' &&
          m.text.trim().length > 0
      )
      .slice(-30)
      .map((m: any) => ({
        role: m.role as 'user' | 'model',
        text: sanitizeText(m.text, 6000),
      }));

    if (cleaned.length === 0 || cleaned[cleaned.length - 1].role !== 'user') {
      res.status(400).json({ error: 'Please enter a message to send to Gemini.' });
      return;
    }

    const latestUserMessage = cleaned[cleaned.length - 1].text;
    const priorHistory: Content[] = cleaned.slice(0, -1).map((m) => ({
      role: m.role,
      parts: [{ text: m.text }],
    }));

    try {
      const ai = createGeminiClient();

      const openStreamWithFirstChunk = async (modelId: GeminiChatModelId) => {
        const chat = ai.chats.create({
          model: modelId,
          history: priorHistory,
          config: {
            systemInstruction,
          },
        });
        const stream = await chat.sendMessageStream({ message: latestUserMessage });
        const iterator = stream[Symbol.asyncIterator]();
        const first = await iterator.next();
        return { iterator, first };
      };

      let activeModel: GeminiChatModelId = requestedModel;
      let fallbackFrom: GeminiChatModelId | undefined;
      let streamState: {
        iterator: AsyncIterator<GenerateContentResponse>;
        first: IteratorResult<GenerateContentResponse>;
      };

      try {
        streamState = await withGeminiRetry(
          () => openStreamWithFirstChunk(requestedModel),
          1,
          650
        );
      } catch (primaryErr) {
        // If the default general model is overloaded (503), fall back transparently to Flash Lite
        if (requestedModel === 'gemini-4-hydrogen' && isTransientGeminiError(primaryErr)) {
          activeModel = 'gemini-3.1-flash-lite';
          fallbackFrom = 'gemini-4-hydrogen';
          streamState = await withGeminiRetry(
            () => openStreamWithFirstChunk('gemini-3.1-flash-lite'),
            1,
            650
          );
        } else {
          throw primaryErr;
        }
      }

      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders();

      if (fallbackFrom) {
        res.write(
          `data: ${JSON.stringify({ meta: { model: activeModel, fallbackFrom } })}\n\n`
        );
      }

      if (!streamState.first.done && streamState.first.value?.text) {
        res.write(`data: ${JSON.stringify({ delta: streamState.first.value.text })}\n\n`);
      }

      while (true) {
        const next = await streamState.iterator.next();
        if (next.done) break;
        if (next.value?.text) {
          res.write(`data: ${JSON.stringify({ delta: next.value.text })}\n\n`);
        }
      }

      res.write(`data: ${JSON.stringify({ done: true, model: activeModel, fallbackFrom })}\n\n`);
      res.end();
    } catch (err) {
      const formatted = formatGeminiError(err);
      if (!res.headersSent) {
        res.status(formatted.status).json({ error: formatted.message });
      } else {
        res.write(`data: ${JSON.stringify({ error: formatted.message })}\n\n`);
        res.end();
      }
    }
  });

  // Image-to-Video Animation via Interactions API using gemini-omni-1.2-flash
  router.post('/animate-video', async (req, res) => {
    const rawImage = typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64.trim() : '';
    const rawMime = typeof req.body?.mimeType === 'string' ? req.body.mimeType.trim().toLowerCase() : '';
    const prompt = sanitizeText(req.body?.prompt || '', 800);
    const aspectRatio = req.body?.aspectRatio === '9:16' ? '9:16' : '16:9';

    if (!rawImage) {
      res.status(400).json({ error: 'Please upload a photo to animate.' });
      return;
    }

    const mimeType = VALID_IMAGE_MIMES.has(rawMime) ? rawMime : 'image/png';
    const base64Data = rawImage.includes(',') ? rawImage.split(',')[1] : rawImage;

    if (!base64Data || base64Data.length > 14_000_000) {
      res.status(400).json({ error: 'Image is empty or exceeds the 10MB upload limit.' });
      return;
    }

    const motionPrompt =
      prompt ||
      'Smooth cinematic camera motion bringing this financial/trading scene gently to life with subtle depth and lighting.';

    try {
      const ai = createGeminiClient();
      const interaction = await withGeminiRetry(
        () =>
          ai.interactions.create(
            {
              model: 'gemini-omni-1.2-flash',
              input: [
                {
                  type: 'image',
                  mime_type: mimeType,
                  data: base64Data,
                },
                {
                  type: 'text',
                  text: motionPrompt,
                },
              ],
              background: false,
              store: false,
              stream: false,
              response_format: {
                type: 'video',
                aspect_ratio: aspectRatio,
              },
            },
            { timeout: 300000 }
          ),
        1,
        1000
      );

      const videoPart = interaction.output_video;
      if (!videoPart || (!videoPart.data && !videoPart.uri)) {
        res.status(502).json({
          error:
            'Video generation completed without a playable video payload. Please try a clearer image or prompt.',
        });
        return;
      }

      res.json({
        model: 'gemini-omni-1.2-flash',
        aspectRatio,
        mimeType: videoPart.mime_type || 'video/mp4',
        dataBase64: videoPart.data || null,
        uri: videoPart.uri || null,
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  return router;
}

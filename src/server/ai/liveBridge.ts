import { Modality, type LiveServerMessage } from '@google/genai';
import type { IncomingMessage } from 'http';
import { WebSocket } from 'ws';
import {
  createGeminiClient,
  formatGeminiError,
  GEMINI_ROLE_PRESETS,
  GEMINI_VOICES,
  type GeminiRoleId,
} from './geminiClient';
import { sanitizeText } from '../security/sanitize';

export async function handleLiveVoiceConnection(
  clientWs: WebSocket,
  request: IncomingMessage
): Promise<void> {
  const url = new URL(request.url || '/ws/live', `http://${request.headers.host || 'localhost'}`);
  const voiceParam = url.searchParams.get('voice') || 'Zephyr';
  const voiceName = (GEMINI_VOICES as readonly string[]).includes(voiceParam)
    ? voiceParam
    : 'Zephyr';

  const roleParam = (url.searchParams.get('role') || 'market_analyst') as GeminiRoleId;
  const rolePreset = GEMINI_ROLE_PRESETS[roleParam] || GEMINI_ROLE_PRESETS.market_analyst;

  let session: Awaited<ReturnType<ReturnType<typeof createGeminiClient>['live']['connect']>> | null =
    null;

  try {
    const ai = createGeminiClient();
    session = await ai.live.connect({
      model: 'gemini-3.8-live',
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: { prebuiltVoiceConfig: { voiceName } },
        },
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        systemInstruction: `${rolePreset.systemInstruction} Keep spoken voice answers concise, natural, and conversational.`,
      },
      callbacks: {
        onopen: () => {
          if (clientWs.readyState === WebSocket.OPEN) {
            clientWs.send(
              JSON.stringify({
                type: 'ready',
                model: 'gemini-3.8-live',
                voice: voiceName,
                role: rolePreset.label,
              })
            );
          }
        },
        onmessage: (message: LiveServerMessage) => {
          if (clientWs.readyState !== WebSocket.OPEN) return;
          const content = message.serverContent;

          if (content?.inputTranscription?.text) {
            clientWs.send(
              JSON.stringify({
                type: 'inputTranscript',
                text: content.inputTranscription.text,
              })
            );
          }

          if (content?.outputTranscription?.text) {
            clientWs.send(
              JSON.stringify({
                type: 'outputTranscript',
                text: content.outputTranscription.text,
              })
            );
          }

          for (const part of content?.modelTurn?.parts ?? []) {
            if (part.inlineData?.data) {
              clientWs.send(
                JSON.stringify({
                  type: 'audio',
                  audio: part.inlineData.data,
                })
              );
            }
          }

          if (content?.interrupted) {
            clientWs.send(JSON.stringify({ type: 'interrupted' }));
          }

          if (content?.turnComplete) {
            clientWs.send(JSON.stringify({ type: 'turnComplete' }));
          }
        },
        onerror: (err: unknown) => {
          if (clientWs.readyState === WebSocket.OPEN) {
            const formatted = formatGeminiError(err);
            clientWs.send(JSON.stringify({ type: 'error', error: formatted.message }));
          }
        },
        onclose: () => {
          if (clientWs.readyState === WebSocket.OPEN) {
            clientWs.send(JSON.stringify({ type: 'closed' }));
            clientWs.close();
          }
        },
      },
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    if (clientWs.readyState === WebSocket.OPEN) {
      clientWs.send(JSON.stringify({ type: 'error', error: formatted.message }));
      clientWs.close();
    }
    return;
  }

  clientWs.on('message', (raw) => {
    if (!session) return;
    try {
      const msg = JSON.parse(raw.toString()) as {
        type?: string;
        audio?: string;
        text?: string;
      };
      if (msg.type === 'audio' && typeof msg.audio === 'string' && msg.audio.length > 0) {
        session.sendRealtimeInput({
          audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
        });
      } else if (msg.type === 'text' && typeof msg.text === 'string' && msg.text.trim()) {
        session.sendRealtimeInput({
          text: sanitizeText(msg.text, 1000),
        });
      }
    } catch {
      // ignore malformed frames
    }
  });

  clientWs.on('close', () => {
    try {
      session?.close();
    } catch {
      // ignore cleanup errors
    }
    session = null;
  });
}

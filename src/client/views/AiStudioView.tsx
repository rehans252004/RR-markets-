import {
  Film,
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  Sparkles,
  Upload,
  Volume2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api } from '../api/client';

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  model?: string;
}

interface TranscriptEntry {
  id: string;
  speaker: 'You' | 'Gemini';
  text: string;
}

function float32ToInt16Base64(float32: Float32Array): string {
  const int16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  const bytes = new Uint8Array(int16.buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64Int16ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const count = Math.floor(bytes.byteLength / 2);
  const out = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    out[i] = view.getInt16(i * 2, true) / 32768;
  }
  return out;
}

export function AiStudioView() {
  const [activeTab, setActiveTab] = useState<'chat' | 'voice' | 'video'>('chat');
  const [catalog, setCatalog] = useState<{
    configured: boolean;
    models: { id: string; label: string; tier: string; bestFor: string }[];
    roles: { id: string; label: string; systemInstruction: string }[];
    voices: string[];
    liveModel: string;
    videoModel: string;
  } | null>(null);

  // Chatbot state
  const [chatModel, setChatModel] = useState('gemini-4-hydrogen');
  const [chatRole, setChatRole] = useState('market_analyst');
  const [customRoleHint, setCustomRoleHint] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [chatStreaming, setChatStreaming] = useState(false);
  const [chatError, setChatError] = useState('');
  const chatScrollRef = useRef<HTMLDivElement | null>(null);

  // Live Voice state & refs
  const [voiceName, setVoiceName] = useState('Zephyr');
  const [voiceRole, setVoiceRole] = useState('market_analyst');
  const [voiceState, setVoiceState] = useState<'idle' | 'connecting' | 'live'>('idle');
  const [voiceError, setVoiceError] = useState('');
  const [voiceTranscripts, setVoiceTranscripts] = useState<TranscriptEntry[]>([]);
  const [voiceTextNudge, setVoiceTextNudge] = useState('');

  const liveWsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const isLiveActiveRef = useRef<boolean>(false);

  // Image-to-Video state
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string>('');
  const [imageBase64, setImageBase64] = useState<string>('');
  const [imageMimeType, setImageMimeType] = useState<string>('image/png');
  const [videoPrompt, setVideoPrompt] = useState<string>(
    'Smooth cinematic camera push-in with subtle ambient reflections and natural motion.'
  );
  const [aspectRatio, setAspectRatio] = useState<'16:9' | '9:16'>('16:9');
  const [videoLoading, setVideoLoading] = useState(false);
  const [videoError, setVideoError] = useState('');
  const [generatedVideoUrl, setGeneratedVideoUrl] = useState<string>('');
  const [videoElapsed, setVideoElapsed] = useState(0);

  useEffect(() => {
    api
      .getAiCatalog()
      .then(setCatalog)
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [messages, chatStreaming]);

  useEffect(() => {
    if (!videoLoading) {
      setVideoElapsed(0);
      return;
    }
    const id = window.setInterval(() => setVideoElapsed((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [videoLoading]);

  // Ensure mic & WebSocket teardown on unmount
  useEffect(() => {
    return () => {
      stopVoiceSession();
    };
  }, []);

  const stopQueuedOutputAudio = () => {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // ignore stopped source
      }
    }
    activeSourcesRef.current = [];
    if (outputCtxRef.current) {
      nextStartTimeRef.current = outputCtxRef.current.currentTime;
    } else {
      nextStartTimeRef.current = 0;
    }
  };

  const stopVoiceSession = () => {
    isLiveActiveRef.current = false;
    stopQueuedOutputAudio();

    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch {
        // ignore
      }
      processorRef.current = null;
    }
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }
    if (inputCtxRef.current) {
      void inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }
    if (outputCtxRef.current) {
      void outputCtxRef.current.close().catch(() => {});
      outputCtxRef.current = null;
    }
    if (liveWsRef.current) {
      try {
        liveWsRef.current.close();
      } catch {
        // ignore
      }
      liveWsRef.current = null;
    }
    setVoiceState('idle');
  };

  const appendTranscript = (speaker: 'You' | 'Gemini', chunkText: string) => {
    const clean = chunkText.trim();
    if (!clean) return;
    setVoiceTranscripts((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.speaker === speaker) {
        return [
          ...prev.slice(0, -1),
          { ...last, text: `${last.text} ${clean}`.replace(/\s+/g, ' ').trim() },
        ];
      }
      return [...prev, { id: `${Date.now()}-${Math.random()}`, speaker, text: clean }];
    });
  };

  const playPcm24kChunk = (base64Audio: string) => {
    const ctx = outputCtxRef.current;
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    const samples = base64Int16ToFloat32(base64Audio);
    if (samples.length === 0) return;
    const buffer = ctx.createBuffer(1, samples.length, 24000);
    buffer.getChannelData(0).set(samples);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);

    const startAt = Math.max(ctx.currentTime, nextStartTimeRef.current);
    source.start(startAt);
    nextStartTimeRef.current = startAt + buffer.duration;
    activeSourcesRef.current.push(source);
    source.onended = () => {
      activeSourcesRef.current = activeSourcesRef.current.filter((s) => s !== source);
    };
  };

  const startVoiceSession = async () => {
    if (voiceState !== 'idle') return;
    setVoiceError('');
    setVoiceState('connecting');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          sampleRate: 16000,
          echoCancellation: true,
          noiseSuppression: true,
        },
      });
      mediaStreamRef.current = stream;

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      const outputCtx = new AudioContext({ sampleRate: 24000 });
      inputCtxRef.current = inputCtx;
      outputCtxRef.current = outputCtx;
      nextStartTimeRef.current = outputCtx.currentTime;

      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${proto}//${window.location.host}/ws/live?voice=${encodeURIComponent(
        voiceName
      )}&role=${encodeURIComponent(voiceRole)}`;
      const ws = new WebSocket(wsUrl);
      liveWsRef.current = ws;

      ws.onopen = () => {
        isLiveActiveRef.current = true;
        const source = inputCtx.createMediaStreamSource(stream);
        const processor = inputCtx.createScriptProcessor(4096, 1, 1);
        processorRef.current = processor;

        processor.onaudioprocess = (ev) => {
          if (!isLiveActiveRef.current || !liveWsRef.current || liveWsRef.current.readyState !== WebSocket.OPEN) {
            return;
          }
          const base64 = float32ToInt16Base64(ev.inputBuffer.getChannelData(0));
          liveWsRef.current.send(JSON.stringify({ type: 'audio', audio: base64 }));
        };

        source.connect(processor);
        processor.connect(inputCtx.destination);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as {
            type?: string;
            audio?: string;
            text?: string;
            error?: string;
          };
          if (msg.type === 'ready') {
            setVoiceState('live');
          } else if (msg.type === 'audio' && msg.audio) {
            playPcm24kChunk(msg.audio);
          } else if (msg.type === 'inputTranscript' && msg.text) {
            appendTranscript('You', msg.text);
          } else if (msg.type === 'outputTranscript' && msg.text) {
            appendTranscript('Gemini', msg.text);
          } else if (msg.type === 'interrupted') {
            stopQueuedOutputAudio();
          } else if (msg.type === 'error' && msg.error) {
            setVoiceError(msg.error);
            stopVoiceSession();
          } else if (msg.type === 'closed') {
            stopVoiceSession();
          }
        } catch {
          // ignore invalid frame
        }
      };

      ws.onerror = () => {
        setVoiceError('Live WebSocket connection error. Verify GEMINI_API_KEY in Settings > Secrets.');
        stopVoiceSession();
      };

      ws.onclose = () => {
        if (isLiveActiveRef.current) {
          stopVoiceSession();
        }
      };
    } catch (err) {
      setVoiceError(
        err instanceof Error
          ? `Microphone / Voice setup error: ${err.message}`
          : 'Unable to access microphone for live voice conversation.'
      );
      stopVoiceSession();
    }
  };

  const streamTurn = async (historyToSend: ChatMessage[], targetModel: string) => {
    const modelPlaceholderId = `${Date.now()}-m`;
    setMessages([
      ...historyToSend,
      { id: modelPlaceholderId, role: 'model', text: '', model: targetModel },
    ]);
    setChatStreaming(true);

    try {
      await api.streamAiChat(
        {
          model: targetModel,
          roleId: chatRole,
          customSystemInstruction: customRoleHint.trim() || undefined,
          messages: historyToSend.map((m) => ({ role: m.role, text: m.text })),
        },
        (delta) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === modelPlaceholderId ? { ...m, text: m.text + delta } : m
            )
          );
        },
        (meta) => {
          if (meta.model) {
            const label = meta.fallbackFrom
              ? `${meta.model} (auto-switched from ${meta.fallbackFrom})`
              : meta.model;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === modelPlaceholderId ? { ...m, model: label } : m
              )
            );
          }
        }
      );
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Chat request failed.';
      setChatError(errMsg);
      setMessages((prev) =>
        prev.filter((m) => !(m.id === modelPlaceholderId && m.text.length === 0))
      );
    } finally {
      setChatStreaming(false);
    }
  };

  const sendChatMessage = async (overrideText?: string) => {
    const text = (overrideText ?? chatInput).trim();
    if (!text || chatStreaming) return;
    setChatError('');

    const userMsg: ChatMessage = {
      id: `${Date.now()}-u`,
      role: 'user',
      text,
    };
    const nextHistory = [...messages, userMsg];
    if (!overrideText) setChatInput('');
    await streamTurn(nextHistory, chatModel);
  };

  const retryLastChatMessage = async (overrideModel?: string) => {
    if (chatStreaming || messages.length === 0) return;
    setChatError('');
    const targetModel = overrideModel || chatModel;
    if (overrideModel) {
      setChatModel(overrideModel);
    }
    const last = messages[messages.length - 1];
    if (last.role === 'user') {
      await streamTurn(messages, targetModel);
    } else if (messages.length >= 2 && messages[messages.length - 2].role === 'user') {
      await streamTurn(messages.slice(0, -1), targetModel);
    }
  };

  const handlePhotoUpload = (file: File | null) => {
    if (!file) return;
    setVideoError('');
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setVideoError('Please upload a PNG, JPEG, or WEBP image.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setVideoError('Image exceeds 10MB limit. Please choose a smaller photo.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      setImagePreviewUrl(result);
      setImageBase64(result);
      setImageMimeType(file.type || 'image/png');
    };
    reader.readAsDataURL(file);
  };

  const handleGenerateVideo = async () => {
    if (!imageBase64 || videoLoading) return;
    setVideoError('');
    setGeneratedVideoUrl('');
    setVideoLoading(true);
    try {
      const res = await api.animateImageToVideo({
        imageBase64,
        mimeType: imageMimeType,
        prompt: videoPrompt.trim(),
        aspectRatio,
      });
      if (res.dataBase64) {
        setGeneratedVideoUrl(`data:${res.mimeType};base64,${res.dataBase64}`);
      } else if (res.uri) {
        setGeneratedVideoUrl(res.uri);
      } else {
        setVideoError('No video data returned from Interactions API.');
      }
    } catch (err) {
      setVideoError(
        err instanceof Error ? err.message : 'Image-to-video generation failed.'
      );
    } finally {
      setVideoLoading(false);
    }
  };

  const currentModelInfo = catalog?.models.find((m) => m.id === chatModel);

  return (
    <div className="mx-auto max-w-[1440px] space-y-6 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs font-semibold text-[var(--brand)]">
            GEMINI AI WORKSPACE · CHATBOT · LIVE VOICE · INTERACTIONS VIDEO
          </div>
          <h1 className="font-display mt-1 text-2xl font-extrabold tracking-tight text-[var(--text)] sm:text-3xl">
            RR Markets AI Studio
          </h1>
          <p className="mt-1 text-sm text-[var(--mute)]">
            Multi-turn trading assistant, real-time Gemini Live voice conversations, and photo-to-video animation.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--card)] p-1">
          {[
            { id: 'chat' as const, label: 'Gemini Chatbot', icon: MessageSquare },
            { id: 'voice' as const, label: 'Live Voice', icon: Mic },
            { id: 'video' as const, label: 'Animate Photo', icon: Film },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex cursor-pointer items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'rr-gradient text-white'
                    : 'text-[var(--mute)] hover:text-[var(--text)]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: Multi-Turn Gemini Chatbot */}
      {activeTab === 'chat' && (
        <div className="grid gap-5 lg:grid-cols-12">
          {/* Controls Panel */}
          <div className="space-y-4 rounded-xl border border-[var(--line)] bg-[var(--card)] p-5 lg:col-span-4">
            <div>
              <label className="block text-xs font-semibold text-[var(--mute)]">
                Model &amp; Reasoning Depth
              </label>
              <select
                value={chatModel}
                onChange={(e) => setChatModel(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-sm font-semibold text-[var(--text)]"
              >
                <option value="gemini-4-hydrogen">Gemini 4 Hydrogen — General Tasks</option>
                <option value="gemini-3.1-flash-lite">Gemini 3.1 Flash Lite — Fast Tasks</option>
                <option value="gemini-4-neon">Gemini 4 Neon — Complex Interactive (Paid Key)</option>
                <option value="gemini-4-carbon">Gemini 4 Carbon — Deep Reasoning (Paid Key)</option>
              </select>
              {currentModelInfo && (
                <p className="mt-1.5 text-xs text-[var(--mute)]">
                  {currentModelInfo.bestFor}
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--mute)]">
                Assistant System Role
              </label>
              <select
                value={chatRole}
                onChange={(e) => setChatRole(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-sm font-semibold text-[var(--text)]"
              >
                <option value="market_analyst">Global Markets Analyst</option>
                <option value="prop_coach">Prop Firm Risk Coach</option>
                <option value="quant_strategist">Technical &amp; Quant Strategist</option>
                <option value="mt5_specialist">MT5 &amp; Platform Specialist</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--mute)]">
                Custom Role Instructions (Optional)
              </label>
              <textarea
                rows={3}
                value={customRoleHint}
                onChange={(e) => setCustomRoleHint(e.target.value)}
                placeholder="e.g., Focus on London session EURUSD scalping rules and 1% max risk."
                className="mt-1.5 w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-xs text-[var(--text)]"
              />
            </div>

            <div className="space-y-1.5 border-t border-[var(--line)] pt-3">
              <div className="text-xs font-semibold text-[var(--mute)]">Quick Prompts</div>
              {[
                'How should I size a 0.5% risk trade on XAUUSD in a $50K 2-Step challenge?',
                'Compare Paper Practice vs Prop Firm drawdown rules clearly.',
                'Explain how US CPI surprises move USDJPY vs EURUSD.',
              ].map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => void sendChatMessage(prompt)}
                  className="block w-full cursor-pointer rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-left text-xs text-[var(--text)] transition-colors hover:border-[var(--brand)]"
                >
                  {prompt}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => {
                setMessages([]);
                setChatError('');
              }}
              className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--bg)] py-2 text-xs font-semibold text-[var(--mute)] hover:text-[var(--text)]"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Clear Conversation History
            </button>
          </div>

          {/* Scrollable Multi-Turn Chat Thread */}
          <div className="flex h-[560px] flex-col rounded-xl border border-[var(--line)] bg-[var(--card)] lg:col-span-8">
            <div className="flex items-center justify-between border-b border-[var(--line)] px-5 py-3 text-xs text-[var(--mute)]">
              <span className="font-semibold text-[var(--text)]">
                Multi-Turn Thread · {chatModel}
              </span>
              <span>Educational &amp; analytical assistance only · Not financial advice</span>
            </div>

            <div ref={chatScrollRef} className="flex-1 space-y-4 overflow-y-auto p-5">
              {messages.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center text-center">
                  <Sparkles className="h-8 w-8 text-[var(--brand)]" />
                  <h2 className="font-display mt-3 text-lg font-bold text-[var(--text)]">
                    Ask Gemini about Markets, Prop Rules, or MT5
                  </h2>
                  <p className="mt-1 max-w-md text-xs text-[var(--mute)]">
                    Full conversation history is preserved across turns. Switch models anytime between Fast (Flash Lite), General (Hydrogen), Interactive (Neon), and Deep Reasoning (Carbon).
                  </p>
                </div>
              ) : (
                messages.map((m) => (
                  <div
                    key={m.id}
                    className={`flex flex-col ${
                      m.role === 'user' ? 'items-end' : 'items-start'
                    }`}
                  >
                    <div className="mb-1 text-[11px] text-[var(--mute)]">
                      {m.role === 'user' ? 'You' : `Gemini · ${m.model || chatModel}`}
                    </div>
                    <div
                      className={`max-w-[85%] rounded-xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                        m.role === 'user'
                          ? 'rr-gradient text-white'
                          : 'border border-[var(--line)] bg-[var(--bg)] text-[var(--text)]'
                      }`}
                    >
                      {m.text || (chatStreaming ? 'Thinking…' : '')}
                    </div>
                  </div>
                ))
              )}
            </div>

            {chatError && (
              <div className="mx-5 mb-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--err)]/50 bg-[var(--err)]/10 px-3.5 py-2.5 text-xs text-[var(--err)]">
                <span className="flex-1">{chatError}</span>
                {messages.length > 0 && !chatStreaming && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void retryLastChatMessage()}
                      className="cursor-pointer rounded-md border border-[var(--err)]/40 bg-[var(--bg)] px-2.5 py-1 font-semibold text-[var(--text)] hover:border-[var(--brand)]"
                    >
                      Retry
                    </button>
                    {chatModel !== 'gemini-3.1-flash-lite' && (
                      <button
                        type="button"
                        onClick={() => void retryLastChatMessage('gemini-3.1-flash-lite')}
                        className="cursor-pointer rounded-md border border-[var(--brand)]/50 bg-[var(--bg)] px-2.5 py-1 font-semibold text-[var(--brand)] hover:opacity-90"
                      >
                        Try Flash Lite
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void sendChatMessage();
              }}
              className="flex items-center gap-2 border-t border-[var(--line)] p-4"
            >
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Ask a follow-up question…"
                disabled={chatStreaming}
                className="flex-1 rounded-xl border border-[var(--line)] bg-[var(--bg)] px-4 py-2.5 text-sm text-[var(--text)] focus:border-[var(--brand)] focus:outline-none"
              />
              <button
                type="submit"
                disabled={chatStreaming || !chatInput.trim()}
                className="rr-gradient inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-5 py-2.5 text-sm font-bold text-white disabled:opacity-50"
              >
                {chatStreaming ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                Send
              </button>
            </form>
          </div>
        </div>
      )}

      {/* TAB 2: Real-Time Voice Conversation via gemini-3.8-live */}
      {activeTab === 'voice' && (
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="space-y-4 rounded-xl border border-[var(--line)] bg-[var(--card)] p-6 lg:col-span-4">
            <div>
              <div className="text-xs font-semibold text-[var(--brand)]">
                LIVE AUDIO STREAM · {catalog?.liveModel || 'gemini-3.8-live'}
              </div>
              <h2 className="font-display mt-1 text-lg font-bold text-[var(--text)]">
                Real-Time Voice Desk
              </h2>
              <p className="mt-1 text-xs text-[var(--mute)]">
                Speak naturally with low-latency bidirectional PCM audio (16kHz mic input, 24kHz Gemini speech output). You can interrupt anytime by speaking.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--mute)]">
                Voice Persona
              </label>
              <select
                value={voiceName}
                disabled={voiceState !== 'idle'}
                onChange={(e) => setVoiceName(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)] disabled:opacity-60"
              >
                {['Zephyr', 'Puck', 'Kore', 'Charon', 'Fenrir'].map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--mute)]">
                Assistant Role
              </label>
              <select
                value={voiceRole}
                disabled={voiceState !== 'idle'}
                onChange={(e) => setVoiceRole(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)] disabled:opacity-60"
              >
                <option value="market_analyst">Global Markets Analyst</option>
                <option value="prop_coach">Prop Firm Risk Coach</option>
                <option value="quant_strategist">Technical &amp; Quant Strategist</option>
                <option value="mt5_specialist">MT5 &amp; Platform Specialist</option>
              </select>
            </div>

            {voiceState === 'idle' ? (
              <button
                type="button"
                onClick={() => void startVoiceSession()}
                className="rr-gradient inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl py-3 text-sm font-bold text-white"
              >
                <Mic className="h-4 w-4" />
                Start Live Voice Conversation
              </button>
            ) : (
              <button
                type="button"
                onClick={stopVoiceSession}
                className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[var(--err)] py-3 text-sm font-bold text-white"
              >
                <MicOff className="h-4 w-4" />
                {voiceState === 'connecting' ? 'Connecting… (Cancel)' : 'End Voice Session'}
              </button>
            )}

            {voiceError && (
              <div className="rounded-lg border border-[var(--err)]/50 bg-[var(--err)]/10 p-3 text-xs text-[var(--err)]">
                {voiceError}
              </div>
            )}
          </div>

          <div className="flex h-[520px] flex-col rounded-xl border border-[var(--line)] bg-[var(--card)] lg:col-span-8">
            <div className="flex items-center justify-between border-b border-[var(--line)] px-5 py-3 text-xs">
              <span className="inline-flex items-center gap-2 font-semibold text-[var(--text)]">
                <Volume2 className="h-4 w-4 text-[var(--brand)]" />
                {voiceState === 'live'
                  ? `Connected Live · ${voiceName} (${voiceRole.replace('_', ' ')})`
                  : voiceState === 'connecting'
                    ? 'Opening Gemini Live WebSocket…'
                    : 'Microphone Standby'}
              </span>
              {voiceTranscripts.length > 0 && (
                <button
                  type="button"
                  onClick={() => setVoiceTranscripts([])}
                  className="cursor-pointer text-[var(--mute)] hover:text-[var(--text)]"
                >
                  Clear Transcript
                </button>
              )}
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto p-5">
              {voiceTranscripts.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center text-center">
                  <Mic className="h-8 w-8 text-[var(--mute)]" />
                  <p className="mt-3 text-sm font-semibold text-[var(--text)]">
                    {voiceState === 'live'
                      ? 'Listening — start speaking about markets, charts, or your challenge rules.'
                      : 'Click "Start Live Voice Conversation" to begin speaking in real time.'}
                  </p>
                </div>
              ) : (
                voiceTranscripts.map((item) => (
                  <div
                    key={item.id}
                    className={`rounded-xl border px-4 py-3 text-sm ${
                      item.speaker === 'You'
                        ? 'border-[var(--brand)]/40 bg-[var(--brand)]/10 text-[var(--text)]'
                        : 'border-[var(--line)] bg-[var(--bg)] text-[var(--text)]'
                    }`}
                  >
                    <div className="text-[11px] font-bold text-[var(--mute)]">
                      {item.speaker}
                    </div>
                    <p className="mt-0.5">{item.text}</p>
                  </div>
                ))
              )}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!voiceTextNudge.trim() || !liveWsRef.current || voiceState !== 'live') return;
                liveWsRef.current.send(
                  JSON.stringify({ type: 'text', text: voiceTextNudge.trim() })
                );
                appendTranscript('You', voiceTextNudge.trim());
                setVoiceTextNudge('');
              }}
              className="flex items-center gap-2 border-t border-[var(--line)] p-4"
            >
              <input
                type="text"
                disabled={voiceState !== 'live'}
                value={voiceTextNudge}
                onChange={(e) => setVoiceTextNudge(e.target.value)}
                placeholder={
                  voiceState === 'live'
                    ? 'Optional: type a quick prompt into the live voice session…'
                    : 'Start the voice session to speak or send live text cues'
                }
                className="flex-1 rounded-xl border border-[var(--line)] bg-[var(--bg)] px-4 py-2 text-sm text-[var(--text)] disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={voiceState !== 'live' || !voiceTextNudge.trim()}
                className="rounded-xl border border-[var(--line)] bg-[var(--bg)] px-4 py-2 text-xs font-bold text-[var(--text)] disabled:opacity-45"
              >
                Send Cue
              </button>
            </form>
          </div>
        </div>
      )}

      {/* TAB 3: Image-to-Video Animation via Interactions API (gemini-omni-1.2-flash) */}
      {activeTab === 'video' && (
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="space-y-4 rounded-xl border border-[var(--line)] bg-[var(--card)] p-6 lg:col-span-5">
            <div>
              <div className="text-xs font-semibold text-[var(--brand)]">
                INTERACTIONS API · {catalog?.videoModel || 'gemini-omni-1.2-flash'}
              </div>
              <h2 className="font-display mt-1 text-lg font-bold text-[var(--text)]">
                Animate Photo into Video
              </h2>
              <p className="mt-1 text-xs text-[var(--mute)]">
                Upload a photo (chart snapshot, desk setup, or promo graphic), choose 16:9 landscape or 9:16 portrait, and animate it with motion direction.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--mute)]">
                1. Upload Photo (PNG, JPEG, WEBP · Max 10MB)
              </label>
              <label className="mt-1.5 flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-[var(--line)] bg-[var(--bg)] px-4 py-5 text-center transition-colors hover:border-[var(--brand)]">
                <Upload className="h-5 w-5 text-[var(--brand)]" />
                <span className="mt-2 text-xs font-semibold text-[var(--text)]">
                  {imagePreviewUrl ? 'Change uploaded photo' : 'Click to choose a photo'}
                </span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => handlePhotoUpload(e.target.files?.[0] || null)}
                />
              </label>
              {imagePreviewUrl && (
                <div className="mt-3 overflow-hidden rounded-lg border border-[var(--line)] bg-[var(--bg)]">
                  <img
                    src={imagePreviewUrl}
                    alt="Uploaded frame preview"
                    className="max-h-48 w-full object-contain"
                  />
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--mute)]">
                2. Video Aspect Ratio
              </label>
              <div className="mt-1.5 grid grid-cols-2 gap-2">
                {(
                  [
                    ['16:9', '16:9 Landscape'],
                    ['9:16', '9:16 Portrait'],
                  ] as const
                ).map(([ratio, label]) => (
                  <button
                    key={ratio}
                    type="button"
                    onClick={() => setAspectRatio(ratio)}
                    className={`cursor-pointer rounded-lg border py-2 text-xs font-bold ${
                      aspectRatio === ratio
                        ? 'border-[var(--brand)] bg-[var(--brand)] text-white'
                        : 'border-[var(--line)] bg-[var(--bg)] text-[var(--text)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--mute)]">
                3. Motion Prompt
              </label>
              <textarea
                rows={3}
                value={videoPrompt}
                onChange={(e) => setVideoPrompt(e.target.value)}
                placeholder="Describe camera movement, lighting shifts, or subtle subject animation..."
                className="mt-1.5 w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-xs text-[var(--text)]"
              />
            </div>

            <button
              type="button"
              disabled={!imageBase64 || videoLoading}
              onClick={() => void handleGenerateVideo()}
              className="rr-gradient inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl py-3 text-sm font-bold text-white disabled:opacity-45"
            >
              {videoLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Generating Video ({videoElapsed}s)…
                </>
              ) : (
                <>
                  <Film className="h-4 w-4" />
                  Animate Photo ({aspectRatio})
                </>
              )}
            </button>

            {videoError && (
              <div className="rounded-lg border border-[var(--err)]/50 bg-[var(--err)]/10 p-3 text-xs text-[var(--err)]">
                {videoError}
              </div>
            )}
          </div>

          <div className="flex min-h-[460px] flex-col justify-between rounded-xl border border-[var(--line)] bg-[var(--card)] p-6 lg:col-span-7">
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-3 text-xs text-[var(--mute)]">
              <span className="font-semibold text-[var(--text)]">
                Generated Video Preview ({aspectRatio})
              </span>
              <span>Powered by Interactions API · gemini-omni-1.2-flash</span>
            </div>

            <div className="my-auto flex flex-col items-center justify-center py-6">
              {videoLoading ? (
                <div className="text-center">
                  <Loader2 className="mx-auto h-10 w-10 animate-spin text-[var(--brand)]" />
                  <p className="mt-3 text-sm font-semibold text-[var(--text)]">
                    Rendering {aspectRatio} animation with gemini-omni-1.2-flash…
                  </p>
                  <p className="mt-1 text-xs text-[var(--mute)]">
                    Video synthesis typically takes 30–120 seconds. Elapsed: {videoElapsed}s
                  </p>
                </div>
              ) : generatedVideoUrl ? (
                <div className="w-full space-y-4">
                  <video
                    src={generatedVideoUrl}
                    controls
                    autoPlay
                    loop
                    playsInline
                    className={`mx-auto rounded-xl border border-[var(--line)] bg-black ${
                      aspectRatio === '9:16' ? 'max-h-[460px]' : 'w-full max-h-[460px]'
                    }`}
                  />
                  <div className="flex justify-end">
                    <a
                      href={generatedVideoUrl}
                      download={`rr-markets-${aspectRatio.replace(':', 'x')}.mp4`}
                      className="inline-flex items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-4 py-2 text-xs font-bold text-[var(--text)] hover:border-[var(--brand)]"
                    >
                      Download Video (.mp4)
                    </a>
                  </div>
                </div>
              ) : (
                <div className="text-center">
                  <Film className="mx-auto h-10 w-10 text-[var(--mute)]" />
                  <p className="mt-3 text-sm font-semibold text-[var(--text)]">
                    No generated video yet
                  </p>
                  <p className="mt-1 max-w-md text-xs text-[var(--mute)]">
                    Upload a photo on the left, choose 16:9 or 9:16, and click Animate Photo to render a clip.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

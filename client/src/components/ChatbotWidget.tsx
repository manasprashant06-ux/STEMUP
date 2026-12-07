import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Bot, Loader2, MessageCircle, Search, Send, Sparkles, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../lib/api';

interface ChatAction {
  label: string;
  to: string;
}

interface ChatItemCard {
  title: string;
  detail: string;
  price?: string;
}

interface ChatMessage {
  id: string;
  sender: 'bot' | 'user';
  text: string;
  items?: ChatItemCard[];
  actions?: ChatAction[];
}

const QUICK_PROMPTS = [
  'Podium chairs & flowers',
  'Food menu & prices',
  'Book a seat vs room',
  'Virtual tour',
  'Room address & hours',
];

// The assistant helps customers find and book things, so administrators don't see it.
export function ChatbotWidget() {
  const { user } = useAuth();
  if (user?.role === 'admin') return null;
  return <ChatbotPanel />;
}

function ChatbotPanel() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [geminiReady, setGeminiReady] = useState<boolean | null>(null);
  const [modelName, setModelName] = useState<string>('gemini-3.5-flash-lite');
  const endRef = useRef<HTMLDivElement | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      sender: 'bot',
      text: 'Hi! I am the LOCAL HOST Assistant. Ask me about booking the room for your event, event services (lighting, special chairs, flowers, smart board, veg lunch, hi-tea), single-seat bookings, or the Virtual Tour.',
      actions: [
        { label: 'Book the Room', to: '/book-room' },
        { label: 'Event Services', to: '/services' },
        { label: 'Book a Seat', to: '/book-seat' },
        { label: 'Virtual Tour', to: '/virtual-tour' },
      ],
    },
  ]);

  useEffect(() => {
    if (!open || geminiReady !== null) return;
    apiFetch<{ geminiConfigured: boolean; model: string }>('/chat/status')
      .then((res) => {
        setGeminiReady(res.geminiConfigured);
        setModelName(res.model);
      })
      .catch(() => setGeminiReady(false));
  }, [open, geminiReady]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, open, sending]);

  const handleSend = async (textToSend?: string) => {
    const query = (textToSend ?? input).trim();
    if (!query || sending) return;

    const userMsg: ChatMessage = { id: String(Date.now()), sender: 'user', text: query };
    const historyPayload = messages
      .filter((m) => m.id !== 'welcome')
      .slice(-6)
      .map((m) => ({
        role: (m.sender === 'user' ? 'user' : 'assistant') as 'user' | 'assistant',
        text: m.text,
      }));

    setMessages((prev) => [...prev, userMsg]);
    if (!textToSend) setInput('');
    setSending(true);

    try {
      const res = await apiFetch<{
        provider: 'gemini' | 'local';
        model?: string;
        reply: string;
        items: ChatItemCard[];
        actions: ChatAction[];
      }>('/chat', {
        method: 'POST',
        body: JSON.stringify({ message: query, history: historyPayload }),
      });

      if (res.provider === 'gemini') {
        setGeminiReady(true);
        if (res.model) setModelName(res.model);
      }

      setMessages((prev) => [
        ...prev,
        {
          id: String(Date.now() + 1),
          sender: 'bot',
          text: res.reply,
          items: res.items,
          actions: res.actions,
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: String(Date.now() + 1),
          sender: 'bot',
          text: err instanceof Error ? err.message : 'Unable to reach the assistant right now.',
          actions: [
            { label: 'Book a Seat', to: '/book-seat' },
            { label: 'Book the Room', to: '/book-room' },
          ],
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed bottom-5 right-5 z-50">
      {!open ? (
        <button
          onClick={() => setOpen(true)}
          aria-label="Open LOCAL HOST Assistant"
          className="flex items-center gap-2 rounded-full bg-amber-500 px-4 py-3 text-sm font-semibold text-charcoal-950 shadow-2xl shadow-amber-500/30 hover:bg-amber-400 transition"
        >
          <MessageCircle className="h-5 w-5" />
          <span>Ask LOCAL HOST</span>
        </button>
      ) : (
        <div className="flex h-[540px] w-[350px] sm:w-[400px] flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#151433] shadow-2xl">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-white/10 bg-[#1B1A3E] px-4 py-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-500/20 text-amber-300">
                {geminiReady ? <Sparkles className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
              </div>
              <div>
                <div className="font-display text-sm font-bold text-stone-100">LOCAL HOST AI Assistant</div>
                <div className="text-[11px] text-emerald-300">
                  {geminiReady ? `Gemini (${modelName})` : 'Smart Search (Ready for Gemini key)'}
                </div>
              </div>
            </div>
            <button
              onClick={() => setOpen(false)}
              aria-label="Close chatbot"
              className="rounded-lg p-1.5 text-stone-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Quick Starter Chips */}
          <div className="flex gap-1.5 overflow-x-auto border-b border-white/5 bg-[#14132F] px-3 py-2">
            {QUICK_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                onClick={() => handleSend(prompt)}
                disabled={sending}
                className="shrink-0 rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-stone-300 hover:border-amber-400/50 hover:text-amber-200 disabled:opacity-50"
              >
                {prompt}
              </button>
            ))}
          </div>

          {/* Messages */}
          <div className="flex-1 space-y-3 overflow-y-auto p-3 text-xs">
            {messages.map((m) => (
              <div key={m.id} className={`flex flex-col ${m.sender === 'user' ? 'items-end' : 'items-start'}`}>
                <div
                  className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 whitespace-pre-line leading-relaxed ${
                    m.sender === 'user'
                      ? 'bg-amber-500 text-charcoal-950 font-medium'
                      : 'border border-white/10 bg-[#1B1A3E] text-stone-200'
                  }`}
                >
                  {m.text}
                </div>

                {m.items && m.items.length > 0 && (
                  <div className="mt-2 w-[92%] space-y-1.5">
                    {m.items.map((item) => (
                      <div key={item.title} className="rounded-xl border border-white/10 bg-[#11112B] p-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-stone-100">{item.title}</span>
                          {item.price && <span className="font-mono font-bold text-amber-300">{item.price}</span>}
                        </div>
                        <div className="mt-0.5 text-[11px] text-stone-400 line-clamp-2">{item.detail}</div>
                      </div>
                    ))}
                  </div>
                )}

                {m.actions && m.actions.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {m.actions.map((act) => (
                      <button
                        key={`${act.label}-${act.to}`}
                        onClick={() => {
                          navigate(act.to);
                          setOpen(false);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/25"
                      >
                        {act.label} <ArrowRight className="h-3 w-3" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}

            {sending && (
              <div className="flex items-center gap-2 rounded-2xl border border-white/10 bg-[#1B1A3E] px-3.5 py-2 text-stone-300 w-fit">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-400" />
                <span>Searching LOCAL HOST...</span>
              </div>
            )}
            <div ref={endRef} />
          </div>

          {/* Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="flex items-center gap-2 border-t border-white/10 bg-[#11112B] p-2.5"
          >
            <Search className="h-4 w-4 text-stone-500 ml-1 shrink-0" />
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about chairs, smart board, food, seats, room..."
              className="flex-1 bg-transparent text-xs text-stone-100 placeholder:text-stone-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={sending}
              aria-label="Send message"
              className="rounded-xl bg-amber-500 p-2 text-charcoal-950 hover:bg-amber-400 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

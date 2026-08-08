import { useState, useRef, useEffect } from 'react';
import { MessageCircle, X, Send, Bot, Minus, Headphones, ChevronRight, Check, CircleAlert as AlertCircle } from 'lucide-react';
import { cn } from '../lib/utils';
import { supabase } from '../lib/supabase';

interface Message {
  id: string;
  role: 'user' | 'ai' | 'agent' | 'system';
  text: string;
  ts: number;
  showEscalation?: boolean;
}

type SupportView = 'chat' | 'form' | 'submitted';

interface SupportForm {
  fullName: string;
  companyName: string;
  email: string;
  phone: string;
  subject: string;
  message: string;
  category: string;
}

const CATEGORIES = [
  { value: 'general_question', label: 'General Question' },
  { value: 'billing',          label: 'Billing' },
  { value: 'technical_issue',  label: 'Technical Issue' },
  { value: 'bug_report',       label: 'Bug Report' },
  { value: 'feature_request',  label: 'Feature Request' },
  { value: 'account_access',   label: 'Account Access' },
  { value: 'urgent',           label: 'Urgent' },
];

const PRIORITY_MAP: Record<string, string> = {
  urgent:          'urgent',
  billing:         'high',
  account_access:  'high',
  technical_issue: 'normal',
  bug_report:      'normal',
  feature_request: 'normal',
  general_question:'normal',
};

const FAQ_PATTERNS: { pattern: RegExp; answer: string; canHelp: boolean }[] = [
  {
    pattern: /pric|cost|how much|rate|fee|charge/i,
    canHelp: true,
    answer:
      'Our pricing is flexible — base fee, per-mile, flat rate, and zone-based structures are all available. Visit our Pricing page or describe your needs and I can point you to the right plan.',
  },
  {
    pattern: /service|what do you|offer|deliver|ship/i,
    canHelp: true,
    answer:
      'Cargolio provides same-day and scheduled delivery management for businesses. We handle everything from small parcels to large freight, with real-time GPS tracking on every shipment.',
  },
  {
    pattern: /area|location|city|zone|where|cover|service area/i,
    canHelp: true,
    answer:
      'We serve metropolitan areas and surrounding regions. Our delivery zones expand regularly — reach out to confirm coverage for your specific location.',
  },
  {
    pattern: /time|how long|when|eta|fast|speed|duration/i,
    canHelp: true,
    answer:
      'Delivery times depend on the service level selected. Same-day is typically 2–4 hours, standard within 24 hours, and priority options are available.',
  },
  {
    pattern: /track|where is|status|update|location/i,
    canHelp: true,
    answer:
      "You can track a delivery in real time using the tracking number in your dashboard. You'll also receive SMS and email updates at each milestone.",
  },
  {
    pattern: /vendor|partner|sign.?up|join|become|business account/i,
    canHelp: true,
    answer:
      'Becoming a Cargolio vendor is straightforward — fill out the vendor application in the app. Our team reviews applications within 1–2 business days.',
  },
  {
    pattern: /driver|work for|employment|job|hired/i,
    canHelp: true,
    answer:
      "We're always looking for reliable drivers! Apply through the Driver Application link. Requirements include a valid driver's license, clean driving record, and a smartphone.",
  },
  {
    pattern: /cancel|refund|dispute/i,
    canHelp: true,
    answer:
      'Cancellations made before pickup are fully refunded. For post-pickup cancellations or disputes, our support team can resolve it — want me to connect you?',
  },
  {
    pattern: /report|pdf|export|download/i,
    canHelp: true,
    answer:
      'Reports can be exported as PDF or CSV from the Reports page. Use the Export button in the top-right of any report view, or click "View Demo Report" to preview the report format.',
  },
  {
    pattern: /password|reset|forgot|login|sign in|access|locked/i,
    canHelp: false,
    answer:
      "For account access issues, I recommend speaking with a support agent who can verify your identity and restore access quickly. Would you like me to open a support request?",
  },
  {
    pattern: /bill|invoice|charge|payment|subscription|plan/i,
    canHelp: false,
    answer:
      'For billing questions, our support team can pull up your account and address any charges or subscription changes directly. Want to open a support request?',
  },
  {
    pattern: /hello|hi|hey|good morning|good afternoon|greetings/i,
    canHelp: true,
    answer:
      "Hi! I'm the Cargolio AI assistant. I can help with questions about pricing, services, tracking, reports, and more. What can I help you with today?",
  },
  {
    pattern: /thank|thanks|appreciate/i,
    canHelp: true,
    answer: "You're welcome! Is there anything else I can help with?",
  },
  {
    pattern: /bye|goodbye|done|that.?s all/i,
    canHelp: true,
    answer:
      'Thanks for chatting with Cargolio! Have a great day — come back anytime.',
  },
];

// Phrases that trigger immediate escalation to live agent
const ESCALATION_PATTERN =
  /\b(human|live agent|real person|talk to (someone|a person|support)|customer support|call me|someone call|speak with|need help|help me|not working|broken|emergency|urgent help)\b/i;

function getAiResponse(text: string): { answer: string; offerEscalation: boolean; autoEscalate: boolean } {
  if (ESCALATION_PATTERN.test(text)) {
    return {
      answer:
        "I want to make sure you get the right help. I can open a support request for you right now, and a member of our team will follow up as soon as possible.",
      offerEscalation: true,
      autoEscalate: true,
    };
  }
  for (const { pattern, answer, canHelp } of FAQ_PATTERNS) {
    if (pattern.test(text)) {
      return { answer, offerEscalation: !canHelp, autoEscalate: false };
    }
  }
  return {
    answer:
      "I don't have a specific answer for that. Our support team would be better suited to help — would you like to submit a support request?",
    offerEscalation: true,
    autoEscalate: false,
  };
}

const EMPTY_FORM: SupportForm = {
  fullName: '', companyName: '', email: '', phone: '',
  subject: '', message: '', category: 'general_question',
};

export default function ChatWidget() {
  const [open, setOpen]           = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [view, setView]           = useState<SupportView>('chat');
  const [messages, setMessages]   = useState<Message[]>([
    {
      id: 'welcome', role: 'ai',
      text: "Hi! I'm the Cargolio AI assistant. How can I help you today? I can answer questions about pricing, services, tracking, reports, and more.",
      ts: Date.now(),
    },
  ]);
  const [input, setInput]     = useState('');
  const [sending, setSending] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [form, setForm]       = useState<SupportForm>(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError]   = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open && view === 'chat') {
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
    }
  }, [messages, open, view]);

  // Pre-fill form subject from conversation context
  function openForm(prefillSubject?: string) {
    if (prefillSubject) {
      setForm(f => ({ ...f, subject: prefillSubject }));
    }
    setView('form');
  }

  async function ensureSession(): Promise<string> {
    if (sessionId) return sessionId;
    const { data, error } = await supabase
      .from('chat_sessions')
      .insert({
        contact_name: 'Website Visitor',
        contact_type: 'visitor',
        status: 'active',
        subject: 'Website Chat',
        unread_count: 0,
      })
      .select('id')
      .single();
    if (error || !data) throw new Error('Failed to create session');
    setSessionId(data.id);
    return data.id;
  }

  async function handleSend() {
    const text = input.trim();
    if (!text || sending) return;
    setSending(true);
    setInput('');

    const userMsg: Message = { id: crypto.randomUUID(), role: 'user', text, ts: Date.now() };
    setMessages(prev => [...prev, userMsg]);

    try {
      const sid = await ensureSession();
      await supabase.from('chat_messages').insert({
        session_id: sid, sender_type: 'user', sender_name: 'Visitor', content: text,
      });

      await new Promise(r => setTimeout(r, 650));
      const { answer, offerEscalation, autoEscalate } = getAiResponse(text);
      const aiMsg: Message = {
        id: crypto.randomUUID(), role: 'ai', text: answer, ts: Date.now(),
        showEscalation: offerEscalation || autoEscalate,
      };
      setMessages(prev => [...prev, aiMsg]);

      await supabase.from('chat_messages').insert({
        session_id: sid, sender_type: 'ai', sender_name: 'Cargolio AI', content: answer,
      });
    } catch {
      // Messages still display locally even if Supabase call fails
    } finally {
      setSending(false);
    }
  }

  function fv(k: keyof SupportForm, v: string) {
    setForm(f => ({ ...f, [k]: v }));
    if (formError) setFormError('');
  }

  async function handleSubmitRequest() {
    if (!form.fullName.trim() || !form.email.trim() || !form.message.trim()) {
      setFormError('Please fill in Full Name, Email, and your message.');
      return;
    }
    if (!/\S+@\S+\.\S+/.test(form.email)) {
      setFormError('Please enter a valid email address.');
      return;
    }
    setSubmitting(true);
    setFormError('');
    try {
      const { error } = await supabase.from('support_requests').insert({
        full_name:    form.fullName.trim(),
        company_name: form.companyName.trim() || null,
        email:        form.email.trim(),
        phone:        form.phone.trim() || null,
        subject:      form.subject.trim() || `Support Request — ${CATEGORIES.find(c => c.value === form.category)?.label ?? form.category}`,
        message:      form.message.trim(),
        category:     form.category,
        status:       'new',
        priority:     PRIORITY_MAP[form.category] ?? 'normal',
        source:       'chat_widget',
      });
      if (error) throw error;
      setView('submitted');
      // Add a confirmation message to chat
      setMessages(prev => [...prev, {
        id: crypto.randomUUID(), role: 'system',
        text: `Support request submitted. Reference: ${form.email} · Our team will be in touch soon.`,
        ts: Date.now(),
      }]);
      setForm(EMPTY_FORM);
    } catch {
      setFormError('Failed to submit. Please try again or email support@cargolio.com.');
    } finally {
      setSubmitting(false);
    }
  }

  const unread = !open && messages.length > 1;

  const inputDisabled = false;

  return (
    <div className="fixed bottom-6 right-6 z-[9999] flex flex-col items-end gap-3">
      {open && (
        <div className={cn(
          'w-[380px] bg-[#060a0f] border border-[#1e2836] rounded-2xl shadow-2xl flex flex-col overflow-hidden transition-all duration-200',
          minimized ? 'h-[56px]' : 'h-[560px]'
        )}>
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3 bg-brand-500 shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-full bg-white/20 flex items-center justify-center">
                {view === 'form' ? <Headphones className="w-4 h-4 text-white" /> : <Bot className="w-4 h-4 text-white" />}
              </div>
              <div>
                <p className="text-white font-semibold text-sm leading-tight">Cargolio Support</p>
                <p className="text-blue-100 text-[11px]">
                  {view === 'form' ? 'Submit a Support Request' : view === 'submitted' ? 'Request Submitted' : 'AI Assistant · Instant replies'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              {view !== 'chat' && (
                <button onClick={() => setView('chat')}
                  className="p-1.5 rounded-lg text-white/70 hover:bg-white/10 transition-colors text-[10px] font-medium">
                  ← Back
                </button>
              )}
              <button onClick={() => setMinimized(m => !m)}
                className="p-1.5 rounded-lg text-white/70 hover:bg-white/10 transition-colors" title={minimized ? 'Expand' : 'Minimize'}>
                <Minus className="w-3.5 h-3.5" />
              </button>
              <button onClick={() => setOpen(false)}
                className="p-1.5 rounded-lg text-white/70 hover:bg-white/10 transition-colors">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {!minimized && (
            <>
              {/* ── CHAT VIEW ── */}
              {view === 'chat' && (
                <>
                  <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
                    {messages.map(msg => {
                      if (msg.role === 'system') {
                        return (
                          <div key={msg.id} className="text-center">
                            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-500/10 border border-emerald-500/20 rounded-full text-[11px] text-emerald-400">
                              <Check className="w-3 h-3" /> {msg.text}
                            </span>
                          </div>
                        );
                      }
                      const isUser = msg.role === 'user';
                      return (
                        <div key={msg.id} className="space-y-1.5">
                          <div className={cn('flex gap-2', isUser ? 'justify-end' : 'justify-start')}>
                            {!isUser && (
                              <div className="w-7 h-7 rounded-full flex items-center justify-center shrink-0 mt-0.5 bg-brand-500/20">
                                <Bot className="w-3.5 h-3.5 text-brand-400" />
                              </div>
                            )}
                            <div className={cn(
                              'max-w-[78%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed',
                              isUser
                                ? 'bg-brand-500 text-white rounded-tr-sm'
                                : 'bg-[#0d1117] border border-[#1e2836] text-dark-100 rounded-tl-sm'
                            )}>
                              {msg.text}
                            </div>
                          </div>
                          {/* Escalation CTA */}
                          {msg.showEscalation && !isUser && (
                            <div className="pl-9">
                              <button
                                onClick={() => openForm(input.trim() || undefined)}
                                className="flex items-center gap-2 px-3 py-2 bg-[#0d1117] border border-brand-500/30 rounded-xl text-xs text-brand-300 hover:bg-brand-500/10 hover:border-brand-500/60 transition-all group w-full"
                              >
                                <Headphones className="w-3.5 h-3.5 text-brand-400 shrink-0" />
                                <span className="font-medium">Talk to a Live Agent</span>
                                <ChevronRight className="w-3 h-3 ml-auto opacity-50 group-hover:opacity-100 transition-opacity" />
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                    {sending && (
                      <div className="flex gap-2 justify-start">
                        <div className="w-7 h-7 rounded-full bg-brand-500/20 flex items-center justify-center shrink-0">
                          <Bot className="w-3.5 h-3.5 text-brand-400" />
                        </div>
                        <div className="bg-[#0d1117] border border-[#1e2836] rounded-2xl rounded-tl-sm px-4 py-3 flex gap-1 items-center">
                          <span className="w-1.5 h-1.5 bg-dark-400 rounded-full animate-bounce [animation-delay:0ms]" />
                          <span className="w-1.5 h-1.5 bg-dark-400 rounded-full animate-bounce [animation-delay:150ms]" />
                          <span className="w-1.5 h-1.5 bg-dark-400 rounded-full animate-bounce [animation-delay:300ms]" />
                        </div>
                      </div>
                    )}
                    <div ref={bottomRef} />
                  </div>

                  {/* Escalation footer — always visible after first AI reply */}
                  {messages.length >= 2 && (
                    <div className="px-4 pb-2 shrink-0">
                      <button
                        onClick={() => openForm()}
                        className="w-full flex items-center justify-center gap-2 py-1.5 text-[11px] text-dark-500 hover:text-brand-400 border border-[#1e2836] hover:border-brand-500/30 rounded-xl transition-all"
                      >
                        <Headphones className="w-3 h-3" />
                        Need more help? Contact Cargolio Support
                      </button>
                    </div>
                  )}

                  <div className="px-4 py-3 border-t border-[#1e2836] shrink-0">
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={input}
                        onChange={e => setInput(e.target.value)}
                        onKeyDown={e => e.key === 'Enter' && !inputDisabled && handleSend()}
                        placeholder="Type a message..."
                        disabled={inputDisabled}
                        className="flex-1 bg-[#0d1117] border border-[#1e2836] rounded-xl px-3 py-2 text-sm text-dark-100 placeholder-dark-600 outline-none focus:border-brand-500/40 transition-colors disabled:opacity-40"
                      />
                      <button
                        onClick={handleSend}
                        disabled={!input.trim() || sending}
                        className="w-9 h-9 rounded-xl bg-brand-500 hover:bg-brand-600 disabled:opacity-40 flex items-center justify-center transition-colors shrink-0"
                      >
                        <Send className="w-4 h-4 text-white" />
                      </button>
                    </div>
                  </div>
                </>
              )}

              {/* ── SUPPORT FORM VIEW ── */}
              {view === 'form' && (
                <div className="flex-1 overflow-y-auto">
                  <div className="px-5 py-4 space-y-3.5">
                    <div className="space-y-1">
                      <p className="text-[11px] font-bold text-dark-300 uppercase tracking-widest">Live Agent Request</p>
                      <p className="text-xs text-dark-500">Fill in the form below and a Cargolio support team member will get back to you as soon as possible.</p>
                    </div>

                    {formError && (
                      <div className="flex items-start gap-2 px-3 py-2.5 bg-red-500/10 border border-red-500/20 rounded-xl">
                        <AlertCircle className="w-3.5 h-3.5 text-red-400 shrink-0 mt-0.5" />
                        <p className="text-[11px] text-red-300">{formError}</p>
                      </div>
                    )}

                    {/* Full Name */}
                    <div>
                      <label className="block text-[11px] font-semibold text-dark-400 mb-1">Full Name <span className="text-red-400">*</span></label>
                      <input
                        value={form.fullName}
                        onChange={e => fv('fullName', e.target.value)}
                        placeholder="Your full name"
                        className="w-full bg-[#0d1117] border border-[#1e2836] rounded-xl px-3 py-2 text-sm text-white placeholder-dark-600 outline-none focus:border-brand-500/40 transition-colors"
                      />
                    </div>

                    {/* Company + Email row */}
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-semibold text-dark-400 mb-1">Company</label>
                        <input
                          value={form.companyName}
                          onChange={e => fv('companyName', e.target.value)}
                          placeholder="Company name"
                          className="w-full bg-[#0d1117] border border-[#1e2836] rounded-xl px-3 py-2 text-sm text-white placeholder-dark-600 outline-none focus:border-brand-500/40 transition-colors"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-dark-400 mb-1">Phone</label>
                        <input
                          value={form.phone}
                          onChange={e => fv('phone', e.target.value)}
                          placeholder="(optional)"
                          className="w-full bg-[#0d1117] border border-[#1e2836] rounded-xl px-3 py-2 text-sm text-white placeholder-dark-600 outline-none focus:border-brand-500/40 transition-colors"
                        />
                      </div>
                    </div>

                    {/* Email */}
                    <div>
                      <label className="block text-[11px] font-semibold text-dark-400 mb-1">Email Address <span className="text-red-400">*</span></label>
                      <input
                        type="email"
                        value={form.email}
                        onChange={e => fv('email', e.target.value)}
                        placeholder="you@company.com"
                        className="w-full bg-[#0d1117] border border-[#1e2836] rounded-xl px-3 py-2 text-sm text-white placeholder-dark-600 outline-none focus:border-brand-500/40 transition-colors"
                      />
                    </div>

                    {/* Category */}
                    <div>
                      <label className="block text-[11px] font-semibold text-dark-400 mb-1">Priority / Category</label>
                      <select
                        value={form.category}
                        onChange={e => fv('category', e.target.value)}
                        className="w-full bg-[#0d1117] border border-[#1e2836] rounded-xl px-3 py-2 text-sm text-white outline-none focus:border-brand-500/40 transition-colors"
                      >
                        {CATEGORIES.map(c => (
                          <option key={c.value} value={c.value}>{c.label}</option>
                        ))}
                      </select>
                    </div>

                    {/* Subject */}
                    <div>
                      <label className="block text-[11px] font-semibold text-dark-400 mb-1">Subject</label>
                      <input
                        value={form.subject}
                        onChange={e => fv('subject', e.target.value)}
                        placeholder="Brief subject line"
                        className="w-full bg-[#0d1117] border border-[#1e2836] rounded-xl px-3 py-2 text-sm text-white placeholder-dark-600 outline-none focus:border-brand-500/40 transition-colors"
                      />
                    </div>

                    {/* Message */}
                    <div>
                      <label className="block text-[11px] font-semibold text-dark-400 mb-1">Describe Your Question or Issue <span className="text-red-400">*</span></label>
                      <textarea
                        value={form.message}
                        onChange={e => fv('message', e.target.value)}
                        placeholder="Describe your issue in detail..."
                        rows={4}
                        className="w-full bg-[#0d1117] border border-[#1e2836] rounded-xl px-3 py-2 text-sm text-white placeholder-dark-600 outline-none focus:border-brand-500/40 transition-colors resize-none"
                      />
                    </div>

                    {/* Submit */}
                    <button
                      onClick={handleSubmitRequest}
                      disabled={submitting}
                      className="w-full flex items-center justify-center gap-2 py-2.5 bg-brand-500 hover:bg-brand-600 disabled:opacity-50 text-white text-sm font-semibold rounded-xl transition-colors"
                    >
                      {submitting ? (
                        <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      ) : (
                        <Send className="w-4 h-4" />
                      )}
                      {submitting ? 'Submitting…' : 'Submit Request'}
                    </button>

                    <p className="text-center text-[10px] text-dark-600">By submitting, you agree to be contacted at the email address provided.</p>
                  </div>
                </div>
              )}

              {/* ── SUBMITTED CONFIRMATION VIEW ── */}
              {view === 'submitted' && (
                <div className="flex-1 flex flex-col items-center justify-center px-6 py-8 text-center space-y-4">
                  <div className="w-16 h-16 rounded-full bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
                    <Check className="w-8 h-8 text-emerald-400" />
                  </div>
                  <div className="space-y-2">
                    <h3 className="text-base font-bold text-white">Request Received!</h3>
                    <p className="text-sm text-dark-400 leading-relaxed">
                      Thank you! Your support request has been received. Our support team has been notified and will get back to you as soon as a team member is available.
                    </p>
                    <p className="text-xs text-dark-500">
                      You will receive updates at the email address you provided.
                    </p>
                  </div>
                  <div className="flex flex-col gap-2 w-full pt-2">
                    <button
                      onClick={() => setView('chat')}
                      className="w-full py-2.5 bg-brand-500 hover:bg-brand-600 text-white text-sm font-semibold rounded-xl transition-colors"
                    >
                      Back to Chat
                    </button>
                    <button
                      onClick={() => setOpen(false)}
                      className="w-full py-2 text-dark-500 hover:text-dark-300 text-sm transition-colors"
                    >
                      Close
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Trigger button */}
      <button
        onClick={() => { setOpen(o => !o); setMinimized(false); }}
        className="w-14 h-14 rounded-full bg-brand-500 hover:bg-brand-600 shadow-lg shadow-brand-500/30 flex items-center justify-center transition-all hover:scale-105 active:scale-95 relative"
      >
        {open ? (
          <X className="w-6 h-6 text-white" />
        ) : (
          <>
            <MessageCircle className="w-6 h-6 text-white" />
            {unread && (
              <span className="absolute -top-1 -right-1 w-4 h-4 bg-red-500 rounded-full text-[10px] text-white flex items-center justify-center font-bold">
                1
              </span>
            )}
          </>
        )}
      </button>
    </div>
  );
}

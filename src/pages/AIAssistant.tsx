import { useState, useRef, useEffect } from 'react';
import { Bot, Send, User, Sparkles, RefreshCw, Copy, Check, ChevronDown, Truck, Package, DollarSign, Users, Route, ChartBar as BarChart2, MapPin, Clock, Circle as HelpCircle, PhoneCall, CircleCheck as CheckCircle2, Wrench, MessageCircleQuestionMark as MessageCircleQuestion } from 'lucide-react';
import { cn } from '../lib/utils';
import { useAuth } from '../lib/auth';
import { supabase } from '../lib/supabase';

// ── Types ─────────────────────────────────────────────────────────────────────

interface Message {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  ts: number;
  variant?: 'normal' | 'escalation' | 'troubleshoot' | 'clarify';
}

type EscalationStep = null | 'offer' | 'name' | 'email' | 'issue' | 'done';
type TroubleshootStep = null | 'diagnosing' | 'suggesting';
type Intent = 'troubleshoot' | 'request_agent' | 'how_to' | 'ambiguous' | 'general';

interface EscalationData { name?: string; email?: string; issue?: string }

// ── Intent detection ──────────────────────────────────────────────────────────

const PROBLEM_PHRASES =
  /isn'?t working|not working|won'?t load|won'?t save|won'?t submit|won'?t open|failed|error|broken|stuck|loading forever|blank screen|crashed|cannot|can'?t|unable to|keeps (crashing|freezing|loading)|doesn'?t work|stopped working|not loading|not showing|not saving|disappear|no data|something'?s wrong/i;

const HOW_TO =
  /how (do i|can i|to|should i|would i)|step(s)? (to|for)|guide|tutorial|instructions|walk me through|explain how|what'?s the (process|way|steps?)/i;

const WHERE_IS = /where (is|are|can i find|do i find)|how do i (access|find|get to|open|navigate)/i;

const AGENT_REQUEST =
  /live agent|human|real person|talk to someone|connect me|speak to support|escalat|need (help|support)|call (someone|support)|want (to talk|to speak)/i;

const VAGUE_ADD = /how (do i|can i|to) (add|create|make|set up|edit|update|delete|remove|find|view|see|change|get|use) (it|one|that|this|them|those|these|something)\b/i;

function detectIntent(text: string): Intent {
  if (AGENT_REQUEST.test(text)) return 'request_agent';
  if (PROBLEM_PHRASES.test(text)) return 'troubleshoot';
  if (VAGUE_ADD.test(text)) return 'ambiguous';
  const wordCount = text.trim().split(/\s+/).length;
  if (wordCount <= 3 && /\b(how|where|what|help|add|create|get)\b/i.test(text)) return 'ambiguous';
  if (HOW_TO.test(text) || WHERE_IS.test(text)) return 'how_to';
  return 'general';
}

// ── Troubleshoot knowledge base ───────────────────────────────────────────────

interface TroubleshootEntry {
  pattern: RegExp;
  feature: string;
  diagnostics: string[];
  fixes: string[];
}

const TROUBLESHOOT_KB: TroubleshootEntry[] = [
  {
    pattern: /dashboard/i,
    feature: 'Dashboard',
    diagnostics: [
      'Is the Dashboard completely blank?',
      'Are you seeing an error message?',
      'Is it loading indefinitely (spinning)?',
      'Did this start after a recent change to your account?',
    ],
    fixes: [
      '**Refresh the page** — press Ctrl+R (or Cmd+R on Mac) to force a reload.',
      '**Clear your browser cache** — go to Ctrl+Shift+Delete → clear cached images and files, then reload.',
      '**Try a different browser** — Chrome or Edge work best with Cargolio.',
      '**Log out and back in** — go to Settings → Sign Out, then sign in again to refresh your session.',
      '**Check your internet connection** — a weak connection causes widgets to fail silently.',
    ],
  },
  {
    pattern: /dispatch|delivery|order/i,
    feature: 'Dispatch / Deliveries',
    diagnostics: [
      'Is the issue when creating a new delivery, or with an existing one?',
      'Are you seeing a specific error message?',
      'Does the form submit and nothing happens, or does it show an error?',
      'Is a particular field causing the problem (address, customer, driver)?',
    ],
    fixes: [
      '**Check required fields** — make sure pickup address, drop-off address, and customer are all filled in.',
      '**Verify the customer exists** — search for the customer name before creating the order.',
      '**Refresh the driver list** — click away and come back to re-load available drivers.',
      '**Clear autofill** — browser autofill can corrupt address fields. Try typing the address manually.',
      '**Try Save as Draft first** — if creating fails, save as draft and then publish.',
    ],
  },
  {
    pattern: /driver/i,
    feature: 'Drivers',
    diagnostics: [
      'Is the issue adding a new driver, or with an existing driver\'s profile?',
      'Is the driver not appearing in the driver list when assigning a delivery?',
      'Did the driver receive their invitation email?',
      'Are you seeing a specific error message?',
    ],
    fixes: [
      '**Check the driver\'s status** — go to Drivers and confirm they are set to Active, not Inactive.',
      '**Resend the invitation** — in the driver\'s profile, click "Resend Invite" so they can re-accept.',
      '**Check spam/junk** — invitation emails sometimes land in spam. Ask the driver to check.',
      '**Verify the email address** — make sure the email entered for the driver is correct.',
      '**Refresh driver availability** — availability sometimes needs a page refresh to update.',
    ],
  },
  {
    pattern: /login|log in|sign in|password|access|account/i,
    feature: 'Login / Account Access',
    diagnostics: [
      'Are you seeing a specific error message when trying to log in?',
      'Is this a new account, or did it work before?',
      'Are you using the correct email address for this account?',
      'Did you recently change your password?',
    ],
    fixes: [
      '**Reset your password** — click "Forgot Password" on the login page to receive a reset email.',
      '**Check your email** — make sure you\'re using the same email address you registered with.',
      '**Clear cookies** — old session cookies can block login. Clear browser data and try again.',
      '**Try incognito mode** — this rules out browser extension conflicts.',
      '**Check caps lock** — passwords are case-sensitive.',
    ],
  },
  {
    pattern: /invoice|billing|payment|charge/i,
    feature: 'Invoices / Payments',
    diagnostics: [
      'Is the issue creating an invoice, sending it, or processing a payment?',
      'Are you seeing an error when trying to charge a customer?',
      'Is Stripe connected in your Settings → Integrations?',
      'Is the customer\'s payment method on file?',
    ],
    fixes: [
      '**Check Stripe connection** — go to Settings → Integrations → Stripe and verify it shows "Connected".',
      '**Verify customer email** — invoices are sent to the customer\'s email on file. Confirm it\'s correct.',
      '**Check invoice status** — the invoice must be in "Sent" status before payment can be collected.',
      '**Re-connect Stripe** — if the connection shows an error, disconnect and reconnect your Stripe account.',
      '**Check Stripe dashboard** — log into stripe.com to see if the payment attempt shows any errors.',
    ],
  },
  {
    pattern: /map|gps|location|tracking|driver location/i,
    feature: 'GPS Live Map',
    diagnostics: [
      'Are drivers not showing on the map at all, or is the map itself not loading?',
      'Have drivers granted location permission in their app settings?',
      'Are the drivers currently on an active delivery?',
      'Is the map blank or showing an error?',
    ],
    fixes: [
      '**Ask drivers to enable location** — drivers must allow location access in their device settings for Cargolio.',
      '**Drivers must be on an active delivery** — drivers only appear on the map when they have an active assigned order.',
      '**Refresh the GPS page** — press F5 or Ctrl+R to reload the live map data.',
      '**Check driver app version** — outdated driver apps may not report location correctly. Ask them to update.',
      '**Verify driver is clocked in** — the driver must have accepted the delivery and started the trip.',
    ],
  },
  {
    pattern: /report|analytics|export|csv|pdf|download/i,
    feature: 'Reports / Analytics',
    diagnostics: [
      'Is the report not generating, or does it generate but show no data?',
      'Are you trying to export to PDF or CSV?',
      'Does the issue happen with all date ranges, or a specific one?',
      'Is there an error message?',
    ],
    fixes: [
      '**Check the date range** — make sure your start and end dates are correct and not reversed.',
      '**Allow pop-ups** — PDF exports open in a new tab. Make sure your browser allows pop-ups from Cargolio.',
      '**Try a smaller date range** — very large date ranges (1+ year) can time out. Break them into quarters.',
      '**Refresh and regenerate** — close the report dialog, refresh the page, and try generating again.',
      '**Check for data** — if the date range has no deliveries, the report will be empty by design.',
    ],
  },
  {
    pattern: /notif(y|ication)|email|sms|alert/i,
    feature: 'Notifications',
    diagnostics: [
      'Are customers not receiving delivery notifications, or are you not receiving admin alerts?',
      'Are emails going to spam?',
      'Did this stop working recently, or has it never worked?',
      'Have you configured notification settings in Settings → Notifications?',
    ],
    fixes: [
      '**Check Settings → Notifications** — make sure email and SMS notifications are toggled on.',
      '**Verify customer email** — if a customer\'s email is wrong, they won\'t receive notifications.',
      '**Ask customers to check spam** — automated emails sometimes land in junk folders.',
      '**Whitelist Cargolio** — ask customers to add noreply@cargolio.com to their contacts.',
      '**Check SMS credits** — if SMS notifications have stopped, contact Cargolio support to verify your SMS balance.',
    ],
  },
  {
    pattern: /route|multi.?stop|optimize/i,
    feature: 'Route Dispatch',
    diagnostics: [
      'Is the issue creating a route, or assigning one to a driver?',
      'Are stops not saving to the route?',
      'Is the route optimization not running?',
      'Is the driver not seeing the route in their app?',
    ],
    fixes: [
      '**Add at least 2 stops** — routes require a minimum of 2 delivery stops to activate optimization.',
      '**Verify each stop has a valid address** — incomplete addresses prevent the route from being created.',
      '**Re-assign the driver** — remove the driver from the route and re-assign them to push the update to the app.',
      '**Ask the driver to refresh their app** — the driver should close and reopen the Cargolio app to see new routes.',
      '**Check stop order** — if you manually reordered stops, make sure to save the new order.',
    ],
  },
  {
    pattern: /settings?|integrat|connect|webhook/i,
    feature: 'Settings / Integrations',
    diagnostics: [
      'Which specific setting or integration is not working?',
      'Are changes not saving, or are they saving but not taking effect?',
      'Is a specific integration (Stripe, webhook) showing an error?',
      'Did this stop working after a recent update?',
    ],
    fixes: [
      '**Save explicitly** — always click "Save" or "Save Changes" after modifying settings.',
      '**Reload after saving** — some settings require a page reload to take effect.',
      '**Re-connect the integration** — for Stripe or webhook issues, try disconnecting and reconnecting.',
      '**Check API keys** — if using a webhook, verify the API key or secret hasn\'t been rotated.',
      '**Admin role required** — only Admin-role users can save company-wide settings. Check your role.',
    ],
  },
];

function findTroubleshootEntry(text: string): TroubleshootEntry | null {
  for (const entry of TROUBLESHOOT_KB) {
    if (entry.pattern.test(text)) return entry;
  }
  return null;
}

// ── How-to knowledge base ─────────────────────────────────────────────────────

const HOW_TO_KB: { pattern: RegExp; answer: string }[] = [
  {
    pattern: /dispatch|how (does|do) dispatch work|what is dispatch|dispatch module/i,
    answer: `The **Dispatch** module is where you create and assign all deliveries.\n\n**Workflow:**\n1. Click **Dispatch** in the sidebar.\n2. Click **New Delivery**.\n3. Enter the pickup address.\n4. Enter the delivery address.\n5. Select the vehicle type.\n6. Choose the customer.\n7. Click **Create** — done!\n\n**After creating:**\n- The delivery appears in your dispatch board.\n- The assigned driver receives an instant notification.\n- The customer receives a tracking link automatically.\n- You (dispatcher) see the live status update in real time.\n\n**Available actions:**\n- **New Delivery** — start a fresh order\n- **Duplicate Delivery** — copy an existing order's details\n- **Save Draft** — save without assigning yet\n- **Assign Driver** — assign or reassign a driver at any time\n- **Cancel Delivery** — cancel an order that hasn't been picked up`,
  },
  {
    pattern: /how (do i|to) (create|add|make|place) (a |an )?(delivery|order|shipment)/i,
    answer: `To create a new delivery:\n1. Click **Dispatch** in the left sidebar.\n2. Click **New Delivery**.\n3. Enter the pickup address.\n4. Enter the delivery address.\n5. Select the vehicle type.\n6. Choose the customer.\n7. Click **Create** — you'll get a tracking number instantly and the driver is notified.`,
  },
  {
    pattern: /track|where is|delivery status|order status/i,
    answer: `You can track any delivery in real time from the **Dashboard** or the **GPS Live Map**.\n\n- The Dashboard shows a live feed of all active orders.\n- The GPS Live Map shows driver positions and delivery stops on a map.\n- Each order has a status: Pending → Assigned → Picked Up → In Transit → Delivered.\n\nCustomers receive automatic SMS/email notifications at each status change.`,
  },
  {
    pattern: /add (a |new )?driver|hire|invite driver/i,
    answer: `To add a driver to your fleet:\n1. Go to **Drivers** in the sidebar.\n2. Click **Add Driver**.\n3. Fill in their name, email, phone number, and vehicle type.\n4. The driver receives an email invitation to set up their account.\n\nDrivers can also apply through your public Driver Application link.`,
  },
  {
    pattern: /driver pay|driver compensation|pay (my |a )?driver|driver earnings/i,
    answer: `Driver compensation is managed under **Driver Pay** in the Finance section.\n\n- Set per-delivery rates, per-mile rates, or flat daily/weekly pay.\n- View each driver's earnings for any time period.\n- Approve and export payroll reports.\n- Integrate with direct deposit via your bank settings under Billing.`,
  },
  {
    pattern: /driver (performance|rating|stats|analytics)/i,
    answer: `Driver performance stats are available in two places:\n\n- **Analytics** → select a driver to see their delivery completion rate, on-time %, and average delivery time.\n- **Driver Profile** (click any driver's name) → shows their full history, ratings, and pay summary.`,
  },
  {
    pattern: /pric(e|ing|es)|rate|set (up |my )?rates?|how (do i|to) charge/i,
    answer: `Pricing is configured under **Pricing** in the Finance section.\n\nAvailable pricing structures:\n- **Flat Rate** — fixed price per delivery\n- **Per Mile** — rate × distance\n- **Zone-Based** — different rates for delivery zones you define\n- **Base Fee + Per Mile** — a starting fee plus mileage\n\nYou can create multiple price lists and assign them per customer or delivery type.`,
  },
  {
    pattern: /add (a |new )?customer|create (a |new )?customer/i,
    answer: `To add a customer:\n1. Go to **Customers** in the sidebar.\n2. Click **Add Customer**.\n3. Enter their name, email, phone, and address.\n4. Optionally set their default pricing tier.\n\nCustomers can also be added on the fly when creating a delivery order.`,
  },
  {
    pattern: /add (a |new )?vendor|create (a |new )?vendor/i,
    answer: `To add a vendor (a business you pick up from):\n1. Go to **Vendors** in the sidebar.\n2. Click **Add Vendor**.\n3. Fill in their business name, contact info, and pickup address.`,
  },
  {
    pattern: /invoic(e|es|ing)|bill(ing)?|charge (a |my )?customer/i,
    answer: `Invoicing is under **Invoices** in the Finance section.\n\n- Invoices are auto-generated after delivery completion (if configured).\n- You can also create invoices manually for any customer.\n- Supports Net 7, Net 15, Net 30 payment terms.\n- Customers pay via the secure payment link in the invoice email.`,
  },
  {
    pattern: /report|analytics|stat(s|istic)/i,
    answer: `Cargolio gives you several reporting tools:\n\n- **Dashboard** — live KPIs: active deliveries, revenue today, driver activity.\n- **Analytics** — delivery trends, revenue charts, route efficiency.\n- **Reports** — generate PDF/CSV reports by date range: deliveries, revenue, driver pay.\n- **Tax Center** — under Reports, generate tax-ready summaries.\n\nAll reports can be exported as PDF or CSV.`,
  },
  {
    pattern: /route|optim(ize|ization)|multi.?stop/i,
    answer: `Route management is available under **Route Dispatch**.\n\n- Create multi-stop routes and assign them to a driver.\n- The route optimizer automatically sequences stops for minimum travel time.\n- Drivers see their full stop list in the app with turn-by-turn navigation.\n\nFor single deliveries, use **Live Dispatch** to assign and track individual orders.`,
  },
  {
    pattern: /calendar|schedul(e|ing)/i,
    answer: `The **Calendar** (in Operations) shows all scheduled deliveries, driver shifts, and reminders in a monthly/weekly view.\n\n- Color-coded by delivery type and driver.\n- Click any day to see all deliveries scheduled.\n- Add internal reminders or recurring delivery schedules.`,
  },
  {
    pattern: /settings?|compan(y|ies) (settings?|info|profile)/i,
    answer: `Company settings are under **Settings** in the sidebar.\n\nYou can update:\n- Company name, address, logo\n- Notification preferences\n- Integration settings (Stripe, webhooks)\n- Timezone and measurement units\n- Team roles and permissions\n\nAdmin role is required to change company-wide settings.`,
  },
  {
    pattern: /user(s)?|team|role(s)?|permission(s)?|invite (a |new )?team member/i,
    answer: `Team management is under **User Roles** in the sidebar.\n\nRoles available:\n- **Admin** — full access to all features\n- **Dispatcher** — manage deliveries, drivers, routes\n- **Driver** — mobile-only access to their assigned deliveries\n- **Client** — view-only portal for customers\n\nTo invite a team member, go to User Roles → Invite User → enter their email and select a role.`,
  },
  {
    pattern: /live chat|chat (with|to) (customer|vendor|driver)|messaging/i,
    answer: `The **Live Chat** section lets you communicate directly with vendors, customers, and drivers.\n\n- Conversations are organized by contact type (Vendors / Customers / Drivers).\n- Real-time messaging with read receipts.\n- Chat history is saved and searchable.`,
  },
  {
    pattern: /reimburse|expense(s)?|mileage|fuel/i,
    answer: `Driver reimbursements are under **Reimbursements** in the Finance section.\n\n- Drivers submit expense requests (fuel, tolls, vehicle maintenance).\n- Admins review and approve/reject each request.\n- Approved reimbursements appear in the payroll export.`,
  },
  {
    pattern: /payment(s)?|stripe|accept (payment|credit card|card)|payout/i,
    answer: `Cargolio integrates with **Stripe** for payment processing.\n\nTo enable payments, go to **Settings** → Integrations → Stripe and connect your account.\n\nYou can then:\n- Accept credit/debit card payments from customers via invoice links.\n- Set up automatic billing for recurring customers.\n- View all payment history under Payments.`,
  },
  {
    pattern: /gps|map|live (map|track)|driver location/i,
    answer: `The **GPS Live Map** shows real-time driver locations and delivery progress.\n\n- Each active driver appears as a pin on the map.\n- Click a driver to see their current delivery, ETA, and stop sequence.\n- Historical route playback is available for completed deliveries.\n\nDrivers must have location sharing enabled in the mobile app.`,
  },
  {
    pattern: /notification(s)?|alert(s)?|email|sms/i,
    answer: `Notification settings are under **Settings** → Notifications.\n\nYou can configure:\n- **Email notifications** — delivery updates, driver alerts, payment receipts\n- **SMS notifications** — for customers when delivery is on the way or complete\n- **In-app alerts** — real-time bell notifications for the web portal`,
  },
  {
    pattern: /plan(s)?|subscri(be|ption)|upgrade|downgrade/i,
    answer: `Your subscription plan is managed under **Plans** in the sidebar.\n\n- View your current plan, usage, and billing cycle.\n- Upgrade to unlock more drivers, users, and advanced features.\n- Downgrade or cancel at any time.\n- Trial accounts have full access for the duration of the trial period.`,
  },
  {
    pattern: /barcode|scan/i,
    answer: `The **Barcode Scanner** is under Operations in the sidebar.\n\n- Scan package barcodes to quickly find and update delivery orders.\n- Works with your device camera or a USB barcode scanner.\n- Scan at pickup to mark a package as collected, and at drop-off to mark as delivered.`,
  },
];

function matchHowTo(text: string): string | null {
  for (const { pattern, answer } of HOW_TO_KB) {
    if (pattern.test(text)) return answer;
  }
  return null;
}

// ── Clarifying question map ───────────────────────────────────────────────────

const CLARIFY_PATTERNS: { pattern: RegExp; question: string }[] = [
  { pattern: /add|create|make|new/i,      question: 'Are you trying to add a **delivery**, **customer**, **driver**, **vendor**, **route**, or something else?' },
  { pattern: /edit|update|change|modify/i, question: 'What are you trying to update — a **delivery**, **driver profile**, **customer**, **pricing**, or **company settings**?' },
  { pattern: /delete|remove/i,             question: 'What are you trying to remove — a **delivery**, **driver**, **customer**, or something else?' },
  { pattern: /find|where|view|see|open/i,  question: 'What are you trying to find — a **delivery**, **customer**, **report**, **invoice**, or something else?' },
  { pattern: /help/i,                      question: 'What would you like help with? For example: **creating deliveries**, **managing drivers**, **setting up pricing**, or something else?' },
];

function getClarifyQuestion(text: string): string {
  for (const { pattern, question } of CLARIFY_PATTERNS) {
    if (pattern.test(text)) return question;
  }
  return 'Could you give me a bit more detail about what you\'re trying to do? I want to make sure I point you in the right direction.';
}

// ── Greetings / thank you ─────────────────────────────────────────────────────

const GREETINGS = /^(hi|hello|hey|good (morning|afternoon|evening)|what can you do|what do you do|what are you)\b/i;
const THANKS    = /thank(s| you)|appreciate|that helped|perfect|awesome|great answer/i;

// ── Suggestions ───────────────────────────────────────────────────────────────

const SUGGESTIONS = [
  { label: 'How Dispatch works',   icon: Package,    q: 'How does the Dispatch module work?' },
  { label: 'Add a driver',         icon: Truck,      q: 'How do I add a new driver to my fleet?' },
  { label: 'Set up pricing',       icon: DollarSign, q: 'How do I set up my delivery pricing and rates?' },
  { label: 'Track deliveries',     icon: MapPin,     q: 'How do I track my deliveries in real time?' },
  { label: 'Generate a report',    icon: BarChart2,  q: 'How do I generate a delivery report?' },
  { label: 'Invite a team member', icon: Users,      q: 'How do I invite a new team member?' },
  { label: 'Optimize routes',      icon: Route,      q: 'How does route optimization work?' },
  { label: 'Set up driver pay',    icon: Clock,      q: 'How do I set up driver compensation?' },
];

// ── Formatted text renderer ───────────────────────────────────────────────────

function FormattedText({ text }: { text: string }) {
  return (
    <div className="space-y-1.5">
      {text.split('\n').map((line, i) => {
        if (!line) return <div key={i} className="h-1" />;
        const parts = line.split(/\*\*(.*?)\*\*/g);
        return (
          <p key={i} className="leading-relaxed">
            {parts.map((part, j) =>
              j % 2 === 1 ? <strong key={j} className="font-semibold text-white">{part}</strong> : part
            )}
          </p>
        );
      })}
    </div>
  );
}

function isValidEmail(v: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
}

// ── Main Component ────────────────────────────────────────────────────────────

export default function AIAssistant() {
  const { profile } = useAuth();
  const [messages, setMessages]                     = useState<Message[]>([]);
  const [input, setInput]                           = useState('');
  const [thinking, setThinking]                     = useState(false);
  const [copied, setCopied]                         = useState<string | null>(null);
  const [liveChatAvailable, setLiveChatAvailable]   = useState(false);
  const [escalationStep, setEscalationStep]         = useState<EscalationStep>(null);
  const [escalationData, setEscalationData]         = useState<EscalationData>({});
  const [troubleshootStep, setTroubleshootStep]     = useState<TroubleshootStep>(null);
  const [troubleshootEntry, setTroubleshootEntry]   = useState<TroubleshootEntry | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef  = useRef<HTMLTextAreaElement>(null);

  const firstName = profile?.first_name ?? 'there';

  useEffect(() => {
    supabase
      .from('platform_settings')
      .select('value')
      .eq('key', 'live_chat_available')
      .maybeSingle()
      .then(({ data }) => { if (data) setLiveChatAvailable(data.value === 'true'); });
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, thinking]);

  function pushAI(text: string, variant: Message['variant'] = 'normal') {
    setMessages(prev => [...prev, { id: crypto.randomUUID(), role: 'assistant', text, ts: Date.now(), variant }]);
  }

  function pushUser(text: string) {
    setMessages(prev => [...prev, { id: crypto.randomUUID(), role: 'user', text, ts: Date.now() }]);
  }

  async function think(ms = 500) {
    setThinking(true);
    await new Promise(r => setTimeout(r, ms + Math.random() * 300));
    setThinking(false);
  }

  // ── Submit support request ─────────────────────────────────────────────────

  async function submitSupportRequest(data: Required<EscalationData>) {
    await supabase.from('support_requests').insert({
      full_name:    data.name,
      email:        data.email,
      subject:      data.issue.slice(0, 120),
      message:      data.issue,
      category:     'general_question',
      status:       'new',
      priority:     'normal',
      source:       'chat_widget',
      tenant_id:    profile?.tenant_id ?? null,
      created_at:   new Date().toISOString(),
      updated_at:   new Date().toISOString(),
    });
  }

  // ── Escalation offer ───────────────────────────────────────────────────────

  function offerEscalation(context?: string) {
    setEscalationStep('offer');
    if (liveChatAvailable) {
      pushAI(
        `${context ? context + '\n\n' : ''}A member of the **Cargolio Team is currently available** to assist you. Would you like me to connect you?`,
        'escalation',
      );
    } else {
      pushAI(
        `${context ? context + '\n\n' : ''}Our team is currently unavailable, but I can create a **support request** so someone follows up with you. Would you like me to do that?`,
        'escalation',
      );
    }
  }

  // ── Main send handler ──────────────────────────────────────────────────────

  async function send(rawText: string) {
    const text = rawText.trim();
    if (!text || thinking) return;
    setInput('');
    pushUser(text);

    const lower = text.toLowerCase();

    // ── 1. Escalation collection flow ──────────────────────────────────────

    if (escalationStep === 'offer') {
      const yes = /yes|yeah|sure|ok(ay)?|please|yep|connect|help|submit|create/i.test(text);
      const no  = /^no$|nope|cancel|never mind|nevermind|not now|no thanks/i.test(text);
      await think(400);
      if (yes) {
        setEscalationStep('name');
        pushAI(`To get you connected, I'll need a few quick details.\n\nWhat is your **full name**?`);
      } else if (no) {
        setEscalationStep(null);
        pushAI(`No problem! Feel free to ask me anything else — I'm happy to keep trying.`);
      } else {
        pushAI(`Just let me know — would you like me to connect you with the Cargolio Team? Reply **Yes** or **No**.`, 'escalation');
      }
      return;
    }

    if (escalationStep === 'name') {
      if (text.split(' ').length < 2 || text.length < 4) {
        await think(300);
        pushAI(`Please enter your **full name** (first and last).`);
        return;
      }
      setEscalationData(prev => ({ ...prev, name: text }));
      setEscalationStep('email');
      await think(400);
      pushAI(`Thanks, ${text.split(' ')[0]}! What is your **email address** so the team can follow up?`);
      return;
    }

    if (escalationStep === 'email') {
      if (!isValidEmail(text)) {
        await think(300);
        pushAI(`That doesn't look like a valid email. Please enter a valid **email address**.`);
        return;
      }
      setEscalationData(prev => ({ ...prev, email: text }));
      setEscalationStep('issue');
      await think(400);
      pushAI(`Got it! Please briefly describe your **question or issue** and I'll pass it along to the team.`);
      return;
    }

    if (escalationStep === 'issue') {
      if (text.length < 5) {
        await think(300);
        pushAI(`Please provide a brief description so the team knows how to help you.`);
        return;
      }
      const finalData = { ...escalationData, issue: text } as Required<EscalationData>;
      setEscalationStep('done');
      setTroubleshootStep(null);
      await think(700);
      await submitSupportRequest(finalData);
      if (liveChatAvailable) {
        pushAI(`Your request has been submitted. A member of the Cargolio Team will contact you at **${finalData.email}** shortly.\n\nIs there anything else I can help you with?`, 'escalation');
      } else {
        pushAI(`We've received your request. The Cargolio Team will review it and get back to you at **${finalData.email}** as soon as possible.\n\nIs there anything else I can help you with?`, 'escalation');
      }
      return;
    }

    if (escalationStep === 'done') setEscalationStep(null);

    // ── 2. Troubleshoot flow ────────────────────────────────────────────────

    if (troubleshootStep === 'diagnosing') {
      // User answered diagnostic questions — suggest fixes
      const entry = troubleshootEntry;
      setTroubleshootStep('suggesting');
      await think(600);
      if (entry) {
        const fixList = entry.fixes.map((f, i) => `${i + 1}. ${f}`).join('\n');
        pushAI(
          `Thanks for that detail. Here are the most common fixes for **${entry.feature}** issues:\n\n${fixList}\n\nDid any of these resolve the issue?`,
          'troubleshoot',
        );
      } else {
        pushAI(
          `Here are some general troubleshooting steps to try:\n\n1. **Refresh the page** — press Ctrl+R (or Cmd+R on Mac).\n2. **Clear your browser cache** — Ctrl+Shift+Delete → clear cached files.\n3. **Try a different browser** — Chrome or Edge work best with Cargolio.\n4. **Log out and log back in** — refreshes your session and permissions.\n5. **Check your internet connection** — a weak connection causes silent failures.\n\nDid any of these resolve the issue?`,
          'troubleshoot',
        );
      }
      return;
    }

    if (troubleshootStep === 'suggesting') {
      const resolved = /fixed|working|works|resolved|yes|perfect|great|thank|it work/i.test(lower);
      const stillBroken = /no|still|not|didn'?t|doesn'?t|same|nope|again|nothing|didn'?t work|didn'?t help/i.test(lower);
      await think(400);
      if (resolved) {
        setTroubleshootStep(null);
        setTroubleshootEntry(null);
        pushAI(`That's great to hear! If you run into anything else, I'm always here to help.`);
      } else if (stillBroken) {
        setTroubleshootStep(null);
        setTroubleshootEntry(null);
        offerEscalation(`I'm sorry those steps didn't resolve it.`);
      } else {
        pushAI(`Did the troubleshooting steps help? Reply **Yes** if it's resolved, or **No** if you're still having the issue and I'll get you connected with the team.`, 'troubleshoot');
      }
      return;
    }

    // ── 3. Greetings & thanks ───────────────────────────────────────────────

    if (GREETINGS.test(text)) {
      await think(400);
      pushAI(`Hi! I'm the Cargolio AI Assistant. I can help you with:\n\n- Creating and tracking deliveries\n- Managing drivers and routes\n- Setting up pricing and invoicing\n- Troubleshooting any issues you're having\n- Connecting you with the Cargolio support team\n\nWhat would you like help with today?`);
      return;
    }

    if (THANKS.test(text)) {
      await think(300);
      pushAI(`You're welcome! Is there anything else I can help you with?`);
      return;
    }

    // ── 4. Intent detection ─────────────────────────────────────────────────

    const intent = detectIntent(text);

    if (intent === 'request_agent') {
      await think(400);
      offerEscalation(`Of course — I'll connect you with the Cargolio support team.`);
      return;
    }

    if (intent === 'troubleshoot') {
      const entry = findTroubleshootEntry(text);
      setTroubleshootEntry(entry);
      setTroubleshootStep('diagnosing');
      await think(600);
      const feature = entry?.feature ?? 'that';
      const diagnostics = entry?.diagnostics ?? [
        'What exactly happens when the issue occurs?',
        'Are you seeing any error message?',
        'Did this start happening recently, or has it never worked?',
      ];
      const diagList = diagnostics.map(d => `• ${d}`).join('\n');
      pushAI(
        `I'm sorry you're having trouble with **${feature}**. Let me help you troubleshoot it.\n\nCan you tell me:\n${diagList}\n\nOnce I know what's happening, I'll walk you through the solution.`,
        'troubleshoot',
      );
      return;
    }

    if (intent === 'ambiguous') {
      await think(400);
      pushAI(getClarifyQuestion(text), 'clarify');
      return;
    }

    // ── 5. How-to / general KB lookup ───────────────────────────────────────

    await think(500);
    const howToAnswer = matchHowTo(text);
    if (howToAnswer) {
      pushAI(howToAnswer);
      return;
    }

    // ── 6. Fallback → clarify or escalate ──────────────────────────────────

    // Try to ask a clarifying question first if the query seems incomplete
    const wordCount = text.trim().split(/\s+/).length;
    if (wordCount <= 6) {
      pushAI(getClarifyQuestion(text), 'clarify');
      return;
    }

    offerEscalation(`I wasn't able to find a specific answer to your question.`);
  }

  function handleKey(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(input); }
  }

  async function copyMessage(id: string, text: string) {
    await navigator.clipboard.writeText(text);
    setCopied(id);
    setTimeout(() => setCopied(null), 2000);
  }

  function clearChat() {
    setMessages([]);
    setEscalationStep(null);
    setEscalationData({});
    setTroubleshootStep(null);
    setTroubleshootEntry(null);
    inputRef.current?.focus();
  }

  const showWelcome = messages.length === 0;

  const inputPlaceholder =
    escalationStep === 'name'    ? 'Enter your full name…' :
    escalationStep === 'email'   ? 'Enter your email address…' :
    escalationStep === 'issue'   ? 'Describe your question or issue…' :
    escalationStep === 'offer'   ? 'Reply Yes or No…' :
    troubleshootStep === 'diagnosing'  ? 'Describe what\'s happening…' :
    troubleshootStep === 'suggesting'  ? 'Did that resolve it? (Yes or No)' :
    'Ask me anything about Cargolio…';

  const isEscalating = escalationStep && escalationStep !== 'done';
  const isTroubleshooting = troubleshootStep !== null;

  return (
    <div className="flex flex-col h-full max-h-[calc(100vh-120px)]">
      {/* Header */}
      <div className="flex items-center justify-between mb-4 shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-brand-500/15 border border-brand-500/25 flex items-center justify-center">
            <Sparkles className="w-5 h-5 text-brand-400" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-white leading-tight">AI Assistant</h1>
            <div className="flex items-center gap-1.5 mt-0.5">
              <span className={cn('w-1.5 h-1.5 rounded-full', liveChatAvailable ? 'bg-emerald-400' : 'bg-white/20')} />
              <p className="text-xs text-dark-400">
                {isTroubleshooting ? 'Troubleshooting mode' :
                 isEscalating ? 'Connecting to support…' :
                 liveChatAvailable ? 'Live team available' : 'Powered by Cargolio AI'}
              </p>
            </div>
          </div>
        </div>
        {messages.length > 0 && (
          <button onClick={clearChat}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/8 text-white/40 hover:text-white text-xs transition-colors">
            <RefreshCw className="w-3 h-3" /> New Chat
          </button>
        )}
      </div>

      {/* Chat area */}
      <div className="flex-1 flex flex-col min-h-0 bg-[#0a0d12] border border-[#1e2836] rounded-2xl overflow-hidden">

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">

          {/* Welcome */}
          {showWelcome && (
            <div className="flex flex-col items-center justify-center min-h-[280px] text-center space-y-5 py-6">
              <div className="w-16 h-16 rounded-2xl bg-brand-500/10 border border-brand-500/20 flex items-center justify-center">
                <Bot className="w-8 h-8 text-brand-400" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-white mb-2">Hi {firstName}! How can I help?</h2>
                <p className="text-sm text-dark-400 max-w-md leading-relaxed">
                  I understand what you're trying to do and can help you use the platform, troubleshoot issues, or connect you with the Cargolio team.
                </p>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 w-full max-w-2xl">
                {SUGGESTIONS.map(({ label, icon: Icon, q }) => (
                  <button key={label} onClick={() => send(q)}
                    className="flex flex-col items-center gap-2 p-3 bg-[#0d1117] hover:bg-[#141c28] border border-[#1e2836] hover:border-[#253040] rounded-xl transition-all group text-center">
                    <Icon className="w-4 h-4 text-brand-400 group-hover:text-brand-300 transition-colors" />
                    <span className="text-[11px] font-medium text-white/60 group-hover:text-white/80 transition-colors leading-tight">{label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Thread */}
          {messages.map((msg, idx) => {
            const isLastAssistant = msg.role === 'assistant' && idx === messages.length - 1;
            return (
              <div key={msg.id} className={cn('flex gap-3', msg.role === 'user' ? 'justify-end' : 'justify-start')}>
                {msg.role === 'assistant' && (
                  <div className={cn(
                    'w-8 h-8 rounded-full flex items-center justify-center shrink-0 mt-0.5 border',
                    msg.variant === 'escalation'   ? 'bg-emerald-500/15 border-emerald-500/20' :
                    msg.variant === 'troubleshoot' ? 'bg-amber-500/15 border-amber-500/20' :
                    msg.variant === 'clarify'      ? 'bg-blue-500/15 border-blue-500/20' :
                    'bg-brand-500/15 border-brand-500/20'
                  )}>
                    {msg.variant === 'escalation'   ? <CheckCircle2 className="w-4 h-4 text-emerald-400" /> :
                     msg.variant === 'troubleshoot' ? <Wrench className="w-4 h-4 text-amber-400" /> :
                     msg.variant === 'clarify'      ? <MessageCircleQuestion className="w-4 h-4 text-blue-400" /> :
                     <Bot className="w-4 h-4 text-brand-400" />}
                  </div>
                )}

                <div className={cn('group max-w-[75%] flex flex-col gap-1', msg.role === 'user' ? 'items-end' : 'items-start')}>
                  <div className={cn(
                    'px-4 py-3 rounded-2xl text-sm leading-relaxed',
                    msg.role === 'user'
                      ? 'bg-brand-500 text-white rounded-tr-sm'
                      : msg.variant === 'escalation'
                        ? 'bg-emerald-950/40 border border-emerald-500/20 text-dark-100 rounded-tl-sm'
                        : msg.variant === 'troubleshoot'
                          ? 'bg-amber-950/25 border border-amber-500/20 text-dark-100 rounded-tl-sm'
                          : msg.variant === 'clarify'
                            ? 'bg-blue-950/25 border border-blue-500/20 text-dark-100 rounded-tl-sm'
                            : 'bg-[#0d1117] border border-[#1e2836] text-dark-100 rounded-tl-sm'
                  )}>
                    {msg.role === 'assistant' ? <FormattedText text={msg.text} /> : <p>{msg.text}</p>}
                  </div>

                  {/* Yes/No buttons for escalation offer */}
                  {msg.role === 'assistant' && escalationStep === 'offer' && isLastAssistant && (
                    <div className="flex gap-2 mt-1 ml-1">
                      <button onClick={() => send('Yes')}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-brand-500/15 hover:bg-brand-500/25 border border-brand-500/30 text-brand-400 text-xs font-semibold rounded-lg transition-all">
                        <PhoneCall className="w-3 h-3" /> Yes, connect me
                      </button>
                      <button onClick={() => send('No')}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-white/5 hover:bg-white/8 border border-white/10 text-white/40 text-xs font-semibold rounded-lg transition-all">
                        No thanks
                      </button>
                    </div>
                  )}

                  {/* Yes/No for troubleshoot resolution check */}
                  {msg.role === 'assistant' && troubleshootStep === 'suggesting' && isLastAssistant && (
                    <div className="flex gap-2 mt-1 ml-1">
                      <button onClick={() => send('Yes, it\'s fixed')}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/25 text-emerald-400 text-xs font-semibold rounded-lg transition-all">
                        <CheckCircle2 className="w-3 h-3" /> Yes, resolved!
                      </button>
                      <button onClick={() => send('No, still not working')}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-white/5 hover:bg-white/8 border border-white/10 text-white/40 text-xs font-semibold rounded-lg transition-all">
                        No, still broken
                      </button>
                    </div>
                  )}

                  {/* Copy */}
                  {msg.role === 'assistant' && escalationStep !== 'offer' && troubleshootStep !== 'suggesting' && (
                    <button onClick={() => copyMessage(msg.id, msg.text)}
                      className="opacity-0 group-hover:opacity-100 flex items-center gap-1 text-[10px] text-white/25 hover:text-white/50 transition-all self-start ml-1">
                      {copied === msg.id
                        ? <><Check className="w-3 h-3 text-emerald-400" /><span className="text-emerald-400">Copied</span></>
                        : <><Copy className="w-3 h-3" />Copy</>
                      }
                    </button>
                  )}
                </div>

                {msg.role === 'user' && (
                  <div className="w-8 h-8 rounded-full bg-white/8 border border-white/10 flex items-center justify-center shrink-0 mt-0.5">
                    <User className="w-4 h-4 text-white/50" />
                  </div>
                )}
              </div>
            );
          })}

          {/* Thinking */}
          {thinking && (
            <div className="flex gap-3 justify-start">
              <div className="w-8 h-8 rounded-full bg-brand-500/15 border border-brand-500/20 flex items-center justify-center shrink-0 mt-0.5">
                <Bot className="w-4 h-4 text-brand-400" />
              </div>
              <div className="bg-[#0d1117] border border-[#1e2836] rounded-2xl rounded-tl-sm px-4 py-3 flex gap-1.5 items-center">
                <span className="w-1.5 h-1.5 bg-brand-400 rounded-full animate-bounce [animation-delay:0ms]" />
                <span className="w-1.5 h-1.5 bg-brand-400 rounded-full animate-bounce [animation-delay:150ms]" />
                <span className="w-1.5 h-1.5 bg-brand-400 rounded-full animate-bounce [animation-delay:300ms]" />
              </div>
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* Suggestion chips */}
        {messages.length >= 2 && messages.length <= 6 && !escalationStep && !troubleshootStep && (
          <div className="px-4 pt-2 pb-1 flex flex-wrap gap-1.5 shrink-0">
            {SUGGESTIONS.slice(0, 4).map(({ label, q }) => (
              <button key={label} onClick={() => send(q)}
                className="flex items-center gap-1 px-2.5 py-1 bg-[#0d1117] hover:bg-[#141c28] border border-[#1e2836] hover:border-brand-500/30 rounded-full text-[11px] text-white/40 hover:text-white/80 transition-all">
                <ChevronDown className="w-2.5 h-2.5 rotate-[-90deg]" />
                {label}
              </button>
            ))}
          </div>
        )}

        {/* Escalation progress */}
        {escalationStep && escalationStep !== 'done' && escalationStep !== 'offer' && (
          <div className="px-5 pt-2 pb-1 shrink-0">
            <div className="flex items-center gap-2">
              {(['name', 'email', 'issue'] as const).map((step, i) => (
                <div key={step} className="flex items-center gap-2">
                  <div className={cn(
                    'w-5 h-5 rounded-full border flex items-center justify-center text-[9px] font-bold transition-all',
                    escalationStep === step
                      ? 'bg-brand-500 border-brand-400 text-white'
                      : escalationData[step]
                        ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-400'
                        : 'bg-white/5 border-white/15 text-white/20'
                  )}>
                    {escalationData[step] ? '✓' : i + 1}
                  </div>
                  <span className={cn('text-[10px]', escalationStep === step ? 'text-white/60' : 'text-white/20')}>
                    {step === 'name' ? 'Full Name' : step === 'email' ? 'Email' : 'Issue'}
                  </span>
                  {i < 2 && <div className="w-4 h-px bg-white/10" />}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Troubleshoot progress */}
        {troubleshootStep && (
          <div className="px-5 pt-2 pb-1 shrink-0">
            <div className="flex items-center gap-1.5 text-[10px] text-amber-400/60">
              <Wrench className="w-3 h-3" />
              <span>Troubleshoot mode{troubleshootEntry ? ` · ${troubleshootEntry.feature}` : ''}</span>
              <span className="ml-auto text-white/20">
                {troubleshootStep === 'diagnosing' ? 'Step 1: Diagnosing' : 'Step 2: Applying fixes'}
              </span>
            </div>
          </div>
        )}

        {/* Input */}
        <div className="px-4 py-3 border-t border-[#1e2836] shrink-0">
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <textarea
                ref={inputRef}
                value={input}
                onChange={e => {
                  setInput(e.target.value);
                  e.target.style.height = 'auto';
                  e.target.style.height = Math.min(e.target.scrollHeight, 120) + 'px';
                }}
                onKeyDown={handleKey}
                placeholder={inputPlaceholder}
                rows={1}
                className="w-full bg-[#0d1117] border border-[#1e2836] rounded-xl px-4 py-2.5 text-sm text-white placeholder-dark-600 outline-none focus:border-brand-500/40 transition-colors resize-none overflow-hidden"
                style={{ minHeight: '42px' }}
              />
            </div>
            <button
              onClick={() => send(input)}
              disabled={!input.trim() || thinking}
              className="w-10 h-10 rounded-xl bg-brand-500 hover:bg-brand-600 disabled:opacity-40 flex items-center justify-center transition-colors shrink-0"
            >
              <Send className="w-4 h-4 text-white" />
            </button>
          </div>
          <div className="flex items-center justify-between mt-1.5">
            <p className="text-[10px] text-dark-600">Press Enter to send · Shift+Enter for new line</p>
            <div className="flex items-center gap-1 text-[10px] text-dark-600">
              <HelpCircle className="w-3 h-3" />
              Cargolio AI · Context-aware support
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
